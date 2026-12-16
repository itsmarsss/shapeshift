import { useState } from "react";
import styled from "styled-components";
import { AnimatePresence } from "motion/react";
import * as m from "motion/react-m";
import { rise } from "../ui/motion";
import { Compass, Cube, Hand, Play, Shapes, Sparkle, X } from "@phosphor-icons/react";
import { useScene } from "../scene/store";
import { useHands, warmUpHands } from "../hands/tracker";
import { NEW_HERE, markOnboarded, useUI } from "../ui/store";
import { COMPACT, useCompact } from "../ui/compact";
import { Button, IconButton } from "./ui";
import { askAssistant } from "../assistant/ask";
import { touchOnly } from "../ui/touch";
import { track } from "../telemetry";
import { frameScene } from "../viewport/frame";
import { STARTER_PROMPT } from "./firstStepsStore";
import { addShape } from "../scene/selection";
import { useSettings } from "../settings/store";
import { useRailPopup } from "../ui/railPopup";

// Places the card; the card itself animates inside it.
const Spot = styled.div`
    position: absolute;
    top: 50%;
    // Centered in the part of the view the side panels leave free.
    left: calc((100% + var(--left-inset, 0px) - var(--right-inset, 0px)) / 2);
    transform: translate(-50%, -50%);
    width: min(400px, calc(100% - 32px - var(--left-inset, 0px) - var(--right-inset, 0px)));
    z-index: 25;

    @media ${COMPACT} {
        top: auto;
        // Above the shape toolbar that runs along the bottom on phones.
        bottom: calc(var(--gap) * 2 + 48px + env(safe-area-inset-bottom, 0px) + var(--bottom-offset, 0px));
        left: 50%;
        transform: translateX(-50%);
        width: calc(100% - 24px);
    }
`;

const Card = styled(m.div)`
    position: relative;
    padding: 18px;
    background: var(--surface);
    border: 1px solid var(--border);
    border-radius: 16px;
    box-shadow: 0 16px 40px rgba(0, 0, 0, 0.18);

    h2 {
        margin: 0 0 4px;
        font-size: 17px;
    }
    p {
        margin: 0 0 14px;
        color: var(--text-muted);
        // No single word left alone on the last line.
        text-wrap: balance;
    }
`;

const Close = styled(IconButton)`
    position: absolute;
    top: 10px;
    right: 10px;
`;

const Try = styled.button`
    display: flex;
    align-items: center;
    gap: 10px;
    width: 100%;
    padding: 12px 14px;
    margin-bottom: 8px;
    border: 1px solid var(--accent);
    border-radius: 12px;
    background: color-mix(in srgb, var(--accent) 10%, transparent);
    color: var(--text);
    text-align: left;

    svg {
        color: var(--accent);
        flex-shrink: 0;
    }
    small {
        display: block;
        color: var(--text-muted);
    }
    &:hover {
        background: color-mix(in srgb, var(--accent) 16%, transparent);
    }
`;

// What's left when the assistant couldn't build the snowman: the same
// snowman, from a template, so the first try still ends with something.
const Failed = styled.div`
    display: flex;
    flex-direction: column;
    gap: 8px;
    padding: 12px 14px;
    margin-bottom: 8px;
    border: 1px solid var(--border);
    border-radius: 12px;

    span {
        color: var(--text-muted);
    }
`;

// Two or three tiles in a row, sharing the width.
const Options = styled.div`
    display: flex;
    gap: 8px;

    button {
        flex: 1 1 0;
        min-width: 0;
        display: flex;
        flex-direction: column;
        align-items: center;
        gap: 6px;
        padding: 10px 6px;
        border: 1px solid var(--border);
        border-radius: 12px;
        background: transparent;
        color: var(--text);
        font-size: 12px;
    }
    button:hover {
        background: var(--surface-hover);
    }
    svg {
        color: var(--text-muted);
    }
    small {
        margin-top: -4px;
        color: var(--text-muted);
        font-size: 11px;
    }
`;

const Tour = styled.button`
    display: flex;
    align-items: center;
    justify-content: center;
    gap: 6px;
    width: 100%;
    margin-top: 10px;
    padding: 6px;
    border: 0;
    border-radius: 8px;
    background: none;
    color: var(--text-muted);
    font-size: 12px;

    // A full-size target for a finger.
    @media (pointer: coarse) {
        min-height: 44px;
        margin-top: 4px;
    }

    &:hover {
        color: var(--text);
        background: var(--surface-hover);
    }
`;

// Builds the snowman from its template, as the Templates dialog would.
async function snowmanTemplate() {
    const { TEMPLATES } = await import("../scene/templates");
    const snowman = TEMPLATES.find((t) => t.id === "snowman");
    if (!snowman) return;
    track("template_used", snowman.id);
    useScene.getState().run([{ type: "clear" }, ...snowman.commands], { select: false });
    frameScene();
}

