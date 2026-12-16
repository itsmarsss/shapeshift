import { useEffect, useRef, useState, type CSSProperties, type ReactNode } from "react";
import styled from "styled-components";
import * as m from "motion/react-m";
import { fade, pop } from "../ui/motion";

const Backdrop = styled(m.div)`
    position: fixed;
    inset: 0;
    background: rgba(0, 0, 0, 0.5);
    display: flex;
    align-items: center;
    justify-content: center;
    padding: 16px;
    z-index: 1000;
`;

const Box = styled(m.div)`
    width: min(400px, 100%);
    max-height: min(640px, 100%);
    display: flex;
    flex-direction: column;
    background: var(--surface);
    border: 1px solid var(--border-strong);
    border-radius: 16px;
    box-shadow: 0 24px 60px rgba(0, 0, 0, 0.45);
    overflow: hidden;

    &:focus {
        outline: none;
    }
`;

const FOCUSABLE = "a[href], button:not(:disabled), input:not(:disabled):not([type='hidden']), select:not(:disabled), textarea:not(:disabled), [tabindex]:not([tabindex='-1'])";

// What Tab can reach inside the box, in order, leaving out hidden things.
function focusables(box: HTMLElement) {
    return [...box.querySelectorAll<HTMLElement>(FOCUSABLE)].filter((el) => el.getClientRects().length > 0);
}

// A box over a dimmed page. With onClose, Escape and a press on the dimmed
// area close it; without, it stays until the content closes it. Style the box
// with styled(Modal) or className.
//
// Focus moves into the box when it opens (to an autofocus field, else the
// first control that isn't the Close X), Tab stays inside it, and focus goes
// back to whatever opened it when it closes.
export function Modal({ label, onClose, className, style, children }: { label: string; onClose?: () => void; className?: string; style?: CSSProperties; children: ReactNode }) {
    const box = useRef<HTMLDivElement>(null);
    // Read while rendering, before an autofocus field inside takes focus.
    const [opener] = useState(() => (document.activeElement instanceof HTMLElement ? document.activeElement : null));

    useEffect(() => {
        if (!onClose) return;
        // Caught on the way in, so Escape closes this without also running the
        // editor's Escape (which clears the selection).
        const onKey = (e: KeyboardEvent) => {
            if (e.key !== "Escape") return;
            e.stopPropagation();
            onClose();
        };
        window.addEventListener("keydown", onKey, true);
        return () => window.removeEventListener("keydown", onKey, true);
    }, [onClose]);

    useEffect(() => {
        const el = box.current;
        if (!el) return;
        if (!el.contains(document.activeElement)) {
            const all = focusables(el);
            const first = el.querySelector<HTMLElement>("[autofocus], [data-autofocus]") ?? all.find((c) => c.getAttribute("title") !== "Close") ?? all[0] ?? el;
            first.focus({ preventScroll: true });
        }
        // Only the top dialog keeps Tab, when one opens over another.
        const onTab = (e: KeyboardEvent) => {
            if (e.key !== "Tab") return;
            const dialogs = document.querySelectorAll("[role='dialog'][aria-modal='true']");
            if (dialogs[dialogs.length - 1] !== el) return;
            e.preventDefault();
            const all = focusables(el);
            if (!all.length) return el.focus();
            const at = all.indexOf(document.activeElement as HTMLElement);
            const next = e.shiftKey ? (at <= 0 ? all.length - 1 : at - 1) : at === -1 || at === all.length - 1 ? 0 : at + 1;
            all[next].focus();
        };
        window.addEventListener("keydown", onTab, true);
        return () => {
            window.removeEventListener("keydown", onTab, true);
            const now = document.activeElement;
            if (opener?.isConnected && (!now || now === document.body || el.contains(now))) opener.focus({ preventScroll: true });
        };
    }, [opener]);

    return (
        <Backdrop {...fade} onPointerDown={(e) => onClose && e.target === e.currentTarget && onClose()}>
            <Box ref={box} {...pop} className={className} style={style} role="dialog" aria-modal="true" aria-label={label} tabIndex={-1}>
                {children}
            </Box>
        </Backdrop>
    );
}
