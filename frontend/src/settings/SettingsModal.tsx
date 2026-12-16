import { createContext, useCallback, useContext, useEffect, useId, useLayoutEffect, useRef, useState, useSyncExternalStore, type KeyboardEvent, type ReactNode } from "react";
import styled from "styled-components";
import { AnimatePresence } from "motion/react";
import { Modal } from "../components/Modal";
import { Dialog as Ask } from "../account/Dialog";
import { BookOpen, Cube, Database, Hand, Keyboard, Monitor, PencilSimple, Sparkle, X } from "@phosphor-icons/react";
import { ModelPicker } from "../components/assistant/ModelPicker";
import { useModelChoice } from "../assistant/modelChoice";
import { useUI, type SettingsSection } from "../ui/store";
import { useHands } from "../hands/tracker";
import { useSettings, type Settings } from "./store";
import { Button, IconButton, Segment, Segmented, Select } from "../components/ui";

const PHONE = "(max-width: 560px)";

// On a phone the tabs wrap in rows instead of running down the side.
const watchPhone = (change: () => void) => {
    const mq = window.matchMedia(PHONE);
    mq.addEventListener("change", change);
    return () => mq.removeEventListener("change", change);
};
const usePhone = () => useSyncExternalStore(watchPhone, () => window.matchMedia(PHONE).matches);

// A fixed height on wide screens, so switching tabs doesn't make it jump. On a
// phone it's only as tall as what's in it.
const Dialog = styled(Modal)`
    position: relative;
    width: min(760px, 100%);
    height: min(560px, 100%);
    max-height: 100%;
    display: grid;
    grid-template-columns: 190px 1fr;

    @media ${PHONE} {
        display: flex;
        flex-direction: column;
        height: auto;
    }
`;

const Side = styled.div`
    padding: 12px 8px;
    border-right: 1px solid var(--border);
    background: var(--bg);

    @media ${PHONE} {
        flex-shrink: 0;
        padding: 10px 8px 8px;
        border-right: none;
        border-bottom: 1px solid var(--border);
    }
`;

const NavTitle = styled.div`
    font-weight: 600;
    padding: 4px 10px 12px;

    @media ${PHONE} {
        // Leaves room for the Close button beside it.
        padding: 6px 44px 10px 10px;
    }
`;

// Down the side on wide screens; on a phone the tabs wrap so every name shows.
const Nav = styled.div`
    display: flex;
    flex-direction: column;
    gap: 2px;

    @media ${PHONE} {
        flex-direction: row;
        flex-wrap: wrap;
    }
`;

const Close = styled(IconButton)`
    position: absolute;
    top: 11px;
    right: 10px;

    @media ${PHONE} {
        top: 10px;
        right: 8px;
    }
`;

const NavItem = styled.button<{ $active: boolean }>`
    display: flex;
    align-items: center;
    gap: 8px;
    height: 32px;
    padding: 0 10px;
    border: none;
    border-radius: var(--radius);
    text-align: left;
    white-space: nowrap;
    color: ${(p) => (p.$active ? "var(--text)" : "var(--text-muted)")};
    background: ${(p) => (p.$active ? "var(--surface-raised)" : "transparent")};

    &:hover {
        color: var(--text);
    }
`;

const Main = styled.div`
    display: flex;
    flex-direction: column;
    min-height: 0;
`;

const Header = styled.div`
    display: flex;
    align-items: center;
    height: 52px;
    padding: 0 50px 0 20px;
    border-bottom: 1px solid var(--border);
    font-weight: 600;
    flex-shrink: 0;

    // The selected tab already says where you are.
    @media ${PHONE} {
        display: none;
    }
`;

const Body = styled.div`
    overflow: auto;
    padding: 4px 20px 20px;
`;

const Group = styled.div`
    padding: 16px 0 4px;

    & + & {
        border-top: 1px solid var(--border);
    }
`;

const GroupTitle = styled.div`
    color: var(--text-muted);
    font-size: 12px;
    margin-bottom: 4px;
`;

const RowEl = styled.div`
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 16px;
    min-height: 44px;
    padding: 6px 0;
`;

const RowText = styled.div`
    display: flex;
    flex-direction: column;
    gap: 2px;
`;

const Hint = styled.span`
    color: var(--text-muted);
    font-size: 12px;
    line-height: 1.4;
`;

