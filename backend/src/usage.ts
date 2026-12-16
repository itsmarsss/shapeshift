import { DEVICE_HEADER, GUEST_LIMITS, PLANS, STEPS_PER_PROMPT, isDeviceId, type PlanId, type Usage } from "@shapeshift/shared/billing/plans";
import { currentUser, fail, json, sha256, type User } from "./auth";

// Monthly allowances for the assistant. Signed-in people are counted by
// account. Visitors are counted by a hash of the random id their browser sends
// together with their network address, so a classroom on one network doesn't
// share one allowance; without a usable id, by the network address alone, as
// before. Raw ids and addresses are never stored.
//
// On top of that, visitors share two daily ceilings (GUEST_LIMITS): one per
// network address, so clearing a browser's storage can't go on forever, and
// one for all visitors together, which keeps the free model budget for
// people with accounts.

// `network` is the hashed address, set for visitors.
export type Subject = { key: string; plan: PlanId; user: User | null; network?: string };

// Why a prompt was turned down.
export type Blocked = "quota" | "network_limit" | "guests_busy";

export function period(at = Date.now()) {
    const d = new Date(at);
    return `${d.getUTCFullYear()}-${String(d.getUTCMonth() + 1).padStart(2, "0")}`;
}

// The daily counters use the same table with a day as their period.
export function day(at = Date.now()) {
    return new Date(at).toISOString().slice(0, 10);
}

export function nextReset(at = Date.now()) {
    const d = new Date(at);
    return Date.UTC(d.getUTCFullYear(), d.getUTCMonth() + 1, 1);
}

// Prompts a day all visitors together may use; GUEST_DAILY_PROMPTS overrides it.
export function guestDailyCap(env: Env) {
    const raw = env.GUEST_DAILY_PROMPTS?.trim();
    const set = Number(raw);
    return raw && Number.isInteger(set) && set >= 0 ? set : GUEST_LIMITS.allPerDay;
}

const NETWORK_KEY = (network: string) => `network:${network}`;
const ALL_GUESTS_KEY = "guests";

export async function subjectFor(env: Env, request: Request): Promise<Subject> {
    const user = await currentUser(env, request);
    if (user) return { key: `user:${user.id}`, plan: user.plan === "pro" ? "pro" : "free", user };
    const ip = request.headers.get("cf-connecting-ip") ?? "unknown";
    const network = await sha256(`shapeshift:${ip}`);
    const device = request.headers.get(DEVICE_HEADER);
    const key = isDeviceId(device) ? `device:${await sha256(`shapeshift:${ip}:${device}`)}` : `ip:${network}`;
    return { key, plan: "guest", user: null, network };
}

// Adds to a counter unless that would take it over its limits. Returns false,
// without adding anything, when it would.
async function bump(env: Env, key: string, when: string, prompts: number, steps: number, maxPrompts: number, maxSteps = Number.MAX_SAFE_INTEGER) {
    const row = await env.DB.prepare(
        `INSERT INTO usage (subject, period, prompts, steps) SELECT ?1, ?2, ?3, ?4 WHERE ?3 <= ?5 AND ?4 <= ?6
         ON CONFLICT (subject, period) DO UPDATE SET prompts = prompts + ?3, steps = steps + ?4
         WHERE usage.prompts + ?3 <= ?5 AND usage.steps + ?4 <= ?6
         RETURNING prompts`
    )
        .bind(key, when, prompts, steps, maxPrompts, maxSteps)
        .first<{ prompts: number }>();
    return row !== null;
}

async function unbump(env: Env, key: string, when: string, prompts: number, steps: number) {
    await env.DB.prepare("UPDATE usage SET prompts = MAX(0, prompts - ?3), steps = MAX(0, steps - ?4) WHERE subject = ?1 AND period = ?2")
        .bind(key, when, prompts, steps)
        .run();
}

