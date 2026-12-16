import type { Turn } from "./store";

// When the assistant can't answer (busy, out of prompts, not set up here),
// a reply says so plainly and offers what works without it: templates and
// quick commands. Other errors (a bad request) keep their own message.

export const BUSY = "The assistant is busy right now. Try a template or a quick command.";
const OFFLINE = "Couldn't reach the assistant. Check your connection, or try a template or a quick command.";
const STILL_WORK = "Templates and quick commands still work, and use no prompts.";

export type BusyHelp = { headline: string; more?: string };

/** What to say instead of a raw error, with templates and quick commands under it, or null to show the error as it is. */
export function busyHelp(error: Turn["error"]): BusyHelp | null {
    switch (error?.code) {
        case "overloaded":
        case "upstream":
        case "internal":
        case "timeout":
        case "not_configured":
            return { headline: BUSY };
        case "network":
            return { headline: OFFLINE };
        // Their own words: what ran out, or to slow down, then what still works.
        case "quota":
        case "network_limit":
        case "guests_busy":
        case "rate_limited":
            return { headline: error.message, more: STILL_WORK };
        default:
            // Saved before errors kept their code.
            return error?.quota ? { headline: error.message, more: STILL_WORK } : null;
    }
}

// The templates offered, by id: quick to recognise and different from each other.
export const BUSY_TEMPLATES = ["snowman", "house", "cabin"];