const Control = styled.div`
    flex-shrink: 0;
    display: flex;
    align-items: center;
    gap: 10px;
`;

const SwitchEl = styled.button<{ $on: boolean }>`
    position: relative;
    width: 36px;
    height: 20px;
    border: none;
    border-radius: 999px;
    padding: 0;
    background: ${(p) => (p.$on ? "var(--accent)" : "var(--surface-hover)")};
    transition: background 0.15s ease;

    &::after {
        content: "";
        position: absolute;
        top: 2px;
        left: ${(p) => (p.$on ? "18px" : "2px")};
        width: 16px;
        height: 16px;
        border-radius: 50%;
        background: #fff;
        transition: left 0.15s ease;
    }
`;

const Range = styled.input`
    width: 150px;
    accent-color: var(--accent);
`;

const Value = styled.span`
    width: 44px;
    text-align: right;
    color: var(--text-muted);
    font-variant-numeric: tabular-nums;
`;

const Narrow = styled(Select)`
    width: 190px;
`;

// Red, with a border so it reads as a button and not a warning.
const DangerButton = styled(Button).attrs({ $variant: "danger" as const })`
    border-color: var(--border-strong);
    font-weight: 500;
`;

// The question in a confirm box, with its buttons at the end.
const AskBody = styled.div`
    p {
        margin: 0 0 16px;
        color: var(--text-muted);
    }
    div {
        display: flex;
        justify-content: flex-end;
        gap: 8px;
    }
`;

// Things in Settings that are asked about first.
type Asking = "reset" | "forget";

// What a gesture does, in the gesture guide.
const Does = styled.span`
    color: var(--text-muted);
    text-align: right;
    max-width: 260px;
`;

// Every hand gesture and spoken shortcut, so they're all in one place.
const GESTURES: [string, [string, string][]][] = [
    [
        "One hand",
        [
            ["Point", "Moves the cursor; buttons and shapes near it light up"],
            ["Pinch a shape", "Picks it up to move it"],
            ["Reach toward the screen while holding", "Pushes it away; pull back to bring it closer"],
            ["Pinch empty space", "Turns the view"],
            ["Pinch a button, let go", "Presses it"],
            ["Pinch a panel and move", "Scrolls it"],
            ["Pinch a slider and move", "Sets it"],
            ["Open palm, held still", "Hand menu: shapes, undo, fit view, talk"],
        ],
    ],
    [
        "Both hands",
        [
            ["Pinch both, spread apart", "Zooms in and out"],
            ["Pinch both, move together", "Pans the view"],
            ["Pinch both, twist like a wheel", "Turns the view"],
            ["Hold a shape, pinch with the other and spread or twist", "Resizes and turns it"],
        ],
    ],
    [
        "While one hand holds a shape",
        [
            ["Tap the other hand on empty space", "Leaves a copy behind"],
            ["Tap the other hand on another shape", "Selects that too (tap again to deselect)"],
            ["Open the other palm", "Menu for the shape: color, duplicate, hole, delete"],
        ],
    ],
    [
        "Thumb to a fingertip",
        [
            ["Thumb to middle finger", "Talk to the assistant"],
            ["Thumb to ring finger", "Preview, and back to editing"],
            ["Thumb to pinky", "Undo"],
        ],
    ],
    [
        "Saying it",
        [
            ["“Undo”, “redo”, “delete it”, “duplicate”", "Done straight away"],
            ["“Add a sphere”, “fit view”, “select all”, “preview mode”", "Done straight away"],
            ["Anything else", "Goes to the assistant"],
        ],
    ],
];

const Keys = styled.span`
    display: inline-flex;
    gap: 4px;
`;

const Key = styled.kbd`
    min-width: 24px;
    height: 24px;
    padding: 0 6px;
    display: inline-flex;
    align-items: center;
    justify-content: center;
    border: 1px solid var(--border-strong);
    border-radius: 6px;
    font: inherit;
    font-size: 12px;
    color: var(--text-muted);
`;

// A row's label and hint, so the switch, slider or choice in it is read out
// with its name.
const RowLabel = createContext<{ "aria-labelledby"?: string; "aria-describedby"?: string }>({});

