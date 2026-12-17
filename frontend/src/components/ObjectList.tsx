import { useEffect, useRef, type KeyboardEvent, type MouseEvent } from "react";
import styled from "styled-components";
import { Eye, EyeSlash, Lightbulb, LockSimple, LockSimpleOpen, Stack } from "@phosphor-icons/react";
import { useShallow } from "zustand/react/shallow";
import type { SceneObject } from "@shapeshift/shared/scene/schema";
import { useScene } from "../scene/store";
import { setHidden, setLocked, showAll } from "../scene/selection";
import { hiddenCount, nextFlag } from "../scene/visibility";
import { SHAPE_ICONS } from "./shapeIcons";
import { IconButton, TextButton } from "./ui";

// Everything in the scene, by name, grouped the way it was built. Click to
// select, shift-click to add or remove one, click a group to select all of it.
// Up and down move between rows. Each shape row has an eye (hide) and a
// padlock (lock), shown on hover or focus, and always once they're on. A
// group's pair sets all of its parts.

const List = styled.ul`
    display: flex;
    flex-direction: column;
    gap: 1px;
    max-height: 44vh;
    overflow-y: auto;
    margin: 0 -6px;
    padding: 0;
    list-style: none;

    // Fade the edge that has more rows past it.
    --fade: 24px;
    &[data-more="end"] {
        mask-image: linear-gradient(to bottom, #000 calc(100% - var(--fade)), transparent);
    }
    &[data-more="start"] {
        mask-image: linear-gradient(to top, #000 calc(100% - var(--fade)), transparent);
    }
    &[data-more="both"] {
        mask-image: linear-gradient(to bottom, transparent, #000 var(--fade), #000 calc(100% - var(--fade)), transparent);
    }
`;

const Toggle = styled(IconButton)<{ $on: boolean }>`
    width: 26px;
    height: 26px;
    flex-shrink: 0;
    color: ${(p) => (p.$on ? "var(--text)" : "var(--text-muted)")};
    opacity: ${(p) => (p.$on ? 1 : 0)};

    &:focus-visible {
        opacity: 1;
    }
    @media (hover: none), (pointer: coarse) {
        width: 44px;
        height: 44px;
        opacity: 1;
    }
`;

// One line of the list: the row itself, then its eye and padlock.
const Item = styled.div<{ $selected: boolean; $hidden: boolean }>`
    display: flex;
    align-items: center;
    padding-right: 2px;
    border-radius: var(--radius);
    background: ${(p) => (p.$selected ? "var(--accent-soft)" : "transparent")};

    &:hover {
        background: ${(p) => (p.$selected ? "var(--accent-soft)" : "var(--surface-hover)")};
    }
    &:hover ${Toggle}, &:focus-within ${Toggle} {
        opacity: 1;
    }
    /* Hidden things stay listed, dimmed, so they can be shown again. */
    > button:first-child span {
        color: ${(p) => (p.$hidden ? "var(--text-faint)" : "inherit")};
    }
    > button:first-child svg {
        opacity: ${(p) => (p.$hidden ? 0.5 : 1)};
    }
`;

const Row = styled.button<{ $selected: boolean; $depth: number }>`
    flex: 1;
    min-width: 0;
    display: flex;
    align-items: center;
    gap: 8px;
    width: 100%;
    height: 30px;
    padding: 0 8px 0 ${(p) => 8 + p.$depth * 16}px;
    border: 0;
    border-radius: var(--radius);
    background: transparent;
    color: ${(p) => (p.$selected ? "var(--accent)" : "var(--text)")};
    font: inherit;
    text-align: left;
    cursor: pointer;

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
    @media (hover: none), (pointer: coarse) {
        height: 44px;
    }
`;

const HiddenNote = styled.div`
    display: flex;
    align-items: center;
    gap: 6px;
    margin-top: 8px;
    color: var(--text-muted);
    font-size: 12px;
`;

// The eye and padlock for one object or a whole group.
function Toggles({ objects, name }: { objects: SceneObject[]; name: string }) {
    const ids = objects.map((o) => o.id);
    const hidden = !nextFlag(objects, "hidden");
    const locked = !nextFlag(objects, "locked");
    return (
        <>
            <Toggle type="button" $on={hidden} title={hidden ? "Show" : "Hide"} aria-label={`${hidden ? "Show" : "Hide"} ${name}`} onClick={() => setHidden(ids, !hidden)}>
                {hidden ? <EyeSlash size={15} /> : <Eye size={15} />}
            </Toggle>
            <Toggle type="button" $on={locked} title={locked ? "Unlock" : "Lock"} aria-label={`${locked ? "Unlock" : "Lock"} ${name}`} onClick={() => setLocked(ids, !locked)}>
                {locked ? <LockSimple size={15} /> : <LockSimpleOpen size={15} />}
            </Toggle>
        </>
    );
}

// The last thing selected, so coming back to the list shows it, even when it
// was just added at the bottom.
let lastPicked: string | null = null;
useScene.subscribe((s) => {
    if (s.selectedIds.length) lastPicked = s.selectedIds[s.selectedIds.length - 1];
});

const iconFor = (o: SceneObject) => SHAPE_ICONS[o.geometry.type as keyof typeof SHAPE_ICONS] ?? SHAPE_ICONS.box;

