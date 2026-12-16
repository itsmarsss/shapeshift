import { afterEach, describe, expect, it, vi } from "vitest";
import { DEVICE_HEADER, GUEST_LIMIT_MESSAGES } from "@shapeshift/shared/billing/plans";
import { isQuota, makeHttpTransport } from "./transport";

const sse = (...chunks: object[]) => chunks.map((c) => `data: ${JSON.stringify(c)}\n\n`).join("") + "data: [DONE]\n\n";
const delta = (d: object, finish_reason: string | null = null) => ({ choices: [{ delta: d, finish_reason }] });

afterEach(() => vi.unstubAllGlobals());

describe("transport", () => {
    it("reads a Workers AI stream the Worker passed through", async () => {
        const body = sse(delta({ reasoning_content: "Thinking." }), delta({ content: "On it." }), delta({ tool_calls: [{ index: 0, id: "t1", function: { name: "add", arguments: '{"primitive":"box"}' } }] }, "tool_calls"));
        vi.stubGlobal("fetch", vi.fn(async () => new Response(body, { headers: { "x-agent-stream": "workers-ai", "x-agent-model": "@cf/zai-org/glm-4.7-flash" } })));
        const seen: string[] = [];
        const step = await makeHttpTransport("/api/agent")(
            { messages: [{ role: "user", content: "a box" }] },
            { onText: (t) => seen.push(`text:${t}`), onThinking: (t) => seen.push(`thinking:${t}`), onToolStart: (n) => seen.push(`tool:${n}`) },
            new AbortController().signal,
        );
        expect(seen).toEqual(["thinking:Thinking.", "text:On it.", "tool:add"]);
        expect(step).toEqual({ model: "@cf/zai-org/glm-4.7-flash", stop: "tool_use", message: { role: "assistant", content: "On it.", tool_calls: [{ id: "t1", name: "add", arguments: '{"primitive":"box"}' }] } });
    });

    it("says 'the assistant' in the server's errors, not 'the model'", async () => {
        vi.stubGlobal("fetch", vi.fn(async () => Response.json({ code: "bad_request", error: "The model can't read that." }, { status: 400 })));
        await expect(makeHttpTransport("/api/agent")({ messages: [{ role: "user", content: "hi" }] }, {}, new AbortController().signal)).rejects.toMatchObject({ message: "The assistant can't read that." });
    });

    it("calls an empty stream a cut-off reply", async () => {
        vi.stubGlobal("fetch", vi.fn(async () => new Response("data: [DONE]\n\n", { headers: { "x-agent-stream": "workers-ai" } })));
        await expect(makeHttpTransport("/api/agent")({ messages: [{ role: "user", content: "hi" }] }, {}, new AbortController().signal)).rejects.toMatchObject({ code: "upstream" });
    });

    it("sends this browser's id with each step", async () => {
        const fetch = vi.fn<typeof globalThis.fetch>(async () => new Response(sse(delta({ content: "Hi." }, "stop")), { headers: { "x-agent-stream": "workers-ai" } }));
        vi.stubGlobal("fetch", fetch);
        await makeHttpTransport("/api/agent")({ messages: [{ role: "user", content: "hi" }] }, {}, new AbortController().signal);
        const sent = fetch.mock.calls[0][1]!.headers as Record<string, string>;
        expect(sent[DEVICE_HEADER]).toMatch(/^[A-Za-z0-9_-]{16,64}$/);
    });

    it("tells a visitor on a busy network to sign in, without retrying", async () => {
        const fetch = vi.fn(async () => Response.json({ code: "network_limit" }, { status: 429 }));
        vi.stubGlobal("fetch", fetch);
        const err = await makeHttpTransport("/api/agent")({ messages: [{ role: "user", content: "hi" }] }, {}, new AbortController().signal).catch((e: unknown) => e);
        expect(err).toMatchObject({ code: "network_limit", message: GUEST_LIMIT_MESSAGES.network_limit, retryable: false });
        expect(fetch).toHaveBeenCalledTimes(1);
        expect(["quota", "network_limit", "guests_busy"].every((c) => isQuota(c as never))).toBe(true);
        expect(isQuota("rate_limited")).toBe(false);
    });
});
