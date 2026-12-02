import { useCallback, useEffect, useRef } from "react";
import { ModelPicker } from "./assistant/ModelPicker";
import { useModelChoice } from "../assistant/modelChoice";
import { DockToggle } from "./Dock";
import { useDockPanel } from "../ui/useDockLayout";
import styled from "styled-components";
import { AnimatePresence } from "motion/react";
import { touchOnly } from "../ui/touch";
import { slide } from "../ui/motion";
import { useAccount } from "../account/store";
import { NotePencil, Sparkle, X } from "@phosphor-icons/react";
import { selectSelected, useScene } from "../scene/store";
import { useAssistant } from "../assistant/store";
import type { AgentInfo } from "@shapeshift/shared/assistant/protocol";
import { useUI } from "../ui/store";
import { COMPACT, useCompact } from "../ui/compact";
import { IconButton, Panel } from "./ui";
import { Composer, type ComposerHandle } from "./assistant/Composer";
import { TurnView } from "./assistant/TurnView";

const Root = styled(Panel)<{ $empty?: boolean }>`
    top: calc(var(--topbar) + var(--gap));
    bottom: var(--gap);
    right: var(--gap);
    width: 360px;
    z-index: 50;
    box-shadow: 0 12px 40px rgba(0, 0, 0, 0.35);

    @media ${COMPACT} {
        top: auto;
        left: 0;
        right: 0;
        bottom: 0;
        width: auto;
        border-radius: 16px 16px 0 0;
        border-bottom: 0;
        padding-bottom: env(safe-area-inset-bottom, 0px);
        box-shadow: 0 -12px 40px rgba(0, 0, 0, 0.4);
        z-index: 60;
        // Before the first message there's little to show, so the sheet
        // only takes the room it needs and leaves the scene in view.
        height: ${(p) => (p.$empty ? "auto" : "72vh")};
        max-height: 72vh;
    }
`;

const Header = styled.div`
    display: flex;
    align-items: center;
    gap: 10px;
    height: 52px;
    padding: 0 8px 0 12px;
    border-bottom: 1px solid var(--border);
    flex-shrink: 0;
`;

const Mark = styled.div`
    width: 28px;
    height: 28px;
    border-radius: 8px;
    display: grid;
    place-items: center;
    color: var(--accent);
    background: color-mix(in srgb, var(--accent) 16%, transparent);
`;

const Titles = styled.div`
    flex: 1;
    min-width: 0;
    display: flex;
    flex-direction: column;
    line-height: 1.25;
`;

const Title = styled.div`
    font-weight: 600;
`;

const Subtitle = styled.div`
    color: var(--text-faint);
    font-size: 11px;
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
`;

const Scroll = styled.div`
    flex: 1;
    overflow-y: auto;
    padding: 16px 12px 12px 14px;
    display: flex;
    flex-direction: column;
    gap: 18px;
    scrollbar-width: thin;
`;

const Empty = styled.div`
    margin: auto 0;
    display: flex;
    flex-direction: column;
    gap: 14px;
`;

const EmptyTitle = styled.div`
    font-size: 15px;
    font-weight: 600;
    margin-bottom: 4px;
`;

const EmptyText = styled.div`
    color: var(--text-muted);
    line-height: 1.5;
`;

const Suggestions = styled.div`
    display: flex;
    flex-direction: column;
    gap: 6px;
`;

const Suggestion = styled.button`
    text-align: left;
    padding: 9px 11px;
    border-radius: 10px;
    border: 1px solid var(--border);
    background: var(--surface-raised);
    color: var(--text);
    line-height: 1.35;
    transition: border-color 0.12s ease, background 0.12s ease;

    &:hover:not(:disabled) {
        border-color: var(--border-strong);
        background: var(--surface-hover);
    }
`;

// The model, the allowance and the keys, with a dot between whichever are
// there.
const Hint = styled.div`
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    gap: 0 5px;
    padding: 0 14px 10px;
    margin-top: -4px;
    color: var(--text-faint);
    font-size: 11px;
    flex-shrink: 0;

    > * + *::before {
        content: "· ";
    }
`;

// How many assistant prompts are left this month, so running out is never a surprise.
function PromptsLeft() {
    const usage = useAccount((s) => s.usage);
    const choice = useModelChoice();
    if (!usage) return null;
    const left = Math.max(0, usage.prompts.limit - usage.prompts.used);
    const low = left <= Math.max(3, usage.prompts.limit * 0.2);
    const cost = choice?.current.cost ?? 1;
    return (
        <span style={{ color: low ? "var(--warning)" : undefined }}>
            {left === 1 ? "1 prompt" : `${left} prompts`} left this month{cost > 1 ? `, ${cost} a message` : ""}
        </span>
    );
}

const MODEL_NAMES: Record<string, string> = {
    "claude-opus-5-5": "Claude Opus 5.5",
    "claude-sonnet-5-5": "Claude Sonnet 5.5",
    "claude-fable-5-1": "Claude Fable 5.1",
    "claude-haiku-4-5": "Claude Haiku 4.5",
    "@cf/zai-org/glm-4.7-flash": "GLM 4.7 Flash",
    "@cf/openai/gpt-oss-120b": "GPT-OSS 120B",
};

const modelName = (info: AgentInfo) => MODEL_NAMES[info.model] ?? info.model;

