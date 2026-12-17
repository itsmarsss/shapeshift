import { useSyncExternalStore } from "react";
import { css } from "styled-components";

const QUERY = "(prefers-reduced-motion: reduce)";

const subscribe = (change: () => void) => {
    const list = matchMedia(QUERY);
    list.addEventListener("change", change);
    return () => list.removeEventListener("change", change);
};

// Whether the visitor asked their system for less motion. The landing page
// then stops swapping, spinning and flying things around.
export function useReducedMotion() {
    return useSyncExternalStore(
        subscribe,
        () => matchMedia(QUERY).matches,
        () => false,
    );
}

// Read by screen readers, not shown on screen.
export const srOnly = css`
    position: absolute;
    width: 1px;
    height: 1px;
    margin: -1px;
    padding: 0;
    overflow: hidden;
    clip-path: inset(50%);
    white-space: nowrap;
    border: 0;
`;
