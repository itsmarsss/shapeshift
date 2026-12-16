import styled, { createGlobalStyle, css } from "styled-components";
import * as m from "motion/react-m";
import { PALETTE, type ThemeName } from "../ui/palette";

const tokens = (t: ThemeName) => `
        --accent: ${PALETTE[t].accent};
        --accent-hover: ${PALETTE[t].accentHover};
        --accent-text: ${PALETTE[t].accentText};
        --accent-fill: ${PALETTE[t].accentFill};
        --accent-soft: color-mix(in srgb, ${PALETTE[t].accent} 16%, transparent);
        --danger: ${PALETTE[t].danger};
        --success: ${PALETTE[t].success};
        --warning: ${PALETTE[t].warning};
        --axis-x: ${PALETTE[t].axisX};
        --axis-y: ${PALETTE[t].axisY};
        --axis-z: ${PALETTE[t].axisZ};
`;

// --text-faint is the quietest text people still need to read, so it keeps
// a 4.5:1 contrast. --text-disabled is for disabled controls and decoration.
const light = `
        --bg: #f4f4f5;
        --surface: #ffffff;
        --surface-raised: #f0f0f2;
        --surface-hover: #e8e8eb;
        --border: rgba(0, 0, 0, 0.08);
        --border-strong: rgba(0, 0, 0, 0.16);
        --text: #18181b;
        --text-muted: #6b6d75;
        --text-faint: #6f7178;
        --text-disabled: #a5a7ae;
        --cursor: rgba(24, 24, 27, 0.8);
        ${tokens("light")}
        color-scheme: light;
`;

export const GlobalStyle = createGlobalStyle`
    :root {
        --bg: #0d0e10;
        --surface: #16171a;
        --surface-raised: #1e1f23;
        --surface-hover: #26272c;
        --border: rgba(255, 255, 255, 0.07);
        --border-strong: rgba(255, 255, 255, 0.14);
        --text: #ececee;
        --text-muted: #8e9099;
        --text-faint: #868890;
        --text-disabled: #5d5f66;
        ${tokens("dark")}
        --radius: 8px;
        --radius-lg: 12px;
        --topbar: 48px;
        --gap: 12px;
        --cursor: rgba(236, 236, 238, 0.85);
        color-scheme: dark;
    }
    // Before the app has picked a theme, follow the system's.
    @media (prefers-color-scheme: light) {
        :root:not([data-theme]) {
            ${light}
        }
    }
    :root[data-theme="light"] {
        ${light}
    }
    html, body, #root {
        height: 100%;
    }
    body {
        margin: 0;
        background: var(--bg);
        color: var(--text);
        overflow: hidden;
        font: 13px/1.4 -apple-system, BlinkMacSystemFont, "Segoe UI", system-ui, sans-serif;
        -webkit-font-smoothing: antialiased;
    }
    * { box-sizing: border-box; }
    button, input, select, textarea { font: inherit; color: inherit; }
    button { cursor: pointer; }
    button:disabled { cursor: default; }
    // A gap between the ring and the control, so it shows on accent-filled buttons too.
    :focus-visible { outline: 2px solid var(--accent); outline-offset: 2px; }
    // The control a hand is pointing at, and a flash when a pinch presses it.
    [data-hand-hover] {
        outline: 2px solid var(--accent) !important;
        outline-offset: 2px;
        transition: outline-offset 0.1s ease;
    }
    [data-hand-press] {
        outline-offset: 0 !important;
        background-color: var(--accent-soft) !important;
    }
`;

// A motion element, so panels can slide in and out.
export const Panel = styled(m.div)`
    position: absolute;
    background: var(--surface);
    border: 1px solid var(--border);
    border-radius: var(--radius-lg);
    display: flex;
    flex-direction: column;
    overflow: hidden;
`;

export const PanelHeader = styled.div`
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 8px;
    height: 44px;
    padding: 0 8px 0 14px;
    border-bottom: 1px solid var(--border);
    flex-shrink: 0;

    // The title takes the room; buttons line up after it.
    > :first-child {
        margin-right: auto;
    }
`;

export const PanelTitle = styled.div`
    font-weight: 600;
`;

// Fades the ends of a sideways-scrolling row that has more beyond them. Pair
// with useScrollEdges on the same element.
export const fadeEdges = css`
    --fade: 28px;
    &[data-more="end"] {
        mask-image: linear-gradient(to right, #000 calc(100% - var(--fade)), transparent);
    }
    &[data-more="start"] {
        mask-image: linear-gradient(to left, #000 calc(100% - var(--fade)), transparent);
    }
    &[data-more="both"] {
        mask-image: linear-gradient(to right, transparent, #000 var(--fade), #000 calc(100% - var(--fade)), transparent);
    }
`;

