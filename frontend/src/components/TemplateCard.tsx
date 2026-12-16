import styled, { css } from "styled-components";
import { pulse } from "../ui/keyframes";
import type { Template } from "../scene/templates";

// A template as a picture tile: in the templates dialog, and under an
// assistant reply that couldn't be answered.

const Card = styled.button<{ $small?: boolean }>`
    display: flex;
    flex-direction: column;
    min-width: 0;
    padding: 0;
    border: 1px solid var(--border);
    border-radius: 12px;
    overflow: hidden;
    background: var(--bg);
    text-align: left;
    transition: border-color 0.12s ease, transform 0.12s ease;

    &:hover {
        border-color: var(--accent);
        transform: translateY(-1px);
    }
    img,
    .blank {
        width: 100%;
        aspect-ratio: 4 / 3;
        display: block;
        object-fit: cover;
        background: var(--surface-raised);
    }
    // Pictures are drawn one after another; a soft fade says one is on its
    // way rather than missing.
    .blank {
        animation: ${pulse} 1.6s ease-in-out infinite;
    }
    @media (prefers-reduced-motion: reduce) {
        .blank {
            animation: none;
        }
    }
    div {
        padding: 8px 10px 10px;
    }
    b {
        display: block;
        font-weight: 600;
    }
    small {
        color: var(--text-muted);
        font-size: 12px;
    }
    ${(p) =>
        p.$small &&
        css`
            border-radius: var(--radius);
            div {
                padding: 5px 7px 6px;
            }
            b {
                font-size: 12px;
                font-weight: 500;
                overflow: hidden;
                text-overflow: ellipsis;
                white-space: nowrap;
            }
        `}
`;

/** A template tile. `small` shows just the picture and the name. */
export function TemplateCard({ template, image, onPick, small }: { template: Template; image: string | null; onPick: () => void; small?: boolean }) {
    return (
        <Card type="button" $small={small} onClick={onPick} title={small ? `${template.blurb}. It replaces your scene, and undo brings it back.` : undefined}>
            {image ? <img src={image} alt="" /> : <span className="blank" aria-hidden />}
            <div>
                <b>{template.name}</b>
                {!small && <small>{template.blurb}</small>}
            </div>
        </Card>
    );
}
