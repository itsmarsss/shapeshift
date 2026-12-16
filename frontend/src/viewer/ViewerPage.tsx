import { useEffect, useState } from "react";
import { Action as SiteAction } from "../site/parts";
import { useCopy } from "../ui/hooks";
import styled from "styled-components";
import { Check, Code, Compass, Copy, Cube } from "@phosphor-icons/react";
import { Button, GlobalStyle, TextArea } from "../components/ui";
import { SceneDoc } from "@shapeshift/shared/scene/schema";
import { REMIX_KEY } from "./remix";
import { SceneView } from "./SceneView";
import { embedCode } from "./embed";
import { SAMPLES } from "../explore/samples";
import { buildTemplate } from "../scene/templates";
import { PALETTE } from "../ui/palette";


const Bar = styled.header`
    position: absolute;
    top: calc(12px + env(safe-area-inset-top, 0px));
    left: 12px;
    right: 12px;
    display: flex;
    align-items: center;
    gap: 12px;
    padding: 10px 10px 10px 14px;
    background: color-mix(in srgb, var(--surface) 88%, transparent);
    backdrop-filter: blur(10px);
    border: 1px solid var(--border);
    border-radius: 14px;
    z-index: 10;

    > a:first-child {
        display: flex;
        border-radius: 8px;
    }
    img {
        width: 28px;
        height: 28px;
    }
    .title {
        flex: 1;
        min-width: 0;
    }
    h1 {
        margin: 0;
        font-size: 15px;
        font-weight: 600;
        line-height: 1.3;
        overflow: hidden;
        text-overflow: ellipsis;
        white-space: nowrap;
    }
    small {
        color: var(--text-muted);
        font-size: 12px;
    }
`;

// Smaller than the site's, to fit the viewer's top bar, and a full finger's
// height on touch screens.
const Action = styled(SiteAction)`
    height: 34px;
    padding: 0 12px;
    gap: 6px;
    font-weight: 500;

    @media (pointer: coarse) {
        height: 44px;
        min-width: 44px;
    }

    // On a phone only the main action keeps a word, and a short one.
    .short {
        display: none;
    }
    @media (max-width: 520px) {
        span {
            display: none;
        }
        &[data-main] .short {
            display: inline;
        }
    }
`;

// The page always shows the scene on a dark stage. The main button gets the
// deeper blue so its white text stays easy to read.
const Page = styled.div`
    position: fixed;
    inset: 0;
    background: var(--bg);

    ${SiteAction}[data-main] {
        background: ${PALETTE.light.accent};
        border-color: ${PALETTE.light.accent};
    }
    ${SiteAction}[data-main]:hover {
        background: color-mix(in srgb, ${PALETTE.light.accent} 85%, black);
    }
`;

const Center = styled.div`
    position: absolute;
    inset: 0;
    display: grid;
    place-items: center;
    padding: 24px;
    color: var(--text-muted);
    text-align: center;

    p {
        margin: 12px 0 16px;
        color: var(--text);
        font-size: 15px;
        text-wrap: balance;
    }
    .actions {
        display: flex;
        flex-wrap: wrap;
        justify-content: center;
        gap: 8px;
    }
`;

const Hint = styled.div`
    position: absolute;
    bottom: calc(14px + env(safe-area-inset-bottom, 0px));
    left: 50%;
    transform: translateX(-50%);
    width: max-content;
    max-width: calc(100% - 32px);
    color: var(--text-muted);
    font-size: 13px;
    text-align: center;
    text-wrap: balance;
    pointer-events: none;
`;

// The small link in the corner of an embedded scene, so people who see it on
// another site can find their way to making their own.
const Badge = styled.a`
    position: absolute;
    left: 10px;
    bottom: calc(10px + env(safe-area-inset-bottom, 0px));
    display: inline-flex;
    align-items: center;
    gap: 6px;
    padding: 6px 10px 6px 8px;
    border-radius: 8px;
    background: color-mix(in srgb, var(--surface) 88%, transparent);
    backdrop-filter: blur(10px);
    border: 1px solid var(--border);
    color: var(--text);
    font-size: 12px;
    text-decoration: none;
    z-index: 10;

    img {
        width: 16px;
        height: 16px;
    }
    span {
        color: var(--accent);
        font-weight: 600;
    }
    &:hover {
        border-color: var(--accent);
    }
`;

const EmbedBox = styled.div`
    position: absolute;
    top: calc(76px + env(safe-area-inset-top, 0px));
    right: 12px;
    width: min(380px, calc(100% - 24px));
    padding: 12px;
    display: flex;
    flex-direction: column;
    gap: 8px;
    background: var(--surface);
    border: 1px solid var(--border-strong);
    border-radius: 14px;
    box-shadow: 0 16px 40px rgba(0, 0, 0, 0.3);
    z-index: 11;

    p {
        margin: 0;
        color: var(--text-muted);
        font-size: 12px;
    }
    textarea {
        height: 86px;
        resize: none;
        font: 12px/1.4 ui-monospace, SFMono-Regular, Menlo, monospace;
    }
`;

type Shared = { title: string; author: string | null; doc: SceneDoc };