const control = css`
    height: 30px;
    text-decoration: none;
    border-radius: var(--radius);
    border: 1px solid transparent;
    background: transparent;
    color: var(--text);
    display: inline-flex;
    align-items: center;
    justify-content: center;
    gap: 6px;
    white-space: nowrap;
    transition: background 0.12s ease, color 0.12s ease, transform 0.12s ease;

    // Only where there's a real hover: on touch screens a tapped button
    // would otherwise stay lit as if it were switched on.
    @media (hover: hover) {
        &:hover:not(:disabled) {
            background: var(--surface-hover);
        }
    }
    @media (hover: none) {
        &:active:not(:disabled) {
            background: var(--surface-hover);
        }
    }
    &:disabled {
        color: var(--text-disabled);
    }
    // A small press, so clicks feel answered.
    @media (prefers-reduced-motion: no-preference) {
        &:active:not(:disabled) {
            transform: scale(0.96);
        }
    }
`;

// default: quiet, for toolbars. outline: a bordered button that reads as a
// button on its own. sm: the little chips under an assistant reply or a version.
export const Button = styled.button<{ $variant?: "default" | "primary" | "danger" | "outline"; $size?: "sm" }>`
    ${control}
    padding: 0 10px;
    ${(p) =>
        p.$variant === "outline" &&
        css`
            border-color: var(--border-strong);
            font-weight: 500;
        `}
    ${(p) =>
        p.$size === "sm" &&
        css`
            height: 24px;
            padding: 0 8px;
            gap: 4px;
            border-radius: 6px;
            font-size: 12px;
            ${p.$variant === "outline" && "border-color: var(--border); font-weight: 400; color: var(--text-muted);"}
            &:hover:not(:disabled) {
                color: var(--text);
                border-color: var(--border-strong);
            }
        `}
    ${(p) =>
        p.$variant === "primary" &&
        css`
            background: var(--accent-fill);
            color: var(--accent-text);
            &:hover:not(:disabled) {
                background: var(--accent-fill);
                opacity: 0.9;
            }
            &:disabled {
                background: var(--surface-raised);
            }
        `}
    ${(p) =>
        p.$variant === "danger" &&
        css`
            color: var(--danger);
        `}
`;

// Text that acts as a button or link: "More options", "Back", "Show more".
// $size="sm" is the quieter 12px kind.
export const TextButton = styled.button<{ $size?: "sm" }>`
    display: inline-flex;
    align-items: center;
    gap: 6px;
    padding: 0;
    border: 0;
    background: none;
    color: var(--text-muted);
    font: inherit;
    font-size: ${(p) => (p.$size === "sm" ? "12px" : "inherit")};
    font-weight: ${(p) => (p.$size === "sm" ? 400 : 600)};
    text-decoration: none;
    cursor: pointer;
    transition: color 0.12s ease;

    &:hover {
        color: var(--text);
    }
`;

export const IconButton = styled.button<{ $active?: boolean; $size?: number }>`
    ${control}
    width: ${(p) => p.$size ?? 30}px;
    height: ${(p) => p.$size ?? 30}px;
    padding: 0;
    color: ${(p) => (p.$active ? "var(--text)" : "var(--text-muted)")};
    background: ${(p) => (p.$active ? "var(--surface-raised)" : "transparent")};

    @media (hover: hover) {
        &:hover:not(:disabled) {
            color: var(--text);
        }
    }
`;

// For one-press toolbar buttons: a press by mouse, pen or finger lets go of
// focus afterwards, so Space (peek at the preview) and Enter reach the editor
// instead of pressing the button again, and no stray focus ring shows up on
// the next shortcut. Keyboard presses keep focus. Spread as `onPointerUp`.
export function dropFocusAfterPress(e: { pointerType: string; currentTarget: HTMLElement }) {
    if (e.pointerType) e.currentTarget.blur();
}

export const Segmented = styled.div`
    display: inline-flex;
    padding: 2px;
    gap: 2px;
    background: var(--bg);
    border: 1px solid var(--border);
    border-radius: var(--radius);
`;

