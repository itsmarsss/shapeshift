import { useEffect, useState } from "react";
import styled from "styled-components";
import { AnimatePresence } from "motion/react";
import * as m from "motion/react-m";
import { ArrowsOutCardinal, CaretDown, Check, CheckCircle, Cube, Hand, PaintBrush, Sparkle, UsersThree, X } from "@phosphor-icons/react";
import { warmUpHands } from "../hands/tracker";
import { useScene } from "../scene/store";
import { useCollab } from "../collab/session";
import { COMPACT, isCompact } from "../ui/compact";
import { EASE_OUT, EASE_OUT_CSS, rise } from "../ui/motion";
import { useUI } from "../ui/store";
import { useTools } from "../viewport/tools";
import { STARTER_PROMPT, STEPS, useFirstSteps, type Step } from "./firstStepsStore";
import { hideGuide, showGuide } from "./guideStore";
import { useDraggable } from "../ui/hooks";
import { Button, IconButton } from "./ui";
import { touchOnly } from "../ui/touch";

// A short checklist for new visitors, in the corner of the editor. Each step
// ticks itself off when they do it, and "Show me" starts it for them.

// Bottom left of the view until it's dragged somewhere else (by its header),
// so it isn't over the floor where new shapes land.
const Spot = styled.div`
    position: absolute;
    left: calc(var(--left-inset, 0px) + 12px);
    bottom: calc(var(--gap) + 12px + var(--bottom-offset, 0px));
    width: 290px;
    // Above the panels, so it stays in reach wherever it's dragged.
    z-index: 64;

    @media ${COMPACT} {
        left: 12px;
        right: 12px;
        width: auto;
        // Under the bottom sheets on phones.
        z-index: 24;
        bottom: calc(var(--gap) * 2 + 48px + env(safe-area-inset-bottom, 0px) + var(--bottom-offset, 0px));
    }
`;

const Card = styled(m.section)`
    background: var(--surface);
    border: 1px solid var(--border);
    border-radius: 14px;
    box-shadow: 0 12px 32px rgba(0, 0, 0, 0.14);
    overflow: hidden;

    > header {
        display: flex;
        align-items: center;
        gap: 10px;
        padding: 10px 8px 10px 12px;
    }
    > header button.toggle {
        flex: 1;
        display: flex;
        align-items: center;
        gap: 10px;
        min-width: 0;
        padding: 0;
        border: 0;
        background: none;
        color: var(--text);
        text-align: left;
        font-weight: 600;
    }
    > header small {
        display: block;
        color: var(--text-muted);
        font-weight: 400;
        font-size: 12px;
    }
    .caret {
        margin-left: auto;
        color: var(--text-faint);
        transition: transform 0.2s ease;
    }
    .caret[data-open="true"] {
        transform: rotate(180deg);
    }
`;

const Ring = styled.svg`
    flex-shrink: 0;
    circle {
        fill: none;
        stroke-width: 3;
    }
    .track {
        stroke: var(--border);
    }
    .bar {
        stroke: var(--accent);
        stroke-linecap: round;
        transition: stroke-dashoffset 0.5s ${EASE_OUT_CSS};
    }
`;

const List = styled.ol`
    list-style: none;
    margin: 0;
    padding: 0 8px 8px;
    display: flex;
    flex-direction: column;
    gap: 2px;
`;

const Row = styled.li<{ $done: boolean; $next: boolean }>`
    display: flex;
    align-items: center;
    gap: 10px;
    min-height: 40px;
    padding: 4px 4px 4px 6px;
    border-radius: 10px;
    background: ${(p) => (p.$next ? "var(--accent-soft)" : "transparent")};
    color: ${(p) => (p.$done ? "var(--text-muted)" : "var(--text)")};
    cursor: ${(p) => (p.$done ? "default" : "pointer")};

    &:hover {
        background: ${(p) => (p.$next ? "var(--accent-soft)" : p.$done ? "transparent" : "var(--surface-hover)")};
    }

    .mark {
        width: 22px;
        height: 22px;
        flex-shrink: 0;
        display: grid;
        place-items: center;
        border-radius: 50%;
        border: 1.5px solid ${(p) => (p.$done ? "var(--success)" : "var(--border-strong)")};
        background: ${(p) => (p.$done ? "var(--success)" : "transparent")};
        color: #fff;
    }
    .label {
        flex: 1;
        min-width: 0;
        padding: 0;
        border: 0;
        background: none;
        color: inherit;
        font: inherit;
        text-align: left;
        cursor: inherit;
        text-decoration: ${(p) => (p.$done ? "line-through" : "none")};
        text-decoration-color: var(--text-faint);
    }
`;

