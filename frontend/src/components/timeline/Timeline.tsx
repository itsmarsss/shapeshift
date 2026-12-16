import { useEffect, useRef } from "react";
import styled from "styled-components";
import { AnimatePresence } from "motion/react";
import { slide } from "../../ui/motion";
import { DiamondsFour, Pause, Play, Repeat, SkipBack, Trash, VideoCamera, X } from "@phosphor-icons/react";
import { recordAnimation, useRecording } from "../../scene/record";
import { useShallow } from "zustand/react/shallow";
import { keyTimes } from "../../scene/animation";
import type { Command } from "@shapeshift/shared/scene/schema";
import { useScene } from "../../scene/store";
import { useTimeline } from "../../scene/timeline";
import { Button, IconButton, Input, Panel } from "../ui";
import { COMPACT, isCompact } from "../../ui/compact";
import { touchOnly } from "../../ui/touch";
import { useUI } from "../../ui/store";

export const TIMELINE_HEIGHT = 92;

const Root = styled(Panel)`
    left: calc(var(--gap) * 2 + 46px);
    right: calc(var(--gap) + var(--right-inset, 0px));
    bottom: var(--gap);
    height: ${TIMELINE_HEIGHT}px;
    padding: 8px 10px;
    flex-direction: row;
    align-items: center;
    gap: 10px;
    z-index: 35;

    @media ${COMPACT} {
        left: var(--gap);
        right: var(--gap);
        bottom: calc(var(--gap) + env(safe-area-inset-bottom, 0px));
        height: auto;
        flex-wrap: wrap;
        row-gap: 6px;
    }

    // On a narrow window the track gives up its room first, so the buttons on
    // either side always stay in view.
    > * {
        flex-shrink: 0;
    }
`;

const Controls = styled.div`
    display: flex;
    align-items: center;
    gap: 2px;
`;

const PlayButton = styled.button`
    width: 40px;
    height: 40px;
    border-radius: 50%;
    border: 0;
    display: grid;
    place-items: center;
    background: var(--accent-fill);
    color: var(--accent-text);

    &:hover {
        opacity: 0.9;
    }
`;

const Clock = styled.div`
    width: 86px;
    min-width: 64px;
    flex-shrink: 1;
    font-variant-numeric: tabular-nums;
    color: var(--text-muted);
    font-size: 12px;
    text-align: center;

    b {
        color: var(--text);
        font-size: 15px;
        font-weight: 600;
    }
`;

const Track = styled.div`
    position: relative;
    flex: 1;

    @media ${COMPACT} {
        order: 5;
        flex-basis: 100%;
    }
    min-width: 80px;
    height: 54px;
    border-radius: var(--radius);
    background: var(--bg);
    border: 1px solid var(--border);
    cursor: ew-resize;
    touch-action: none;
    user-select: none;
`;

const Tick = styled.div<{ $major: boolean; $end: boolean }>`
    position: absolute;
    bottom: 0;
    width: 1px;
    height: ${(p) => (p.$major ? 10 : 5)}px;
    background: var(--border-strong);

    span {
        position: absolute;
        bottom: 11px;
        left: 3px;
        color: var(--text-faint);
        font-size: 10px;
    }
    // The label at the very end sits inside the track instead of running off it.
    ${(p) => p.$end && "span { left: auto; right: 3px; }"}
`;

const Diamond = styled.button<{ $active: boolean; $faint: boolean }>`
    position: absolute;
    top: 14px;
    width: 12px;
    height: 12px;
    margin-left: -6px;
    padding: 0;
    border: 1.5px solid ${(p) => (p.$active ? "#fff" : "transparent")};
    transform: rotate(45deg);
    background: ${(p) => (p.$faint ? "var(--text-faint)" : "var(--warning)")};
    cursor: pointer;
`;

const Head = styled.div`
    position: absolute;
    top: -4px;
    bottom: -4px;
    width: 2px;
    margin-left: -1px;
    background: var(--accent);
    pointer-events: none;

    &::before {
        content: "";
        position: absolute;
        top: 0;
        left: -5px;
        border: 6px solid transparent;
        border-top-color: var(--accent);
    }
`;

