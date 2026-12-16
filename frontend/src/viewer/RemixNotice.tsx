import { useEffect } from "react";
import { createRoot } from "react-dom/client";
import styled from "styled-components";
import { X } from "@phosphor-icons/react";
import { Button, IconButton } from "../components/ui";
import { useScene } from "../scene/store";

const Box = styled.div`
    position: fixed;
    top: calc(var(--topbar, 48px) + 12px + env(safe-area-inset-top, 0px));
    left: 50%;
    transform: translateX(-50%);
    z-index: 1000;
    width: max-content;
    max-width: calc(100% - 24px);
    display: flex;
    align-items: center;
    gap: 10px;
    padding: 8px 8px 8px 14px;
    border-radius: var(--radius-lg, 12px);
    border: 1px solid var(--border-strong);
    background: var(--surface);
    color: var(--text);
    font: 13px/1.4 -apple-system, BlinkMacSystemFont, "Segoe UI", system-ui, sans-serif;
    box-shadow: 0 8px 24px rgba(0, 0, 0, 0.18);
`;

function Notice({ title, close }: { title: string; close: () => void }) {
    useEffect(() => {
        // Gone after a while, or as soon as the scene changes: after another
        // edit, Undo would take back that edit instead.
        const timer = setTimeout(close, 12_000);
        const stop = useScene.subscribe((s, prev) => s.doc !== prev.doc && close());
        return () => {
            clearTimeout(timer);
            stop();
        };
    }, [close]);
    return (
        <Box role="status">
            <span>{title ? `Opened ${title}.` : "Opened the remix."} Your old scene is one Undo away.</span>
            <Button
                $variant="outline"
                onClick={() => {
                    close();
                    useScene.getState().undo();
                }}
            >
                Undo
            </Button>
            <IconButton title="Close" onClick={close}>
                <X size={14} />
            </IconButton>
        </Box>
    );
}

// Tells someone who remixed a scene over their own work that it's not lost.
export function showRemixNotice(title: string) {
    const host = document.createElement("div");
    document.body.append(host);
    const root = createRoot(host);
    let open = true;
    const close = () => {
        if (!open) return;
        open = false;
        // After the current update, since it can be called while the editor renders.
        setTimeout(() => {
            root.unmount();
            host.remove();
        });
    };
    root.render(<Notice title={title} close={close} />);
}
