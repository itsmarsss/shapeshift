import styled from "styled-components";
import { Button } from "../components/ui";
import { useScene } from "../scene/store";
import { useTools } from "./tools";

const Bar = styled.div`
    position: absolute;
    top: var(--gap);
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
`;

// What to do next while the workplane or ruler tool is on, since neither
// changes anything on screen until you click.
export function ToolHint() {
    const tool = useTools((s) => s.tool);
    const points = useTools((s) => s.ruler.length);
    const previewing = useScene((s) => s.mode === "render");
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
        <Bar role="status" data-tool-hint>
            {text}
            <Button $size="sm" $variant="outline" onClick={() => useTools.getState().setTool("select")}>
                {tool === "workplane" ? "Cancel" : "Done"}
            </Button>
        </Bar>
    );
}
