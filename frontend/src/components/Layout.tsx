import { OfflineNote } from "./OfflineNote";
import { useDockLayout } from "../ui/useDockLayout";
import { DockFrames } from "./Dock";
import { Timeline, TIMELINE_HEIGHT } from "./timeline/Timeline";
import { useTimeline } from "../scene/timeline";
import { COMPACT, useCompact } from "../ui/compact";
import { useToast } from "../ui/toast";
import { X } from "@phosphor-icons/react";
import { useAccount } from "../account/store";
import { lazy, Suspense, useEffect, type ComponentType, type CSSProperties } from "react";
import { AnimatePresence } from "motion/react";
import styled from "styled-components";
import { Button, GlobalStyle, IconButton } from "./ui";
import Topbar from "./Topbar";
import Toolbar from "./Toolbar";
import Inspector from "./Inspector";
import { GridScale } from "./GridScale";
import { HistoryPanel } from "./HistoryPanel";
import { StartCard } from "./StartCard";
import { FirstSteps } from "./FirstSteps";
import { SelectionBar } from "./SelectionBar";
import { HandStartup } from "../hands/HandStartup";
import { Guide } from "./Guide";
import { ViewCube } from "./ViewCube";
import { ModelDrop } from "./ModelDrop";
import { Tooltips } from "./Tooltip";
import { RoomChat } from "../collab/RoomChat";
import { Viewport } from "../viewport/Viewport";
import { useShortcuts } from "../hooks/useShortcuts";
import { useUI } from "../ui/store";
import { resumeHands, useHands, warmUpHandsSoon } from "../hands/tracker";
import { SCENE_BACKDROP, useResolvedTheme } from "../settings/theme";

// Loaded after the editor so they don't hold up the first frame.
const ChatPanel = lazy(() => import("./ChatPanel"));
const HandUI = lazy(() => import("../hands/HandUI"));
const SignInDialog = lazy(() => import("../account/SignInDialog"));
const ScenesDialog = lazy(() => import("../account/ScenesDialog"));
const SettingsModal = lazy(() => import("../settings/SettingsModal"));
const TemplatesDialog = lazy(() => import("./TemplatesDialog"));
const FeedbackDialog = lazy(() => import("./FeedbackDialog"));
const Onboarding = lazy(() => import("./Onboarding"));

function Lazy({ of: Component }: { of: ComponentType }) {
    return (
        <Suspense fallback={null}>
            <Component />
        </Suspense>
    );
}

const Root = styled.div`
    position: relative;
    overflow: hidden;
    width: 100vw;
    height: 100vh;
`;

// The part of the editor that isn't a docked panel: the 3D view and what
// floats over it. It runs the full height, under the top bar, so the
// overlays inside keep measuring from the top of the window.
const Area = styled.div`
    position: absolute;
    // Between the docked columns and rows. Its children still measure from
    // the top bar, which the top row sits under, so it starts that much lower.
    top: var(--dock-top, 0px);
    bottom: var(--dock-bottom, 0px);
    left: var(--dock-left, 0px);
    right: var(--dock-right, 0px);
    overflow: hidden;
    pointer-events: none;

    > * {
        pointer-events: auto;
    }
`;

// The page's heading, for screen readers only.
const Heading = styled.h1`
    position: absolute;
    width: 1px;
    height: 1px;
    margin: 0;
    overflow: hidden;
    clip-path: inset(50%);
    white-space: nowrap;
`;

const Stage = styled.div`
    position: absolute;
    inset: var(--topbar) 0 0 0;
`;

// The first stop for Tab: jumps past the top bar to the Scene panel. Hidden
// until it has keyboard focus.
const SkipLink = styled.a`
    position: absolute;
    top: 8px;
    left: 8px;
    z-index: 1100;
    padding: 8px 12px;
    background: var(--surface);
    border: 1px solid var(--border-strong);
    border-radius: var(--radius);
    color: var(--text);
    text-decoration: none;

    &:not(:focus) {
        clip-path: inset(50%);
        width: 1px;
        height: 1px;
        padding: 0;
        overflow: hidden;
        white-space: nowrap;
    }
`;

function skipToPanel(e: React.MouseEvent) {
    e.preventDefault();
    const focus = () => {
        const panel = document.querySelector<HTMLElement>("[data-panel='inspector']");
        const first = panel?.querySelector<HTMLElement>("[role='option'], button, input, select, textarea, a[href]");
        first?.focus();
        return !!first;
    };
    if (focus()) return;
    useUI.getState().setShowInspector(true);
    setTimeout(focus, 300);
}

const Note = styled.div`
    position: absolute;
    left: 50%;
    bottom: calc(var(--gap) + var(--bottom-offset, 0px) + env(safe-area-inset-bottom, 0px));
    translate: -50% 0;
    z-index: 95;
    display: flex;
    align-items: center;
    gap: 8px;
    max-width: calc(100% - 24px);
    padding: 6px 6px 6px 14px;
    background: var(--surface);
    border: 1px solid var(--border-strong);
    border-radius: var(--radius-lg);
    box-shadow: 0 8px 24px rgba(0, 0, 0, 0.2);

    // Phones keep the toolbar along the bottom, so the note sits above it.
    @media ${COMPACT} {
        bottom: calc(var(--gap) + 56px + var(--bottom-offset, 0px) + env(safe-area-inset-bottom, 0px));
    }

    // With a dialog open the note goes over it (dialogs sit at 1000), so an
    // Undo after the dialog's own action shows, and moves to the top, clear
    // of the dialog's buttons along its bottom. Otherwise it stays under menus.
    body:has([role="dialog"][aria-modal="true"]) & {
        z-index: 1050;
        top: calc(var(--gap) + env(safe-area-inset-top, 0px));
        bottom: auto;
    }
`;

