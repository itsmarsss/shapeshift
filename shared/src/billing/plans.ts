// What each plan includes. The editor, hands, voice and exports run on the
// person's own device and are free for everyone; the limits cover what costs
// money to run: the assistant's model calls and cloud storage.

export type PlanId = "guest" | "free" | "pro";

export type Plan = {
    name: string;
    // Assistant prompts per calendar month (UTC).
    prompts: number;
    // Scenes kept in the cloud.
    cloudScenes: number;
};

export const PLANS: Record<PlanId, Plan> = {
    // Not signed in, counted per browser on a network (see GUEST_LIMITS).
    guest: { name: "Guest", prompts: 10, cloudScenes: 0 },
    free: { name: "Free", prompts: 50, cloudScenes: 10 },
    pro: { name: "Pro", prompts: 300, cloudScenes: 200 },
};

// Shown on the pricing page. The charged amounts come from the Stripe prices
// the server is configured with, so keep these in step with those.
export const PRO_PRICES = {
    month: { amount: 12, label: "$12 / month" },
    year: { amount: 99, label: "$99 / year", note: "Save 30%" },
} as const;
export type BillingInterval = keyof typeof PRO_PRICES;

// Visitors are counted per browser: a random id the browser keeps, sent in
// this header and paired with the network address. That way a classroom on
// one school network doesn't share a single allowance. Without a usable id,
// the network address alone gets the guest allowance, as before.
export const DEVICE_HEADER = "x-shapeshift-device";
export const isDeviceId = (id: string | null | undefined): id is string => typeof id === "string" && /^[A-Za-z0-9_-]{16,64}$/.test(id);

export const GUEST_LIMITS = {
    // Prompts a day from one network address, across all its browsers.
    perNetworkPerDay: 60,
    // Prompts a day from all visitors together. The live site runs on the
    // free Workers AI plan, 10,000 neurons a day shared with signed-in people,
    // and a build takes about 700 to 1,300. Four builds is at most about half
    // of that, leaving the rest for accounts. Raise it (or set the
    // GUEST_DAILY_PROMPTS variable on the Worker) on a paid plan.
    allPerDay: 4,
} as const;

// What visitors are told when a shared limit stops them.
export const GUEST_LIMIT_MESSAGES = {
    network_limit: "Lots of people on this network are using ShapeShift. Sign in free for your own prompts.",
    guests_busy: "The assistant has helped a lot of visitors today. Sign in free for your own prompts.",
} as const;

// Model calls allowed per prompt on average. A prompt is one message from the
// person; the steps after it, as the assistant uses tools, share its budget.
export const STEPS_PER_PROMPT = 15;

export type Usage = {
    plan: PlanId;
    prompts: { used: number; limit: number };
    // When the monthly count starts over, in milliseconds since the epoch.
    resetsAt: number;
    // Set for paid plans.
    status?: string | null;
    renewsAt?: number | null;
};