// `onKeyboardPick` runs when a row is chosen with the keyboard, so the panel
// can put focus somewhere sensible once the list is gone.
export function ObjectList({ onKeyboardPick }: { onKeyboardPick?: () => void }) {
    const objects = useScene((s) => s.doc.objects);
    const lights = useScene((s) => s.doc.lights);
    const selectedIds = useScene(useShallow((s) => s.selectedIds));
    const select = useScene((s) => s.select);
    const selectMany = useScene((s) => s.selectMany);
    const list = useRef<HTMLUListElement>(null);
    const empty = !objects.length && !lights.length;

    useEffect(() => {
        const el = list.current;
        if (!el) return;
        if (lastPicked) el.querySelector(`[data-id="${CSS.escape(lastPicked)}"]`)?.scrollIntoView({ block: "nearest" });
        const mark = () => {
            const start = el.scrollTop > 2;
            const end = el.scrollTop + el.clientHeight < el.scrollHeight - 2;
            const more = start && end ? "both" : start ? "start" : end ? "end" : "";
            if (more) el.dataset.more = more;
            else delete el.dataset.more;
        };
        mark();
        el.addEventListener("scroll", mark, { passive: true });
        const ro = new ResizeObserver(mark);
        ro.observe(el);
        return () => {
            el.removeEventListener("scroll", mark);
            ro.disconnect();
        };
    }, [empty]);

    if (empty) return null;
    const hidden = hiddenCount(objects);

    // In build order: a group shows where its first part was made.
    const rows: ({ kind: "group"; group: string; members: SceneObject[] } | { kind: "object"; object: SceneObject })[] = [];
    const seen = new Set<string>();
    for (const o of objects) {
        if (!o.group) rows.push({ kind: "object", object: o });
        else if (!seen.has(o.group)) {
            seen.add(o.group);
            rows.push({ kind: "group", group: o.group, members: objects.filter((m) => m.group === o.group) });
        }
    }

    // A click with no pointer (detail 0) came from Enter or Space.
    const picked = (e: MouseEvent) => {
        if (e.detail === 0) onKeyboardPick?.();
    };
    const pick = (id: string, e: MouseEvent) => {
        if (e.shiftKey) select(id, { toggle: true });
        else select(id);
        picked(e);
    };

    // Up and down move between rows (not the eye and padlock), and stay out of the editor's arrow keys
    // (which would move the selection).
    const onKeyDown = (e: KeyboardEvent<HTMLUListElement>) => {
        const keys = ["ArrowDown", "ArrowUp", "Home", "End"];
        if (!keys.includes(e.key)) return;
        e.preventDefault();
        e.stopPropagation();
        const rows = [...(list.current?.querySelectorAll<HTMLButtonElement>("button[data-row]") ?? [])];
        const at = rows.indexOf(document.activeElement as HTMLButtonElement);
        const next = e.key === "Home" ? 0 : e.key === "End" ? rows.length - 1 : e.key === "ArrowDown" ? Math.min(rows.length - 1, at + 1) : Math.max(0, at - 1);
        rows[next]?.focus();
    };

    const objectRow = (o: SceneObject, depth: number) => {
        const Icon = iconFor(o);
        const on = selectedIds.includes(o.id);
        return (
            <li key={o.id}>
                <Item $selected={on} $hidden={!!o.hidden}>
                    <Row type="button" data-row data-id={o.id} aria-pressed={on} $selected={on} $depth={depth} onClick={(e) => pick(o.id, e)}>
                        <Icon size={15} />
                        <span>{o.name}</span>
                    </Row>
                    <Toggles objects={[o]} name={o.name} />
                </Item>
            </li>
        );
    };

    return (
        <>
            <List ref={list} aria-label="Objects" onKeyDown={onKeyDown}>
                {rows.map((row) => {
                    if (row.kind === "object") return objectRow(row.object, 0);
                    const { group, members } = row;
                    const whole = members.every((o) => selectedIds.includes(o.id));
                    return [
                        <li key={`group:${group}`}>
                            <Item $selected={whole} $hidden={members.every((o) => o.hidden)}>
                                <Row
                                    type="button"
                                    data-row
                                    aria-pressed={whole}
                                    $selected={whole}
                                    $depth={0}
                                    title={`Select all of ${group}`}
                                    onClick={(e) => {
                                        selectMany(members.map((o) => o.id));
                                        picked(e);
                                    }}
                                >
                                    <Stack size={15} />
                                    <span>{group}</span>
                                    <small>{members.length}</small>
                                </Row>
                                <Toggles objects={members} name={group} />
                            </Item>
                        </li>,
                        ...members.map((o) => objectRow(o, 1)),
                    ];
                })}
                {lights.map((l) => {
                    const on = selectedIds.includes(l.id);
                    return (
                        <li key={l.id}>
                            <Item $selected={on} $hidden={false}>
                                <Row type="button" data-row data-id={l.id} aria-pressed={on} $selected={on} $depth={0} onClick={(e) => pick(l.id, e)}>
                                    <Lightbulb size={15} />
                                    <span>{l.name}</span>
                                    <small>light</small>
                                </Row>
                            </Item>
                        </li>
                    );
                })}
            </List>
            {hidden > 0 && (
                <HiddenNote>
                    <span>{hidden} hidden</span>
                    <span aria-hidden>·</span>
                    <TextButton type="button" $size="sm" onClick={showAll}>
                        Show all
                    </TextButton>
                </HiddenNote>
            )}
        </>
    );
}
