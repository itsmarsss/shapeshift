import { useEffect, useRef, useState, type CSSProperties } from "react";
import { TextButton } from "../ui";
import styled from "styled-components";
import { CaretDown, Check, WarningCircle } from "@phosphor-icons/react";
import type { Activity } from "../../assistant/executor";
import { useScene } from "../../scene/store";

const COLLAPSED = 5;

const List = styled.ul`
    list-style: none;
    margin: 0;
    padding: 4px 0;
    border-left: 1px solid var(--border-strong);
    display: flex;
    flex-direction: column;
`;

const Row = styled.li<{ $ok: boolean }>`
    display: grid;
    // The color dot sits right after its label, not at the far edge.
    grid-template-columns: 16px auto auto 1fr;
    align-items: start;
    gap: 6px;
    padding: 2px 0 2px 10px;
    color: ${(p) => (p.$ok ? "var(--text-muted)" : "var(--text)")};
    font-size: 12px;
    line-height: 18px;

    // New lines come in one after another, in step with the shapes in the scene.
    @media (prefers-reduced-motion: no-preference) {
        &[data-new] {
            animation: row-in 0.25s ease-out backwards;
            animation-delay: calc(var(--n) * 70ms);
        }
    }
    @keyframes row-in {
        from {
            opacity: 0;
            transform: translateX(-4px);
        }
    }

    svg {
        margin-top: 2px;
        color: ${(p) => (p.$ok ? "var(--success)" : "var(--danger)")};
    }
`;

const Label = styled.span`
    min-width: 0;
    text-align: left;
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
`;

const LinkLabel = styled(Label).attrs({ as: "button" })`
    padding: 0;
    border: 0;
    background: none;
    color: inherit;
    font: inherit;
    cursor: pointer;

    &:hover {
        color: var(--text);
        text-decoration: underline;
        text-decoration-color: var(--border-strong);
        text-underline-offset: 2px;
    }
`;

const ErrorText = styled.div`
    grid-column: 2 / 5;
    color: var(--text-faint);
    white-space: normal;
`;

const Swatch = styled.span<{ $color: string }>`
    width: 10px;
    height: 10px;
    margin-top: 4px;
    border-radius: 50%;
    background: ${(p) => p.$color};
    // Visible on either theme, so white and black dots don't vanish.
    box-shadow: inset 0 0 0 1px var(--border-strong);
`;

const Shot = styled.button<{ $open: boolean }>`
    grid-column: 2 / 5;
    margin: 4px 0 2px;
    padding: 0;
    border: 1px solid var(--border);
    border-radius: 6px;
    overflow: hidden;
    background: var(--bg);
    width: ${(p) => (p.$open ? "100%" : "120px")};
    transition: width 0.15s ease;
    cursor: zoom-${(p) => (p.$open ? "out" : "in")};

    img {
        display: block;
        width: 100%;
    }
`;

function Snapshot({ src, label }: { src: string; label: string }) {
    const [open, setOpen] = useState(false);
    return (
        <Shot type="button" $open={open} onClick={() => setOpen((v) => !v)} title={open ? "Shrink" : "Enlarge"}>
            <img src={src} alt={label} />
        </Shot>
    );
}

const More = styled(TextButton).attrs({ $size: "sm" })`
    gap: 4px;
    margin: 2px 0 0 10px;
`;

export function ActivityList({ activities }: { activities: Activity[] }) {
    const [open, setOpen] = useState(false);
    // Collapsed, the list keeps the first few lines and every failure, in the
    // order they happened, so opening it never reshuffles what was there.
    const shown = open || activities.length <= COLLAPSED + 1 ? activities : activities.filter((a, i) => i < COLLAPSED || !a.ok);
    const hidden = activities.length - shown.length;
    const objectIds = useScene((s) => s.doc.objects.map((o) => o.id).join(" "));
    const select = useScene((s) => s.select);
    const exists = (id?: string) => !!id && objectIds.split(" ").includes(id);
    // Lines already shown don't animate again.
    const seen = useRef(new Set<string>());
    const fresh = shown.filter((a) => !seen.current.has(a.id)).map((a) => a.id);
    useEffect(() => {
        for (const a of activities) seen.current.add(a.id);
    }, [activities]);

    return (
        <List>
            {shown.map((a) => (
                <Row key={a.id} $ok={a.ok} data-new={fresh.includes(a.id) || undefined} style={{ "--n": Math.max(0, fresh.indexOf(a.id)) } as CSSProperties}>
                    {a.ok ? <Check size={12} weight="bold" /> : <WarningCircle size={13} weight="fill" />}
                    {exists(a.target) ? (
                        <LinkLabel type="button" title={`Select · ${a.label}`} onClick={() => select(a.target!)}>
                            {a.label}
                        </LinkLabel>
                    ) : (
                        <Label title={a.label}>{a.label}</Label>
                    )}
                    {a.color ? <Swatch $color={a.color} title={a.color} /> : <span />}
                    <span />
                    {a.error && <ErrorText>{a.error}</ErrorText>}
                    {a.image && <Snapshot src={a.image} label={a.label} />}
                </Row>
            ))}
            {hidden > 0 && (
                <li>
                    <More onClick={() => setOpen(true)}>
                        <CaretDown size={11} weight="bold" />
                        {hidden} more
                    </More>
                </li>
            )}
        </List>
    );
}
