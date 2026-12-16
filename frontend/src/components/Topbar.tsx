import { lazy, Suspense, useEffect, useRef, useState } from "react";
import { spin } from "../ui/keyframes";
import { useDismiss } from "../ui/hooks";
import { AnimatePresence } from "motion/react";
import { drop } from "../ui/motion";
import styled from "styled-components";
import {
    CaretDown,
    ChatTeardropText,
    Compass,
    DotsThree,
    ArrowUUpLeft,
    ArrowUUpRight,
    ClockCounterClockwise,
    Camera,
    CircleNotch,
    Export,
    FilmStrip,
    FilePlus,
    FloppyDisk,
    FolderOpen,
    GearSix,
    Hand,
    House,
    Printer,
    Shapes,
    SquaresFour,
    Star,
    SignOut,
    Sparkle,
    UserCircle,
    SlidersHorizontal,
    TrayArrowDown,
    VideoCamera,
} from "@phosphor-icons/react";
import { useScene } from "../scene/store";
import { download, exportGLB, exportName, importModel, parseSceneFile, saveSceneFile } from "../scene/io";
import { takeSnapshot } from "../viewport/snapshot";
import { useUI } from "../ui/store";
import { toggleInspector, useInspectorVisible } from "../ui/inspector";
import { useHands, warmUpHands } from "../hands/tracker";
import { useSettings } from "../settings/store";
import { Button, dropFocusAfterPress, IconButton, Input, Menu } from "./ui";
import { Dialog, Question } from "../account/Dialog";
import { toast } from "../ui/toast";
import { frameScene } from "../viewport/frame";
import { CollabBar } from "../collab/CollabBar";
import { useAccount } from "../account/store";
import { AccountButton } from "../account/AccountButton";
import { useTimeline } from "../scene/timeline";
import { COMPACT, MEDIUM, useCompact } from "../ui/compact";
import { track } from "../telemetry";
import { shortcut } from "../ui/keys";
import { openSpinClip, useSpinClip } from "../scene/spinClip";

const Bar = styled.div`
    height: var(--topbar);
    display: grid;
    // The sides take what their buttons need, so nothing wraps on a laptop screen.
    grid-template-columns: auto 1fr auto;
    gap: 8px;
    align-items: center;

    @media ${MEDIUM} {
        padding-left: 8px;
    }
    padding: 0 8px 0 16px;
    background: var(--surface);
    border-bottom: 1px solid var(--border);
    position: relative;
    z-index: 100;

    @media ${COMPACT} {
        grid-template-columns: auto 1fr auto;
        // Kept off the very edge of the screen, where a thumb misses.
        padding: 0 8px;
        gap: 4px;
        padding-top: env(safe-area-inset-top, 0px);
        height: calc(var(--topbar) + env(safe-area-inset-top, 0px));
    }

    // Fingers need bigger targets than a mouse. The icons stay the same size.
    @media (pointer: coarse) {
        ${IconButton} {
            width: 44px;
            height: 44px;
        }
    }
`;

// On phones the empty middle of the bar says which scene this is and that
// it's saved. A cloud scene's name can be tapped to rename it.
// It always takes the middle grid cell, so the buttons stay on the right;
// only what's inside is hidden on bigger screens.
const Title = styled.div`
    min-width: 0;
    text-align: center;
    line-height: 1.2;

    > button,
    small {
        overflow: hidden;
        text-overflow: ellipsis;
        white-space: nowrap;
    }
    > button {
        max-width: 100%;
        margin: 0 auto;
        padding: 4px 8px;
        border: 0;
        border-radius: 6px;
        background: transparent;
        color: var(--text);
        font: inherit;
        font-weight: 600;
    }
    > button:hover {
        background: var(--surface-hover);
    }
    ${Input} {
        height: 26px;
        padding: 0 6px;
        text-align: center;
    }
    small {
        color: var(--text-muted);
        font-size: 11px;
    }

    > * {
        display: none;
    }
    @media ${COMPACT} {
        > * {
            display: block;
        }
    }
    // Too narrow to say anything useful between the buttons.
    @media (max-width: 400px) {
        > * {
            display: none;
        }
    }
`;

