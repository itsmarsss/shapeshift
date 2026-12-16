import styled from "styled-components";
import { useScene } from "../scene/store";
import { useSettings } from "../settings/store";
import { COMPACT } from "../ui/compact";
import { formatLength, useLengthUnit } from "../ui/units";
import { useTools } from "../viewport/tools";

const Note = styled.div`
    position: absolute;
    left: var(--gap);
    bottom: calc(var(--gap) + var(--bottom-offset, 0px));
    color: var(--text-muted);
    font-size: 11px;
    font-variant-numeric: tabular-nums;
    pointer-events: none;
    z-index: 10;

    @media ${COMPACT} {
        display: none;
    }
`;

export function GridScale() {
    const step = useTools((s) => s.gridStep);
    const custom = useTools((s) => s.workplane !== null);
    const units = useLengthUnit();
    const show = useSettings((s) => s.showGrid);
    const mode = useScene((s) => s.mode);
    const snap = useScene((s) => s.snap);
    // Snap shows its steps here too, so turning it on visibly does something,
    // even with the grid hidden.
    if (mode === "render" || (!show && !snap.enabled)) return null;
    const parts = [
        ...(show ? [`Grid ${formatLength(step, units)}`] : []),
        ...(show && custom ? ["building on a face"] : []),
        ...(snap.enabled ? [`Snap ${formatLength(snap.translate, units)} / ${Math.round((snap.rotate * 180) / Math.PI)}°`] : []),
    ];
    return (
        <Note data-grid-scale>
            {parts.join(" · ")}
        </Note>
    );
}