// Counts one model call. A fresh prompt also counts toward the prompt limit;
// the steps after it only toward a looser cap on model calls. Returns why it
// was turned down, without counting anything, or null when it may go ahead.
// A new prompt uses `cost` prompts (a costlier model uses more); the steps
// that follow it in the same turn use none.
//
// For visitors every model call also counts toward the two daily ceilings,
// as a step, with the same STEPS_PER_PROMPT room per prompt as the monthly
// allowance. Otherwise a script making up a new browser id for each turn and
// sending only tool results would never be stopped.
export async function spend(env: Env, subject: Subject, fresh: boolean, cost = 1): Promise<Blocked | null> {
    const plan = PLANS[subject.plan];
    const add = fresh ? cost : 0;
    const month = period();
    if (!(await bump(env, subject.key, month, add, 1, plan.prompts, plan.prompts * STEPS_PER_PROMPT))) return "quota";
    if (!subject.network) return null;

    const today = day();
    const network = GUEST_LIMITS.perNetworkPerDay;
    if (!(await bump(env, NETWORK_KEY(subject.network), today, add, 1, network, network * STEPS_PER_PROMPT))) {
        await unbump(env, subject.key, month, add, 1);
        return "network_limit";
    }
    const all = guestDailyCap(env);
    if (!(await bump(env, ALL_GUESTS_KEY, today, add, 1, all, all * STEPS_PER_PROMPT))) {
        await unbump(env, subject.key, month, add, 1);
        await unbump(env, NETWORK_KEY(subject.network), today, add, 1);
        return "guests_busy";
    }
    return null;
}

// Gives back a call that failed on our side, so outages don't eat allowances.
export async function refund(env: Env, subject: Subject, fresh: boolean, cost = 1) {
    const add = fresh ? cost : 0;
    await unbump(env, subject.key, period(), add, 1);
    if (!subject.network) return;
    const today = day();
    await unbump(env, NETWORK_KEY(subject.network), today, add, 1);
    await unbump(env, ALL_GUESTS_KEY, today, add, 1);
}

// Drops the visitors' daily counters from before today. Run by the daily cron.
export async function pruneDailyUsage(env: Env, at = Date.now()) {
    await env.DB.prepare("DELETE FROM usage WHERE length(period) = 10 AND period < ?1").bind(day(at)).run();
}

export async function usageFor(env: Env, subject: Subject): Promise<Usage> {
    const row = await env.DB.prepare("SELECT prompts FROM usage WHERE subject = ?1 AND period = ?2").bind(subject.key, period()).first<{ prompts: number }>();
    const billing = subject.user
        ? await env.DB.prepare("SELECT plan_status, plan_renews_at FROM users WHERE id = ?1")
              .bind(subject.user.id)
              .first<{ plan_status: string | null; plan_renews_at: number | null }>()
        : null;
    return {
        plan: subject.plan,
        prompts: { used: row?.prompts ?? 0, limit: PLANS[subject.plan].prompts },
        resetsAt: nextReset(),
        status: billing?.plan_status ?? null,
        renewsAt: billing?.plan_renews_at ?? null,
    };
}

const resetDate = () => new Date(nextReset()).toLocaleDateString("en-US", { month: "long", day: "numeric", timeZone: "UTC" });

// What to tell someone who has used up their prompts.
export function quotaMessage(plan: PlanId) {
    const { prompts } = PLANS[plan];
    if (plan === "guest") return `You've used the ${prompts} assistant prompts for visitors this month. Sign in to get ${PLANS.free.prompts} a month, free.`;
    if (plan === "free") return `You've used your ${prompts} free assistant prompts this month. Upgrade to Pro for ${PLANS.pro.prompts} a month, or wait until ${resetDate()}.`;
    return `You've used all ${prompts} assistant prompts this month. They start over on ${resetDate()}.`;
}

// GET /api/usage.
export async function handleUsage(request: Request, env: Env): Promise<Response | null> {
    if (new URL(request.url).pathname !== "/api/usage") return null;
    if (request.method !== "GET") return fail(405, "Method not allowed.");
    return json(await usageFor(env, await subjectFor(env, request)));
}