function Row({ label, hint, children }: { label: string; hint?: string; children: ReactNode }) {
    const id = useId();
    const names = { "aria-labelledby": `${id}-label`, "aria-describedby": hint ? `${id}-hint` : undefined };
    return (
        <RowEl>
            <RowText>
                <span id={`${id}-label`}>{label}</span>
                {hint && <Hint id={`${id}-hint`}>{hint}</Hint>}
            </RowText>
            <Control>
                <RowLabel.Provider value={names}>{children}</RowLabel.Provider>
            </Control>
        </RowEl>
    );
}

function Toggle({ k }: { k: { [K in keyof Settings]: Settings[K] extends boolean ? K : never }[keyof Settings] }) {
    const on = useSettings((s) => s[k]);
    const set = useSettings((s) => s.set);
    const names = useContext(RowLabel);
    return <SwitchEl type="button" role="switch" aria-checked={on} {...names} $on={on} onClick={() => set({ [k]: !on })} />;
}

function Slider({
    k,
    min,
    max,
    step,
    format = (v) => `${v.toFixed(1)}×`,
}: {
    k: { [K in keyof Settings]: Settings[K] extends number ? K : never }[keyof Settings];
    min: number;
    max: number;
    step: number;
    format?: (v: number) => string;
}) {
    const value = useSettings((s) => s[k]);
    const set = useSettings((s) => s.set);
    const names = useContext(RowLabel);
    return (
        <>
            <Range
                type="range"
                min={min}
                max={max}
                step={step}
                value={value}
                {...names}
                aria-valuetext={format(value)}
                onChange={(e) => set({ [k]: Number(e.target.value) })}
            />
            <Value>{format(value)}</Value>
        </>
    );
}

function Choice<K extends keyof Settings>({ k, options }: { k: K; options: { value: Settings[K]; label: string }[] }) {
    const value = useSettings((s) => s[k]);
    const set = useSettings((s) => s.set);
    const names = useContext(RowLabel);
    return (
        <Segmented role="group" {...names}>
            {options.map((o) => (
                <Segment key={String(o.value)} type="button" $active={value === o.value} aria-pressed={value === o.value} onClick={() => set({ [k]: o.value } as Partial<Settings>)}>
                    {o.label}
                </Segment>
            ))}
        </Segmented>
    );
}

function TutorialButton() {
    const done = useSettings((s) => s.handsTutorialDone);
    const set = useSettings((s) => s.set);
    return (
        <Button disabled={!done} onClick={() => set({ handsTutorialDone: false })}>
            {done ? "Show it again" : "Comes up next time"}
        </Button>
    );
}

function CameraPicker() {
    const cameraId = useSettings((s) => s.cameraId);
    const set = useSettings((s) => s.set);
    const status = useHands((s) => s.status);
    const setEnabled = useHands((s) => s.setEnabled);
    const [cameras, setCameras] = useState<MediaDeviceInfo[]>([]);
    const names = useContext(RowLabel);

    useEffect(() => {
        const load = () =>
            navigator.mediaDevices
                ?.enumerateDevices()
                .then((d) => setCameras(d.filter((x) => x.kind === "videoinput")))
                .catch(() => setCameras([]));
        load();
        navigator.mediaDevices?.addEventListener("devicechange", load);
        return () => navigator.mediaDevices?.removeEventListener("devicechange", load);
    }, [status]);

    return (
        <Narrow
            {...names}
            value={cameraId}
            onChange={async (e) => {
                set({ cameraId: e.target.value });
                if (status === "running") {
                    await setEnabled(false);
                    await setEnabled(true);
                }
            }}
        >
            <option value="">Default camera</option>
            {cameras.map((c, i) => (
                <option key={c.deviceId || i} value={c.deviceId}>
                    {c.label || `Camera ${i + 1}`}
                </option>
            ))}
        </Narrow>
    );
}

const mac = navigator.platform.toLowerCase().includes("mac");
const MOD = mac ? "⌘" : "Ctrl";
const ALT = mac ? "⌥" : "Alt";

