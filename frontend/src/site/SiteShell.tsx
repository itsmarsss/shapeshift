import { lazy, Suspense, useEffect, useRef, useState, type ReactNode } from "react";
import { initials } from "../ui/format";
import { useDismiss } from "../ui/hooks";
import styled, { createGlobalStyle } from "styled-components";
import { AnimatePresence } from "motion/react";
import { CreditCard, SignOut } from "@phosphor-icons/react";
import { Avatar, GlobalStyle, Menu } from "../components/ui";
import { useResolvedTheme } from "../settings/theme";
import { seemsSignedIn, useAccount } from "../account/store";
import { PLANS } from "@shapeshift/shared/billing/plans";
import { drop } from "../ui/motion";

const SignInDialog = lazy(() => import("../account/SignInDialog"));

export type SitePage = "landing" | "home" | "explore" | "pricing" | "admin" | "notfound";

// The editor turns off page scrolling; site pages turn it back on, so the
// browser keeps the place on Back and find-in-page scrolls as usual.
const PageScroll = createGlobalStyle`
    html,
    body,
    #root {
        height: auto;
    }
    body {
        overflow: visible;
    }
`;

const Page = styled.div`
    min-height: 100vh;
    background: var(--bg);
    color: var(--text);
    font-size: 14px;
`;

// Hidden until a keyboard reaches it: jumps past the navigation.
const SkipLink = styled.a`
    position: absolute;
    left: 12px;
    top: -60px;
    z-index: 20;
    padding: 8px 12px;
    border-radius: 8px;
    background: var(--surface);
    border: 1px solid var(--border-strong);
    color: var(--text);
    text-decoration: none;

    &:focus {
        top: calc(12px + env(safe-area-inset-top, 0px));
    }
`;

const Nav = styled.header`
    position: sticky;
    top: 0;
    z-index: 10;
    padding-top: env(safe-area-inset-top, 0px);
    background: color-mix(in srgb, var(--bg) 82%, transparent);
    backdrop-filter: saturate(1.4) blur(14px);
    border-bottom: 1px solid var(--border);
`;

const NavInner = styled.div<{ $wide?: boolean }>`
    width: min(${(p) => (p.$wide ? 1360 : 1120)}px, 100%);
    height: 60px;
    margin: 0 auto;
    padding: 0 24px;
    display: flex;
    align-items: center;
    gap: 8px;

    @media (max-width: 640px) {
        padding: 0 12px;
        gap: 4px;
    }
`;

const Brand = styled.a`
    display: flex;
    align-items: center;
    gap: 10px;
    margin-right: 16px;
    color: var(--text);
    text-decoration: none;
    font-weight: 700;
    font-size: 15px;
    letter-spacing: -0.01em;

    img {
        width: 28px;
        height: 28px;
    }
    @media (max-width: 640px) {
        margin-right: 4px;

        span {
            display: none;
        }
    }
`;

const Links = styled.nav`
    display: flex;
    gap: 2px;
    flex: 1;
    min-width: 0;

    a {
        height: 34px;
        padding: 0 12px;
        display: inline-flex;
        align-items: center;
        border-radius: 8px;
        color: var(--text-muted);
        text-decoration: none;
        font-weight: 500;
        white-space: nowrap;
        transition:
            background 0.15s ease,
            color 0.15s ease;
    }
    a:hover {
        color: var(--text);
        background: var(--surface-hover);
    }
    a[aria-current="page"] {
        color: var(--text);
        background: var(--surface-raised);
    }
    @media (max-width: 640px) {
        a {
            padding: 0 8px;
            font-size: 13px;
        }
    }
    // On the narrowest phones, a link that can wait gives way so the Create
    // button keeps its word.
    @media (max-width: 420px) {
        a[data-optional] {
            display: none;
        }
    }
`;

// The one main action. Phones get a shorter word, never just an icon.
const Editor = styled.a`
    height: 36px;
    padding: 0 14px;
    display: inline-flex;
    align-items: center;
    border-radius: 10px;
    background: var(--accent);
    color: var(--accent-text);
    font-weight: 600;
    text-decoration: none;
    white-space: nowrap;

    &:hover {
        background: var(--accent-hover);
    }
    .short {
        display: none;
    }
    @media (max-width: 640px) {
        padding: 0 12px;

        .long {
            display: none;
        }
        .short {
            display: inline;
        }
    }
`;

const SignIn = styled.button`
    height: 36px;
    padding: 0 12px;
    border: 0;
    border-radius: 10px;
    background: transparent;
    color: var(--text);
    font-weight: 500;
    white-space: nowrap;

    &:hover {
        background: var(--surface-hover);
    }
`;

const Account = styled.div`
    position: relative;
`;

