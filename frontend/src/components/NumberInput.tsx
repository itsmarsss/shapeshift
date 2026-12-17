import { useRef, useState, type InputHTMLAttributes, type KeyboardEvent, type PointerEvent as ReactPointerEvent } from "react";
import styled from "styled-components";
import { Input } from "./ui";

const round = (n: number) => Math.round(n * 1000) / 1000;
const clamp = (n: number, min = -Infinity, max = Infinity) => Math.min(max, Math.max(min, n));

// No browser up/down arrows: they crowd the number in narrow fields.
const NumberField = styled(Input)`
    appearance: textfield;
    -moz-appearance: textfield;
    &::-webkit-outer-spin-button,
    &::-webkit-inner-spin-button {
        -webkit-appearance: none;
        margin: 0;
    }
`;

const Wrap = styled.div`
    position: relative;

    input {
        padding-left: 22px;
    }
`;

// A letter inside the field (X, Y, Z). Drag it sideways to change the number.
const Handle = styled.span`
    position: absolute;
    left: 0;
    top: 0;
    bottom: 0;
    width: 20px;
    display: grid;
    place-items: center;
    padding-left: 2px;
    font-size: 11px;
    font-weight: 600;
    cursor: ew-resize;
    touch-action: none;
    user-select: none;
`;

// A typed draft, and the value it was typed over. Once the real value moves
// away from that (undo, a drag in the view), the field shows the real value.
type Draft = { text: string; base: number };

export function NumberInput({
    value,
    step,
    min,
    max,
    label,
    prefix,
    prefixColor,
    onChange,
    onCommit,
}: {
    value: number;
    step: number;
    min?: number;
    max?: number;
    label?: string;
    // A short tag inside the field, like an axis letter, that scrubs the value.
    prefix?: string;
    prefixColor?: string;
    onChange: (v: number) => void;
    onCommit?: () => void;
}) {
    const [draft, setDraft] = useState<Draft | null>(null);
    const atFocus = useRef(value);
    const reverting = useRef(false);
    const shown = draft && round(draft.base) === round(value) ? draft.text : String(round(value));

    function finish(text: string) {
        setDraft(null);
        if (reverting.current) {
            reverting.current = false;
        } else {
            const n = parseFloat(text);
            if (Number.isFinite(n) && round(clamp(n, min, max)) !== round(value)) onChange(clamp(n, min, max));
        }
        onCommit?.();
    }

    function onKeyDown(e: KeyboardEvent<HTMLInputElement>) {
        if (e.key === "Enter") e.currentTarget.blur();
        if (e.key === "Escape") {
            if (round(atFocus.current) !== round(value)) onChange(atFocus.current);
            reverting.current = true;
            e.currentTarget.blur();
        }
    }

    function scrub(e: ReactPointerEvent<HTMLSpanElement>) {
        if (e.button !== 0) return;
        e.preventDefault();
        const el = e.currentTarget;
        el.setPointerCapture(e.pointerId);
        const x0 = e.clientX;
        const v0 = value;
        // One step every 4 pixels.
        const move = (ev: PointerEvent) => {
            const n = clamp(round(v0 + Math.round((ev.clientX - x0) / 4) * step), min, max);
            onChange(n);
        };
        const up = () => {
            el.removeEventListener("pointermove", move);
            el.removeEventListener("pointerup", up);
            el.removeEventListener("pointercancel", up);
            onCommit?.();
        };
        el.addEventListener("pointermove", move);
        el.addEventListener("pointerup", up);
        el.addEventListener("pointercancel", up);
    }

    const input = (
        <NumberField
            type="number"
            aria-label={label}
            step={step}
            min={min}
            max={max}
            value={shown}
            onFocus={() => {
                atFocus.current = value;
                reverting.current = false;
            }}
            onChange={(e) => {
                const text = e.target.value;
                const n = parseFloat(text);
                // Only apply numbers that are allowed as they are, so typing
                // "0.5" doesn't flatten the shape at "0" on the way.
                const ok = Number.isFinite(n) && n === clamp(n, min, max);
                setDraft({ text, base: ok ? n : value });
                if (ok) onChange(n);
            }}
            onKeyDown={onKeyDown}
            onBlur={(e) => finish(e.target.value)}
        />
    );
    if (!prefix) return input;
    return (
        <Wrap>
            <Handle aria-hidden style={{ color: prefixColor }} title="Drag to change" onPointerDown={scrub}>
                {prefix}
            </Handle>
            {input}
        </Wrap>
    );
}

// A text field that can be emptied while typing. Good text is applied as it's
// typed (or on leaving the field, when not `live`); empty or refused text goes
// back to the last good value when the field is left.
export function TextField({
    value,
    onChange,
    onCommit,
    problem,
    onProblem,
    live = true,
    ...rest
}: {
    value: string;
    onChange: (v: string) => void;
    onCommit?: () => void;
    // Why a value can't be used, or null when it can.
    problem?: (v: string) => string | null;
    onProblem?: (why: string | null) => void;
    live?: boolean;
} & Omit<InputHTMLAttributes<HTMLInputElement>, "value" | "onChange">) {
    const [draft, setDraft] = useState<{ text: string; base: string } | null>(null);
    const shown = draft && draft.base === value ? draft.text : value;
    const check = (text: string) => (text.trim() ? (problem?.(text) ?? null) : "");

    return (
        <Input
            {...rest}
            value={shown}
            onChange={(e) => {
                const text = e.target.value;
                const why = check(text);
                onProblem?.(why || null);
                const apply = live && why === null && text !== value;
                setDraft({ text, base: apply ? text : value });
                if (apply) onChange(text);
            }}
            onKeyDown={(e) => {
                if (e.key === "Enter") e.currentTarget.blur();
                rest.onKeyDown?.(e);
            }}
            onBlur={(e) => {
                if (!live && draft && check(draft.text) === null && draft.text !== value) onChange(draft.text);
                setDraft(null);
                onProblem?.(null);
                onCommit?.();
                rest.onBlur?.(e);
            }}
        />
    );
}
