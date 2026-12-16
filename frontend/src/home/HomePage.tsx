import { lazy, Suspense, useEffect, useMemo, useState, type CSSProperties } from "react";
import styled from "styled-components";
import { ArrowRight, Cube, Plus } from "@phosphor-icons/react";
import { useAccount } from "../account/store";
import { SceneCard } from "../account/SceneCard";
import { useScene } from "../scene/store";
import { PRINT_TEMPLATES, TEMPLATES, buildTemplate } from "../scene/templates";
import { useThumbnails } from "../scene/useThumbnails";
import { editorLinks } from "./links";
import { SiteShell } from "../site/SiteShell";
import { useCachedThumbnails, useCsgReady } from "../site/thumbnails";
import { Container, Empty, SectionHead, TileArt, TileCaption, Tiles, appearing, entering, tile } from "../site/parts";

const HeroScene = lazy(() => import("../landing/HeroScene"));

const IDEAS = ["A cozy cabin by a lake", "A robot that waves", "A tiny solar system", "A castle with four towers"];

// The welcome, with a box to describe what to make next.
const Greeting = styled.section`
    margin-bottom: 36px;
    padding: 24px 0 0;
    ${entering}

    h1 {
        margin: 0;
        font-size: clamp(28px, 4vw, 40px);
        letter-spacing: -0.03em;
        line-height: 1.1;
    }
    p {
        margin: 8px 0 0;
        color: var(--text-muted);
        font-size: 16px;
    }
    @media (max-width: 640px) {
        padding-top: 8px;
    }
`;

const Ask = styled.form`
    margin-top: 24px;
    display: flex;
    align-items: center;
    gap: 8px;
    max-width: 720px;
    padding: 6px 6px 6px 16px;
    border-radius: 12px;
    border: 1px solid var(--border-strong);
    background: var(--surface);
    transition:
        border-color 0.15s ease,
        box-shadow 0.15s ease;

    &:focus-within {
        border-color: var(--accent);
        box-shadow: 0 0 0 3px var(--accent-soft);
    }
    input {
        flex: 1;
        min-width: 0;
        height: 44px;
        border: 0;
        outline: 0;
        background: transparent;
        font-size: 16px;
    }
    button {
        height: 44px;
        padding: 0 18px;
        border: 0;
        border-radius: 8px;
        background: var(--accent-fill);
        color: var(--accent-text);
        font-weight: 600;
        white-space: nowrap;
    }
    button:disabled {
        opacity: 0.5;
    }
`;

const Ideas = styled.div`
    display: flex;
    flex-wrap: wrap;
    gap: 8px;
    margin-top: 12px;

    a {
        height: 30px;
        padding: 0 10px;
        display: inline-flex;
        align-items: center;
        border-radius: 8px;
        border: 1px solid var(--border);
        background: var(--surface);
        color: var(--text-muted);
        font-size: 13px;
        text-decoration: none;
        transition:
            color 0.15s ease,
            border-color 0.15s ease;
    }
    a:hover {
        color: var(--text);
        border-color: var(--border-strong);
    }
`;