// "or" and "–" are words between the keys, not keys.
const SHORTCUTS: [string, string[]][] = [
    ["Undo", [MOD, "Z"]],
    ["Redo", [MOD, "Shift", "Z", "or", MOD, "Y"]],
    ["Duplicate", [MOD, "D"]],
    ["Select all", [MOD, "A"]],
    ["Group", [MOD, "G"]],
    ["Ungroup", [MOD, "Shift", "G"]],
    ["Delete", ["Delete", "or", "Backspace"]],
    ["Deselect", ["Esc"]],
    ["Move the selection along the floor", ["←", "↑", "→", "↓"]],
    ["Move it 10 times as far", ["Shift", "←↑→↓"]],
    ["Move it up or down", [ALT, "↑", "or", "↓"]],
    ["Drop the selection onto the floor", ["D"]],
    ["Fit the view", ["F"]],
    ["Precise arrows: move, turn, stretch (again to hide)", ["W", "E", "R"]],
    ["Edit points of the selected shape", ["Enter"]],
    ["Preview (hold Space to peek)", ["P"]],
    ["Add box, sphere, cylinder, cone, torus, plane", ["1", "–", "6"]],
    ["Open assistant", [MOD, "L"]],
    ["Focus the assistant", ["/"]],
    ["Open settings", [MOD, ","]],
    ["Show these shortcuts", ["?"]],
];

const SECTIONS = [
    { id: "appearance", label: "Appearance", Icon: Monitor },
    { id: "viewport", label: "Viewport", Icon: Cube },
    { id: "editing", label: "Editing", Icon: PencilSimple },
    { id: "assistant", label: "Assistant", Icon: Sparkle },
    { id: "hands", label: "Hand control", Icon: Hand },
    { id: "gestures", label: "Gesture guide", Icon: BookOpen },
    { id: "shortcuts", label: "Shortcuts", Icon: Keyboard },
    { id: "data", label: "Data", Icon: Database },
] as const satisfies readonly { id: SettingsSection; label: string; Icon: unknown }[];

type SectionId = (typeof SECTIONS)[number]["id"];

// The assistant's model, with what each one is like.
function AssistantSection() {
    const choice = useModelChoice();
    return (
        <Group>
            <Row label="Model" hint={choice ? `${choice.current.detail}${choice.current.cost > 1 ? ` Each message uses ${choice.current.cost} of your prompts.` : ""}` : "Only one model is available on this server."}>
                <ModelPicker full />
            </Row>
        </Group>
    );
}

function forgetSavedScene() {
    try {
        localStorage.removeItem("shapeshift-scene");
    } catch (error) {
        console.warn("Couldn't remove the saved scene", error);
    }
}

