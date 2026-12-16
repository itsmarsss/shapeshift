import { useEffect, useState } from "react";
import styled from "styled-components";
import { TrayArrowDown } from "@phosphor-icons/react";
import { addModelFile, filesToAdd } from "../scene/addModel";

// Dropping a model file anywhere on the editor adds it to the scene. Without
// this the browser would leave the editor to show the file. Drops that
// something else took (an image on the assistant's box) are left alone.

const Overlay = styled.div`
    position: absolute;
    inset: 12px;
    z-index: 96;
    display: flex;
    align-items: center;
    justify-content: center;
    border: 2px dashed var(--accent);
    border-radius: var(--radius-lg);
    background: var(--accent-soft);
    pointer-events: none !important;

    > div {
        display: flex;
        align-items: center;
        gap: 8px;
        padding: 10px 16px;
        background: var(--surface);
        border: 1px solid var(--border-strong);
        border-radius: var(--radius-lg);
        color: var(--text);
        font-weight: 500;
    }
`;

const carriesFiles = (e: DragEvent) => !!e.dataTransfer && [...e.dataTransfer.types].includes("Files");

export function ModelDrop() {
    const [over, setOver] = useState(false);
    useEffect(() => {
        // Drag events don't say reliably when a drag has left the window, so
        // the hint goes once they stop coming.
        let timer: ReturnType<typeof setTimeout> | undefined;
        const onOver = (e: DragEvent) => {
            if (e.defaultPrevented || !carriesFiles(e)) return;
            e.preventDefault();
            e.dataTransfer!.dropEffect = "copy";
            setOver(true);
            clearTimeout(timer);
            timer = setTimeout(() => setOver(false), 150);
        };
        const onDrop = (e: DragEvent) => {
            if (e.defaultPrevented || !carriesFiles(e)) return;
            e.preventDefault();
            clearTimeout(timer);
            setOver(false);
            void (async () => {
                for (const file of filesToAdd([...e.dataTransfer!.files])) await addModelFile(file);
            })();
        };
        window.addEventListener("dragover", onOver);
        window.addEventListener("drop", onDrop);
        return () => {
            clearTimeout(timer);
            window.removeEventListener("dragover", onOver);
            window.removeEventListener("drop", onDrop);
        };
    }, []);
    if (!over) return null;
    return (
        <Overlay aria-hidden>
            <div>
                <TrayArrowDown size={18} />
                Drop a model file to add it
            </div>
        </Overlay>
    );
}
