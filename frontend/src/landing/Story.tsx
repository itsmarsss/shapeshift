import { lazy, Suspense, useEffect, useRef, useState } from "react";
import { EASE_OUT_CSS } from "../ui/motion";
import styled from "styled-components";
import { gsap } from "gsap";
import { ScrollTrigger } from "gsap/ScrollTrigger";
import { HandGrabbing, Microphone, Printer, Shapes } from "@phosphor-icons/react";
import { srOnly, useReducedMotion } from "./motion";

gsap.registerPlugin(ScrollTrigger);

const StoryScene = lazy(() => import("./StoryScene"));

// `pose` is where the scene stops for each step when the visitor asked for
// less motion (see StoryScene for what happens when).
const STEPS = [
    { Icon: Shapes, title: "Start with simple shapes", text: "Boxes, cones and cylinders come together into anything you can picture.", pose: 0.3 },
    { Icon: HandGrabbing, title: "Grab them with your hands", text: "Pinch in the air to pick up a piece and turn it. Reach toward the screen to push it back.", pose: 0.42 },
    { Icon: Microphone, title: "Or just say it", text: "“Make the roof red.” The assistant does it, and it's one undo away if you change your mind.", pose: 0.7 },
    { Icon: Printer, title: "Then make it real", text: "Export it for a 3D printer, record it as a video, or send a link and build it together.", pose: 1 },
];

// Tall enough that each step gets a short scroll, not a long one.
const Track = styled.section`
    position: relative;
    height: 250vh;

    @media (max-width: 820px) {
        height: 220vh;
    }
`;

// Stays on screen, under the site header, while the reader scrolls through the track.
const Pinned = styled.div`
    position: sticky;
    top: 60px;
    height: calc(100svh - 60px);
    overflow: hidden;
`;

// Fades in from the captions' side on a long, eased ramp, and softly at the
// top and bottom, so the scene never ends in a hard edge.
const Stage = styled.div`
    position: absolute;
    inset: 0 0 0 38%;
    mask-image:
        linear-gradient(to right, transparent 0, rgba(0, 0, 0, 0.35) 12%, #000 34%),
        linear-gradient(to bottom, transparent, #000 14%, #000 86%, transparent);
    mask-composite: intersect;
    -webkit-mask-composite: source-in;

    @media (max-width: 820px) {
        inset: 0 0 38% 0;
        mask-image: linear-gradient(to bottom, transparent, #000 10%, #000 86%, transparent);
    }
`;

const Captions = styled.div`
    position: absolute;
    left: max(24px, calc((100% - 1072px) / 2));
    top: 50%;
    translate: 0 -50%;
    width: min(420px, 36%);

    @media (max-width: 820px) {
        top: 62%;
        left: 16px;
        right: 16px;
        width: auto;
        translate: none;
    }
`;

// One step's words. The old one is fully gone before the new one fades in,
// so two headings never overlap.
const Caption = styled.div<{ $on: boolean }>`
    position: absolute;
    inset: 0 0 auto 0;
    translate: 0 -50%;
    opacity: ${(p) => (p.$on ? 1 : 0)};
    visibility: ${(p) => (p.$on ? "visible" : "hidden")};
    transition: ${(p) => (p.$on ? "opacity 0.3s ease 0.15s, visibility 0s" : "opacity 0.15s ease, visibility 0s linear 0.15s")};
    pointer-events: none;

    @media (prefers-reduced-motion: no-preference) {
        h2,
        p {
            translate: 0 ${(p) => (p.$on ? 0 : "12px")};
            transition: translate 0.45s ${EASE_OUT_CSS} ${(p) => (p.$on ? "0.15s" : "0s")};
        }
    }
    @media (max-width: 820px) {
        translate: none;
    }

    svg {
        display: block;
        color: var(--text-muted);
    }
    h2 {
        margin: 12px 0 12px;
        font-size: clamp(28px, 4.4vw, 52px);
        line-height: 1.04;
        letter-spacing: -0.035em;
    }
    p {
        margin: 0;
        color: var(--text-muted);
        font-size: 17px;
        line-height: 1.55;
    }
    @media (max-width: 820px) {
        h2 {
            margin: 8px 0;
        }
        p {
            font-size: 16px;
        }
    }
`;

// All four steps at once, for screen readers, which skip the scrolling version.
const Said = styled.div`
    ${srOnly}
`;

const Progress = styled.div`
    position: absolute;
    left: max(24px, calc((100% - 1072px) / 2));
    bottom: 32px;
    width: 140px;
    height: 3px;
    border-radius: 2px;
    background: var(--border-strong);
    overflow: hidden;

    i {
        display: block;
        height: 100%;
        background: var(--accent);
        transform-origin: left;
        transform: scaleX(0);
    }
    @media (max-width: 820px) {
        display: none;
    }
`;

// The scroll story: a 3D scene that builds, grabs, paints and prints a house
// as the reader scrolls, with a caption for each step. For visitors who asked
// for less motion it jumps from one finished step to the next instead.
export function Story() {
    const still = useReducedMotion();
    const track = useRef<HTMLElement>(null);
    const bar = useRef<HTMLElement>(null);
    const progress = useRef(0);
    // How far the story has come up into view before it starts, 0 to 1.
    const approach = useRef(0);
    const [step, setStep] = useState(0);

    useEffect(() => {
        const el = track.current;
        if (!el) return;
        // Pages scroll inside the site frame rather than the window.
        const scroller = el.closest<HTMLElement>("[data-scroller]") ?? undefined;
        const trigger = ScrollTrigger.create({
            trigger: el,
            scroller,
            start: "top top",
            end: "bottom bottom",
            onUpdate: (self) => {
                const at = Math.min(STEPS.length - 1, Math.floor(self.progress * STEPS.length));
                progress.current = still ? STEPS[at].pose : self.progress;
                if (bar.current) bar.current.style.transform = `scaleX(${self.progress})`;
                setStep(at);
            },
        });
        const coming = ScrollTrigger.create({
            trigger: el,
            scroller,
            start: "top bottom",
            end: "top top",
            onUpdate: (self) => void (approach.current = self.progress),
        });
        if (still) progress.current = STEPS[0].pose;
        return () => {
            trigger.kill();
            coming.kill();
        };
    }, [still]);

    return (
        <Track ref={track} aria-labelledby="story-title">
            <Said>
                <h2 id="story-title">How it works</h2>
                <ol>
                    {STEPS.map(({ title, text }) => (
                        <li key={title}>
                            {title}. {text}
                        </li>
                    ))}
                </ol>
            </Said>
            <Pinned aria-hidden>
                <Stage>
                    <Suspense fallback={null}>
                        <StoryScene progress={progress} approach={approach} still={still} />
                    </Suspense>
                </Stage>
                <Captions>
                    {STEPS.map(({ Icon, title, text }, i) => (
                        <Caption key={title} $on={i === step}>
                            <Icon size={20} weight="bold" />
                            <h2>{title}</h2>
                            <p>{text}</p>
                        </Caption>
                    ))}
                </Captions>
                <Progress>
                    <i ref={bar} />
                </Progress>
            </Pinned>
        </Track>
    );
}