// Quieter than the editor's, so the Open editor button leads.
const Face = styled(Avatar).attrs({ $size: 36 })`
    border: 1px solid var(--border-strong);
    background: var(--surface-raised);
    color: var(--text);

    &:hover,
    &[aria-expanded="true"] {
        border-color: var(--accent);
    }
`;

const SiteMenu = styled(Menu)`
    right: 0;
    width: 250px;
    border-radius: 14px;
    box-shadow: 0 18px 44px rgba(0, 0, 0, 0.22);
    transform-origin: top right;
`;

const Footer = styled.footer<{ $wide?: boolean }>`
    // As wide as the page's content, so the line above it lines up.
    width: min(${(p) => (p.$wide ? 1312 : 1072)}px, calc(100% - 48px));
    margin: 0 auto;
    padding: 24px 0 calc(32px + env(safe-area-inset-bottom, 0px));
    display: flex;
    flex-wrap: wrap;
    gap: 8px 20px;
    border-top: 1px solid var(--border);
    color: var(--text-muted);
    font-size: 12px;

    a {
        color: var(--text-muted);
        text-decoration: none;
    }
    a:hover {
        color: var(--text);
    }
    span {
        flex: 1;
    }
    @media (max-width: 640px) {
        width: calc(100% - 32px);
    }
`;

function AccountMenu() {
    const user = useAccount((s) => s.user)!;
    const [open, setOpen] = useState(false);
    const ref = useRef<HTMLDivElement>(null);
    useDismiss(ref, open, () => setOpen(false));
    const label = user.name || user.email;
    const pro = user.plan === "pro";
    return (
        <Account ref={ref}>
            <Face as="button" title={label} aria-expanded={open} aria-controls="account-menu" onClick={() => setOpen((v) => !v)}>
                {initials(label)}
            </Face>
            <AnimatePresence>
                {open && (
                    <SiteMenu {...drop} id="account-menu" aria-label="Account">
                        <header>
                            <b>{user.name || "Signed in"}</b>
                            <small>
                                {user.email} · {PLANS[user.plan].name}
                            </small>
                        </header>
                        <a href="/pricing">
                            <CreditCard size={16} />
                            {pro ? "Your plan" : "Upgrade to Pro"}
                        </a>
                        <button onClick={() => void useAccount.getState().signOut().then(() => location.replace("/"))}>
                            <SignOut size={16} />
                            Sign out
                        </button>
                    </SiteMenu>
                )}
            </AnimatePresence>
        </Account>
    );
}

// The frame around every page outside the editor: one navigation bar, the
// page, and a footer.
export function SiteShell({ page, wide, children }: { page: SitePage; wide?: boolean; children: ReactNode }) {
    const user = useAccount((s) => s.user);
    const loaded = useAccount((s) => s.loaded);
    const showSignIn = useAccount((s) => s.showSignIn);
    const theme = useResolvedTheme();
    // Until the account loads, guess from last time so the bar doesn't jump.
    const signedIn = loaded ? Boolean(user) : seemsSignedIn();

    useEffect(() => {
        document.documentElement.dataset.theme = theme;
    }, [theme]);
    useEffect(() => {
        if (!useAccount.getState().loaded) void useAccount.getState().load();
    }, []);

    const current = (p: SitePage) => (p === page ? ("page" as const) : undefined);
    return (
        <Page>
            <GlobalStyle />
            <PageScroll />
            <SkipLink href="#main">Skip to content</SkipLink>
            <Nav>
                <NavInner $wide={wide}>
                    <Brand href="/" aria-label="ShapeShift home">
                        <img src="/icon.svg" alt="" />
                        <span>ShapeShift</span>
                    </Brand>
                    <Links aria-label="Site">
                        {signedIn && (
                            <a href="/" aria-current={current("home")}>
                                Your scenes
                            </a>
                        )}
                        <a href="/explore" aria-current={current("explore")}>
                            Explore
                        </a>
                        <a href="/pricing" aria-current={current("pricing")} data-optional={signedIn || undefined}>
                            Pricing
                        </a>
                    </Links>
                    {user ? <AccountMenu /> : loaded && <SignIn onClick={() => useAccount.getState().setShowSignIn(true)}>Sign in</SignIn>}
                    <Editor href="/edit">
                        <span className="long">{signedIn ? "Open editor" : "Start creating"}</span>
                        <span className="short">Create</span>
                    </Editor>
                </NavInner>
            </Nav>
            <main id="main" tabIndex={-1} style={{ outline: "none" }}>
                {children}
            </main>
            <Footer $wide={wide}>
                <span>Hand tracking runs in your browser. Camera video never leaves your device.</span>
                <a href="/explore">Explore</a>
                <a href="/pricing">Pricing</a>
            </Footer>
            <AnimatePresence>
                {showSignIn && (
                    <Suspense key="sign-in" fallback={null}>
                        <SignInDialog />
                    </Suspense>
                )}
            </AnimatePresence>
        </Page>
    );
}