function Section({ id, ask }: { id: SectionId; ask: (what: Asking) => void }) {

    switch (id) {
        case "appearance":
            return (
                <Group>
                    <Row label="Theme">
                        <Choice
                            k="theme"
                            options={[
                                { value: "system", label: "System" },
                                { value: "dark", label: "Dark" },
                                { value: "light", label: "Light" },
                            ]}
                        />
                    </Row>
                    <Row label="Render quality" hint="Lower it if the editor feels slow">
                        <Choice
                            k="quality"
                            options={[
                                { value: "performance", label: "Smooth" },
                                { value: "balanced", label: "Balanced" },
                                { value: "sharp", label: "Sharp" },
                            ]}
                        />
                    </Row>
                    <Row label="Take the quick tour">
                        <Button
                            type="button"
                            $variant="outline"
                            onClick={() => {
                                useUI.getState().setShowSettings(false);
                                useUI.getState().setShowOnboarding(true);
                            }}
                        >
                            Start
                        </Button>
                    </Row>
                </Group>
            );
        case "viewport":
            return (
                <>
                    <Group>
                        <GroupTitle>Display</GroupTitle>
                        <Row label="Grid">
                            <Toggle k="showGrid" />
                        </Row>
                        <Row label="Axis lines">
                            <Toggle k="showAxes" />
                        </Row>
                        <Row label="Shadows in preview">
                            <Toggle k="shadows" />
                        </Row>
                    </Group>
                    <Group>
                        <GroupTitle>Camera</GroupTitle>
                        <Row label="Field of view">
                            <Slider k="fov" min={25} max={90} step={1} format={(v) => `${v}°`} />
                        </Row>
                        <Row label="Orbit speed">
                            <Slider k="orbitSpeed" min={0.25} max={3} step={0.05} />
                        </Row>
                        <Row label="Zoom speed">
                            <Slider k="zoomSpeed" min={0.25} max={3} step={0.05} />
                        </Row>
                        <Row label="Zoom toward the cursor">
                            <Toggle k="zoomToCursor" />
                        </Row>
                    </Group>
                </>
            );
        case "editing":
            return (
                <>
                    <Group>
                        <GroupTitle>Units</GroupTitle>
                        <Row label="Length">
                            <Choice
                                k="units"
                                options={[
                                    { value: "m", label: "m" },
                                    { value: "cm", label: "cm" },
                                    { value: "mm", label: "mm" },
                                ]}
                            />
                        </Row>
                        <Row label="Angles">
                            <Choice
                                k="angleUnit"
                                options={[
                                    { value: "deg", label: "Degrees" },
                                    { value: "rad", label: "Radians" },
                                ]}
                            />
                        </Row>
                    </Group>
                    <Group>
                        <GroupTitle>Safety</GroupTitle>
                        <Row label="Confirm before starting a new scene">
                            <Toggle k="confirmNew" />
                        </Row>
                        <Row label="Autosave" hint="Keeps your scene in this browser between visits">
                            <Toggle k="autosave" />
                        </Row>
                    </Group>
                </>
            );
        case "assistant":
            return <AssistantSection />;
        case "hands":
            return (
                <>
                    <Group>
                        <GroupTitle>Camera</GroupTitle>
                        <Row label="Camera">
                            <CameraPicker />
                        </Row>
                        <Row label="Camera preview">
                            <Toggle k="showHandPreview" />
                        </Row>
                        <Row label="Hand skeleton in preview">
                            <Toggle k="showSkeleton" />
                        </Row>
                        <Row label="Turn on when the editor opens" hint="Starts the camera right away if you had hand control on last time">
                            <Toggle k="handsAutoStart" />
                        </Row>
                        <Row label="Gesture tutorial" hint="Walks through each gesture the next time hand control is on">
                            <TutorialButton />
                        </Row>
                    </Group>
                    <Group>
                        <GroupTitle>Gestures</GroupTitle>
                        <Row label="Hand that grabs objects" hint="The other hand orbits the camera">
                            <Choice
                                k="handObject"
                                options={[
                                    { value: "Right", label: "Right" },
                                    { value: "Left", label: "Left" },
                                ]}
                            />
                        </Row>
                        <Row label="Pinch sensitivity" hint="Higher catches looser pinches">
                            <Slider k="pinchSensitivity" min={0.6} max={1.6} step={0.05} />
                        </Row>
                        <Row label="Smoothing" hint="Higher is steadier but lags more">
                            <Slider k="handSmoothing" min={0} max={1} step={0.05} format={(v) => `${Math.round(v * 100)}%`} />
                        </Row>
                        <Row label="Orbit speed">
                            <Slider k="handOrbitSpeed" min={0.25} max={3} step={0.05} />
                        </Row>
                        <Row label="Zoom speed">
                            <Slider k="handZoomSpeed" min={0.25} max={3} step={0.05} />
                        </Row>
                        <Row label="Magnetic targeting" hint="How strongly nearby buttons and shapes pull the hand cursor onto them">
                            <Slider k="handMagnet" min={0} max={2} step={0.1} format={(v) => (v === 0 ? "Off" : `${Math.round(v * 100)}%`)} />
                        </Row>
                    </Group>
                </>
            );
        case "gestures":
            return (
                <>
                    {GESTURES.map(([title, rows]) => (
                        <Group key={title}>
                            <GroupTitle>{title}</GroupTitle>
                            {rows.map(([gesture, does]) => (
                                <Row key={gesture} label={gesture}>
                                    <Does>{does}</Does>
                                </Row>
                            ))}
                        </Group>
                    ))}
                </>
            );
        case "shortcuts":
            return (
                <Group>
                    {SHORTCUTS.map(([label, keys]) => (
                        <Row key={label} label={label}>
                            <Keys>
                                {keys.map((k, i) => (k === "–" || k === "or" ? <span key={i}>{k}</span> : <Key key={i}>{k}</Key>))}
                            </Keys>
                        </Row>
                    ))}
                </Group>
            );
        case "data":
            return (
                <Group>
                    <Row label="Share anonymous usage" hint="Sends anonymous timings and crash reports, never who you are. Helps us make ShapeShift easier.">
                        <Toggle k="shareUsage" />
                    </Row>
                    <Row label="Reset settings" hint="Puts every setting back to its default">
                        <Button
                            type="button"
                            $variant="outline"
                            onClick={() => ask("reset")}
                        >
                            Reset
                        </Button>
                    </Row>
                    <Row label="Forget the saved scene" hint="Removes the autosaved copy from this browser">
                        <DangerButton
                            type="button"
                            onClick={() => ask("forget")}
                        >
                            Forget
                        </DangerButton>
                    </Row>
                </Group>
            );
    }
}

