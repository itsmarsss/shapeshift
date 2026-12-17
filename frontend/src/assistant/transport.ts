import type { AgentErrorCode, AgentEvent, AgentInfo, AgentRequest, StopReason, WireAssistantMessage } from "@shapeshift/shared/assistant/protocol";
import { aiStepResult } from "@shapeshift/shared/assistant/aiStream";
import { GUEST_LIMIT_MESSAGES } from "@shapeshift/shared/billing/plans";
import { deviceHeaders } from "../account/device";

export type StepResult = { message: WireAssistantMessage; stop: StopReason; model: string };

export type StepHandlers = {
    onText?: (text: string) => void;
    onThinking?: (text: string) => void;
    onToolStart?: (name: string) => void;
};

export type Transport = (request: AgentRequest, handlers: StepHandlers, signal: AbortSignal) => Promise<StepResult>;

export class AgentError extends Error {
    readonly code: AgentErrorCode | "network" | "aborted" | "timeout";
    readonly retryAfter?: number;
    constructor(code: AgentError["code"], message: string, retryAfter?: number) {
        super(message);
        this.name = "AgentError";
        this.code = code;
        this.retryAfter = retryAfter;
    }
    get retryable() {
        return this.code === "network" || this.code === "overloaded" || this.code === "upstream" || this.code === "timeout";
    }
}

// Limits that signing in (or upgrading) gets past, rather than trying again.
export const isQuota = (code: AgentError["code"]) => code === "quota" || code === "network_limit" || code === "guests_busy";

const ENDPOINT = "/api/agent";
// The model can think for a while before its first token, so this only fires
// when the connection goes completely quiet.
const IDLE_TIMEOUT_MS = 150_000;
const RETRY_DELAYS_MS = [1_000, 3_000];

const MESSAGES: Record<AgentError["code"], string> = {
    bad_request: "That request couldn't be sent.",
    rate_limited: "You're sending requests too quickly. Wait a moment and try again.",
    overloaded: "The assistant is busy. Try again in a minute.",
    upstream: "The assistant's reply didn't come through. Try again.",
    not_configured: "The assistant isn't set up on this server.",
    internal: "Something went wrong on the server.",
    quota: "You've used this month's assistant prompts.",
    network_limit: GUEST_LIMIT_MESSAGES.network_limit,
    guests_busy: GUEST_LIMIT_MESSAGES.guests_busy,
    network: "Couldn't reach the server. Check your connection.",
    aborted: "Stopped.",
    timeout: "The assistant took too long to answer.",
};

const CUT_OFF = "The assistant stopped before it finished. Try again.";

// The server's own words, said the way the rest of the app says them.
const plain = (message: string) => message.replace(/\b([Tt])he model\b/g, "$1he assistant");

function sleep(ms: number, signal: AbortSignal) {
    return new Promise<void>((resolve, reject) => {
        const t = setTimeout(resolve, ms);
        signal.addEventListener("abort", () => {
            clearTimeout(t);
            reject(new AgentError("aborted", MESSAGES.aborted));
        }, { once: true });
    });
}

// A Workers AI step: the model's own stream, passed through by the Worker,
// read here (see backend/src/agent.ts).
async function readAiStep(response: Response, handlers: StepHandlers, signal: AbortSignal, idle: () => void): Promise<StepResult> {
    const body = response.body;
    if (!body) throw new AgentError("upstream", MESSAGES.upstream);
    // Any bytes at all keep the connection from counting as gone quiet.
    const watched = body.pipeThrough(
        new TransformStream<Uint8Array, Uint8Array>({
            transform(chunk, out) {
                idle();
                out.enqueue(chunk);
            },
        }),
    );
    let result: StepResult;
    try {
        result = await aiStepResult(watched, { onText: (t) => handlers.onText?.(t), onToolStart: (n) => handlers.onToolStart?.(n), onThinking: (t) => handlers.onThinking?.(t) }, response.headers.get("x-agent-model") ?? "");
    } catch {
        if (signal.aborted) throw new AgentError("aborted", MESSAGES.aborted);
        throw new AgentError("network", MESSAGES.network);
    }
    // Nothing at all came back: the model stopped before saying anything.
    if (!result.message.content && !result.message.tool_calls?.length && result.stop === "end") throw new AgentError("upstream", CUT_OFF);
    return result;
}

