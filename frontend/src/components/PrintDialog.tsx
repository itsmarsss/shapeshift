import { useEffect, useMemo, useRef, useState } from "react";
import styled from "styled-components";
import { ArrowLeft, Check, DownloadSimple, Printer, WarningCircle, X } from "@phosphor-icons/react";
import { Dialog } from "../account/Dialog";
import { useScene } from "../scene/store";
import { exportSTL, printableBounds, startingPrintSize } from "../scene/io";
import { printCheck, type PrintProblem } from "../scene/printCheck";
import { dropToFloor } from "../scene/selection";
import { frameSelection } from "../viewport/frame";
import { COMPACT } from "../ui/compact";
import { toast } from "../ui/toast";
import { Button, FieldLabel, IconButton, Input, Segment, Segmented } from "./ui";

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

const Problems = styled.ul`
    list-style: none;
    margin: 0 0 14px;
    padding: 0;
    border: 1px solid var(--border);
    border-radius: var(--radius);

    li {
        display: flex;
        gap: 10px;
        padding: 10px 12px;
    }
    li + li {
        border-top: 1px solid var(--border);
    }
    svg.mark {
        flex: none;
        margin-top: 1px;
        color: var(--warning);
    }
    b {
        display: block;
        font-weight: 600;
    }
    p {
        margin: 2px 0 8px;
        color: var(--text-muted);
        font-size: 12px;
        line-height: 1.4;
    }
`;

const Ready = styled.p`
    display: flex;
    align-items: center;
    gap: 6px;
    margin: 0 0 14px;
    color: var(--text-muted);

    svg {
        color: var(--success);
    }
`;

const Steps = styled.ol`
    margin: 0 0 14px;
    padding-left: 20px;
    line-height: 1.5;

    li + li {
        margin-top: 6px;
    }
    span {
        color: var(--text-muted);
    }
`;

const Muted = styled.p`
    margin: 0 0 16px;
    color: var(--text-muted);
    line-height: 1.5;
`;

const Actions = styled.div`
    display: flex;
    gap: 8px;
    justify-content: space-between;

    button {
        height: 40px;
    }
`;

// The dialog tucked away while someone looks at a part in the scene.
const Tucked = styled.div`
    position: fixed;
    left: 50%;
    bottom: calc(var(--gap, 12px) * 2 + var(--bottom-offset, 0px) + env(safe-area-inset-bottom, 0px));
    translate: -50% 0;
    z-index: 900;
    display: flex;
    align-items: center;
    gap: 4px;
    padding: 4px 4px 4px 12px;
    background: var(--surface);
    border: 1px solid var(--border);
    border-radius: 12px;
    box-shadow: 0 8px 24px rgba(0, 0, 0, 0.12);
    white-space: nowrap;

    span {
        display: flex;
        align-items: center;
        gap: 8px;
        padding-right: 8px;
        font-weight: 600;
    }

    // Phones keep the selection bar at the bottom, so this goes up top.
    @media ${COMPACT} {
        bottom: auto;
        top: calc(var(--topbar, 48px) + var(--gap, 12px));
    }
`;

const PRESETS = [
    { label: "Small", size: 50 },
    { label: "Medium", size: 100 },
    { label: "Large", size: 150 },
];

const mm = (n: number) => `${Math.round(n)}`;

// Lowers the pieces onto the floor, with an Undo in case that wasn't wanted.
function dropDown(pieces: string[][]) {
    if (dropToFloor(pieces)) toast("Dropped to the floor.", { label: "Undo", run: () => useScene.getState().undo() });
}

