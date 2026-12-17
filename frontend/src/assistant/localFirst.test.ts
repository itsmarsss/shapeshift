import { beforeEach, describe, expect, it, vi } from "vitest";
import { emptyDoc, useScene } from "../scene/store";
import { lastAsked, resetConversationForTests, setTransportForTests, useAssistant } from "./store";
import { AgentError, type Transport } from "./transport";
import { busyHelp, BUSY } from "./busy";

const s = () => useScene.getState();
const a = () => useAssistant.getState();
const transport = vi.fn<Transport>();

beforeEach(() => {
    s().load(emptyDoc());
    resetConversationForTests();
    transport.mockReset();
    transport.mockResolvedValue({ message: { role: "assistant", content: "Done." }, stop: "end", model: "test" });
    setTransportForTests(transport);
});

const settle = () => new Promise((r) => setTimeout(r, 0));

describe("quick commands in the assistant box", () => {
    it("does a clear command here, as a turn that used no prompt", async () => {
        s().run({ type: "add", primitive: "box", name: "Crate" });
        a().send("Make it red");
        await settle();
        expect(transport).not.toHaveBeenCalled();
        expect(s().doc.objects[0].material.color).toBe("#e5484d");
        const turn = a().turns[0];
        expect(turn).toMatchObject({ prompt: "Make it red", status: "done", local: { done: true } });
        // Its own undo step, so the turn's Undo button undoes just it.
        expect(turn.entry).toBe(s().past[s().past.length - 1]);
        a().undoTurn(turn.id);
        expect(s().doc.objects[0].material.color).not.toBe("#e5484d");
    });

    it("says why when it couldn't, still without a prompt", async () => {
        a().send("undo");
        await settle();
        expect(transport).not.toHaveBeenCalled();
        expect(a().turns[0]).toMatchObject({ local: { done: false }, items: [{ kind: "text", text: "Nothing to undo" }] });
    });

    it("sends anything unclear to the model as before", async () => {
        a().send("make it red");
        await settle();
        // Nothing selected: only the model can tell what "it" is.
        expect(transport).toHaveBeenCalledTimes(1);
        a().send("build a tall red tower");
        await settle();
        expect(transport).toHaveBeenCalledTimes(2);
        expect(a().turns.every((t) => !t.local)).toBe(true);
    });

    it("sends pictures to the model even with a short command", async () => {
        a().send("add a box", [{ data: "QUJD", thumbnail: "data:image/png;base64,QUJD" }]);
        await settle();
        expect(transport).toHaveBeenCalledTimes(1);
    });

    it("keeps what a reply touched, for its fix chips", async () => {
        transport.mockResolvedValueOnce({
            message: { role: "assistant", content: null, tool_calls: [{ id: "c1", name: "add", arguments: JSON.stringify({ primitive: "sphere", name: "Balloon", position: [0, 3, 0] }) }] },
            stop: "tool_use",
            model: "test",
        });
        a().send("add a balloon up high");
        await vi.waitFor(() => expect(a().running).toBe(false));
        const balloon = s().doc.objects.find((o) => o.name === "Balloon")!;
        expect(a().turns[0].touched).toEqual([balloon.id]);
    });
});

describe("when the assistant can't answer", () => {
    it("offers templates and quick commands instead of a raw error", async () => {
        transport.mockRejectedValueOnce(new AgentError("overloaded", "Model overloaded (529)"));
        a().send("build a castle");
        await vi.waitFor(() => expect(a().running).toBe(false));
        const turn = a().turns[0];
        expect(turn.error).toMatchObject({ code: "overloaded", retryable: true });
        expect(busyHelp(turn.error)).toEqual({ headline: BUSY });
    });

    it("keeps a shared network limit's own sign-in message, and says what still works", async () => {
        transport.mockRejectedValueOnce(new AgentError("network_limit", "Lots of people on this network are using ShapeShift. Sign in free for your own prompts."));
        a().send("build a castle");
        await vi.waitFor(() => expect(a().running).toBe(false));
        const turn = a().turns[0];
        expect(turn.error).toMatchObject({ code: "network_limit", quota: true, retryable: false });
        expect(busyHelp(turn.error)?.headline).toMatch(/Sign in free/);
        expect(busyHelp(turn.error)?.more).toMatch(/Templates and quick commands/);
    });

    it("can still retry a failed reply after a quick command", async () => {
        transport.mockRejectedValueOnce(new AgentError("overloaded", "Model overloaded (529)"));
        a().send("build a castle");
        await vi.waitFor(() => expect(a().running).toBe(false));
        a().send("add a ball");
        expect(transport).toHaveBeenCalledTimes(1);
        const failed = a().turns[0];
        expect(lastAsked(a().turns)?.id).toBe(failed.id);
        a().retry();
        await vi.waitFor(() => expect(a().running).toBe(false));
        expect(transport).toHaveBeenCalledTimes(2);
        expect(a().turns[0].status).toBe("done");
    });

    it("keeps the quota's own words and says what still works", () => {
        expect(busyHelp({ message: "You've used this month's assistant prompts.", retryable: false, quota: true, code: "quota" })).toEqual({
            headline: "You've used this month's assistant prompts.",
            more: "Templates and quick commands still work, and use no prompts.",
        });
        expect(busyHelp({ message: "Not set up", retryable: false, code: "not_configured" })).toEqual({ headline: BUSY });
        expect(busyHelp({ message: "That request couldn't be sent.", retryable: false, code: "bad_request" })).toBeNull();
        expect(busyHelp(undefined)).toBeNull();
    });
});