const NOT_FOUND = "We couldn't find this scene. It may have been unshared, or the link has a typo.";
// Phones and tablets get touch words.
const TOUCH = typeof matchMedia !== "undefined" && matchMedia("(pointer: coarse)").matches;

function remixDoc(doc: SceneDoc, title: string) {
    try {
        localStorage.setItem(REMIX_KEY, JSON.stringify({ title, doc }));
    } catch {
        // Too big for storage; open the editor anyway.
    }
    location.href = "/edit";
}

// A shared scene by its link, or one of the sample projects from Explore.
export default function ViewerPage({ slug, sample }: { slug?: string; sample?: string }) {
    const [shared, setShared] = useState<Shared | null>(null);
    const [error, setError] = useState<string | null>(null);
    const [showEmbed, setShowEmbed] = useState(false);
    const { copied, copy } = useCopy();
    // Shown inside someone else's page: just the scene and a link back.
    const embedded = new URLSearchParams(location.search).has("embed");

    // The share page is always dark, so every color agrees with the stage.
    useEffect(() => {
        document.documentElement.dataset.theme = "dark";
    }, []);
    useEffect(() => {
        if (error) document.title = "Scene not found · ShapeShift";
    }, [error]);

    useEffect(() => {
        if (sample !== undefined) {
            const found = SAMPLES.find((s) => s.id === sample);
            if (!found) return setError(NOT_FOUND);
            setShared({ title: found.name, author: "ShapeShift", doc: buildTemplate(found) });
            document.title = `${found.name} · ShapeShift`;
            return;
        }
        fetch(`/api/public/${slug}`)
            .then(async (res) => {
                const data = (await res.json()) as { title?: string; author?: string | null; doc?: unknown; error?: string };
                if (!res.ok) throw new Error(data.error ?? NOT_FOUND);
                const doc = SceneDoc.safeParse(data.doc);
                if (!doc.success) throw new Error("This scene couldn't be opened.");
                const title = data.title ?? "Untitled scene";
                setShared({ title, author: data.author ?? null, doc: doc.data });
                // Remix links from an embed open here in a new tab, since an
                // embedded page's storage isn't shared with the editor.
                if (new URLSearchParams(location.search).has("remix")) remixDoc(doc.data, title);
                document.title = `${title} · ShapeShift`;
            })
            .catch((err) => setError(err instanceof Error ? err.message : "This scene couldn't be opened."));
    }, [slug, sample]);

    const code = shared && slug ? embedCode(location.origin, slug, shared.title) : "";
    const copyEmbed = () => copy(code);

    return (
        <Page>
            <GlobalStyle />
            {!embedded && (
                <Bar>
                    <a href="/" aria-label="ShapeShift home">
                        <img src="/icon.svg" alt="" />
                    </a>
                    <div className="title">
                        <h1>{shared?.title ?? "ShapeShift"}</h1>
                        {(shared ? shared.author : !error) && <small>{shared?.author ? `by ${shared.author}` : "Loading…"}</small>}
                    </div>
                    {shared && (
                        <Action as="button" type="button" $primary data-main onClick={() => remixDoc(shared.doc, shared.title)} title="Copy this scene into your own editor">
                            <Copy size={16} />
                            <span>Remix in ShapeShift</span>
                            <span className="short">Remix</span>
                        </Action>
                    )}
                    {shared && slug && (
                        <Action as="button" type="button" onClick={() => setShowEmbed((v) => !v)} title="Show this scene on your own site">
                            <Code size={16} />
                            <span>Embed</span>
                        </Action>
                    )}
                    <Action href="/explore" title="More scenes people have shared">
                        <Compass size={16} />
                        <span>Explore</span>
                    </Action>
                </Bar>
            )}
            {showEmbed && shared && !embedded && (
                <EmbedBox role="dialog" aria-label="Embed this scene">
                    <p>Paste this into your site, blog or class page. People can look around and remix it.</p>
                    <TextArea readOnly value={code} aria-label="Embed code" onFocus={(e) => e.target.select()} />
                    <Button $variant="primary" onClick={() => void copyEmbed()}>
                        {copied ? <Check size={16} /> : <Copy size={16} />}
                        {copied ? "Copied" : "Copy embed code"}
                    </Button>
                </EmbedBox>
            )}
            <main>
                {shared ? (
                    <>
                        <SceneView doc={shared.doc} />
                        {embedded && slug ? (
                            <Badge href={`/s/${slug}?remix=1`} target="_blank" rel="noopener" title="Open a copy of this scene in ShapeShift">
                                <img src="/icon.svg" alt="" />
                                Made with ShapeShift · <span>Remix</span>
                            </Badge>
                        ) : (
                            <Hint>{TOUCH ? "Drag to turn · pinch to zoom" : "Drag to turn · scroll to zoom"}</Hint>
                        )}
                    </>
                ) : (
                    <Center>
                        <div>
                            <Cube size={40} />
                            <p role={error ? "alert" : undefined}>{error ?? "Loading the scene…"}</p>
                            {error && !embedded && (
                                <div className="actions">
                                    <SiteAction $primary data-main href="/explore">
                                        Browse Explore
                                    </SiteAction>
                                    <SiteAction href="/edit">Start creating</SiteAction>
                                </div>
                            )}
                        </div>
                    </Center>
                )}
            </main>
        </Page>
    );
}
