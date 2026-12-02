import styled from "styled-components";
import { Lightbulb, Stack } from "@phosphor-icons/react";
import { useShallow } from "zustand/react/shallow";
import { useScene } from "../scene/store";
import { SHAPE_ICONS } from "./shapeIcons";

// Everything in the scene, by name, grouped the way it was built. Click to
// select, shift-click to add or remove one, click a group to select all of it.

const List = styled.div`
    display: flex;
    flex-direction: column;
    gap: 1px;
    max-height: 44vh;
    overflow-y: auto;
    margin: 0 -6px;
`;

const Row = styled.button<{ $selected: boolean; $depth: number }>`
    display: flex;
    align-items: center;
    gap: 8px;
    height: 30px;
    padding: 0 8px 0 ${(p) => 8 + p.$depth * 16}px;
    border: 0;
    border-radius: var(--radius);
    background: ${(p) => (p.$selected ? "var(--accent-soft)" : "transparent")};
    color: ${(p) => (p.$selected ? "var(--accent)" : "var(--text)")};
    font: inherit;
    text-align: left;
    cursor: pointer;

    &:hover {
        background: ${(p) => (p.$selected ? "var(--accent-soft)" : "var(--surface-hover)")};
    }
    svg {
        flex-shrink: 0;
        color: ${(p) => (p.$selected ? "var(--accent)" : "var(--text-muted)")};
    }
    span {
        flex: 1;
        min-width: 0;
        overflow: hidden;
        text-overflow: ellipsis;
        white-space: nowrap;
    }
    small {
        color: var(--text-faint);
        font-size: 11px;
    }
`;

export function ObjectList() {
    const objects = useScene((s) => s.doc.objects);
    const lights = useScene((s) => s.doc.lights);
    const selectedIds = useScene(useShallow((s) => s.selectedIds));
    const select = useScene((s) => s.select);
    const selectMany = useScene((s) => s.selectMany);
    if (!objects.length && !lights.length) return null;

    // Groups keep their first-seen order; loose shapes follow.
    const groups = new Map<string, typeof objects>();
    const loose: typeof objects = [];
    for (const o of objects) {
        if (!o.group) loose.push(o);
        else groups.set(o.group, [...(groups.get(o.group) ?? []), o]);
    }
    const pick = (id: string, e: React.MouseEvent) => (e.shiftKey ? select(id, { toggle: true }) : select(id));

    return (
        <List role="listbox" aria-label="Objects">
            {[...groups].map(([group, members]) => {
                const whole = members.every((o) => selectedIds.includes(o.id));
                return (
                    <div key={group}>
                        <Row type="button" role="option" aria-selected={whole} $selected={whole} $depth={0} title={`Select all of ${group}`} onClick={() => selectMany(members.map((o) => o.id))}>
                            <Stack size={15} />
                            <span>{group}</span>
                            <small>{members.length}</small>
                        </Row>
                        {members.map((o) => {
                            const Icon = SHAPE_ICONS[o.geometry.type as keyof typeof SHAPE_ICONS] ?? SHAPE_ICONS.box;
                            return (
                                <Row key={o.id} type="button" role="option" aria-selected={selectedIds.includes(o.id)} $selected={selectedIds.includes(o.id)} $depth={1} onClick={(e) => pick(o.id, e)}>
                                    <Icon size={15} />
                                    <span>{o.name}</span>
                                </Row>
                            );
                        })}
                    </div>
                );
            })}
            {loose.map((o) => {
                const Icon = SHAPE_ICONS[o.geometry.type as keyof typeof SHAPE_ICONS] ?? SHAPE_ICONS.box;
                return (
                    <Row key={o.id} type="button" role="option" aria-selected={selectedIds.includes(o.id)} $selected={selectedIds.includes(o.id)} $depth={0} onClick={(e) => pick(o.id, e)}>
                        <Icon size={15} />
                        <span>{o.name}</span>
                    </Row>
                );
            })}
            {lights.map((l) => (
                <Row key={l.id} type="button" role="option" aria-selected={selectedIds.includes(l.id)} $selected={selectedIds.includes(l.id)} $depth={0} onClick={(e) => pick(l.id, e)}>
                    <Lightbulb size={15} />
                    <span>{l.name}</span>
                    <small>light</small>
                </Row>
            ))}
        </List>
    );
}