const Done = styled(m.div)`
    padding: 4px 14px 14px;
    text-align: center;

    .burst {
        font-size: 30px;
        color: var(--success);
    }
    .next {
        display: flex;
        flex-direction: column;
        gap: 6px;
        margin-top: 12px;
    }
`;

// What each step is, and how "Show me" points the way: it gets things ready
// (opens the panel, picks a shape) and puts a guide on the control to use.
// Labels stay short so each fits on one line beside its Show me button.
const INFO: Record<Step, { label: string; Icon: typeof Sparkle; show: () => void }> = {
    add: {
        label: "Add a shape",
        Icon: Cube,
        show: () => showGuide({ target: 'button[title="Add box"]', text: `${press()} here to add a box.` }),
    },
    ask: {
        label: "Ask the assistant",
        Icon: Sparkle,
        show: () => {
            useUI.getState().setShowChat(true);
            showGuide({ target: ASK, text: `Type what you'd like, like “${STARTER_PROMPT}”, and press Enter.` });
            // Straight into the box, so the first letters typed aren't taken as shortcuts.
            focusWhenShown(ASK);
        },
    },
    move: {
        label: "Move a shape",
        Icon: ArrowsOutCardinal,
        show: () => {
            pickShape();
            showGuide({ target: "canvas", text: "Press on the shape and drag it across the floor. The arrow on top lifts it and the ball on the ring turns it." });
        },
    },
    color: {
        label: "Change its color",
        Icon: PaintBrush,
        show: () => {
            pickShape();
            useUI.getState().setShowInspector(true);
            showGuide({ target: 'button[aria-label^="Color: #"]', text: `${press()} here and pick a color.` });
        },
    },
    hands: {
        label: "Try your hands",
        Icon: Hand,
        show: () =>
            showGuide({
                target: 'button[title="Turn on hand control"], button[title="More"]',
                text: isCompact() ? "Open this menu and choose Hand control, then allow the camera." : "Click Hands and allow the camera. Then raise a hand.",
            }),
    },
    share: {
        label: "Share a link",
        Icon: UsersThree,
        show: () =>
            showGuide({
                target: 'button[title="Share a live link to this scene"], button[title="People in this room"]',
                text: `${press()} Share and start a live room. Send the link to a friend to build together.`,
            }),
    },
};

const ASK = 'textarea[aria-label="Message the assistant"]';
const press = () => (touchOnly() ? "Tap" : "Click");

// Focuses a control once it's on screen. The assistant panel loads on demand,
// so its box can take a moment to appear.
function focusWhenShown(selector: string, tries = 60) {
    requestAnimationFrame(() => {
        const el = document.querySelector<HTMLElement>(selector);
        if (el && el.getClientRects().length) el.focus();
        else if (tries > 0) focusWhenShown(selector, tries - 1);
    });
}

// Selects a shape to work on, adding a box when the scene has none.
function pickShape() {
    const scene = useScene.getState();
    if (!scene.doc.objects.length) scene.run({ type: "add", primitive: "box" });
    const first = useScene.getState().doc.objects[0];
    if (first) useScene.getState().select(first.id);
    useTools.getState().setTool("select");
}

