import { useEffect, useRef, useState } from "react";
import { Avatar, Button, Menu } from "../components/ui";
import { initials } from "../ui/format";
import { useDismiss } from "../ui/hooks";
import { AnimatePresence } from "motion/react";
import { drop } from "../ui/motion";
import styled from "styled-components";
import { ChatTeardropText, CheckCircle, CloudArrowUp, CloudSlash, FolderOpen, SignOut, Star, UserCircle, WarningCircle } from "@phosphor-icons/react";
import { COMPACT, MEDIUM } from "../ui/compact";
import { PLANS } from "@shapeshift/shared/billing/plans";
import { useAccount } from "./store";
import { useUI } from "../ui/store";

const Wrap = styled.div`
    position: relative;
    margin-right: 4px;
`;

const SignIn = styled(Button).attrs({ $variant: "outline" })`
    span {
        @media ${MEDIUM} {
            display: none;
        }
    }
    @media ${COMPACT} {
        padding: 0 6px;
        border: 0;
    }
`;

const Dot = styled.span<{ $state: string }>`
    position: absolute;
    right: -1px;
    bottom: -1px;
    width: 10px;
    height: 10px;
    border-radius: 50%;
    border: 2px solid var(--surface);
    background: ${(p) => (p.$state === "error" ? "var(--danger)" : p.$state === "saving" ? "var(--warning)" : "var(--success)")};
`;

const AccountMenu = styled(Menu)`
    right: 0;
    width: 260px;
`;

// Matches the rows below: an 18px icon column, then the text.
const Status = styled.div`
    display: flex;
    align-items: center;
    gap: 10px;
    padding: 6px 10px;
    color: var(--text-muted);
    font-size: 12px;

    svg {
        flex-shrink: 0;
    }
`;

export function AccountButton() {
    const user = useAccount((s) => s.user);
    const loaded = useAccount((s) => s.loaded);
    const load = useAccount((s) => s.load);
    const cloudId = useAccount((s) => s.cloudId);
    const cloudTitle = useAccount((s) => s.cloudTitle);
    const save = useAccount((s) => s.save);
    const saveError = useAccount((s) => s.saveError);
    const usage = useAccount((s) => s.usage);
    const [open, setOpen] = useState(false);
    const ref = useRef<HTMLDivElement>(null);
    const menu = useRef<HTMLDivElement>(null);
    const trigger = useRef<HTMLButtonElement>(null);

    useEffect(() => {
        void load();
    }, [load]);

    useDismiss(ref, open, () => setOpen(false));

    // Opening the menu puts focus on its first row, like the File menu.
    useEffect(() => {
        if (open) menu.current?.querySelector<HTMLElement>('[role="menuitem"]')?.focus({ preventScroll: true });
    }, [open]);

    if (!loaded) return null;
    const act = (fn: () => void) => (e: React.MouseEvent) => {
        setOpen(false);
        // Chosen with the keyboard: focus goes back to the avatar.
        if (e.detail === 0) trigger.current?.focus();
        fn();
    };

    // The arrow keys, Home and End move between rows; Tab closes the menu.
    const onKeyDown = (e: React.KeyboardEvent) => {
        const rows = [...(menu.current?.querySelectorAll<HTMLElement>('[role="menuitem"]') ?? [])];
        const at = rows.indexOf(document.activeElement as HTMLElement);
        const go = (i: number) => {
            e.preventDefault();
            rows[(i + rows.length) % rows.length]?.focus();
        };
        if (e.key === "ArrowDown") go(at + 1);
        else if (e.key === "ArrowUp") go(at - 1);
        else if (e.key === "Home") go(0);
        else if (e.key === "End") go(rows.length - 1);
        else if (e.key === "Tab") setOpen(false);
    };

    if (!user)
        return (
            <Wrap>
                <SignIn data-guide="account" title="Sign in to save scenes to the cloud" onClick={() => useAccount.getState().setShowSignIn(true)}>
                    <UserCircle size={18} />
                    <span>Sign in</span>
                </SignIn>
            </Wrap>
        );

    const label = user.name || user.email;
    return (
        <Wrap ref={ref}>
            <Avatar
                as="button"
                ref={trigger}
                data-guide="account"
                title={label}
                aria-haspopup="menu"
                aria-expanded={open}
                onClick={() => setOpen((v) => !v)}
            >
                {initials(label)}
                {cloudId && <Dot $state={save} />}
            </Avatar>
            <AnimatePresence>
                {open && (
                    <AccountMenu {...drop} style={{ transformOrigin: "top right" }} role="menu" aria-label="Account" ref={menu} onKeyDown={onKeyDown}>
                        <header>
                            <b>{user.name || "Signed in"}</b>
                            <small>{user.email}</small>
                        </header>
                        <Status>
                            <Star size={18} />
                            {PLANS[user.plan].name} plan
                            {usage && ` · ${usage.prompts.used} of ${usage.prompts.limit} prompts used this month`}
                        </Status>
                        <Status>
                            {save === "error" ? (
                                <>
                                    <WarningCircle size={18} color="var(--danger)" /> {saveError ?? "Couldn't save"}
                                </>
                            ) : cloudId ? (
                                <>
                                    <CheckCircle size={18} color="var(--success)" /> {save === "saving" ? "Saving…" : `Saving to “${cloudTitle}”`}
                                </>
                            ) : (
                                <>
                                    <CloudSlash size={18} /> This scene is only on this device
                                </>
                            )}
                        </Status>
                        {!cloudId && (
                            <button type="button" role="menuitem" tabIndex={-1} onClick={act(() => void useAccount.getState().saveToCloud())}>
                                <CloudArrowUp size={18} /> Save to the cloud
                            </button>
                        )}
                        <button type="button" role="menuitem" tabIndex={-1} onClick={act(() => useAccount.getState().setShowScenes(true))}>
                            <FolderOpen size={18} /> My scenes
                        </button>
                        <button type="button" role="menuitem" tabIndex={-1} onClick={act(() => location.assign("/pricing"))}>
                            <Star size={18} /> {user.plan === "pro" ? "Manage your plan" : "Upgrade to Pro"}
                        </button>
                        <button type="button" role="menuitem" tabIndex={-1} onClick={act(() => useUI.getState().setShowFeedback(true))}>
                            <ChatTeardropText size={18} /> Send feedback
                        </button>
                        <button type="button" role="menuitem" tabIndex={-1} onClick={act(() => void useAccount.getState().signOut())}>
                            <SignOut size={18} /> Sign out
                        </button>
                    </AccountMenu>
                )}
            </AnimatePresence>
        </Wrap>
    );
}