// The cloud scene's name. Tapped, it becomes a field: Enter or tapping away
// saves the new name, Escape keeps the old one.
function SceneName({ id, title }: { id: string; title: string }) {
    const [editing, setEditing] = useState(false);
    const [draft, setDraft] = useState(title);
    // Escape closes the field without saving, even if a blur follows.
    const cancelled = useRef(false);
    const shown = title || "Untitled scene";

    async function finish() {
        setEditing(false);
        if (cancelled.current) return;
        const name = draft.trim();
        if (!name || name === title) return;
        try {
            await useAccount.getState().renameScene(id, name);
        } catch {
            toast("Couldn't rename the scene. Try again in a moment.");
        }
    }

    if (editing) {
        return (
            <Input
                autoFocus
                value={draft}
                maxLength={80}
                aria-label="Scene name"
                placeholder="Name this scene"
                onFocus={(e) => e.currentTarget.select()}
                onChange={(e) => setDraft(e.target.value)}
                onBlur={() => void finish()}
                onKeyDown={(e) => {
                    if (e.key === "Escape") {
                        cancelled.current = true;
                        setEditing(false);
                    }
                    if (e.key === "Enter") e.currentTarget.blur();
                }}
            />
        );
    }
    return (
        <button
            type="button"
            title="Rename"
            onClick={() => {
                cancelled.current = false;
                setDraft(title);
                setEditing(true);
            }}
        >
            {shown}
        </button>
    );
}

const Group = styled.div<{ $end?: boolean }>`
    display: flex;
    align-items: center;
    gap: 2px;
    justify-self: ${(p) => (p.$end ? "end" : "start")};
`;

const Brand = styled.a`
    font-weight: 600;
    margin-right: 12px;
    color: var(--text);
    text-decoration: none;

    @media ${MEDIUM} {
        display: none;
    }

    &[href]:hover {
        color: var(--accent);
    }

    @media ${COMPACT} {
        display: none;
    }
`;


// Hand control is what ShapeShift is about, so it gets a named button.
const HandsButton = styled(Button).attrs({ $variant: "outline" })`
    padding: 0 12px;

    .spin {
        animation: ${spin} 0.9s linear infinite;
    }
    margin: 0 2px;

    &[aria-pressed="true"],
    &[aria-pressed="true"]:hover:not(:disabled) {
        background: var(--accent-fill);
        border-color: var(--accent-fill);
        color: var(--accent-text);
    }
    @media ${MEDIUM} {
        padding: 0 8px;

        span {
            display: none;
        }
    }
`;

const Sep = styled.div`
    width: 1px;
    height: 18px;
    margin: 0 6px;
    background: var(--border);

    @media ${MEDIUM} {
        margin: 0 2px;
    }
`;

// Buttons that move into the "more" menu on small screens.
const Wide = styled.span`
    display: contents;

    @media ${COMPACT} {
        display: none;
    }
`;

const FileMenu = styled(Menu)`
    top: calc(100% + 6px);
    left: 0;
    min-width: 220px;
    max-height: calc(100vh - var(--topbar) - 24px);
    overflow-y: auto;

    > button {
        height: 40px;
    }
    // A row that can't be used yet stays in its place, greyed, saying why.
    > button[aria-disabled="true"] {
        color: var(--text-disabled);
        cursor: default;
    }
    > button[aria-disabled="true"]:hover {
        background: transparent;
    }
    > button > span {
        display: flex;
        flex-direction: column;
        line-height: 1.25;
    }
    > button small {
        color: var(--text-muted);
        font-size: 11px;
    }
`;

// A row of a menu, or "-" for a thin line between groups. Rows that switch
// something on and off give `active`. A row that can't be used right now
// gives `disabled` and a `hint` saying why, shown under its name.
type MenuItem = { label: string; icon: React.ReactNode; onClick: () => void; active?: boolean; disabled?: boolean; hint?: string };
type MenuEntry = MenuItem | "-";

const MenuButton = styled.button`
    display: inline-flex;
    align-items: center;
    gap: 4px;
    height: 30px;
    padding: 0 8px 0 10px;
    border: 0;
    border-radius: var(--radius);
    background: transparent;
    color: var(--text);
    font-weight: 500;

    &:hover,
    &[aria-expanded="true"] {
        background: var(--surface-hover);
    }
`;

