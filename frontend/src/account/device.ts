import { DEVICE_HEADER, isDeviceId } from "@shapeshift/shared/billing/plans";

// A random id for this browser, kept in localStorage and sent with assistant
// requests, so visitors on a shared network (a classroom, say) each get their
// own prompts. It identifies nothing but this browser. Without storage, a new
// one is made for the page's lifetime.
const KEY = "shapeshift-device";
let memo: string | null = null;

function fresh() {
    if (typeof crypto !== "undefined" && typeof crypto.randomUUID === "function") return crypto.randomUUID();
    const bytes = new Uint8Array(16);
    crypto.getRandomValues(bytes);
    return [...bytes].map((b) => b.toString(16).padStart(2, "0")).join("");
}

export function deviceId(): string {
    if (memo) return memo;
    try {
        const saved = localStorage.getItem(KEY);
        if (isDeviceId(saved)) return (memo = saved);
        const id = fresh();
        localStorage.setItem(KEY, id);
        return (memo = id);
    } catch {
        return (memo = fresh());
    }
}

// The header to send it in.
export const deviceHeaders = (): Record<string, string> => ({ [DEVICE_HEADER]: deviceId() });

// For tests.
export function forgetDeviceId() {
    memo = null;
}
