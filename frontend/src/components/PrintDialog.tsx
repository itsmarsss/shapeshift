import { useMemo, useState } from "react";
import styled from "styled-components";
import { DownloadSimple } from "@phosphor-icons/react";
import { Dialog } from "../account/Dialog";
import { useScene } from "../scene/store";
import { exportSTL, printableBounds, startingPrintSize } from "../scene/io";
import { Button, FieldLabel, Input, Segment, Segmented } from "./ui";

const Section = styled.div`
    display: flex;
    flex-direction: column;
    gap: 6px;
    margin-bottom: 14px;
`;

const Row = styled.div`
    display: flex;
    gap: 8px;
    align-items: center;
    flex-wrap: wrap;
`;

// Stretched across the dialog, with the choices sharing the width evenly.
const Wide = styled(Segmented)`
    display: flex;

    > * {
        flex: 1;
    }
`;

const Size = styled(Input)`
    width: 84px;
`;

const Summary = styled.p`
    margin: 0 0 14px;
    color: var(--text-muted);
    line-height: 1.5;

    b {
        color: var(--text);
        font-weight: 600;
    }
`;

const Warning = styled.p`
    margin: 0 0 14px;
    padding: 8px 10px;
    border-radius: var(--radius);
    background: var(--surface-raised);
    color: var(--text-muted);
    font-size: 12px;
    line-height: 1.4;
`;

const Note = styled.p`
    margin: 8px 0 0;
    color: var(--text-muted);
    font-size: 12px;
    line-height: 1.4;
`;

const PRESETS = [
    { label: "Small", size: 50 },
    { label: "Medium", size: 100 },
    { label: "Large", size: 150 },
];

const mm = (n: number) => `${Math.round(n)}`;

export function PrintDialog({ onClose }: { onClose: () => void }) {
    const doc = useScene((s) => s.doc);
    const selectedIds = useScene((s) => s.selectedIds);
    const selectedObjects = selectedIds.filter((id) => doc.objects.some((o) => o.id === id));
    // A scene made for printing prints whole, even with a part picked to edit.
    const [onlySelected, setOnlySelected] = useState(selectedObjects.length > 0 && !doc.printScale);
    // Null until a size is picked, so the start follows what's being printed.
    const [chosen, setSize] = useState<number | null>(null);
    const [busy, setBusy] = useState(false);

    const ids = onlySelected ? selectedObjects : [];
    const key = ids.join();
    const { objects, extent } = useMemo(() => {
        const { objects, box } = printableBounds(doc, key ? key.split(",") : []);
        return { objects, extent: box.isEmpty() ? null : box.getSize(box.min.clone()) };
    }, [doc, key]);
    const longest = extent ? Math.max(extent.x, extent.y, extent.z) || 1 : 1;
    const size = chosen ?? startingPrintSize(extent ? longest : null, doc.printScale);
    const scale = size / longest;
    const flat = objects.some((o) => o.geometry.type === "plane");
    const valid = objects.length > 0 && size >= 1 && size <= 2000;

    async function download() {
        setBusy(true);
        try {
            await exportSTL(doc, { size, ids });
            onClose();
        } finally {
            setBusy(false);
        }
    }

    return (
        <Dialog title="Export for 3D printing" width={420} onClose={onClose}>
            {selectedObjects.length > 0 && (
                <Section>
                    <FieldLabel>What to print</FieldLabel>
                    <Wide role="group" aria-label="What to print">
                        <Segment type="button" $active={!onlySelected} aria-pressed={!onlySelected} onClick={() => setOnlySelected(false)}>
                            Whole scene
                        </Segment>
                        <Segment type="button" $active={onlySelected} aria-pressed={onlySelected} onClick={() => setOnlySelected(true)}>
                            Selected ({selectedObjects.length})
                        </Segment>
                    </Wide>
                </Section>
            )}
            <Section>
                <FieldLabel>Size of the longest side</FieldLabel>
                <Row>
                    <Segmented role="group" aria-label="Size">
                        {PRESETS.map((p) => (
                            <Segment key={p.size} type="button" $active={size === p.size} aria-pressed={size === p.size} onClick={() => setSize(p.size)}>
                                {p.label}
                            </Segment>
                        ))}
                    </Segmented>
                    <Size
                        type="number"
                        min={1}
                        max={2000}
                        value={size}
                        aria-label="Size in millimeters"
                        onChange={(e) => setSize(Number(e.target.value))}
                    />
                    mm
                </Row>
            </Section>
            {extent ? (
                <Summary>
                    Prints at about{" "}
                    <b>
                        {mm(extent.x * scale)} × {mm(extent.z * scale)} × {mm(extent.y * scale)} mm
                    </b>{" "}
                    (width × depth × height), standing on the print bed.
                </Summary>
            ) : (
                <Summary>Add a shape to the scene first.</Summary>
            )}
            {flat && <Warning>Flat planes have no thickness, so they won't print. Use a thin box instead.</Warning>}
            <Button $variant="primary" disabled={!valid || busy} onClick={download}>
                <DownloadSimple size={16} />
                Download STL for printing
            </Button>
            <Note>An STL file is what 3D printers and their slicer apps open.</Note>
        </Dialog>
    );
}

export default PrintDialog;
