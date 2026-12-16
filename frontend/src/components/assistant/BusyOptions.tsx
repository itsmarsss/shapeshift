import { useMemo } from "react";
import styled from "styled-components";
import { Button } from "../ui";
import { TEMPLATES, buildTemplate } from "../../scene/templates";
import { useThumbnails } from "../../scene/useThumbnails";
import { useScene } from "../../scene/store";
import { useAssistant } from "../../assistant/store";
import { BUSY_TEMPLATES } from "../../assistant/busy";
import { quickExamples } from "../../assistant/quickCommands";
import { TemplateCard } from "../TemplateCard";
import { applyTemplate } from "../../scene/applyTemplate";

const Root = styled.div`
    display: flex;
    flex-direction: column;
    gap: 8px;
`;

const Tiles = styled.div`
    display: grid;
    grid-template-columns: repeat(3, minmax(0, 1fr));
    gap: 6px;
`;

const Examples = styled.div`
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    gap: 6px;
    color: var(--text-muted);
    font-size: 12px;
`;

const templates = BUSY_TEMPLATES.flatMap((id) => TEMPLATES.filter((t) => t.id === id));

// What works without the assistant: a few templates to start from, and two
// quick commands that run here with no prompt used.
export function BusyOptions() {
    const docs = useMemo(() => templates.map(buildTemplate), []);
    const images = useThumbnails(docs, 160, 120);
    const selected = useScene((s) => s.selectedIds.length);
    const running = useAssistant((s) => s.running);
    const quick = useAssistant((s) => s.quick);

    return (
        <Root>
            <Tiles role="group" aria-label="Templates">
                {templates.map((t, i) => (
                    <TemplateCard key={t.id} small template={t} image={images[i] ?? null} onPick={() => applyTemplate(t)} />
                ))}
            </Tiles>
            <Examples>
                <span>Quick commands:</span>
                {quickExamples(selected).map((example) => (
                    <Button key={example} type="button" $size="sm" $variant="outline" disabled={running} title="Runs right away, with no prompt used" onClick={() => quick(example)}>
                        {example}
                    </Button>
                ))}
            </Examples>
        </Root>
    );
}