// The scene that's open in the editor on this device, front and centre.
const Continue = styled.a`
    display: grid;
    grid-template-columns: minmax(0, 1fr) minmax(0, 1fr);
    border: 1px solid var(--border);
    border-radius: 14px;
    overflow: hidden;
    background: var(--surface);
    color: var(--text);
    text-decoration: none;
    transition: border-color 0.15s ease;
    ${entering}

    &:hover {
        border-color: var(--border-strong);
    }
    .art {
        position: relative;
        height: 180px;
        background: var(--surface-raised);
        display: grid;
        place-items: center;
        color: var(--text-faint);
    }
    .art canvas {
        position: absolute !important;
        inset: 0;
    }
    .art img {
        position: absolute;
        inset: 0;
        width: 100%;
        height: 100%;
        object-fit: cover;
        display: block;
        ${appearing}
    }
    .text {
        padding: 18px 22px;
        display: flex;
        flex-direction: column;
        justify-content: center;
        gap: 6px;
        min-width: 0;
    }
    .kicker {
        color: var(--text-muted);
        font-size: 13px;
        font-weight: 500;
    }
    b {
        font-size: 18px;
        letter-spacing: -0.015em;
        overflow: hidden;
        text-overflow: ellipsis;
        white-space: nowrap;
    }
    small {
        color: var(--text-muted);
        font-size: 13px;
    }
    .go {
        margin-top: 10px;
        align-self: flex-start;
        display: inline-flex;
        align-items: center;
        gap: 8px;
        height: 38px;
        padding: 0 16px;
        border-radius: 10px;
        background: var(--accent-fill);
        color: var(--accent-text);
        font-weight: 600;
    }
    &:hover .go svg {
        transform: translateX(2px);
    }
    .go svg {
        transition: transform 0.15s ease;
    }

    @media (max-width: 640px) {
        grid-template-columns: 1fr;

        .art {
            height: 160px;
        }
        .text {
            padding: 14px 16px 16px;
        }
        b {
            font-size: 17px;
        }
    }
`;

const Starter = styled.a<{ $blank?: boolean }>`
    ${tile}
    ${(p) => p.$blank && "border-style: dashed; border-color: var(--border-strong);"}

    ${TileArt} {
        color: ${(p) => (p.$blank ? "var(--accent)" : "var(--text-faint)")};
        background: ${(p) => (p.$blank ? "var(--surface)" : "")};
    }
`;

