import { Fragment, type ReactNode } from "react";
import styled from "styled-components";

// A small, safe subset of Markdown: paragraphs, headings, bullet and numbered
// lists, **bold**, *italic*, `code` and web links. Everything renders as React
// text, never HTML.

const Root = styled.div`
    display: flex;
    flex-direction: column;
    gap: 6px;
    line-height: 1.5;
    overflow-wrap: anywhere;

    p {
        margin: 0;
    }
    ul,
    ol {
        margin: 0;
        padding-left: 18px;
    }
    li + li {
        margin-top: 2px;
    }
    code {
        font: 12px/1.4 ui-monospace, SFMono-Regular, Menlo, monospace;
        background: var(--surface-raised);
        border: 1px solid var(--border);
        border-radius: 4px;
        padding: 0 4px;
    }
    strong,
    .heading {
        font-weight: 600;
    }
    .heading:not(:first-child) {
        margin-top: 4px;
    }
    a {
        color: var(--accent);
        text-decoration: underline;
        text-underline-offset: 2px;
    }
`;

// Code, bold, italic (only between spaces or punctuation, so "a*b and c*d"
// stays as it is) and http(s) links, without a trailing full stop or bracket.
const PATTERN = /(`[^`]+`|\*\*[^*]+\*\*|(?<![\w*])\*(?!\s)[^*\n]+?(?<!\s)\*(?![\w*])|https?:\/\/[^\s<>]*[^\s<>.,;:!?'")\]])/g;

function inline(text: string): ReactNode[] {
    const out: ReactNode[] = [];
    let last = 0;
    for (const match of text.matchAll(PATTERN)) {
        const at = match.index;
        if (at > last) out.push(text.slice(last, at));
        const token = match[0];
        const key = `${at}`;
        if (token.startsWith("`")) out.push(<code key={key}>{token.slice(1, -1)}</code>);
        else if (token.startsWith("**")) out.push(<strong key={key}>{token.slice(2, -2)}</strong>);
        else if (token.startsWith("*")) out.push(<em key={key}>{token.slice(1, -1)}</em>);
        else
            out.push(
                <a key={key} href={token} target="_blank" rel="noopener noreferrer">
                    {token}
                </a>
            );
        last = at + token.length;
    }
    if (last < text.length) out.push(text.slice(last));
    return out;
}

type Block = { kind: "p"; lines: string[] } | { kind: "h"; text: string } | { kind: "ul" | "ol"; items: string[] };

function parse(text: string): Block[] {
    const blocks: Block[] = [];
    for (const raw of text.split("\n")) {
        const line = raw.trimEnd();
        const heading = line.match(/^\s*#{1,6}\s+(.*)$/);
        const bullet = line.match(/^\s*[-*•]\s+(.*)$/);
        const numbered = line.match(/^\s*\d+[.)]\s+(.*)$/);
        const last = blocks[blocks.length - 1];
        if (heading) {
            blocks.push({ kind: "h", text: heading[1] });
        } else if (bullet || numbered) {
            const kind = bullet ? "ul" : "ol";
            const item = (bullet ?? numbered)![1];
            if (last?.kind === kind) last.items.push(item);
            else blocks.push({ kind, items: [item] });
        } else if (!line.trim()) {
            blocks.push({ kind: "p", lines: [] });
        } else if (last?.kind === "p") {
            last.lines.push(line);
        } else {
            blocks.push({ kind: "p", lines: [line] });
        }
    }
    return blocks.filter((b) => (b.kind === "p" ? b.lines.length > 0 : true));
}

export function RichText({ text }: { text: string }) {
    return (
        <Root>
            {parse(text).map((b, i) =>
                b.kind === "h" ? (
                    <p key={i} className="heading">
                        {inline(b.text)}
                    </p>
                ) : b.kind === "p" ? (
                    <p key={i}>
                        {b.lines.map((l, j) => (
                            <Fragment key={j}>
                                {j > 0 && <br />}
                                {inline(l)}
                            </Fragment>
                        ))}
                    </p>
                ) : b.kind === "ul" ? (
                    <ul key={i}>{b.items.map((it, j) => <li key={j}>{inline(it)}</li>)}</ul>
                ) : (
                    <ol key={i}>{b.items.map((it, j) => <li key={j}>{inline(it)}</li>)}</ol>
                )
            )}
        </Root>
    );
}
