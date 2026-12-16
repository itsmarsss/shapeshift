import { lazy, Suspense, useEffect, useMemo, useState, type CSSProperties } from "react";
import styled from "styled-components";
import { ArrowRight, HandGrabbing, Microphone } from "@phosphor-icons/react";
import { Story } from "./Story";
import { HandDemo } from "./HandDemo";
import { useAccount } from "../account/store";
import { TEMPLATES, buildTemplate } from "../scene/templates";
import { LIBRARY, libraryPreview } from "../scene/library";
import { useThumbnails } from "../scene/useThumbnails";
import { useCsgReady } from "../site/thumbnails";
import { PICKS, forPrint } from "./picks";
import { editorLinks } from "../home/links";
import { SiteShell } from "../site/SiteShell";
import { PrimaryAction, SecondaryAction, appearing, entering } from "../site/parts";
import { useReducedMotion } from "./motion";

const HeroScene = lazy(() => import("./HeroScene"));

const template = (id: string) => buildTemplate(TEMPLATES.find((t) => t.id === id)!);
const libraryItem = (id: string) => libraryPreview(LIBRARY.find((i) => i.id === id)!);

// What the hero's 3D window cycles through, each with a gesture and a
// request that would make sense for it. No cabin: the story below is built
// around it.
const SHOWCASE = [
    { doc: libraryItem("rocket"), grab: "Pinch to lift it off", say: "“Add a fourth fin”" },
    { doc: template("snowman"), grab: "Pinch to tip his hat", say: "“Give him a carrot nose”" },
    { doc: libraryItem("car"), grab: "Pinch to spin it round", say: "“Paint it blue”" },
];

const SHOWCASE_MS = 7000;
const FADE_MS = 350;

// clip rather than hidden, which would stop the story's sticky scene from sticking.
const Wrap = styled.main`
    overflow-x: clip;
`;

const Hero = styled.section`
    position: relative;
`;

const HeroInner = styled.div`
    // The first screen, less a strip at the bottom that hints there's more
    // below, but no taller than the content needs on a tall screen.
    min-height: min(calc(100svh - 60px - 140px), 660px);
    width: min(1120px, 100%);
    margin: 0 auto;
    padding: 72px 24px 80px;
    display: grid;
    grid-template-columns: minmax(0, 1fr) minmax(0, 1.05fr);
    align-items: center;
    gap: 48px;

    @media (max-width: 900px) {
        min-height: 0;
        grid-template-columns: 1fr;
        gap: 36px;
        padding: 36px 16px 48px;
    }
`;

const Copy = styled.div`
    ${entering}

    h1 {
        margin: 0 0 20px;
        font-size: clamp(40px, 5.8vw, 64px);
        line-height: 1.02;
        letter-spacing: -0.035em;
    }
    p {
        margin: 0;
        max-width: 460px;
        color: var(--text-muted);
        font-size: 18px;
        line-height: 1.5;
    }
`;

const Ctas = styled.div`
    display: flex;
    flex-wrap: wrap;
    gap: 10px;
    margin-top: 28px;

    a {
        height: 46px;
        padding: 0 20px;
        font-size: 15px;
        border-radius: 10px;
    }
`;

// A window onto the editor with a live scene in it, and under the scene the
// two ways of working with it, like the editor's own hint bar.
const Window = styled.div`
    position: relative;
    aspect-ratio: 5 / 4;
    border-radius: 16px;
    border: 1px solid var(--border);
    background: var(--surface);
    overflow: hidden;
    ${entering}
    --i: 2;

    canvas {
        touch-action: pan-y;
    }
`;

const Scene = styled.div`
    position: absolute;
    inset: 0 0 48px;
    transition: opacity ${FADE_MS}ms ease;
`;

const Hints = styled.div`
    position: absolute;
    inset: auto 0 0;
    height: 48px;
    display: flex;
    align-items: center;
    gap: 20px;
    padding: 0 16px;
    border-top: 1px solid var(--border);
    background: var(--surface);
    font-size: 13px;
    font-weight: 500;
    color: var(--text-muted);
    transition: opacity ${FADE_MS}ms ease;

    span {
        display: inline-flex;
        align-items: center;
        gap: 7px;
        white-space: nowrap;
        overflow: hidden;
        text-overflow: ellipsis;
    }
    svg {
        flex-shrink: 0;
        color: var(--text);
    }
    @media (max-width: 520px) {
        gap: 12px;
        font-size: 12px;
    }
`;

const Section = styled.section`
    width: min(1120px, 100%);
    margin: 0 auto;
    padding: 72px 24px;

    > h2 {
        margin: 0 0 8px;
        font-size: clamp(26px, 3.4vw, 36px);
        letter-spacing: -0.025em;
    }
    > p {
        margin: 0 0 32px;
        max-width: 560px;
        color: var(--text-muted);
        font-size: 16px;
        line-height: 1.55;
    }
    @media (max-width: 640px) {
        padding: 48px 16px;
    }
`;

const Grid = styled.div`
    display: grid;
    grid-template-columns: repeat(3, minmax(0, 1fr));
    gap: 16px;

    @media (max-width: 820px) {
        grid-template-columns: repeat(2, minmax(0, 1fr));
        gap: 12px;
    }
`;