function useSuggestions(): string[] {
    const count = useScene((s) => s.doc.objects.length);
    const selected = useScene(selectSelected);
    if (selected) {
        return [`Make ${selected.name} brushed gold`, `Make ${selected.name} twice as tall`, `Put a small red sphere on top of ${selected.name}`];
    }
    if (count === 0) {
        // The get-started card already offers the snowman, so these are different ideas.
        return ["Make a wooden table with four chairs", "Create a small rocket on a launch pad", "Build a little red race car"];
    }
    return ["Line up five spheres in rainbow colors", "Add a ground plane under everything", "Describe what's in the scene"];
}

// Keep the view pinned to the newest message unless the user scrolled up.
// Keeps the conversation scrolled to its end unless the reader has scrolled
// up. The panel can open long after the page loads (a phone sheet), so the
// element is watched from the moment it appears, not from the first render.
function useStickToBottom(dep: unknown) {
    const el = useRef<HTMLDivElement | null>(null);
    const stuck = useRef(true);
    const cleanup = useRef<() => void>(() => {});
    const toEnd = () => {
        if (el.current && stuck.current) el.current.scrollTop = el.current.scrollHeight;
    };
    const ref = useCallback((node: HTMLDivElement | null) => {
        cleanup.current();
        el.current = node;
        if (!node) return;
        stuck.current = true;
        node.scrollTop = node.scrollHeight;
        const onScroll = () => {
            stuck.current = node.scrollHeight - node.scrollTop - node.clientHeight < 40;
        };
        node.addEventListener("scroll", onScroll, { passive: true });
        // Stays at the end while things change size under it: the sheet
        // sliding open, pictures arriving, a reply growing.
        const ro = new ResizeObserver(toEnd);
        ro.observe(node);
        for (const child of node.children) ro.observe(child);
        cleanup.current = () => {
            node.removeEventListener("scroll", onScroll);
            ro.disconnect();
        };
    }, []);
    useEffect(toEnd, [dep]);
    return {
        ref,
        stick: () => {
            stuck.current = true;
        },
    };
}

function isTyping(target: EventTarget | null) {
    const el = target as HTMLElement | null;
    return !!el && (el.tagName === "INPUT" || el.tagName === "TEXTAREA" || el.tagName === "SELECT" || el.isContentEditable);
}

export function ChatPanel() {
    const show = useUI((s) => s.showChat);
    const compact = useCompact();
    const place = useDockPanel<HTMLDivElement>("assistant");
    const setShow = useUI((s) => s.setShowChat);
    const turns = useAssistant((s) => s.turns);
    const running = useAssistant((s) => s.running);
    const info = useAssistant((s) => s.info);
    const choice = useModelChoice();
    const send = useAssistant((s) => s.send);
    const reset = useAssistant((s) => s.reset);
    const loadInfo = useAssistant((s) => s.loadInfo);
    const suggestions = useSuggestions();
    const composer = useRef<ComposerHandle>(null);
    const { ref: scrollRef, stick } = useStickToBottom(turns);

    useEffect(() => loadInfo(), [loadInfo]);

    // "/" opens the assistant and focuses the message field.
    useEffect(() => {
        function onKeyDown(e: KeyboardEvent) {
            if (e.key !== "/" || e.metaKey || e.ctrlKey || e.altKey || isTyping(e.target) || useUI.getState().showOnboarding) return;
            e.preventDefault();
            useUI.getState().setShowChat(true);
            requestAnimationFrame(() => composer.current?.focus());
        }
        window.addEventListener("keydown", onKeyDown);
        return () => window.removeEventListener("keydown", onKeyDown);
    }, []);

    return (
        <AnimatePresence>
            {show && (
                <Root key="panel" ref={place.ref} style={place.style} {...place.panel} {...slide(compact ? "bottom" : "right")} aria-label="Assistant" $empty={turns.length === 0}>
                                        <Header {...place.handle}>
                        <Mark>
                            <Sparkle size={16} weight="fill" />
                        </Mark>
                        <Titles>
                            <Title>Assistant</Title>
                            <Subtitle title={info ? `Model: ${choice?.current.label ?? modelName(info)}` : undefined}>Builds and changes things for you</Subtitle>
                        </Titles>
                        <IconButton title="New chat" onClick={reset} disabled={turns.length === 0}>
                            <NotePencil size={16} />
                        </IconButton>
                        <DockToggle id="assistant" />
                        <IconButton title="Close" onClick={() => setShow(false)}>
                            <X size={16} />
                        </IconButton>
                    </Header>
                    <Scroll ref={scrollRef} aria-live="polite">
                        {turns.length === 0 ? (
                            <Empty>
                                <div>
                                    <EmptyTitle>What should we make?</EmptyTitle>
                                    <EmptyText>Describe a change or a whole object. Each reply is a single undo step.</EmptyText>
                                </div>
                                <Suggestions>
                                    {suggestions.map((s) => (
                                        <Suggestion key={s} onClick={() => send(s)} disabled={running}>
                                            {s}
                                        </Suggestion>
                                    ))}
                                </Suggestions>
                            </Empty>
                        ) : (
                            turns.map((t, i) => <TurnView key={t.id} turn={t} last={i === turns.length - 1} />)
                        )}
                    </Scroll>
                    <div onSubmitCapture={stick} style={{ display: "contents" }}>
                        <Composer ref={composer} />
                    </div>
                    <Hint>
                        <ModelPicker />
                        <PromptsLeft />
                        {!touchOnly() && <span>Enter to send · Shift+Enter for a new line · / to focus</span>}
                    </Hint>
                </Root>
            )}
        </AnimatePresence>
    );
}

export default ChatPanel;
