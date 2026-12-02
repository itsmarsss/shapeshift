import { useState } from "react";
import styled from "styled-components";
import { AnimatePresence } from "motion/react";
import * as m from "motion/react-m";
import { rise } from "../ui/motion";
import { Cube, Hand, Play, Shapes, Sparkle, X } from "@phosphor-icons/react";
import { useScene } from "../scene/store";
import { useHands, warmUpHands } from "../hands/tracker";
import { NEW_HERE, markOnboarded, useUI } from "../ui/store";
import { COMPACT } from "../ui/compact";
import { IconButton } from "./ui";
import { askAssistant } from "../assistant/ask";
import { touchOnly } from "../ui/touch";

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

const Options = styled.div`
    display: grid;
    grid-template-columns: repeat(3, 1fr);
    gap: 8px;

    button {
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

    &:hover {
        color: var(--text);
        background: var(--surface-hover);
    }
`;

const PROMPT = "Build a snowman with a hat and a carrot nose";

// Shown on an empty scene so the first minute starts with a win instead of a
// blank canvas. It goes away once there's anything in the scene. On a first
// visit it also offers the welcome tour, which otherwise lives in Settings.
export function StartCard() {
    const empty = useScene((s) => s.doc.objects.length === 0 && s.doc.lights.length === 0);
    const [dismissed, setDismissed] = useState(false);
    const show = empty && !dismissed;

    // Using or hiding the card counts as having been here.
    const did = (what: () => void) => () => {
        markOnboarded();
        what();
    };

    async function ask() {
        setDismissed(true);
        await askAssistant(PROMPT);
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
                        <p>Describe it, start from a template, or build it shape by shape.</p>
                        <Try onClick={did(() => void ask())}>
                            <Sparkle size={20} weight="fill" />
                            <span>
                                Try saying “build a snowman”
                                <small>The assistant builds it for you. {touchOnly() ? "Tap" : "Click"} to try it now.</small>
                            </span>
                        </Try>
                        <Options>
                            <button onClick={did(() => useUI.getState().setShowTemplates(true))}>
                                <Shapes size={20} />
                                Templates
                            </button>
                            <button onClick={did(() => useScene.getState().run({ type: "add", primitive: "box" }))}>
                                <Cube size={20} />
                                Add a box
                            </button>
                            <button onClick={did(() => void useHands.getState().setEnabled(true))} onPointerEnter={() => void warmUpHands()}>
                                <Hand size={20} />
                                Use your hands
                            </button>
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