export function SettingsModal() {
    const open = useUI((s) => s.showSettings);
    const setOpen = useUI((s) => s.setShowSettings);
    const asked = useUI((s) => s.settingsSection);
    const [section, setSection] = useState<SectionId>(asked ?? "appearance");
    // Opened at a given tab (from the camera error, or "?"): go there before
    // it paints, and clear the request so a plain open later isn't sent there.
    useLayoutEffect(() => {
        if (!open || !asked) return;
        setSection(asked);
        useUI.setState({ settingsSection: null });
    }, [open, asked]);
    const reset = useSettings((s) => s.reset);
    const [asking, setAsking] = useState<Asking | null>(null);
    const askingNow = useRef(asking);
    askingNow.current = asking;
    const stopAsking = useCallback(() => setAsking(null), []);
    // Escape reaches both boxes while a question is up; it only closes the question.
    const close = useCallback(() => (askingNow.current ? setAsking(null) : setOpen(false)), [setOpen]);
    const nav = useRef<HTMLDivElement>(null);
    const id = useId();
    const phone = usePhone();

    if (!open) return null;
    const current = SECTIONS.find((s) => s.id === section)!;

    // Arrow keys move between the tabs.
    function onNavKey(e: KeyboardEvent) {
        const at = SECTIONS.findIndex((s) => s.id === section);
        const n = SECTIONS.length;
        const moves: Record<string, number> = { ArrowDown: at + 1, ArrowRight: at + 1, ArrowUp: at - 1, ArrowLeft: at - 1, Home: 0, End: n - 1 };
        if (!(e.key in moves)) return;
        e.preventDefault();
        const to = (moves[e.key] + n) % n;
        setSection(SECTIONS[to].id);
        nav.current?.querySelectorAll<HTMLElement>("[role=tab]")[to]?.focus();
    }

    return (
        <>
            <Dialog label="Settings" onClose={close}>
                <Side>
                    <NavTitle id={`${id}-title`}>Settings</NavTitle>
                    <Nav ref={nav} role="tablist" aria-orientation={phone ? "horizontal" : "vertical"} aria-labelledby={`${id}-title`} onKeyDown={onNavKey}>
                        {SECTIONS.map(({ id: tab, label, Icon }) => (
                            <NavItem
                                key={tab}
                                type="button"
                                role="tab"
                                id={`${id}-tab-${tab}`}
                                aria-selected={tab === section}
                                aria-controls={`${id}-panel`}
                                tabIndex={tab === section ? 0 : -1}
                                $active={tab === section}
                                onClick={() => setSection(tab)}
                            >
                                <Icon size={16} />
                                {label}
                            </NavItem>
                        ))}
                    </Nav>
                </Side>
                <Main>
                    <Header>{current.label}</Header>
                    <Body role="tabpanel" id={`${id}-panel`} aria-labelledby={`${id}-tab-${section}`}>
                        <Section id={section} ask={setAsking} />
                    </Body>
                </Main>
                <Close title="Close" onClick={close}>
                    <X size={16} />
                </Close>
            </Dialog>
            <AnimatePresence>
                {asking === "reset" && (
                    <Ask key="reset" title="Reset all settings?" width={360} onClose={stopAsking}>
                        <AskBody>
                            <p>Every setting goes back to how it started. Your scene stays as it is.</p>
                            <div>
                                <Button onClick={stopAsking}>Cancel</Button>
                                <Button
                                    $variant="outline"
                                    data-autofocus
                                    onClick={() => {
                                        setAsking(null);
                                        reset();
                                    }}
                                >
                                    Reset
                                </Button>
                            </div>
                        </AskBody>
                    </Ask>
                )}
                {asking === "forget" && (
                    <Ask key="forget" title="Forget the saved scene?" width={360} onClose={stopAsking}>
                        <AskBody>
                            <p>This removes the copy kept in this browser. The scene on screen stays open.</p>
                            <div>
                                <Button onClick={stopAsking}>Cancel</Button>
                                <DangerButton
                                    onClick={() => {
                                        setAsking(null);
                                        forgetSavedScene();
                                    }}
                                >
                                    Forget
                                </DangerButton>
                            </div>
                        </AskBody>
                    </Ask>
                )}
            </AnimatePresence>
        </>
    );
}

export default SettingsModal;
