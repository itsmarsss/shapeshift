import styled, { css } from "styled-components";
import { shimmer, spin } from "../../ui/keyframes";
import { Avatar, Button } from "../ui";
import { initials } from "../../ui/format";
import { ArrowClockwise, ArrowCounterClockwise, Check, CircleNotch, Info, WarningCircle } from "@phosphor-icons/react";
import { useScene } from "../../scene/store";
import { countChanges, lastAsked, useAssistant, type Turn } from "../../assistant/store";
import { useAccount } from "../../account/store";
import { ActivityList } from "./ActivityList";
import { Thinking } from "./Thinking";
import { RichText } from "./RichText";
import { FixChips } from "./FixChips";
import { BusyOptions } from "./BusyOptions";
import { busyHelp } from "../../assistant/busy";


const Root = styled.section`
    display: flex;
    flex-direction: column;
    gap: 10px;
`;

// Who asked, in a shared room: their face and name above the request.
const Author = styled.div<{ $remote?: boolean }>`
    align-self: ${(p) => (p.$remote ? "flex-start" : "flex-end")};
    display: flex;
    align-items: center;
    gap: 6px;
    margin-bottom: -4px;
    color: var(--text-muted);
    font-size: 12px;

    b {
        color: var(--text);
        font-weight: 600;
    }
`;

const RemotePrompt = styled.div<{ $color: string }>`
    align-self: flex-start;
    max-width: 88%;
    padding: 7px 11px;
    border-radius: 4px 14px 14px 14px;
    // Tinted with the asker's color, so it's clear whose request it is.
    background: color-mix(in srgb, ${(p) => p.$color} 12%, var(--surface-raised));
    border: 1px solid color-mix(in srgb, ${(p) => p.$color} 30%, transparent);
    white-space: pre-wrap;
    overflow-wrap: anywhere;
    line-height: 1.45;
`;

const Prompt = styled.div`
    align-self: flex-end;
    max-width: 88%;
    padding: 7px 11px;
    border-radius: 14px 14px 4px 14px;
    background: var(--accent-fill);
    color: var(--accent-text);
    white-space: pre-wrap;
    overflow-wrap: anywhere;
    line-height: 1.45;
`;

const Pictures = styled.div`
    align-self: flex-end;
    display: flex;
    gap: 6px;
    margin-bottom: -4px;

    img {
        width: 72px;
        height: 72px;
        object-fit: cover;
        border-radius: 10px;
        border: 1px solid var(--border-strong);
        display: block;
    }
`;

const Body = styled.div`
    display: flex;
    flex-direction: column;
    gap: 8px;
    padding-right: 8px;
`;

const Status = styled.div`
    display: flex;
    align-items: center;
    gap: 6px;
    color: var(--text-muted);
    font-size: 12px;

    svg {
        animation: ${spin} 0.9s linear infinite;
    }
    span {
        background: linear-gradient(90deg, var(--text-muted) 0%, var(--text) 50%, var(--text-muted) 100%);
        background-size: 200% 100%;
        -webkit-background-clip: text;
        background-clip: text;
        color: transparent;
        animation: ${shimmer} 1.6s linear infinite;
    }
`;

// More prompts: signing in for visitors, a bigger plan for everyone else.
function QuotaAction() {
    const signedIn = useAccount((s) => s.user !== null);
    const pro = useAccount((s) => s.user?.plan === "pro");
    if (pro) return null;
    return signedIn ? (
        <MainAction as="a" href="/pricing">
            See plans
        </MainAction>
    ) : (
        <MainAction onClick={() => useAccount.getState().setShowSignIn(true)}>Sign in</MainAction>
    );
}

const Note = styled.div<{ $tone?: "error" }>`
    display: flex;
    align-items: flex-start;
    gap: 8px;
    padding: 8px 10px;
    border-radius: var(--radius);
    font-size: 12px;
    line-height: 1.45;
    color: var(--text-muted);
    background: var(--surface-raised);

    svg {
        flex-shrink: 0;
        margin-top: 1px;
    }
    ${(p) =>
        p.$tone === "error" &&
        css`
            color: var(--text);
            background: color-mix(in srgb, var(--danger) 12%, transparent);
            border: 1px solid color-mix(in srgb, var(--danger) 30%, transparent);
            svg {
                color: var(--danger);
            }
        `}
`;

// Turns that ended before the page loaded don't call out their errors again.
const PAGE_OPENED = Date.now();

const Meta = styled.div`
    display: flex;
    align-items: center;
    gap: 8px;
    min-height: 24px;
    color: var(--text-faint);
    font-size: 11px;
    font-variant-numeric: tabular-nums;
`;

const Action = styled(Button).attrs({ $size: "sm", $variant: "outline" })`
    text-decoration: none;
    flex-shrink: 0;
`;

const MainAction = styled(Button).attrs({ $size: "sm", $variant: "primary" })`
    text-decoration: none;
    flex-shrink: 0;
`;