async function readStep(response: Response, handlers: StepHandlers, signal: AbortSignal, idle: () => void): Promise<StepResult> {
    if (response.headers.get("x-agent-stream") === "workers-ai") return readAiStep(response, handlers, signal, idle);
    const reader = response.body?.getReader();
    if (!reader) throw new AgentError("upstream", MESSAGES.upstream);
    const decoder = new TextDecoder();
    let buffer = "";
    let result: StepResult | null = null;

    const handle = (line: string) => {
        if (!line.trim()) return;
        let event: AgentEvent;
        try {
            event = JSON.parse(line);
        } catch {
            throw new AgentError("upstream", MESSAGES.upstream);
        }
        switch (event.type) {
            case "text":
                handlers.onText?.(event.text);
                break;
            case "tool_start":
                handlers.onToolStart?.(event.name);
                break;
            case "thinking":
                handlers.onThinking?.(event.text);
                break;
            case "message":
                result = { message: event.message, stop: event.stop, model: event.model };
                break;
            case "error":
                throw new AgentError(event.code, plain(event.error || MESSAGES[event.code]), event.retryAfter);
        }
    };

    try {
        for (;;) {
            const { done, value } = await reader.read();
            idle();
            if (done) break;
            buffer += decoder.decode(value, { stream: true });
            let nl: number;
            while ((nl = buffer.indexOf("\n")) >= 0) {
                handle(buffer.slice(0, nl));
                buffer = buffer.slice(nl + 1);
            }
        }
        handle(buffer + decoder.decode());
    } catch (err) {
        if (signal.aborted) throw new AgentError("aborted", MESSAGES.aborted);
        if (err instanceof AgentError) throw err;
        throw new AgentError("network", MESSAGES.network);
    } finally {
        reader.releaseLock();
    }
    if (!result) throw new AgentError("upstream", CUT_OFF);
    return result;
}

async function errorFromResponse(response: Response): Promise<AgentError> {
    const retryAfter = Number(response.headers.get("retry-after")) || undefined;
    const body = (await response.json().catch(() => null)) as { error?: string; code?: AgentErrorCode } | null;
    const code: AgentErrorCode =
        body?.code ?? (response.status === 429 ? "rate_limited" : response.status >= 500 ? "upstream" : "bad_request");
    return new AgentError(code, plain(body?.error || MESSAGES[code]), retryAfter);
}

// Steps over HTTP to `endpoint`: the assistant's, or the Model lab's.
export const makeHttpTransport = (endpoint: string): Transport => async (request, handlers, outer) => {
    const body = JSON.stringify(request);
    for (let attempt = 0; ; attempt++) {
        const controller = new AbortController();
        const abort = () => controller.abort();
        outer.addEventListener("abort", abort, { once: true });
        let timedOut = false;
        let timer = setTimeout(() => ((timedOut = true), controller.abort()), IDLE_TIMEOUT_MS);
        const idle = () => {
            clearTimeout(timer);
            timer = setTimeout(() => ((timedOut = true), controller.abort()), IDLE_TIMEOUT_MS);
        };
        let streamed = false;
        try {
            const response = await fetch(endpoint, {
                method: "POST",
                // The browser id counts a visitor's prompts apart from others on their network.
                headers: { "Content-Type": "application/json", ...deviceHeaders() },
                body,
                signal: controller.signal,
            });
            if (!response.ok) throw await errorFromResponse(response);
            return await readStep(
                response,
                {
                    onText: (t) => ((streamed = true), handlers.onText?.(t)),
                    onThinking: (t) => ((streamed = true), handlers.onThinking?.(t)),
                    onToolStart: (n) => ((streamed = true), handlers.onToolStart?.(n)),
                },
                controller.signal,
                idle
            );
        } catch (err) {
            if (outer.aborted) throw new AgentError("aborted", MESSAGES.aborted);
            const error =
                err instanceof AgentError
                    ? timedOut && err.code === "aborted"
                        ? new AgentError("timeout", MESSAGES.timeout)
                        : err
                    : timedOut
                      ? new AgentError("timeout", MESSAGES.timeout)
                      : new AgentError("network", MESSAGES.network);
            // Retrying after text has streamed would show it twice.
            if (!error.retryable || streamed || attempt >= RETRY_DELAYS_MS.length) throw error;
            await sleep(error.retryAfter ? error.retryAfter * 1000 : RETRY_DELAYS_MS[attempt], outer);
        } finally {
            clearTimeout(timer);
            outer.removeEventListener("abort", abort);
        }
    }
};

export const httpTransport = makeHttpTransport(ENDPOINT);

export async function fetchAgentInfo(): Promise<AgentInfo | null> {
    try {
        const response = await fetch(ENDPOINT, { method: "GET" });
        return response.ok ? ((await response.json()) as AgentInfo) : null;
    } catch {
        return null;
    }
}
