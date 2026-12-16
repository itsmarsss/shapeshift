import { useEffect, useState, type ComponentType } from "react";
import { COMPACT } from "../ui/compact";
import { Action as SiteAction } from "../site/parts";
import styled, { css, keyframes } from "styled-components";
import { AnimatePresence } from "motion/react";
import * as m from "motion/react-m";
import { Check, HandGrabbing, HandPalm, HandPointing, HandWaving, type IconProps } from "@phosphor-icons/react";
import * as THREE from "three";
import { worldBounds } from "../assistant/assistant";
import { useScene } from "../scene/store";
import { useSettings } from "../settings/store";
import { useUI } from "../ui/store";
import { cameraControls, frameSelection } from "../viewport/frame";
import { pop } from "../ui/motion";
import { Announce } from "./Announce";
import { handToast, useHandActivity, useHandMenu } from "./menu";
import { live, useHands } from "./tracker";

// A short walk through the gestures the first time hand control is on. Each
// step moves on by itself once the hand has done it; Next moves on anyway, in
// case the camera misses it.

type Motion = "wave" | "pinch" | "sway" | "glow";

type Step = {
    title: string;
    text: string;
    Icon: ComponentType<IconProps>;
    motion: Motion;
    // Whether the hands have done it yet.
    done: () => boolean;
    // Gets the scene ready for the step.
    setup?: () => void;
};

const activity = () => useHandActivity.getState().activity;

// Frames the practice shape with room around it, so it sits clear of the
// tutorial card and its handles can be reached.
function framePractice() {
    const c = cameraControls();
    const { doc, selectedIds } = useScene.getState();
    const shape = doc.objects.find((o) => o.id === selectedIds[0]);
    if (!c || !shape) return frameSelection();
    const b = worldBounds(shape);
    const box = new THREE.Box3(new THREE.Vector3(...b.min), new THREE.Vector3(...b.max));
    void c.fitToBox(box, true, { paddingTop: 2, paddingBottom: 2, paddingLeft: 2, paddingRight: 2 });
}

// Puts a shape in view to work with, if there isn't one.
function ensureShape() {
    const scene = useScene.getState();
    scene.setMode("object");
    if (!scene.doc.objects.length) {
        scene.run({ type: "add", primitive: "box" });
        framePractice();
    }
}

// Just the gestures needed to get around; the rest are under Gestures by the
// camera preview.
const STEPS: Step[] = [
    {
        title: "Raise a hand",
        text: "Hold a hand up to the camera. A ring follows it.",
        Icon: HandWaving,
        motion: "wave",
        done: () => live.hands.length > 0,
    },
    {
        title: "Pinch to look around",
        text: "Over empty space, pinch thumb and finger, then move your hand.",
        Icon: HandPointing,
        motion: "sway",
        done: () => activity() === "orbit",
    },
    {
        title: "Grab the shape",
        text: "Point at the shape, pinch to pick it up, let go to drop it.",
        Icon: HandGrabbing,
        motion: "pinch",
        done: () => activity() === "object",
        setup: ensureShape,
    },
    {
        title: "Open your palm",
        text: "Hold an open hand still. A menu of shapes and actions appears.",
        Icon: HandPalm,
        motion: "glow",
        done: () => useHandMenu.getState().open !== null,
    },
];

const wave = keyframes`
    0%, 100% { transform: rotate(-10deg); }
    50% { transform: rotate(14deg); }
`;
const pinch = keyframes`
    0%, 100% { transform: scale(1); }
    45%, 60% { transform: scale(0.82); }
`;
const sway = keyframes`
    0%, 100% { transform: translateX(-8px); }
    50% { transform: translateX(8px); }
`;
// A gentle pulse for the open palm.
const glow = keyframes`
    0%, 100% { transform: scale(1); }
    50% { transform: scale(1.1); }
`;
const MOTIONS = { wave, pinch, sway, glow };

const Card = styled(m.div)`
    position: absolute;
    top: calc(var(--topbar) + var(--gap) * 2);
    left: calc(50% + (var(--left-inset, 0px) - var(--right-inset, 0px)) / 2);
    translate: -50% 0;
    width: min(440px, calc(100% - 24px));
    padding: 16px 16px 14px;
    display: grid;
    grid-template-columns: 64px 1fr;
    gap: 4px 16px;
    background: var(--surface);
    border: 1px solid var(--border-strong);
    border-radius: 18px;
    box-shadow: 0 20px 50px rgba(0, 0, 0, 0.35);
    // Under the hand cursors, above the panels.
    z-index: 80;

    // On phones, at the bottom above the toolbar, so the camera preview at
    // the top stays in sight.
    @media ${COMPACT} {
        top: auto;
        bottom: calc(var(--gap) * 2 + 48px + env(safe-area-inset-bottom, 0px) + var(--bottom-offset, 0px));
        left: 50%;
        width: calc(100% - 16px);
        padding: 10px 12px 10px;
        grid-template-columns: 44px 1fr;
        gap: 2px 10px;
        border-radius: 14px;
        font-size: 13px;
    }
`;

