import { useMemo } from "react";
import styled from "styled-components";
import { Dialog } from "../account/Dialog";
import { TEMPLATES, buildTemplate, type Template } from "../scene/templates";
import { useThumbnails } from "../scene/useThumbnails";
import { useUI } from "../ui/store";
import { TemplateCard } from "./TemplateCard";
import { applyTemplate } from "../scene/applyTemplate";

const Note = styled.p`
    margin: 0 0 14px;
    color: var(--text-muted);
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
    const close = () => setShow(false);

    function pick(template: Template) {
        applyTemplate(template);
        close();
    }

    return (
        <Dialog title="Start from a template" width={620} onClose={close}>
            <Note>Pick one to build on. It replaces what's in your scene, and undo brings it back.</Note>
            <Grid>
                {TEMPLATES.map((t, i) => (
                    <TemplateCard key={t.id} template={t} image={images[i]} onPick={() => pick(t)} />
                ))}
            </Grid>
        </Dialog>
    );
}

export default TemplatesDialog;
