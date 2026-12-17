import styled from "styled-components";

// A 0 to 1 (or so) setting as a slider with its value beside it, one per row:
// see-through, metal, corner roundness. Changes run live while dragging;
// `onCommit` ends the undo step when it's let go.

const SliderRow = styled.label<{ $wide?: boolean }>`
    display: grid;
    grid-template-columns: ${(p) => (p.$wide ? "112px" : "76px")} 1fr 40px;
    align-items: center;
    gap: 8px;
    min-height: 28px;
    color: var(--text-muted);
    font-size: 12px;

    input {
        width: 100%;
        margin: 0;
        accent-color: var(--accent);
    }
    output {
        text-align: right;
        font-variant-numeric: tabular-nums;
    }
`;

const percent = (v: number) => `${Math.round(v * 100)}%`;

export function Slider({
    label,
    title,
    wide,
    value,
    min = 0,
    max = 1,
    step = 0.05,
    format = percent,
    onChange,
    onCommit,
}: {
    label: string;
    title?: string;
    // Room for a longer label.
    wide?: boolean;
    value: number;
    min?: number;
    max?: number;
    step?: number;
    format?: (v: number) => string;
    onChange: (v: number) => void;
    onCommit: () => void;
}) {
    return (
        <SliderRow title={title} $wide={wide}>
            {label}
            <input
                type="range"
                min={min}
                max={max}
                step={step}
                value={value}
                onChange={(e) => onChange(Number(e.target.value))}
                onPointerUp={onCommit}
                onKeyUp={onCommit}
                onBlur={onCommit}
            />
            <output>{format(value)}</output>
        </SliderRow>
    );
}