const Art = styled.div<{ $motion: Motion; $done: boolean }>`
    grid-row: span 2;
    width: 64px;
    height: 64px;
    border-radius: 16px;
    @media ${COMPACT} {
        width: 44px;
        height: 44px;
        border-radius: 12px;
        svg {
            width: 24px;
            height: 24px;
        }
    }
    display: grid;
    place-items: center;
    background: ${(p) => (p.$done ? "color-mix(in srgb, var(--success) 18%, transparent)" : "var(--accent-soft)")};
    color: ${(p) => (p.$done ? "var(--success)" : "var(--accent)")};
    transition: background 0.2s ease, color 0.2s ease;

    svg {
        @media (prefers-reduced-motion: no-preference) {
            ${(p) =>
                !p.$done &&
                css`
                    animation: ${MOTIONS[p.$motion]} 1.6s ease-in-out infinite;
                `}
        }
    }
`;

const Head = styled.div`
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 8px;

    b {
        font-size: 15px;
    }
    small {
        color: var(--text-muted);
        font-variant-numeric: tabular-nums;
    }
`;

const Text = styled.p`
    margin: 0;
    color: var(--text-muted);
    line-height: 1.45;
`;

const Foot = styled.div`
    grid-column: 1 / -1;
    display: flex;
    align-items: center;
    gap: 8px;
    margin-top: 12px;
`;

const Dots = styled.div`
    display: flex;
    gap: 5px;
    flex: 1;

    i {
        width: 7px;
        height: 7px;
        border-radius: 50%;
        background: var(--border-strong);
        transition: background 0.2s ease, width 0.2s ease;
    }
    i[data-state="done"] {
        background: var(--success);
    }
    i[data-state="now"] {
        width: 18px;
        border-radius: 4px;
        background: var(--accent);
    }
`;

const Action = styled(SiteAction).attrs({ as: "button", type: "button" })``;

// Long enough to see the tick before the next step.
const CELEBRATE_MS = 900;

// Ends the tour, finished or skipped, and says where the rest of the gestures are.
function finishTour() {
    useSettings.getState().set({ handsTutorialDone: true });
    handToast("See every gesture with Gestures, by the camera");
}

export function HandTutorial() {
    const running = useHands((s) => s.status === "running");
    const done = useSettings((s) => s.handsTutorialDone);
    const onboarding = useUI((s) => s.showOnboarding);
    const [index, setIndex] = useState(0);
    const [ticked, setTicked] = useState(false);
    const show = running && !done && !onboarding;
    const step = STEPS[index];
    const last = index === STEPS.length - 1;

    const next = () => {
        setTicked(false);
        if (last) finishTour();
        else setIndex(index + 1);
    };

    useEffect(() => {
        if (show) step.setup?.();
    }, [show, step]);

    // Escape skips the tour.
    useEffect(() => {
        if (!show) return;
        const onKey = (e: KeyboardEvent) => {
            if (e.key === "Escape" && !e.defaultPrevented) finishTour();
        };
        window.addEventListener("keydown", onKey);
        return () => window.removeEventListener("keydown", onKey);
    }, [show]);

    // Watches for the step being done, then ticks it and moves on.
    useEffect(() => {
        if (!show || ticked) return;
        let raf = 0;
        const watch = () => {
            if (step.done()) setTicked(true);
            else raf = requestAnimationFrame(watch);
        };
        raf = requestAnimationFrame(watch);
        return () => cancelAnimationFrame(raf);
    }, [show, step, ticked]);

    useEffect(() => {
        if (!ticked) return;
        const timer = setTimeout(() => {
            setTicked(false);
            if (index === STEPS.length - 1) finishTour();
            else setIndex(index + 1);
        }, CELEBRATE_MS);
        return () => clearTimeout(timer);
    }, [ticked, index]);

    return (
        <>
            <Announce>{show ? `Step ${index + 1} of ${STEPS.length}: ${step.title}` : ""}</Announce>
            <AnimatePresence>
                {show && (
                    <Card key="tutorial" {...pop} role="region" aria-label="Hand control tutorial">
                        <Art $motion={step.motion} $done={ticked}>
                            {ticked ? <Check size={30} weight="bold" /> : <step.Icon size={34} weight="duotone" />}
                        </Art>
                        <Head>
                            <b>{ticked ? "Done" : step.title}</b>
                            <small>
                                {index + 1} of {STEPS.length}
                            </small>
                        </Head>
                        <Text>{step.text}</Text>
                        <Foot>
                            <Dots aria-hidden>
                                {STEPS.map((_, i) => (
                                    <i key={i} data-state={i < index || (i === index && ticked) ? "done" : i === index ? "now" : ""} />
                                ))}
                            </Dots>
                            <Action onClick={finishTour}>Skip tour</Action>
                            <Action $primary onClick={next}>
                                {last ? "Finish" : "Next"}
                            </Action>
                        </Foot>
                    </Card>
                )}
            </AnimatePresence>
        </>
    );
}
