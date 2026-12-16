import { describe, expect, it, vi } from "vitest";
import { DEVICE_HEADER, GUEST_LIMITS, GUEST_LIMIT_MESSAGES, PLANS, STEPS_PER_PROMPT } from "@shapeshift/shared/billing/plans";
import { agentStep } from "./agent";
import { sha256 } from "./auth";
import { day, guestDailyCap, handleUsage, pruneDailyUsage, refund, spend, subjectFor } from "./usage";
import { testDatabase } from "./test/d1";
import { assistantMetrics } from "./adminData";

// A Workers AI stream that answers straight away.
const answer = () => new Response("data: {\"choices\":[{\"delta\":{\"content\":\"Done.\"},\"finish_reason\":\"stop\"}]}\n\ndata: [DONE]\n\n").body!;

function env(cap?: number) {
    return {
        AI: { run: vi.fn(async () => answer()) },
        DB: testDatabase(),
        CHAT_LIMITER: { limit: vi.fn(async () => ({ success: true })) },
        ...(cap === undefined ? {} : { GUEST_DAILY_PROMPTS: String(cap) }),
    } as unknown as Env;
}

type Who = { ip?: string; device?: string | null; cookie?: string };
const headers = ({ ip = "203.0.113.7", device, cookie }: Who) => ({
    "cf-connecting-ip": ip,
    ...(device ? { [DEVICE_HEADER]: device } : {}),
    ...(cookie ? { cookie } : {}),
});

// A new prompt from someone; resolves to the response's status and code.
async function ask(e: Env, who: Who = {}) {
    const res = await agentStep(
        new Request("https://x/api/agent", { method: "POST", headers: headers(who), body: JSON.stringify({ messages: [{ role: "user", content: "a box" }] }) }),
        e,
    );
    if (res.ok) {
        await res.text();
        return { status: res.status, code: "ok", error: "" };
    }
    const body = (await res.json()) as { code: string; error: string };
    return { status: res.status, ...body };
}

const used = async (e: Env, who: Who = {}) => {
    const usage = (await (await handleUsage(new Request("https://x/api/usage", { headers: headers(who) }), e))!.json()) as { prompts: { used: number } };
    return usage.prompts.used;
};

const device = (n: number) => `device-${String(n).padStart(12, "0")}`;

async function signedInCookie(e: Env) {
    await e.DB.prepare("INSERT INTO users (id, email, created_at) VALUES ('u1', 'ann@example.com', 0)").run();
    await e.DB.prepare("INSERT INTO sessions (token_hash, user_id, created_at, expires_at) VALUES (?1, 'u1', 0, ?2)")
        .bind(await sha256("tok"), Date.now() + 60_000)
        .run();
    return "ss_session=tok";
}

