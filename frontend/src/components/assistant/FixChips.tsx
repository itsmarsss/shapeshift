import { useDeferredValue, useMemo, useState } from "react";
import styled from "styled-components";
import { Button, TextButton } from "../ui";
import { useScene, type SceneState } from "../../scene/store";
import { useAssistant } from "../../assistant/store";
import { fixChips, fixCommands, type FixChip } from "../../assistant/fixes";

type Entry = SceneState["past"][number];

const Row = styled.div`
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    gap: 6px;
    font-size: 12px;
    color: var(--text-muted);
`;

const Chip = styled(Button).attrs({ type: "button", $size: "sm", $variant: "outline" })`
    b {
        color: var(--accent);
        font-weight: 500;
    }
`;

/**
 * Problems in what a reply built, each with a Fix that is one undo step.
 * Checked again whenever the scene changes, so a chip goes once it's fixed
 * (here or by hand) and comes back if the fix is undone.
 */
export function FixChips({ touched }: { touched: string[] }) {
    // Deferred, so dragging a part doesn't wait on the checks.
    const doc = useDeferredValue(useScene((s) => s.doc));
    const chips = useMemo(() => fixChips(doc, touched), [doc, touched]);
    const top = useScene((s) => s.past[s.past.length - 1]);
    // A reply still building would fold the fix into its own undo step.
    const running = useAssistant((s) => s.running);
    const [fixed, setFixed] = useState<{ label: string; entry: Entry } | null>(null);

    function fix(chip: FixChip) {
        if (useAssistant.getState().running) return;
        const scene = useScene.getState();
        const commands = fixCommands(scene.doc, touched, chip.kind);
        if (!commands.length) return;
        scene.run(commands, { select: false });
        const after = useScene.getState();
        setFixed({ label: chip.label, entry: after.past[after.past.length - 1] });
    }

    const justFixed = fixed && top === fixed.entry ? fixed : null;
    if (!chips.length && !justFixed) return null;
    return (
        <Row>
            {chips.map((chip) => (
                <Chip key={chip.kind} title={chip.tip} disabled={running} onClick={() => fix(chip)}>
                    {chip.label} · <b>Fix</b>
                </Chip>
            ))}
            {justFixed && (
                <span role="status">
                    Fixed {justFixed.label}.{" "}
                    <TextButton $size="sm" type="button" onClick={() => useScene.getState().undo()}>
                        Undo
                    </TextButton>
                </span>
            )}
        </Row>
    );
}
