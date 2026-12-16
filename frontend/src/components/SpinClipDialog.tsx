import { useEffect, useRef } from "react";
import styled from "styled-components";
import { VideoCamera } from "@phosphor-icons/react";
import { Dialog } from "../account/Dialog";
import { useScene } from "../scene/store";
import { cancelSpinClip, closeSpinClip, openSpinClip, recordSpinClip, setClipShape, useSpinClip } from "../scene/spinClip";
import { CLIP_SECONDS, CLIP_SIZES, type ClipShape } from "../viewport/orbit";
import { Button, FieldLabel, Segment, Segmented } from "./ui";

const Line = styled.p`
    margin: 0 0 14px;
    color: var(--text-muted);
    line-height: 1.5;
`;

const Section = styled.div`
    margin-bottom: 16px;

    small {
        display: block;
        margin-top: 6px;
        color: var(--text-faint);
        font-size: 12px;
    }
`;

const Problem = styled.p`
    margin: 0 0 14px;
    padding: 8px 10px;
    border-radius: var(--radius);
    background: var(--surface-raised);
    color: var(--text-muted);
    font-size: 12px;
    line-height: 1.4;
`;

const Actions = styled.div`
    display: flex;
    justify-content: flex-end;
    gap: 8px;

    button {
        height: 40px;
    }
`;

// The clip as it records, small.
const Preview = styled.div<{ $tall: boolean }>`
    display: flex;
    justify-content: center;
    margin-bottom: 12px;

    canvas {
        height: ${(p) => (p.$tall ? "260px" : "200px")};
        width: auto;
        border-radius: var(--radius);
        border: 1px solid var(--border);
    }
`;

const Track = styled.div`
    height: 6px;
    border-radius: 3px;
    background: var(--surface-raised);
    overflow: hidden;
    margin-bottom: 8px;

    div {
        height: 100%;
        background: var(--accent);
    }
`;

const Status = styled.div`
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 8px;
    color: var(--text-muted);
    font-variant-numeric: tabular-nums;
`;

const SHAPES: { shape: ClipShape; label: string; hint: string }[] = [
    { shape: "square", label: "Square", hint: "Good for most posts." },
    { shape: "tall", label: "Tall", hint: "Fills a phone screen, for stories and reels." },
];

function LivePreview({ canvas, tall }: { canvas: HTMLCanvasElement; tall: boolean }) {
    const ref = useRef<HTMLDivElement>(null);
    useEffect(() => {
        const box = ref.current;
        if (!box) return;
        box.appendChild(canvas);
        return () => canvas.remove();
    }, [canvas]);
    return <Preview ref={ref} $tall={tall} aria-hidden />;
}

export function SpinClipDialog() {
    const { phase, shape, progress, preview, saved, problem } = useSpinClip();
    const empty = useScene((s) => s.doc.objects.length === 0);
    const size = CLIP_SIZES[shape];
    const left = Math.max(1, Math.ceil(CLIP_SECONDS * (1 - progress)));

    return (
        <Dialog title="Make a spinning clip" width={400} onClose={closeSpinClip}>
            {phase === "choose" && (
                <>
                    <Line>The camera circles your scene once. The clip is {CLIP_SECONDS} seconds long.</Line>
                    <Section>
                        <FieldLabel id="clip-shape">Shape</FieldLabel>
                        <Segmented role="radiogroup" aria-labelledby="clip-shape">
                            {SHAPES.map((s) => (
                                <Segment key={s.shape} type="button" role="radio" aria-checked={shape === s.shape} $active={shape === s.shape} onClick={() => setClipShape(s.shape)}>
                                    {s.label}
                                </Segment>
                            ))}
                        </Segmented>
                        <small>
                            {SHAPES.find((s) => s.shape === shape)?.hint} {size.width} by {size.height}.
                        </small>
                    </Section>
                    {(problem || empty) && <Problem role="status">{problem ?? "Add a shape first, then make a clip of it."}</Problem>}
                    <Actions>
                        <Button $variant="primary" disabled={empty} onClick={() => void recordSpinClip()}>
                            <VideoCamera size={16} />
                            Record clip
                        </Button>
                    </Actions>
                </>
            )}
            {phase === "recording" && (
                <>
                    {preview && <LivePreview canvas={preview} tall={shape === "tall"} />}
                    <Track role="progressbar" aria-label="Recording" aria-valuemin={0} aria-valuemax={100} aria-valuenow={Math.round(progress * 100)}>
                        <div style={{ width: `${progress * 100}%` }} />
                    </Track>
                    <Status>
                        <span>Recording… {left}s left</span>
                        <Button $variant="outline" onClick={cancelSpinClip}>
                            Cancel
                        </Button>
                    </Status>
                </>
            )}
            {phase === "done" && (
                <>
                    <Line role="status">
                        {saved === "mp4"
                            ? "Saved your clip as an MP4 video. Look for it in your downloads."
                            : "Saved your clip as a WebM video, since this browser can't make MP4. Chrome, Edge and Safari save MP4."}
                    </Line>
                    <Actions>
                        <Button $variant="outline" onClick={openSpinClip}>
                            Make another
                        </Button>
                        <Button $variant="primary" onClick={closeSpinClip}>
                            Done
                        </Button>
                    </Actions>
                </>
            )}
        </Dialog>
    );
}

export default SpinClipDialog;