// A template: its picture on a plain stage, its name under it.
const Pick = styled.a`
    display: block;
    overflow: hidden;
    border-radius: 12px;
    border: 1px solid var(--border);
    background: var(--surface);
    color: var(--text);
    text-decoration: none;
    transition: border-color 0.15s ease;
    ${entering}

    .art {
        display: block;
        aspect-ratio: 4 / 3;
        background: var(--surface-raised);
    }
    img {
        width: 100%;
        height: 100%;
        object-fit: contain;
        display: block;
        ${appearing}
    }
    .text {
        display: block;
        padding: 12px 14px 14px;
    }
    b {
        display: block;
        font-size: 15px;
        font-weight: 600;
        letter-spacing: -0.01em;
    }
    small {
        display: block;
        margin-top: 2px;
        color: var(--text-muted);
        font-size: 13px;
        overflow: hidden;
        text-overflow: ellipsis;
        white-space: nowrap;
    }
    &:hover,
    &:focus-visible {
        border-color: var(--border-strong);
    }
    @media (max-width: 820px) {
        small {
            display: none;
        }
    }
`;

const Samples = styled.a`
    display: inline-flex;
    align-items: center;
    gap: 6px;
    margin-top: 24px;
    color: var(--text);
    font-weight: 600;
    text-decoration: none;

    &:hover {
        text-decoration: underline;
    }
`;

// The last word: plain, on the page itself.
const Closing = styled.section`
    width: min(1120px, 100%);
    margin: 0 auto;
    padding: 72px 24px 96px;
    text-align: center;

    h2 {
        margin: 0 0 10px;
        font-size: clamp(28px, 4vw, 44px);
        letter-spacing: -0.03em;
    }
    p {
        margin: 0 0 28px;
        color: var(--text-muted);
        font-size: 17px;
    }
    a {
        height: 46px;
        padding: 0 20px;
        font-size: 15px;
        border-radius: 10px;
    }
    @media (max-width: 640px) {
        padding: 56px 16px 64px;
    }
`;

const at = (i: number) => ({ "--i": i }) as CSSProperties;

// The front page for people without an account. Signed-in people get their
// scenes instead (see App), and anyone can head straight into the editor.
export default function LandingPage() {
    const user = useAccount((s) => s.user);
    const still = useReducedMotion();
    // The hero fades out, swaps scene and fades back in, unless the visitor
    // asked for less motion: then it stays on the first one.
    const [shown, setShown] = useState(0);
    const [fading, setFading] = useState(false);
    useEffect(() => {
        if (still) return;
        let swap = 0;
        const timer = setInterval(() => {
            setFading(true);
            swap = window.setTimeout(() => {
                setShown((i) => (i + 1) % SHOWCASE.length);
                setFading(false);
            }, FADE_MS);
        }, SHOWCASE_MS);
        return () => {
            clearInterval(timer);
            clearTimeout(swap);
            setFading(false);
        };
    }, [still]);
    const docs = useMemo(() => PICKS.map((t) => (forPrint(t) ? null : buildTemplate(t))), []);
    const csg = useCsgReady();
    const printDocs = useMemo(() => (csg ? PICKS.map((t) => (forPrint(t) ? buildTemplate(t) : null)) : []), [csg]);
    const scenePictures = useThumbnails(docs, 480, 360);
    const printPictures = useThumbnails(printDocs, 480, 360);
    const pictures = PICKS.map((_, i) => scenePictures[i] ?? printPictures[i] ?? null);

    // Signed in after all (on another tab, or with this page open): their scenes.
    useEffect(() => {
        if (user) location.replace("/");
    }, [user]);
    useEffect(() => {
        document.title = "ShapeShift · Build in 3D with your hands";
    }, []);

    return (
        <SiteShell page="landing">
            <Wrap>
                <Hero>
                    <HeroInner>
                        <Copy>
                            <h1>Build in 3D with your hands.</h1>
                            <p>ShapeShift is a 3D editor for everyone. Pinch to grab, say what you want and watch it appear, then print it, animate it or share it.</p>
                            <Ctas>
                                <PrimaryAction href="/edit">
                                    Start creating
                                    <ArrowRight size={18} weight="bold" />
                                </PrimaryAction>
                                <SecondaryAction href="/explore">See what people made</SecondaryAction>
                            </Ctas>
                        </Copy>
                        <Window>
                            <Scene style={{ opacity: fading ? 0 : 1 }}>
                                <Suspense fallback={null}>
                                    <HeroScene doc={SHOWCASE[shown].doc} />
                                </Suspense>
                            </Scene>
                            <Hints style={{ opacity: fading ? 0 : 1 }} aria-hidden>
                                <span>
                                    <HandGrabbing size={16} weight="fill" />
                                    {SHOWCASE[shown].grab}
                                </span>
                                <span>
                                    <Microphone size={16} weight="fill" />
                                    {SHOWCASE[shown].say}
                                </span>
                            </Hints>
                        </Window>
                    </HeroInner>
                </Hero>

                <Story />
                <HandDemo />

                <Section>
                    <h2>Start from something</h2>
                    <p>Open a template and make it yours, or make something to 3D print. Every piece stays editable.</p>
                    <Grid>
                        {PICKS.map((t, i) => (
                            <Pick key={t.id} href={editorLinks.template(t.id)} style={at(i)}>
                                <span className="art">{pictures[i] && <img src={pictures[i]!} alt="" />}</span>
                                <span className="text">
                                    <b>{t.name}</b>
                                    <small>{t.blurb}</small>
                                </span>
                            </Pick>
                        ))}
                    </Grid>
                    <Samples href="/explore">
                        Or look around the sample projects on Explore
                        <ArrowRight size={14} weight="bold" />
                    </Samples>
                </Section>

                <Closing>
                    <h2>Your first scene takes a minute.</h2>
                    <p>Free, in your browser, no account needed.</p>
                    <PrimaryAction href="/edit">
                        Start creating
                        <ArrowRight size={18} weight="bold" />
                    </PrimaryAction>
                </Closing>
            </Wrap>
        </SiteShell>
    );
}
