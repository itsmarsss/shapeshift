import { useEffect, useMemo } from "react";
import styled from "styled-components";
import { Dialog } from "../account/Dialog";
import { PRINT_TEMPLATES, TEMPLATES, buildTemplate, type Template } from "../scene/templates";
import { useThumbnails } from "../scene/useThumbnails";
import { loadCsg, useCsg } from "../scene/csg";
import { useUI } from "../ui/store";
import { openTemplate } from "../ui/openTemplate";
import { TemplateCard } from "./TemplateCard";

const Note = styled.p`
    margin: 0 0 14px;
    color: var(--text-muted);
`;

const Heading = styled.h3`
    margin: 18px 0 4px;
    font-size: 13px;
    font-weight: 600;

    &:first-of-type {
        margin-top: 0;
    }
`;

const Lead = styled.p`
    margin: 0 0 10px;
    color: var(--text-muted);
    font-size: 12px;
`;

const Grid = styled.div`
    display: grid;
    // Two across on a phone, so the list is a glance rather than a scroll.
    grid-template-columns: repeat(auto-fill, minmax(148px, 1fr));
    gap: 12px;
`;

export function TemplatesDialog() {
    const setShow = useUI((s) => s.setShowTemplates);
    const docs = useMemo(() => TEMPLATES.map(buildTemplate), []);
    const images = useThumbnails(docs);
    // Things to print show their holes, so their pictures wait for the
    // library that cuts them.
    const csg = useCsg((s) => s.ready);
    useEffect(() => void loadCsg(), []);
    const printDocs = useMemo(() => (csg ? PRINT_TEMPLATES.map(buildTemplate) : []), [csg]);
    const printImages = useThumbnails(printDocs);
    const close = () => setShow(false);

    function pick(template: Template) {
        close();
        openTemplate(template);
    }

    const cards = (list: Template[], pictures: (string | null)[]) => (
        <Grid>
            {list.map((t, i) => (
                <TemplateCard key={t.id} template={t} image={pictures[i] ?? null} onPick={() => pick(t)} />
            ))}
        </Grid>
    );

    return (
        <Dialog title="Start from a template" width={620} onClose={close}>
            <Note>Pick one to build on. It replaces what's in your scene, and undo brings it back.</Note>
            <Heading>Scenes</Heading>
            {cards(TEMPLATES, images)}
            <Heading>Things to print</Heading>
            <Lead>Ready for a 3D printer. Make them yours, then pick Export for 3D printing in the File menu.</Lead>
            {cards(PRINT_TEMPLATES, printImages)}
        </Dialog>
    );
}

export default TemplatesDialog;