// Says which one is on to screen readers too, unless it's given a role
// (radio, tab) that has its own way of saying so.
export const Segment = styled.button.attrs<{ $active: boolean; role?: string }>((p) => ({ "aria-pressed": p.role ? undefined : p.$active }))`
    ${control}
    height: 24px;
    padding: 0 12px;
    border-radius: 6px;
    color: ${(p) => (p.$active ? "var(--text)" : "var(--text-muted)")};
    background: ${(p) => (p.$active ? "var(--surface)" : "transparent")};
    // A 1px edge, so the picked one stands out in light mode too.
    box-shadow: ${(p) => (p.$active ? "0 0 0 1px var(--border-strong)" : "none")};
    ${(p) => p.$active && "font-weight: 500;"}
`;

export const field = css`
    height: 30px;
    width: 100%;
    min-width: 0;
    padding: 0 8px;
    background: var(--bg);
    border: 1px solid var(--border);
    border-radius: var(--radius);
    color: var(--text);

    &:focus {
        outline: none;
        border-color: var(--accent);
    }
    // A soft ring like the assistant's prompt box, easier to see than the
    // border alone. Text fields always show where typing goes.
    &:focus-visible,
    &:not(select):focus {
        box-shadow: 0 0 0 3px var(--accent-soft);
    }
`;

export const Input = styled.input`
    ${field}
    &[type="color"] {
        padding: 2px;
        cursor: pointer;
    }
    // No browser spinner arrows: they crowd the narrow fields, and the
    // number fields already take dragging and the arrow keys.
    &[type="number"] {
        font-variant-numeric: tabular-nums;
        -moz-appearance: textfield;
        appearance: textfield;
    }
    &[type="number"]::-webkit-inner-spin-button,
    &[type="number"]::-webkit-outer-spin-button {
        -webkit-appearance: none;
        margin: 0;
    }
`;

export const TextArea = styled.textarea`
    ${field}
    height: auto;
    padding: 8px 10px;
    line-height: 1.45;
    resize: vertical;
`;

export const Select = styled.select`
    ${field}
    cursor: pointer;
`;

// A floating card under the button that opened it. Spread a motion preset
// (usually `drop`) onto it, and position it with left or right.
export const Popover = styled(m.div)`
    position: absolute;
    top: calc(100% + 8px);
    max-width: calc(100vw - 24px);
    background: var(--surface);
    border: 1px solid var(--border-strong);
    border-radius: var(--radius-lg);
    box-shadow: 0 16px 40px rgba(0, 0, 0, 0.4);
    z-index: 200;
`;

// A popover of rows: an optional header (b and small), then links or buttons.
export const Menu = styled(Popover)`
    padding: 6px;

    header {
        padding: 8px 10px 10px;
        margin-bottom: 4px;
        border-bottom: 1px solid var(--border);
        min-width: 0;
    }
    header b,
    header small {
        display: block;
        overflow: hidden;
        text-overflow: ellipsis;
        white-space: nowrap;
    }
    header small {
        margin-top: 2px;
        color: var(--text-muted);
    }
    > a,
    > button {
        width: 100%;
        height: 38px;
        padding: 0 10px;
        display: flex;
        align-items: center;
        gap: 10px;
        border: 0;
        border-radius: var(--radius);
        background: transparent;
        color: var(--text);
        text-align: left;
        text-decoration: none;
    }
    > a:hover,
    > button:hover,
    > button[aria-pressed="true"],
    > button[aria-checked="true"] {
        background: var(--surface-raised);
    }
    // A thin line between groups of rows.
    > hr {
        height: 1px;
        margin: 4px 6px;
        border: 0;
        background: var(--border);
    }
`;

// A person's initials in a circle. Accent-coloured unless given their colour.
// Render `as="button"` when it opens something.
export const Avatar = styled.span<{ $size?: number; $color?: string }>`
    position: relative;
    width: ${(p) => p.$size ?? 30}px;
    height: ${(p) => p.$size ?? 30}px;
    flex-shrink: 0;
    display: inline-grid;
    place-items: center;
    padding: 0;
    border: 0;
    border-radius: 50%;
    background: ${(p) => p.$color ?? "var(--accent-fill)"};
    color: ${(p) => (p.$color ? "#fff" : "var(--accent-text)")};
    font-size: ${(p) => Math.round((p.$size ?? 30) * 0.4)}px;
    font-weight: 700;
    line-height: 1;
`;

export const FieldLabel = styled.div`
    color: var(--text-muted);
    font-size: 12px;
    margin-bottom: 6px;
`;