// Shown on an empty scene so the first minute starts with a win instead of a
// blank canvas. It goes away once there's anything in the scene. On a first
// visit it also offers the welcome tour, which otherwise lives in Settings.
export function StartCard() {
    const empty = useScene((s) => s.doc.objects.length === 0 && s.doc.lights.length === 0);
    const compact = useCompact();
    // On a phone the panels are sheets over the bottom of the screen, where
    // this card sits, so it waits until they close.
    const sheetOpen = useUI((s) => s.showChat || s.showInspector || s.showHistory) && compact;
    // With the assistant panel open beside it, the panel has its own
    // suggestions, so the card leaves the asking to it.
    const chatBeside = useUI((s) => s.showChat) && !compact;
    const [dismissed, setDismissed] = useState(false);
    // Hand control has cards of its own in the middle while it starts, fails
    // or teaches, so this one waits. Once hands run, their tile goes.
    const hands = useHands((s) => s.status);
    const handsTutorialDone = useSettings((s) => s.handsTutorialDone);
    const handsBusy = hands === "starting" || hands === "error" || (hands === "running" && !handsTutorialDone);
    // A card from the toolbar (all shapes, lights) would stack on this one.
    const railPopup = useRailPopup((s) => s.open);
    // "asking" while the assistant builds the snowman, "failed" if it couldn't.
    const [phase, setPhase] = useState<"idle" | "asking" | "failed">("idle");
    const show = empty && !dismissed && phase !== "asking" && !sheetOpen && !handsBusy && !railPopup;
    const touch = touchOnly();

    // Using or hiding the card counts as having been here.
    const did = (what: () => void) => () => {
        markOnboarded();
        what();
    };

    // Out of the way while the assistant works, and back if it fails, so an
    // error never leaves an empty grid with nothing to do.
    async function ask() {
        setPhase("asking");
        await askAssistant(STARTER_PROMPT);
        const { useAssistant } = await import("../assistant/store");
        const finish = () => {
            const last = useAssistant.getState().turns.filter((t) => !t.remote).at(-1);
            setPhase(last?.status === "error" ? "failed" : "idle");
        };
        if (!useAssistant.getState().running) return finish();
        const stop = useAssistant.subscribe((s) => {
            if (s.running) return;
            stop();
            finish();
        });
    }

    return (
        <AnimatePresence>
            {show && (
                <Spot key="start">
                    <Card {...rise} role="region" aria-label="Get started">
                        <Close title="Hide" onClick={did(() => setDismissed(true))}>
                            <X size={16} />
                        </Close>
                        <h2>Let's make something</h2>
                        <p>{chatBeside && phase !== "failed" ? "Start from a template, or build it shape by shape." : "Describe it, start from a template, or build it shape by shape."}</p>
                        {phase === "failed" ? (
                            <Failed>
                                <span>The assistant couldn't build it this time. You can start from the snowman template instead.</span>
                                <Button $variant="primary" onClick={did(() => void snowmanTemplate())}>
                                    Use the snowman template
                                </Button>
                            </Failed>
                        ) : (
                            !chatBeside && (
                                <Try onClick={did(() => void ask())}>
                                    <Sparkle size={20} weight="fill" />
                                    <span>
                                        Build a snowman for me
                                        <small>The assistant makes it in a few seconds.</small>
                                    </span>
                                </Try>
                            )
                        )}
                        <Options>
                            <button onClick={did(() => useUI.getState().setShowTemplates(true))}>
                                <Shapes size={20} />
                                Templates
                            </button>
                            <button onClick={did(() => void addShape("box"))}>
                                <Cube size={20} />
                                Add a box
                            </button>
                            {touch ? (
                                // Webcam hands are hard with a phone in one hand.
                                <button onClick={did(() => location.assign("/explore"))}>
                                    <Compass size={20} />
                                    Explore
                                </button>
                            ) : (
                                hands !== "running" && (
                                    <button onClick={did(() => void useHands.getState().setEnabled(true))} onPointerEnter={() => void warmUpHands()}>
                                        <Hand size={20} />
                                        Use your hands
                                        <small>Uses your camera</small>
                                    </button>
                                )
                            )}
                        </Options>
                        {NEW_HERE && (
                            <Tour type="button" onClick={() => useUI.getState().setShowOnboarding(true)}>
                                <Play size={12} weight="fill" />
                                New here? See how it works
                            </Tour>
                        )}
                    </Card>
                </Spot>
            )}
        </AnimatePresence>
    );
}

export default StartCard;