// The first page a signed-in person sees: their saved scenes and ways to
// start a new one, instead of being dropped into whatever was open last.
export default function HomePage() {
    const user = useAccount((s) => s.user);
    const loaded = useAccount((s) => s.loaded);
    const scenes = useAccount((s) => s.scenes);
    const cloudId = useAccount((s) => s.cloudId);
    const cloudTitle = useAccount((s) => s.cloudTitle);
    const error = useAccount((s) => s.saveError);
    const local = useScene((s) => s.doc);

    useEffect(() => {
        // Signed out elsewhere, or the session ran out: back to the front page.
        if (loaded && !user) location.replace("/");
        else if (user) void useAccount.getState().refreshScenes();
    }, [loaded, user]);

    const hasLocal = local.objects.length > 0 || local.lights.length > 0;
    const shapes = local.objects.length;
    const localDocs = useMemo(() => [hasLocal ? local : null], [hasLocal, local]);
    const [localImage] = useThumbnails(localDocs);
    const templates = useMemo(() => TEMPLATES.map((t) => ({ id: `template-${t.id}`, doc: buildTemplate(t) })), []);
    const templateImages = useCachedThumbnails(templates);
    // Their pictures show the holes, so they wait for the library that cuts them.
    const csg = useCsgReady();
    const printTemplates = useMemo(() => (csg ? PRINT_TEMPLATES.map((t) => ({ id: `template-${t.id}`, doc: buildTemplate(t) })) : []), [csg]);
    const printImages = useCachedThumbnails(printTemplates);
    const firstName = user?.name?.split(" ")[0];
    const [idea, setIdea] = useState("");
    // Someone with work to come back to is welcomed back; a new account isn't.
    const returning = hasLocal || scenes.length > 0;
    const greeting = `${returning ? "Welcome back" : "Welcome"}${firstName ? `, ${firstName}` : ""}`;

    const templateSection = (
        <>
            <SectionHead>
                <h2>Start from a template</h2>
            </SectionHead>
            <Tiles $min={180}>
                <Starter href={editorLinks.blank} $blank style={{ "--i": 2 } as CSSProperties}>
                    <TileArt>
                        <Plus size={34} />
                    </TileArt>
                    <TileCaption>
                        <b>Blank scene</b>
                        <small>An empty stage</small>
                    </TileCaption>
                </Starter>
                {TEMPLATES.map((t, i) => (
                    <Starter key={t.id} href={editorLinks.template(t.id)} title={t.blurb} style={{ "--i": i + 3 } as CSSProperties}>
                        <TileArt aria-busy={!templateImages[i]}>{templateImages[i] ? <img src={templateImages[i]!} alt="" /> : null}</TileArt>
                        <TileCaption>
                            <b>{t.name}</b>
                            <small>{t.blurb}</small>
                        </TileCaption>
                    </Starter>
                ))}
            </Tiles>
            <SectionHead>
                <h2>Things to print</h2>
                <span>Ready for a 3D printer</span>
            </SectionHead>
            <Tiles $min={180}>
                {PRINT_TEMPLATES.map((t, i) => (
                    <Starter key={t.id} href={editorLinks.template(t.id)} title={t.blurb} style={{ "--i": TEMPLATES.length + i + 3 } as CSSProperties}>
                        <TileArt aria-busy={!printImages[i]}>{printImages[i] ? <img src={printImages[i]!} alt="" /> : null}</TileArt>
                        <TileCaption>
                            <b>{t.name}</b>
                            <small>{t.blurb}</small>
                        </TileCaption>
                    </Starter>
                ))}
            </Tiles>
        </>
    );
    const scenesSection = (
        <>
            <SectionHead>
                <h2>Your scenes</h2>
                {scenes.length > 0 && <span>{scenes.length}</span>}
            </SectionHead>
            {scenes.length ? (
                <Tiles $min={200}>
                    {scenes.map((s, i) => (
                        <SceneCard key={s.id} scene={s} index={i} onOpen={() => location.assign(editorLinks.scene(s.id))} />
                    ))}
                </Tiles>
            ) : (
                <Empty>
                    <Cube size={32} />
                    <b>{error && loaded ? "Couldn't load your scenes" : "No saved scenes yet"}</b>
                    {error && loaded ? error : "Pick a template above or describe something to build. Scenes you save to the cloud show up here."}
                </Empty>
            )}
        </>
    );

    return (
        <SiteShell page="home">
            <Container>
                <Greeting>
                    <h1>{greeting}</h1>
                    <p>Describe something and the assistant builds it, or start from a template.</p>
                    <Ask
                        onSubmit={(e) => {
                            e.preventDefault();
                            if (idea.trim()) location.assign(editorLinks.ask(idea.trim()));
                        }}
                    >
                        <input value={idea} onChange={(e) => setIdea(e.target.value)} placeholder="Describe something to build…" aria-label="Describe something to build" />
                        <button type="submit" disabled={!idea.trim()}>
                            Build it
                        </button>
                    </Ask>
                    <Ideas>
                        {IDEAS.map((text) => (
                            <a key={text} href={editorLinks.ask(text)}>
                                {text}
                            </a>
                        ))}
                    </Ideas>
                </Greeting>

                {hasLocal && (
                    <Continue href="/edit" style={{ "--i": 1 } as CSSProperties}>
                        <div className="art">
                            {/* A still picture until the turning 3D view has loaded. */}
                            <Suspense fallback={localImage ? <img src={localImage} alt="" /> : <Cube size={40} />}>
                                <HeroScene doc={local} interactive={false} />
                            </Suspense>
                        </div>
                        <div className="text">
                            <span className="kicker">Continue</span>
                            <b>{cloudId ? cloudTitle || "Untitled scene" : "Your last scene"}</b>
                            <small>
                                {shapes > 0 && `${shapes} ${shapes === 1 ? "shape" : "shapes"} · `}
                                {cloudId ? "Saved to the cloud" : "Only on this device, not saved to the cloud yet"}
                            </small>
                            <span className="go">
                                Open it
                                <ArrowRight size={16} weight="bold" />
                            </span>
                        </div>
                    </Continue>
                )}

                {/* Saved work first for people who have some; templates first for everyone else. */}
                {scenes.length > 0 ? (
                    <>
                        {scenesSection}
                        {templateSection}
                    </>
                ) : (
                    <>
                        {templateSection}
                        {scenesSection}
                    </>
                )}
            </Container>
        </SiteShell>
    );
}