export function PrintDialog({ onClose }: { onClose: () => void }) {
    const doc = useScene((s) => s.doc);
    // What was selected when it opened. "Show me" changes the selection, and
    // that mustn't change what gets printed.
    const [picked] = useState(() => {
        const s = useScene.getState();
        return s.selectedIds.filter((id) => s.doc.objects.some((o) => o.id === id));
    });
    const selectedObjects = picked.filter((id) => doc.objects.some((o) => o.id === id));
    // A scene made for printing prints whole, even with a part picked to edit.
    const [onlySelected, setOnlySelected] = useState(selectedObjects.length > 0 && !doc.forPrint);
    // Null until a size is picked, so the start follows what's being printed.
    const [chosen, setSize] = useState<number | null>(null);
    const [busy, setBusy] = useState(false);
    const [step, setStep] = useState<"setup" | "tucked" | "done">("setup");
    // Once tucked away, keyboard focus goes to Back to print rather than the page.
    const back = useRef<HTMLButtonElement>(null);
    useEffect(() => {
        if (step === "tucked") back.current?.focus();
    }, [step]);

    const only = onlySelected && selectedObjects.length > 0;
    const ids = only ? selectedObjects : [];
    const key = ids.join();
    const { objects, extent } = useMemo(() => {
        const { objects, box } = printableBounds(doc, key ? key.split(",") : []);
        return { objects, extent: box.isEmpty() ? null : box.getSize(box.min.clone()) };
    }, [doc, key]);
    const longest = extent ? Math.max(extent.x, extent.y, extent.z) || 1 : 1;
    const size = chosen ?? startingPrintSize(extent ? longest : null, doc.forPrint);
    const scale = size / longest;
    const flat = objects.some((o) => o.geometry.type === "plane");
    const solid = objects.some((o) => o.geometry.type !== "plane");
    const valid = objects.length > 0 && size >= 1 && size <= 2000;
    const checking = valid && step === "setup";
    const problems = useMemo(() => (checking ? printCheck(doc, objects, size) : []), [doc, objects, size, checking]);

    async function download() {
        setBusy(true);
        try {
            await exportSTL(doc, { size, ids });
            setStep("done");
        } finally {
            setBusy(false);
        }
    }

    function show(problem: PrintProblem) {
        useScene.getState().selectMany(problem.ids);
        setStep("tucked");
        frameSelection();
    }

    if (step === "tucked")
        return (
            <Tucked role="region" aria-label="Print check">
                <span>
                    <Printer size={16} />
                    Print check
                </span>
                <Button ref={back} $variant="primary" $size="sm" onClick={() => setStep("setup")}>
                    <ArrowLeft size={14} />
                    Back to print
                </Button>
                <IconButton title="Close" $size={24} onClick={onClose}>
                    <X size={14} />
                </IconButton>
            </Tucked>
        );

    if (step === "done")
        return (
            <Dialog title="Export for 3D printing" width={420} onClose={onClose}>
                <Muted>Your STL file is in your downloads.</Muted>
                <FieldLabel>What next?</FieldLabel>
                <Steps>
                    <li>
                        Open the file in a slicer app.
                        <br />
                        <span>Bambu Studio, PrusaSlicer and Cura are free.</span>
                    </li>
                    <li>
                        Slice it.
                        <br />
                        <span>The slicer turns your model into steps for the printer.</span>
                    </li>
                    <li>Send it to your printer and print.</li>
                </Steps>
                <Muted>No printer? Try your library or makerspace.</Muted>
                <Actions>
                    <Button onClick={() => setStep("setup")}>
                        <ArrowLeft size={16} />
                        Back
                    </Button>
                    <Button $variant="primary" onClick={onClose}>
                        Done
                    </Button>
                </Actions>
            </Dialog>
        );

    return (
        <Dialog title="Export for 3D printing" width={420} onClose={onClose}>
            {picked.length > 0 && (
                <Section>
                    <FieldLabel>What to print</FieldLabel>
                    <Wide role="group" aria-label="What to print">
                        <Segment type="button" $active={!only} aria-pressed={!only} onClick={() => setOnlySelected(false)}>
                            Whole scene
                        </Segment>
                        <Segment type="button" $active={only} aria-pressed={only} disabled={!selectedObjects.length} onClick={() => setOnlySelected(true)}>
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
            {problems.length > 0 ? (
                <Problems aria-label="Print check">
                    {problems.map((p) => (
                        <li key={p.kind}>
                            <WarningCircle className="mark" size={16} weight="bold" />
                            <div>
                                <b>{p.title}</b>
                                <p>{p.detail}</p>
                                <Row>
                                    <Button $variant="outline" $size="sm" onClick={() => show(p)}>
                                        Show me
                                    </Button>
                                    {p.drop && (
                                        <Button $variant="outline" $size="sm" onClick={() => dropDown(p.drop!)}>
                                            Drop to floor
                                        </Button>
                                    )}
                                </Row>
                            </div>
                        </li>
                    ))}
                </Problems>
            ) : (
                valid &&
                solid && (
                    <Ready>
                        <Check size={16} weight="bold" />
                        Ready to print
                    </Ready>
                )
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