function TurnHistoryButton({ turn }: { turn: Turn }) {
    // Subscribe to the history ends so the button tracks undo and redo from anywhere.
    const top = useScene((s) => s.past[s.past.length - 1]);
    const next = useScene((s) => s.future[0]);
    const undoTurn = useAssistant((s) => s.undoTurn);
    const redoTurn = useAssistant((s) => s.redoTurn);
    if (!turn.entry) return null;
    if (top === turn.entry)
        return (
            <Action onClick={() => undoTurn(turn.id)} title="Undo everything from this reply">
                <ArrowCounterClockwise size={12} /> Undo
            </Action>
        );
    if (next === turn.entry)
        return (
            <Action onClick={() => redoTurn(turn.id)} title="Redo this reply">
                <ArrowClockwise size={12} /> Redo
            </Action>
        );
    return null;
}

const More = styled.div`
    color: var(--text-muted);
`;

/**
 * One request and its reply. `checks` shows fix chips for what the reply
 * built (only on the newest reply that changed things, so old ones don't
 * nag).
 */
export function TurnView({ turn, last, checks }: { turn: Turn; last: boolean; checks?: boolean }) {
    const retry = useAssistant((s) => s.retry);
    const send = useAssistant((s) => s.send);
    const running = useAssistant((s) => s.running);
    const changes = countChanges(turn);
    const mine = last && !turn.remote;
    // A failed reply keeps its Retry and what still works, even after quick commands below it.
    const failed = useAssistant((s) => !turn.remote && lastAsked(s.turns)?.id === turn.id);
    const quota = turn.error?.quota;
    const help = turn.status === "error" ? busyHelp(turn.error) : null;
    // A quick command that worked needs no words; one that couldn't says why.
    const quiet = turn.local?.done;

    return (
        <Root>
            {turn.attachments?.length ? (
                <Pictures>
                    {turn.attachments.map((src, i) => (
                        <img key={i} src={src} alt={`Attachment ${i + 1}`} />
                    ))}
                </Pictures>
            ) : null}
            {turn.author && (
                <Author $remote={turn.remote}>
                    {turn.remote ? (
                        <>
                            <Avatar $size={20} $color={turn.author.color}>
                                {initials(turn.author.name)}
                            </Avatar>
                            <b>{turn.author.name}</b> asked
                        </>
                    ) : (
                        "You asked"
                    )}
                </Author>
            )}
            {turn.remote ? <RemotePrompt $color={turn.author!.color}>{turn.prompt}</RemotePrompt> : <Prompt>{turn.prompt}</Prompt>}
            <Body>
                {!quiet && turn.items.map((item, i) =>
                    item.kind === "text" ? (
                        <RichText key={i} text={item.text} />
                    ) : item.kind === "thinking" ? (
                        <Thinking key={i} text={item.text} live={turn.status === "running" && i === turn.items.length - 1} />
                    ) : (
                        <ActivityList key={i} activities={item.activities} />
                    )
                )}
                {turn.status === "running" && (
                    // The panel announces when a turn starts and ends, so this
                    // ticking line isn't read out as it changes.
                    <Status>
                        <CircleNotch size={13} weight="bold" />
                        <span>{turn.writing ? `${turn.writing}…` : "Thinking…"}</span>
                    </Status>
                )}
                {turn.status === "done" && turn.note && (
                    <Note>
                        <div style={{ flex: 1 }}>{turn.note}</div>
                        {mine && turn.paused && (
                            <Action onClick={() => send("Keep going.")} disabled={running}>
                                Keep going
                            </Action>
                        )}
                    </Note>
                )}
                {turn.status === "stopped" && <Note>Stopped. Anything already changed is still in the scene.</Note>}
                {turn.status === "error" && turn.error && (
                    // Running out of prompts isn't a failure, so it's a calm note.
                    <Note $tone={quota ? undefined : "error"} role={!quota && last && (turn.finishedAt ?? 0) > PAGE_OPENED ? "alert" : undefined}>
                        {quota ? <Info size={14} /> : <WarningCircle size={14} weight="fill" />}
                        <div style={{ flex: 1 }}>
                            {help?.headline ?? turn.error.message}
                            {help?.more && <More>{help.more}</More>}
                        </div>
                        {failed && quota && <QuotaAction />}
                        {failed && turn.error.retryable && (
                            <Action onClick={retry} disabled={running}>
                                Retry
                            </Action>
                        )}
                    </Note>
                )}
                {help && failed && <BusyOptions />}
                {checks && !turn.remote && turn.status !== "running" && turn.touched?.length ? <FixChips touched={turn.touched} /> : null}
                {turn.local ? (
                    <Meta>
                        {turn.local.done && <Check size={12} weight="bold" />}
                        <span>{turn.local.done ? "Done, no prompt used" : "No prompt used"}</span>
                        <span style={{ flex: 1 }} />
                        {!turn.remote && <TurnHistoryButton turn={turn} />}
                    </Meta>
                ) : turn.status !== "running" && changes > 0 && (
                    <Meta>
                        <span>{changes === 1 ? "1 change" : `${changes} changes`}</span>
                        <span style={{ flex: 1 }} />
                        {!turn.remote && <TurnHistoryButton turn={turn} />}
                    </Meta>
                )}
            </Body>
        </Root>
    );
}