// The editor's notes (see ui/toast): what just happened, with Undo or the like.
function Toasts() {
    const toast = useToast((s) => s.toast);
    const dismiss = useToast((s) => s.dismiss);
    return (
        <div role="status" aria-live="polite">
            {toast && (
                <Note key={toast.id}>
                    <span>{toast.text}</span>
                    {toast.action && (
                        <Button
                            $variant="outline"
                            onClick={() => {
                                toast.action!.run();
                                dismiss();
                            }}
                        >
                            {toast.action.label}
                        </Button>
                    )}
                    <IconButton title="Close" onClick={dismiss}>
                        <X size={14} />
                    </IconButton>
                </Note>
            )}
        </div>
    );
}

export function Layout() {
    useShortcuts();
    const dock = useDockLayout();
    const assistantFloats = dock.open.assistant && !dock.docked("assistant") && !dock.compact;
    const inspectorFloats = dock.open.inspector && !dock.docked("inspector") && !dock.compact;
    const handsOn = useHands((s) => s.status !== "off");
    const showSettings = useUI((s) => s.showSettings);
    const showTemplates = useUI((s) => s.showTemplates);
    const showFeedback = useUI((s) => s.showFeedback);
    const showOnboarding = useUI((s) => s.showOnboarding);
    const timelineOpen = useTimeline((s) => s.open);
    const compact = useCompact();
    const showSignIn = useAccount((s) => s.showSignIn);
    const showScenes = useAccount((s) => s.showScenes);
    const theme = useResolvedTheme();
    useEffect(() => {
        document.documentElement.dataset.theme = theme;
    }, [theme]);
    useEffect(() => {
        warmUpHandsSoon();
        void resumeHands();
    }, []);
    return (
        <Root
            data-editor
            style={
                {
                    "--dock-left": `${dock.left}px`,
                    "--dock-right": `${dock.right}px`,
                    "--dock-top": `${dock.top}px`,
                    "--dock-bottom": `${dock.bottom}px`,
                    // What a floating room chat keeps clear of on the right.
                    "--chat-width": assistantFloats ? "372px" : `${dock.right}px`,
                    // How much of each side the panels cover, so things meant
                    // for the middle of the 3D view (cards, the camera's fit)
                    // land in the part that's still visible. On phones the
                    // panels are bottom sheets instead.
                    // Measured inside the area beside any docked panels.
                    "--left-inset": compact ? "0px" : inspectorFloats ? "354px" : "86px",
                    "--right-inset": assistantFloats ? "372px" : "0px",
                    // Panels along the bottom sit above the timeline when it's open.
                    "--bottom-offset": timelineOpen ? `${(compact ? 120 : TIMELINE_HEIGHT) + 12}px` : "0px",
                } as CSSProperties
            }
        >
            <GlobalStyle />
            <SkipLink href="#scene-panel" onClick={skipToPanel}>
                Skip to scene panel
            </SkipLink>
            <Heading>ShapeShift editor</Heading>
            <Topbar />
            {/* Before the 3D view in the page, so Tab reaches the Scene panel on
                the left before the view's own buttons, the way it looks. */}
            <Inspector />
            {/* The work area: a landmark screen readers can jump to. */}
            <Area as="main" id="main">
                <Stage style={{ background: SCENE_BACKDROP[theme] }}>
                    <Viewport />
                </Stage>
                <Toolbar />
                <GridScale />
                <Timeline />
                <OfflineNote />
                <StartCard />
                <SelectionBar />
                <FirstSteps />
                <HandStartup />
                <ViewCube />
                <Toasts />
                <ModelDrop />
                <Suspense fallback={null}>{handsOn && <HandUI />}</Suspense>
            </Area>
            <DockFrames />
            <HistoryPanel />
            <Guide />
            <Tooltips />
            <RoomChat />
            <Suspense fallback={null}>
                <ChatPanel />
            </Suspense>
            {/* Each in its own Suspense so the first open of one doesn't blank the
                others, and kept by AnimatePresence until it has faded out. */}
            <AnimatePresence>
                {showSettings && <Lazy key="settings" of={SettingsModal} />}
                {showTemplates && <Lazy key="templates" of={TemplatesDialog} />}
                {showFeedback && <Lazy key="feedback" of={FeedbackDialog} />}
                {showSignIn && <Lazy key="sign-in" of={SignInDialog} />}
                {showScenes && <Lazy key="scenes" of={ScenesDialog} />}
                {showOnboarding && <Lazy key="onboarding" of={Onboarding} />}
            </AnimatePresence>
        </Root>
    );
}

export default Layout;