const Hint = styled.div`
    position: absolute;
    // Above the time labels along the bottom, and never spilling onto them.
    inset: 0 12px 20px;
    display: flex;
    align-items: center;
    color: var(--text-faint);
    font-size: 12px;
    white-space: nowrap;
    overflow: hidden;
    text-overflow: ellipsis;
    pointer-events: none;
`;

const Side = styled.div`
    display: flex;
    flex-direction: column;
    gap: 4px;
    align-items: stretch;

    // Buttons that can't be used yet look it.
    button:disabled {
        opacity: 0.4;
    }
`;

const SideRow = styled.div`
    display: flex;
    gap: 2px;
    align-items: center;
`;

const KeyButton = styled(Button).attrs({ $variant: "outline" })`
    height: 28px;
    background: var(--surface-raised);
`;

const Length = styled.label`
    display: flex;
    align-items: center;
    gap: 4px;
    margin-right: 6px;
    color: var(--text-muted);
    font-size: 11px;

    input {
        width: 44px;
        height: 24px;
        padding: 0 6px;
    }
`;

function isTyping(target: EventTarget | null) {
    const el = target as HTMLElement | null;
    return !!el && (el.tagName === "INPUT" || el.tagName === "TEXTAREA" || el.tagName === "SELECT" || el.isContentEditable);
}