export function FirstSteps() {
    const active = useFirstSteps((s) => s.active);
    const done = useFirstSteps((s) => s.done);
    const hide = useFirstSteps((s) => s.hide);
    const started = useScene((s) => s.doc.objects.length > 0);
    const onboarding = useUI((s) => s.showOnboarding);
    const [open, setOpen] = useState(() => !window.matchMedia(COMPACT).matches);
    const count = STEPS.filter((s) => done.includes(s)).length;
    const finished = count === STEPS.length;
    const next = STEPS.find((s) => !done.includes(s));
    const drag = useDraggable<HTMLDivElement>("first-steps");

    // Starting a live room is sharing a link too, and needs no account. Kept
    // here, in the editor, so the store doesn't load the room code on other pages.
    const live = useCollab((s) => s.status === "live");
    useEffect(() => {
        if (live) useFirstSteps.getState().mark("share");
    }, [live]);

    // A step done puts its guide away.
    useEffect(() => hideGuide, [count]);

    // Open again for the moment of finishing, so it's seen.
    useEffect(() => {
        if (finished) setOpen(true);
    }, [finished]);

    // Waits for the welcome and the get-started card, so it isn't one more
    // thing on an empty screen.
    // On phones the editing and preview bars sit where it does.
    const busy = useScene((s) => s.mode !== "object") && window.matchMedia(COMPACT).matches;
    const show = active && !onboarding && (started || count > 0) && !busy;
    const r = 9;
    const length = 2 * Math.PI * r;

    // On a phone the open list covers half the screen, so it folds away to
    // leave room for the step it just pointed at.
    function showStep(step: Step) {
        INFO[step].show();
        if (isCompact()) setOpen(false);
    }

    return (
        <AnimatePresence>
            {show && (
                <Spot key="first-steps" ref={drag.ref} style={drag.style}>
                    <Card {...rise} aria-label="First steps">
                        <header {...drag.handle}>
                            <button type="button" className="toggle" aria-expanded={open} onClick={() => setOpen(!open)}>
                                <Ring width="24" height="24" viewBox="0 0 24 24" aria-hidden>
                                    <circle className="track" cx="12" cy="12" r={r} />
                                    <circle className="bar" cx="12" cy="12" r={r} strokeDasharray={length} strokeDashoffset={length * (1 - count / STEPS.length)} transform="rotate(-90 12 12)" />
                                </Ring>
                                <span>
                                    First steps
                                    <small>
                                        {count} of {STEPS.length} done
                                    </small>
                                </span>
                                <CaretDown className="caret" data-open={open} size={14} weight="bold" />
                            </button>
                            <IconButton title="Hide first steps" onClick={hide}>
                                <X size={14} />
                            </IconButton>
                        </header>
                        <AnimatePresence initial={false}>
                            {open && (
                                <m.div key="body" initial={{ height: 0, opacity: 0 }} animate={{ height: "auto", opacity: 1 }} exit={{ height: 0, opacity: 0 }} transition={{ duration: 0.22, ease: EASE_OUT }}>
                                    {finished ? (
                                        <Done initial={{ scale: 0.9, opacity: 0 }} animate={{ scale: 1, opacity: 1 }} transition={{ type: "spring", stiffness: 320, damping: 18 }}>
                                            <m.div className="burst" animate={{ scale: [1, 1.2, 1] }} transition={{ duration: 0.5 }}>
                                                <CheckCircle weight="fill" />
                                            </m.div>
                                            <b>You've got the basics</b>
                                            <div className="next">
                                                <Button
                                                    $variant="outline"
                                                    onClick={() => {
                                                        hide();
                                                        useUI.getState().setShowTemplates(true);
                                                    }}
                                                >
                                                    Start from a template
                                                </Button>
                                                <Button
                                                    $variant="outline"
                                                    onClick={() => {
                                                        hide();
                                                        location.assign("/explore");
                                                    }}
                                                >
                                                    See what others made
                                                </Button>
                                                <Button $variant="primary" onClick={hide}>
                                                    Done
                                                </Button>
                                            </div>
                                        </Done>
                                    ) : (
                                        <List>
                                            {STEPS.map((step) => {
                                                const { label, Icon } = INFO[step];
                                                const isDone = done.includes(step);
                                                // Any step not done yet can be shown, not only the next
                                                // one: a press anywhere on its row runs it (the buttons
                                                // inside are there for the keyboard).
                                                return (
                                                    <Row key={step} $done={isDone} $next={step === next} onClick={isDone ? undefined : () => showStep(step)}>
                                                        <span className="mark">
                                                            <AnimatePresence initial={false}>
                                                                {isDone ? (
                                                                    <m.span key="tick" initial={{ scale: 0 }} animate={{ scale: 1 }} transition={{ type: "spring", stiffness: 500, damping: 20 }} style={{ display: "grid" }}>
                                                                        <Check size={12} weight="bold" />
                                                                    </m.span>
                                                                ) : (
                                                                    <Icon size={12} color="var(--text-muted)" />
                                                                )}
                                                            </AnimatePresence>
                                                        </span>
                                                        {isDone || step === next ? (
                                                            <span className="label">{label}</span>
                                                        ) : (
                                                            <button type="button" className="label">
                                                                {label}
                                                            </button>
                                                        )}
                                                        {!isDone && step === next && (
                                                            <Button $size="sm" $variant="outline" onPointerEnter={step === "hands" ? () => void warmUpHands() : undefined}>
                                                                Show me
                                                            </Button>
                                                        )}
                                                    </Row>
                                                );
                                            })}
                                        </List>
                                    )}
                                </m.div>
                            )}
                        </AnimatePresence>
                    </Card>
                </Spot>
            )}
        </AnimatePresence>
    );
}