describe("visitor allowances", () => {
    it("gives each browser on a network its own monthly prompts", async () => {
        const e = env(1000);
        for (let i = 0; i < PLANS.guest.prompts; i++) expect((await ask(e, { device: device(1) })).code).toBe("ok");
        expect(await ask(e, { device: device(1) })).toMatchObject({ status: 402, code: "quota", error: expect.stringContaining("Sign in") });
        // Another browser on the same network still has its own.
        expect((await ask(e, { device: device(2) })).code).toBe("ok");
        expect(await used(e, { device: device(1) })).toBe(PLANS.guest.prompts);
        expect(await used(e, { device: device(2) })).toBe(1);
    });

    it("falls back to the network address alone without a usable browser id", async () => {
        const e = env(1000);
        for (const id of [null, "short", "has spaces in it here!", "x".repeat(65)]) {
            const subject = await subjectFor(e, new Request("https://x/", { headers: headers({ device: id }) }));
            expect(subject.key).toMatch(/^ip:/);
        }
        for (let i = 0; i < PLANS.guest.prompts; i++) expect((await ask(e, { device: i % 2 ? "bad" : null })).code).toBe("ok");
        expect((await ask(e)).code).toBe("quota");
        expect((await ask(e, { device: "bad id" })).code).toBe("quota");
        // A browser with a good id isn't held back by the shared fallback count.
        expect((await ask(e, { device: device(1) })).code).toBe("ok");
    });

    it("keys a browser together with its network", async () => {
        const e = env(1000);
        const at = (ip: string) => subjectFor(e, new Request("https://x/", { headers: headers({ ip, device: device(1) }) }));
        const [a, b] = await Promise.all([at("198.51.100.1"), at("198.51.100.2")]);
        expect(a.key).toMatch(/^device:[0-9a-f]{64}$/);
        expect(a.key).not.toBe(b.key);
        // Neither the id nor the address is stored as is.
        expect(a.key).not.toContain(device(1));
        expect(a.network).not.toContain("198.51.100.1");
    });

    it("stops a busy network at its daily ceiling with its own message", async () => {
        const e = env(1000);
        const perDevice = PLANS.guest.prompts;
        const ceiling = GUEST_LIMITS.perNetworkPerDay;
        let n = 0;
        for (let i = 0; i < ceiling; i++) expect((await ask(e, { device: device(Math.floor(n++ / perDevice)) })).code).toBe("ok");
        const next = device(Math.floor(n / perDevice) + 1);
        expect(await ask(e, { device: next })).toEqual({ status: 429, code: "network_limit", error: GUEST_LIMIT_MESSAGES.network_limit });
        // Turning someone down doesn't use their own prompts.
        expect(await used(e, { device: next })).toBe(0);
        // Another network is fine.
        expect((await ask(e, { ip: "198.51.100.9", device: next })).code).toBe("ok");
    });

    it("stops all visitors together at the daily cap, but not signed-in people", async () => {
        const e = env(3);
        for (let i = 0; i < 3; i++) expect((await ask(e, { ip: `198.51.100.${i}`, device: device(i) })).code).toBe("ok");
        expect(await ask(e, { ip: "198.51.100.50", device: device(50) })).toEqual({ status: 429, code: "guests_busy", error: GUEST_LIMIT_MESSAGES.guests_busy });
        expect(await used(e, { ip: "198.51.100.50", device: device(50) })).toBe(0);
        // Nor did the network's daily count go up.
        const row = await e.DB.prepare("SELECT prompts FROM usage WHERE subject = ?1 AND period = ?2")
            .bind(`network:${await sha256("shapeshift:198.51.100.50")}`, day())
            .first<{ prompts: number }>();
        expect(row?.prompts ?? 0).toBe(0);

        const cookie = await signedInCookie(e);
        expect((await ask(e, { ip: "198.51.100.50", cookie })).code).toBe("ok");
        expect(await used(e, { cookie })).toBe(1);
    });

    it("lets a turn already under way finish its steps past the daily ceilings", async () => {
        const e = env(1);
        const subject = await subjectFor(e, new Request("https://x/", { headers: headers({ device: device(1) }) }));
        expect(await spend(e, subject, true)).toBeNull();
        expect(await spend(e, subject, true)).toBe("guests_busy");
        expect(await spend(e, subject, false)).toBeNull();
    });

    it("counts tool steps toward the daily ceilings, so new browser ids can't get around them", async () => {
        const e = env(1);
        // A fresh id for every step, sending only tool results.
        const step = async (i: number, ip = "203.0.113.7") => spend(e, await subjectFor(e, new Request("https://x/", { headers: headers({ ip, device: device(i) }) })), false);
        for (let i = 0; i < STEPS_PER_PROMPT; i++) expect(await step(i)).toBeNull();
        expect(await step(99)).toBe("guests_busy");
        // Turning it down didn't count it for that browser.
        const row = await e.DB.prepare("SELECT steps FROM usage WHERE subject = ?1")
            .bind((await subjectFor(e, new Request("https://x/", { headers: headers({ device: device(99) }) }))).key)
            .first<{ steps: number }>();
        expect(row?.steps ?? 0).toBe(0);
    });

    it("stops a network sending only tool steps at its daily ceiling", async () => {
        const e = env(1000);
        const limit = GUEST_LIMITS.perNetworkPerDay * STEPS_PER_PROMPT;
        await e.DB.prepare("INSERT INTO usage (subject, period, prompts, steps) VALUES (?1, ?2, 0, ?3)")
            .bind(`network:${await sha256("shapeshift:203.0.113.7")}`, day(), limit)
            .run();
        const subject = await subjectFor(e, new Request("https://x/", { headers: headers({ device: device(1) }) }));
        expect(await spend(e, subject, false)).toBe("network_limit");
    });

    it("gives back the daily counts when a prompt fails on our side", async () => {
        const e = env(1);
        const subject = await subjectFor(e, new Request("https://x/", { headers: headers({ device: device(1) }) }));
        expect(await spend(e, subject, true)).toBeNull();
        await refund(e, subject, true);
        expect(await spend(e, subject, true)).toBeNull();
    });

    it("leaves signed-in people on their monthly allowance only", async () => {
        const e = env(0);
        const cookie = await signedInCookie(e);
        const subject = await subjectFor(e, new Request("https://x/", { headers: headers({ cookie }) }));
        expect(subject).toMatchObject({ key: "user:u1", plan: "free" });
        expect(subject.network).toBeUndefined();
        expect((await ask(e, { cookie })).code).toBe("ok");
    });

    it("reads the all-visitors cap from config", () => {
        expect(guestDailyCap({} as Env)).toBe(GUEST_LIMITS.allPerDay);
        expect(guestDailyCap({ GUEST_DAILY_PROMPTS: "25" } as Env)).toBe(25);
        expect(guestDailyCap({ GUEST_DAILY_PROMPTS: "0" } as Env)).toBe(0);
        for (const bad of ["", " ", "lots", "-1", "2.5"]) expect(guestDailyCap({ GUEST_DAILY_PROMPTS: bad } as Env)).toBe(GUEST_LIMITS.allPerDay);
    });

    it("drops daily counts from before today and keeps the monthly ones", async () => {
        const e = env();
        const insert = (subject: string, period: string) => e.DB.prepare("INSERT INTO usage (subject, period, prompts) VALUES (?1, ?2, 1)").bind(subject, period).run();
        await insert("guests", "2026-12-14");
        await insert("guests", "2026-12-15");
        await insert("network:abc", "2026-12-15");
        await insert("guests", "2026-12-16");
        await insert("user:u1", "2026-11");
        await pruneDailyUsage(e, Date.UTC(2026, 11, 16, 14));
        const rows = await e.DB.prepare("SELECT subject, period FROM usage ORDER BY period").all<{ subject: string; period: string }>();
        expect(rows.results.map((r) => `${r.subject} ${r.period}`)).toEqual(["user:u1 2026-11", "guests 2026-12-16"]);
    });

    it("keeps the daily counts out of the admin's monthly numbers", async () => {
        const e = env(1000);
        for (let i = 0; i < 3; i++) await ask(e, { device: device(i) });
        const metrics = await assistantMetrics(e);
        expect(metrics.visitors).toEqual({ people: 3, prompts: 3 });
        expect(metrics.months.map((m) => m.period)).toEqual([new Date().toISOString().slice(0, 7)]);
        expect(metrics.months[0]).toMatchObject({ visitors: 3 });
    });
});