export function Timeline() {
    const open = useTimeline((s) => s.open);
    const setOpen = useTimeline((s) => s.setOpen);
    const time = useTimeline((s) => s.time);
    const playing = useTimeline((s) => s.playing);
    const seek = useTimeline((s) => s.seek);
    const toggle = useTimeline((s) => s.toggle);
    const animation = useScene((s) => s.doc.animation);
    const selectedIds = useScene(useShallow((s) => s.selectedIds));
    const run = useScene((s) => s.run);
    const track = useRef<HTMLDivElement>(null);
    const recording = useRecording((s) => s.recording);
    const recordNote = useRecording((s) => s.note);

    const { duration, loop } = animation;
    const mine = selectedIds.flatMap((id) => keyTimes(animation, id));
    const shown = selectedIds.length ? [...new Set(mine)] : keyTimes(animation);
    const atKey = shown.some((t) => Math.abs(t - time) < 0.02);

    function addKey() {
        const { selectedIds: ids } = useScene.getState();
        if (!ids.length) return;
        const t = Math.round(useTimeline.getState().time * 100) / 100;
        run(ids.map((target): Command => ({ type: "keyframe", target, time: t })));
    }

    function removeKey() {
        const { selectedIds: ids } = useScene.getState();
        const t = shown.find((k) => Math.abs(k - useTimeline.getState().time) < 0.02);
        if (t === undefined) return;
        run(ids.map((target): Command => ({ type: "removeKeyframe", target, time: t })));
    }

    // On a phone the timeline and the history share the bottom of the screen,
    // so opening one closes the other.
    useEffect(() => {
        if (!open || !isCompact()) return;
        useUI.getState().setShowHistory(false);
        return useUI.subscribe((s, prev) => {
            if (s.showHistory && !prev.showHistory && isCompact()) setOpen(false);
        });
    }, [open, setOpen]);

    // Space plays and pauses, K adds a keyframe.
    useEffect(() => {
        if (!open) return;
        const onKey = (e: KeyboardEvent) => {
            if (isTyping(e.target) || e.metaKey || e.ctrlKey || e.altKey) return;
            if (e.code === "Space") {
                e.preventDefault();
                useTimeline.getState().toggle();
            } else if (e.key.toLowerCase() === "k") {
                e.preventDefault();
                addKey();
            }
        };
        window.addEventListener("keydown", onKey);
        return () => window.removeEventListener("keydown", onKey);
        // addKey only reads fresh state.
        // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [open]);

    function seekFromPointer(clientX: number) {
        const rect = track.current?.getBoundingClientRect();
        if (!rect) return;
        const t = ((clientX - rect.left) / rect.width) * duration;
        // Snap to keyframes that are close, which makes them easy to land on.
        const near = shown.find((k) => Math.abs(k - t) < duration * 0.012);
        seek(near ?? Math.round(t * 20) / 20);
    }

    const step = duration <= 5 ? 0.5 : duration <= 20 ? 1 : duration <= 60 ? 5 : 10;
    const ticks = Array.from({ length: Math.floor(duration / step) + 1 }, (_, i) => i * step);
    const pct = (t: number) => `${(t / duration) * 100}%`;
    const press = touchOnly() ? "Tap" : "Click";
    const hint = selectedIds.length ? `${press} Keyframe to save this pose.` : `Select a shape, then ${press.toLowerCase()} Keyframe.`;

    return (
        <AnimatePresence>
            {open && (
                <Root key="panel" {...slide("bottom")} aria-label="Animation timeline">
                    <Controls>
                        <IconButton title="Back to start" onClick={() => seek(0)}>
                            <SkipBack size={16} weight="fill" />
                        </IconButton>
                        <PlayButton title={playing ? "Pause (Space)" : "Play (Space)"} onClick={toggle}>
                            {playing ? <Pause size={18} weight="fill" /> : <Play size={18} weight="fill" />}
                        </PlayButton>
                    </Controls>
                    <Clock>
                        <b>{time.toFixed(1)}s</b>
                        <div>of {duration}s</div>
                    </Clock>
                    <Track
                        ref={track}
                        onPointerDown={(e) => {
                            if ((e.target as HTMLElement).dataset.key) return;
                            e.currentTarget.setPointerCapture(e.pointerId);
                            useTimeline.getState().pause();
                            seekFromPointer(e.clientX);
                        }}
                        onPointerMove={(e) => {
                            if (e.currentTarget.hasPointerCapture(e.pointerId)) seekFromPointer(e.clientX);
                        }}
                    >
                        {ticks.map((t) => (
                            <Tick key={t} $major={Number.isInteger(t)} $end={duration - t < step} style={{ left: pct(t) }}>
                                {Number.isInteger(t) && <span>{t}s</span>}
                            </Tick>
                        ))}
                        {shown.map((t) => (
                            <Diamond
                                key={t}
                                data-key="1"
                                style={{ left: pct(t) }}
                                $active={Math.abs(t - time) < 0.02}
                                $faint={!selectedIds.length}
                                title={`Keyframe at ${t}s`}
                                onClick={() => {
                                    useTimeline.getState().pause();
                                    seek(t);
                                }}
                            />
                        ))}
                        <Head style={{ left: pct(time) }} />
                        {recordNote && <Hint role="status">{recordNote}</Hint>}
                        {!recordNote && !animation.tracks.length && (
                            <Hint title={`${hint} Move the playhead, move the shape, then ${press.toLowerCase()} Keyframe again. Or ask the assistant to “make it spin”.`}>
                                {hint}
                            </Hint>
                        )}
                    </Track>
                    <Side>
                        <KeyButton onClick={addKey} disabled={!selectedIds.length} title="Record the selection here (K)">
                            <DiamondsFour size={15} weight="fill" />
                            Keyframe
                        </KeyButton>
                        <SideRow>
                            <Length title="Animation length">
                                <Input
                                    type="number"
                                    min={0.5}
                                    max={600}
                                    step={0.5}
                                    value={duration}
                                    onChange={(e) => {
                                        const v = parseFloat(e.target.value);
                                        if (v > 0) run({ type: "timeline", duration: Math.min(600, v) }, { coalesce: "timeline:duration" });
                                    }}
                                />
                                s
                            </Length>
                            <IconButton $size={24} $active={loop} title={loop ? "Looping" : "Plays once"} onClick={() => run({ type: "timeline", loop: !loop })}>
                                <Repeat size={14} />
                            </IconButton>
                            <IconButton
                                $size={24}
                                $active={recording}
                                title={recording ? "Recording…" : animation.tracks.length ? "Record the animation as a video" : "Add a keyframe first to record a video"}
                                disabled={recording || !animation.tracks.length}
                                onClick={() => void recordAnimation()}
                            >
                                <VideoCamera size={14} weight={recording ? "fill" : "regular"} color={recording ? "var(--danger)" : undefined} />
                            </IconButton>
                            <IconButton $size={24} title="Delete this keyframe" disabled={!atKey || !selectedIds.length} onClick={removeKey}>
                                <Trash size={14} />
                            </IconButton>
                        </SideRow>
                    </Side>
                    <IconButton $size={26} title="Close timeline" onClick={() => setOpen(false)} style={{ alignSelf: "flex-start" }}>
                        <X size={14} />
                    </IconButton>
                </Root>
            )}
        </AnimatePresence>
    );
}

export default Timeline;
