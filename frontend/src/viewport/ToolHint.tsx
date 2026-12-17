import styled from "styled-components";
import { Button } from "../components/ui";
import { useScene } from "../scene/store";
import { COMPACT, useCompact } from "../ui/compact";
import { useInspectorVisible } from "../ui/inspector";
import { useTools } from "./tools";

const Bar = styled.div<{ $below: boolean }>`
    position: absolute;
    // Under the selected shape's bar when that shows, which sits in the same spot.
    top: ${(p) => (p.$below ? "calc(var(--gap) + 56px)" : "var(--gap)")};
    left: 50%;
    transform: translateX(-50%);
    z-index: 5;
    display: flex;
    align-items: center;
    gap: 10px;
    padding: 4px 4px 4px 12px;
    border: 1px solid var(--border);
    border-radius: var(--radius);
    background: var(--surface);
    color: var(--text);
    font-size: 13px;
    white-space: nowrap;

    // Phones keep the view cube in the top right, so the hint keeps left of it.
    @media ${COMPACT} {
        left: var(--gap);
        right: calc(var(--gap) + 100px);
        transform: none;
        justify-content: space-between;
        white-space: normal;
    }
`;

// What to do next while the workplane or ruler tool is on, since neither
// changes anything on screen until you click.
export function ToolHint() {
    const tool = useTools((s) => s.tool);
    const points = useTools((s) => s.ruler.length);
    const previewing = useScene((s) => s.mode === "render");
    const compact = useCompact();
    const inspector = useInspectorVisible();
    // The selected shape's bar (or its points' bar) takes the top middle too.
    const bar = useScene((s) => (s.selectedIds.length !== 1 ? null : s.mode));
    if (tool === "select" || previewing) return null;
    const text =
        tool === "workplane"
            ? "Click a face to build on it"
            : points === 1
              ? "Now click the second point"
              : points === 2
                ? "Click to start a new measurement"
                : "Click two points to measure";
    return (
        <Bar role="status" data-tool-hint $below={!compact && (bar === "edit" || (bar === "object" && !inspector))}>
            {text}
            <Button $size="sm" $variant="outline" onClick={() => useTools.getState().setTool("select")}>
                {tool === "workplane" ? "Cancel" : "Done"}
            </Button>
        </Bar>
    );
}
