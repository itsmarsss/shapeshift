import { useCallback, useEffect, useState } from "react";
import styled from "styled-components";
import { Modal } from "./Modal";
import { Button, TextButton } from "./ui";
import { useUI } from "../ui/store";
import { useResolvedTheme } from "../settings/theme";
import { useCompact } from "../ui/compact";
import { touchOnly } from "../ui/touch";


const Dialog = styled(Modal)`
    width: min(560px, 100%);
`;

const Stage = styled.div`
    aspect-ratio: 7 / 4;
    background: var(--bg);
    border-bottom: 1px solid var(--border);
`;

const Shot = styled.img`
    display: block;
    width: 100%;
    height: 100%;
    object-fit: cover;
`;

const Body = styled.div`
    padding: 20px 20px 0;
    min-height: 96px;
`;

const Title = styled.div`
    font-size: 17px;
    font-weight: 600;
    margin-bottom: 6px;
`;

const Text = styled.div`
    color: var(--text-muted);
    line-height: 1.5;
`;

const Footer = styled.div`
    display: flex;
    align-items: center;
    justify-content: space-between;
    padding: 16px 20px 20px;
`;

const Count = styled.span`
    color: var(--text-faint);
    font-size: 12px;
    font-variant-numeric: tabular-nums;
`;

const Actions = styled.div`
    display: flex;
    align-items: center;
    gap: 6px;
`;

const Skip = styled(TextButton)`
    margin-right: 6px;
`;

// Each step's words fit the device: no keyboard shortcuts for a finger, and
// on a phone the Hands button lives in the top bar's menu.
const STEPS: { image: string; title: string; text: (touch: boolean, compact: boolean) => string }[] = [
    {
        image: "assistant",
        title: "Ask for it",
        text: (touch) => `Type what you want in the assistant panel and it builds it in the scene.${touch ? "" : " Press / to jump there."}`,
    },
    {
        image: "shapes",
        title: "Or build it yourself",
        text: (touch) =>
            `Add shapes from the toolbar${touch ? "" : " or with keys 1 to 6"}. Drag a shape to move it, its boxes to resize, the ball to turn and the arrow to lift.`,
    },
    {
        image: "hands",
        title: "Hand control",
        text: (touch, compact) =>
            `${compact ? "Open the menu in the top bar and choose Hand control" : `${touch ? "Tap" : "Click"} Hands in the top bar`} to use your camera. Pinch a shape to grab it, pinch empty space to turn the view, and hold up an open palm for a menu.`,
    },
    {
        image: "together",
        title: "Share a live link",
        text: (touch) => `${touch ? "Tap" : "Click"} Share and send the link. Everyone who opens it edits the same scene and sees each other's cursors.`,
    },
];

const src = (name: string, theme: string) => `/onboarding/${name}-${theme}.webp`;

export function Onboarding() {
    const setOpen = useUI((s) => s.setShowOnboarding);
    const theme = useResolvedTheme();
    const [step, setStep] = useState(0);
    const last = step === STEPS.length - 1;
    const compact = useCompact();
    const close = useCallback(() => setOpen(false), [setOpen]);

    useEffect(() => {
        for (const { image } of STEPS) new Image().src = src(image, theme);
    }, [theme]);

    // Escape and a press outside close it, through the Modal.
    useEffect(() => {
        const onKey = (e: KeyboardEvent) => {
            if (e.key === "ArrowRight") setStep((s) => Math.min(s + 1, STEPS.length - 1));
            else if (e.key === "ArrowLeft") setStep((s) => Math.max(s - 1, 0));
        };
        window.addEventListener("keydown", onKey);
        return () => window.removeEventListener("keydown", onKey);
    }, []);

    const current = STEPS[step];

    return (
        <Dialog label="Welcome to ShapeShift" onClose={close}>
            <Stage>
                <Shot src={src(current.image, theme)} alt={`Screenshot: ${current.title}`} />
            </Stage>
            <Body aria-live="polite">
                <Title>{current.title}</Title>
                <Text>{current.text(touchOnly(), compact)}</Text>
            </Body>
            <Footer>
                <Count>
                    {step + 1} of {STEPS.length}
                </Count>
                <Actions>
                    {/* A way out on every step, not only the first. */}
                    {!last && (
                        <Skip type="button" $size="sm" onClick={close}>
                            Skip
                        </Skip>
                    )}
                    {step > 0 && (
                        <Button type="button" onClick={() => setStep(step - 1)}>
                            Back
                        </Button>
                    )}
                    <Button type="button" $variant="primary" onClick={() => (last ? close() : setStep(step + 1))}>
                        {last ? "Done" : "Next"}
                    </Button>
                </Actions>
            </Footer>
        </Dialog>
    );
}

export default Onboarding;