// Opens a list of actions. With a label it's a named menu like File; without
// one it's the ⋯ button that holds everything on phones. Opening it puts
// focus on the first row; the arrow keys, Home and End move between rows,
// and Escape or Tab closes it.
function MoreMenu({ items, label }: { items: MenuEntry[]; label?: string }) {
    const [open, setOpen] = useState(false);
    const ref = useRef<HTMLDivElement>(null);
    const menu = useRef<HTMLDivElement>(null);
    const trigger = useRef<HTMLButtonElement>(null);
    useDismiss(ref, open, () => setOpen(false));
    useEffect(() => {
        if (open) menu.current?.querySelector<HTMLElement>("button")?.focus({ preventScroll: true });
    }, [open]);

    const onKeyDown = (e: React.KeyboardEvent) => {
        const rows = [...(menu.current?.querySelectorAll<HTMLElement>(":scope > button") ?? [])];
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

    return (
        <div ref={ref} style={{ position: "relative" }}>
            {label ? (
                <MenuButton ref={trigger} type="button" aria-haspopup="menu" aria-expanded={open} onClick={() => setOpen((v) => !v)}>
                    {label}
                    <CaretDown size={12} weight="bold" />
                </MenuButton>
            ) : (
                <IconButton ref={trigger} title="More" aria-haspopup="menu" aria-expanded={open} $active={open} onClick={() => setOpen((v) => !v)}>
                    <DotsThree size={20} weight="bold" />
                </IconButton>
            )}
            <AnimatePresence>
                {open && (
                    <FileMenu ref={menu} {...drop} style={{ transformOrigin: "top left" }} role="menu" aria-label={label ?? "More"} onKeyDown={onKeyDown}>
                        {items.map((item, i) =>
                            item === "-" ? (
                                <hr key={i} role="separator" />
                            ) : (
                                <button
                                    key={item.label}
                                    type="button"
                                    role={item.active === undefined ? "menuitem" : "menuitemcheckbox"}
                                    aria-checked={item.active}
                                    // Still focusable, so the arrow keys reach it and its hint is read out.
                                    aria-disabled={item.disabled || undefined}
                                    tabIndex={-1}
                                    onClick={(e) => {
                                        if (item.disabled) return;
                                        setOpen(false);
                                        // Chosen with the keyboard: focus goes back to the menu's button.
                                        if (e.detail === 0) trigger.current?.focus();
                                        item.onClick();
                                    }}
                                >
                                    {item.icon}
                                    {item.hint ? (
                                        <span>
                                            {item.label}
                                            <small>{item.hint}</small>
                                        </span>
                                    ) : (
                                        item.label
                                    )}
                                </button>
                            ),
                        )}
                    </FileMenu>
                )}
            </AnimatePresence>
        </div>
    );
}

const PrintDialog = lazy(() => import("./PrintDialog"));
const SpinClipDialog = lazy(() => import("./SpinClipDialog"));

// Renders the current view at twice the screen's resolution, without editor
// overlays, and downloads it as a PNG.
async function saveImage() {
    track("export", "png");
    const shot = takeSnapshot({ view: "current", format: "png", supersample: 2, maxSize: 4096, clean: true });
    if (!shot) return;
    const blob = await (await fetch(shot.dataUrl)).blob();
    download(blob, await exportName("png"), "image/png");
}

export function Topbar() {
    const timelineOpen = useTimeline((s) => s.open);
    const setTimelineOpen = useTimeline((s) => s.setOpen);
    const run = useScene((s) => s.run);
    const undo = useScene((s) => s.undo);
    const redo = useScene((s) => s.redo);
    const canUndo = useScene((s) => s.past.length > 0);
    const canRedo = useScene((s) => s.future.length > 0);
    const showInspector = useInspectorVisible();
    const showChat = useUI((s) => s.showChat);
    const setShowChat = useUI((s) => s.setShowChat);
    const setShowSettings = useUI((s) => s.setShowSettings);
    const setShowTemplates = useUI((s) => s.setShowTemplates);
    const showHistory = useUI((s) => s.showHistory);
    const setShowHistory = useUI((s) => s.setShowHistory);
    const handStatus = useHands((s) => s.status);
    const setHands = useHands((s) => s.setEnabled);
    const [printing, setPrinting] = useState(false);
    const [confirmingNew, setConfirmingNew] = useState(false);
    const clipOpen = useSpinClip((s) => s.open);
    const signedIn = useAccount((s) => s.user !== null);
    const plan = useAccount((s) => s.user?.plan);
    const cloudId = useAccount((s) => s.cloudId);
    const cloudTitle = useAccount((s) => s.cloudTitle);
    const saveState = useAccount((s) => s.save);
    const openRef = useRef<HTMLInputElement>(null);
    const importRef = useRef<HTMLInputElement>(null);

    async function onOpen(e: React.ChangeEvent<HTMLInputElement>) {
        const file = e.target.files?.[0];
        e.target.value = "";
        if (!file) return;
        const doc = parseSceneFile(await file.text());
        if (!doc) return toast("That file isn't a ShapeShift scene. Pick a .json file you downloaded from here.");
        // An opened file is its own scene, not the one saved in the cloud.
        useAccount.getState().unlink();
        // Undo brings back what was here before, as with a template.
        useScene.getState().replaceDoc(doc);
        frameScene();
    }

    async function onImport(e: React.ChangeEvent<HTMLInputElement>) {
        const file = e.target.files?.[0];
        e.target.value = "";
        if (!file) return;
        try {
            const objects = await importModel(file);
            if (objects.length) run({ type: "insert", objects });
        } catch {
            toast("Couldn't read that model. Use a .glb or .gltf file.");
        }
    }

    function startNew() {
        run({ type: "clear" });
        toast("Started a new scene.", { label: "Undo", run: () => useScene.getState().undo() });
    }

    const compact = useCompact();
    // An empty scene would download an empty model or a blank picture.
    const empty = useScene((s) => s.doc.objects.length === 0);
    const needsShapes = empty ? { disabled: true, hint: "Add a shape first" } : {};
    const fileItems: MenuEntry[] = [
        {
            label: "New scene",
            icon: <FilePlus size={18} />,
            onClick: () => {
                if (useScene.getState().doc.objects.length === 0) return;
                if (useSettings.getState().confirmNew) setConfirmingNew(true);
                else startNew();
            },
        },
        { label: "Start from a template", icon: <Shapes size={18} />, onClick: () => setShowTemplates(true) },
        { label: "Open scene file", icon: <FolderOpen size={18} />, onClick: () => openRef.current?.click() },
        "-",
        { label: "Download scene file", icon: <FloppyDisk size={18} />, onClick: () => saveSceneFile(useScene.getState().doc) },
        { label: "Import model", icon: <TrayArrowDown size={18} />, onClick: () => importRef.current?.click() },
        "-",
        { label: "Save image", icon: <Camera size={18} />, onClick: saveImage, ...needsShapes },
        { label: "Make a spinning clip", icon: <VideoCamera size={18} />, onClick: openSpinClip, ...needsShapes },
        { label: "Download for other 3D apps (.glb)", icon: <Export size={18} />, onClick: () => exportGLB(useScene.getState().doc), ...needsShapes },
        { label: "Export for 3D printing", icon: <Printer size={18} />, onClick: () => setPrinting(true) },
        "-",
        { label: "Explore shared scenes", icon: <Compass size={18} />, onClick: () => location.assign("/explore") },
        { label: "Send feedback", icon: <ChatTeardropText size={18} />, onClick: () => useUI.getState().setShowFeedback(true) },
    ];
    // Hand control is on while it runs or starts. After an error it's off,
    // and pressing it tries again.
    const handsOn = handStatus === "running" || handStatus === "starting";
    const handsLabel = handsOn ? "Turn off hand control" : handStatus === "error" ? "Try hand control again" : "Turn on hand control";

    // On phones everything is in here, in groups. Hand control comes first:
    // it's what ShapeShift is about.
    const menuItems: MenuEntry[] = [
        { label: handStatus === "error" ? "Try hand control again" : "Hand control", icon: <Hand size={18} />, onClick: () => setHands(!handsOn), active: handsOn },
        "-",
        ...(signedIn
            ? [
                  { label: "All scenes", icon: <SquaresFour size={18} />, onClick: () => location.assign("/") },
                  { label: "My scenes", icon: <FolderOpen size={18} />, onClick: () => useAccount.getState().setShowScenes(true) },
              ]
            : [
                  { label: "Home", icon: <House size={18} />, onClick: () => location.assign("/") },
                  { label: "Sign in", icon: <UserCircle size={18} />, onClick: () => useAccount.getState().setShowSignIn(true) },
              ]),
        "-",
        ...fileItems,
        "-",
        { label: "History", icon: <ClockCounterClockwise size={18} />, onClick: () => setShowHistory(!showHistory), active: showHistory },
        { label: "Animation timeline", icon: <FilmStrip size={18} />, onClick: () => setTimelineOpen(!timelineOpen), active: timelineOpen },
        "-",
        { label: "Settings", icon: <GearSix size={18} />, onClick: () => setShowSettings(true) },
        ...(signedIn
            ? [
                  { label: plan === "pro" ? "Manage your plan" : "Upgrade to Pro", icon: <Star size={18} />, onClick: () => location.assign("/pricing") },
                  { label: "Sign out", icon: <SignOut size={18} />, onClick: () => void useAccount.getState().signOut() },
              ]
            : []),
    ];

    return (
        <Bar>
            <Group>
                <Brand href="/" title={signedIn ? "All your scenes" : "Home"}>
                    ShapeShift
                </Brand>
                {compact && <MoreMenu items={menuItems} />}
                <Wide>
                    <MoreMenu items={fileItems} label="File" />
                </Wide>
                <input ref={openRef} type="file" accept=".json" hidden onChange={onOpen} />
                {printing && (
                    <Suspense fallback={null}>
                        <PrintDialog onClose={() => setPrinting(false)} />
                    </Suspense>
                )}
                {clipOpen && (
                    <Suspense fallback={null}>
                        <SpinClipDialog />
                    </Suspense>
                )}
                <input ref={importRef} type="file" accept=".glb,.gltf" hidden onChange={onImport} />
            </Group>
            {/* The middle stays clear on bigger screens: there are no modes to
                switch between. Preview is the eye by the view cube. */}
            <Title>
                {cloudId && <SceneName id={cloudId} title={cloudTitle} />}
                <small>{cloudId ? (saveState === "saving" ? "Saving…" : saveState === "error" ? "Not saved" : "Saved") : "Saved on this device"}</small>
            </Title>
            <Group $end>
                {/* On phones the account lives in the ⋯ menu. */}
                <Wide>
                    <AccountButton />
                </Wide>
                <CollabBar />
                {/* Pressed with a mouse or finger, these let go of focus, so
                    Space and Enter afterwards go to the editor. */}
                <IconButton title="Undo" disabled={!canUndo} onClick={undo} onPointerUp={dropFocusAfterPress}>
                    <ArrowUUpLeft size={18} />
                </IconButton>
                <IconButton title="Redo" disabled={!canRedo} onClick={redo} onPointerUp={dropFocusAfterPress}>
                    <ArrowUUpRight size={18} />
                </IconButton>
                <Wide>
                    <IconButton title="History" $active={showHistory} onClick={() => setShowHistory(!showHistory)} onPointerUp={dropFocusAfterPress}>
                        <ClockCounterClockwise size={18} />
                    </IconButton>
                    <Sep />
                    <IconButton title="Animation timeline" $active={timelineOpen} onClick={() => setTimelineOpen(!timelineOpen)} onPointerUp={dropFocusAfterPress}>
                        <FilmStrip size={18} />
                    </IconButton>
                    <HandsButton
                        type="button"
                        title={handsLabel}
                        aria-pressed={handsOn}
                        onClick={() => setHands(!handsOn)}
                        onPointerUp={dropFocusAfterPress}
                        // About to be pressed, most likely: start loading the tracker.
                        onPointerEnter={() => void warmUpHands()}
                        onFocus={() => void warmUpHands()}
                    >
                        {handStatus === "starting" ? <CircleNotch className="spin" size={16} /> : <Hand size={16} weight={handsOn ? "fill" : "regular"} />}
                        <span>Hands</span>
                    </HandsButton>
                </Wide>
                <IconButton title="Details" $active={showInspector} onClick={toggleInspector} onPointerUp={dropFocusAfterPress}>
                    <SlidersHorizontal size={18} />
                </IconButton>
                <IconButton title="Assistant" $active={showChat} onClick={() => setShowChat(!showChat)} onPointerUp={dropFocusAfterPress}>
                    <Sparkle size={18} />
                </IconButton>
                <Wide>
                    <IconButton title={`Settings (${shortcut(",")})`} onClick={() => setShowSettings(true)}>
                        <GearSix size={18} />
                    </IconButton>
                </Wide>
            </Group>
            <AnimatePresence>
                {confirmingNew && (
                    <Dialog key="new" title="Start a new scene?" width={360} onClose={() => setConfirmingNew(false)}>
                        <Question>
                            <p>This clears everything in the scene. You can bring it back with Undo.</p>
                            <div>
                                <Button $variant="outline" onClick={() => setConfirmingNew(false)}>
                                    Cancel
                                </Button>
                                <Button
                                    $variant="primary"
                                    data-autofocus
                                    onClick={() => {
                                        setConfirmingNew(false);
                                        run({ type: "clear" });
                                    }}
                                >
                                    Start new scene
                                </Button>
                            </div>
                        </Question>
                    </Dialog>
                )}
            </AnimatePresence>
        </Bar>
    );
}

export default Topbar;
