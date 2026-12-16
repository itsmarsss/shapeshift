import { useEffect, useState, type CSSProperties } from "react";
import styled from "styled-components";
import { Check } from "@phosphor-icons/react";
import { PLANS, PRO_PRICES, type BillingInterval } from "@shapeshift/shared/billing/plans";
import { Segment, Segmented } from "../components/ui";
import { SiteShell } from "../site/SiteShell";
import { Action, entering } from "../site/parts";
import { useAccount } from "../account/store";
import { api, ApiError } from "../account/api";
import { track } from "../telemetry";

const Hero = styled.div`
    padding: 0 20px 64px;
`;

const Head = styled.section`
    max-width: 640px;
    margin: 0 auto 28px;
    padding-top: 48px;
    ${entering}
    text-align: center;

    h1 {
        margin: 0 0 8px;
        font-size: 36px;
        letter-spacing: -0.02em;
    }
    p {
        margin: 0 0 20px;
        color: var(--text-muted);
        font-size: 15px;
        line-height: 1.5;
    }
`;

const Banner = styled.div`
    max-width: 760px;
    margin: 0 auto 20px;
    padding: 12px 16px;
    border-radius: 12px;
    border: 1px solid var(--success);
    background: color-mix(in srgb, var(--success) 12%, transparent);
    text-align: center;
`;

const Cards = styled.div`
    max-width: 760px;
    margin: 0 auto;
    display: grid;
    grid-template-columns: repeat(auto-fit, minmax(280px, 1fr));
    gap: 16px;
`;

const Card = styled.section<{ $featured?: boolean }>`
    ${entering}
    display: flex;
    flex-direction: column;
    gap: 14px;
    padding: 26px;
    border-radius: 14px;
    background: var(--surface);
    border: 1px solid ${(p) => (p.$featured ? "var(--accent)" : "var(--border)")};

    h2 {
        margin: 0;
        font-size: 18px;
        display: flex;
        align-items: center;
        gap: 8px;
    }
    ul {
        margin: 0;
        padding: 0;
        list-style: none;
        display: flex;
        flex-direction: column;
        gap: 8px;
        flex: 1;
    }
    li {
        display: flex;
        gap: 8px;
        line-height: 1.4;
    }
    li svg {
        flex-shrink: 0;
        margin-top: 2px;
        color: var(--success);
    }
`;

const Price = styled.div`
    font-size: 30px;
    font-weight: 700;
    letter-spacing: -0.02em;

    small {
        font-size: 14px;
        font-weight: 400;
        color: var(--text-muted);
    }
`;

// The editor's segments are sized for a toolbar; on this page they get room
// to read and tap.
const PeriodToggle = styled(Segmented)`
    padding: 3px;
    gap: 3px;
    border-radius: 10px;
`;
const Period = styled(Segment)`
    height: 32px;
    padding: 0 16px;
    border-radius: 8px;
    font-size: 14px;
`;

// Under the yearly price, so it compares with the monthly one.
const PerMonth = styled.p`
    margin: -8px 0 0;
    color: var(--text-muted);
    font-size: 13px;
`;

const Cta = styled(Action).attrs({ as: "button", type: "button" })``;

const Small = styled.p`
    margin: 0;
    color: var(--text-muted);
    font-size: 12px;
    text-align: center;
`;

// The visitor's allowance, on the same column as the cards.
const Usage = styled(Small)`
    max-width: 760px;
    margin: 20px auto 0;
    font-size: 13px;

    button {
        padding: 0;
        border: 0;
        background: none;
        color: var(--accent);
        font-weight: 600;
    }
    button:hover {
        text-decoration: underline;
    }
`;

// Same width as the cards, one answer per row with a line between.
const Faq = styled.dl`
    max-width: 760px;
    margin: 40px auto 0;

    div {
        padding: 16px 0;
        border-top: 1px solid var(--border);
    }
    dt {
        font-weight: 600;
    }
    dd {
        margin: 4px 0 0;
        color: var(--text-muted);
        line-height: 1.5;
    }
`;

const FREE_FEATURES = [
    "The full editor, hand and voice control",
    "Templates, animation and video recording",
    "Export for 3D printing, GLB and images",
    "Live rooms to build together",
    `${PLANS.free.prompts} assistant prompts a month with a free account (${PLANS.guest.prompts} without)`,
    `${PLANS.free.cloudScenes} scenes saved to the cloud`,
];

const PRO_FEATURES = [
    "Everything in Free",
    `${PLANS.pro.prompts} assistant prompts a month`,
    "A stronger assistant model for bigger builds",
    `${PLANS.pro.cloudScenes} scenes saved to the cloud`,
];

export default function PricingPage() {
    const user = useAccount((s) => s.user);
    const loaded = useAccount((s) => s.loaded);
    const usage = useAccount((s) => s.usage);
    const [period, setPeriod] = useState<BillingInterval>("year");
    const [available, setAvailable] = useState<boolean | null>(null);
    const [busy, setBusy] = useState(false);
    const [error, setError] = useState<string | null>(null);
    const [slow, setSlow] = useState(false);
    const upgraded = new URLSearchParams(location.search).has("upgraded");
    const pro = user?.plan === "pro";

    useEffect(() => {
        api.billing()
            .then((b) => setAvailable(b.available))
            .catch(() => setAvailable(false));
    }, []);
    // Stripe tells the server about a new subscription a moment after checkout,
    // so check back a few times until the plan shows up.
    useEffect(() => {
        if (!upgraded || pro) return;
        let tries = 0;
        const timer = setInterval(() => {
            if (++tries > 10) {
                clearInterval(timer);
                setSlow(true);
                return;
            }
            void useAccount.getState().load();
        }, 1500);
        return () => clearInterval(timer);
    }, [upgraded, pro]);

    async function go(action: "checkout" | "portal") {
        if (action === "checkout") track("upgrade_clicked", period);
        setBusy(true);
        setError(null);
        try {
            const { url } = action === "checkout" ? await api.checkout(period) : await api.portal();
            location.assign(url);
        } catch (err) {
            setError(err instanceof ApiError ? err.message : "Something went wrong.");
            setBusy(false);
        }
    }

    const price = PRO_PRICES[period];
    const renews = usage?.renewsAt ? new Date(usage.renewsAt).toLocaleDateString(undefined, { month: "long", day: "numeric" }) : null;

    let proButton: React.ReactNode;
    if (!loaded || available === null) proButton = <Cta disabled>Loading…</Cta>;
    else if (pro)
        proButton = (
            <Cta onClick={() => void go("portal")} disabled={busy}>
                Manage billing
            </Cta>
        );
    else if (!available) proButton = <Cta disabled>Coming soon</Cta>;
    else if (!user)
        proButton = (
            <Cta $primary onClick={() => useAccount.getState().setShowSignIn(true)}>
                Sign in to upgrade
            </Cta>
        );
    else
        proButton = (
            <Cta $primary onClick={() => void go("checkout")} disabled={busy}>
                {busy ? "Opening checkout…" : "Upgrade to Pro"}
            </Cta>
        );

    return (
        <SiteShell page="pricing">
            <Hero>
                <Head>
                    <h1>Free to build. Pro when you want more help.</h1>
                    <p>Everything that runs on your device is free, always. Pro adds more assistant help and room for more scenes in the cloud.</p>
                    <PeriodToggle>
                        <Period $active={period === "month"} aria-pressed={period === "month"} onClick={() => setPeriod("month")}>
                            Monthly
                        </Period>
                        <Period $active={period === "year"} aria-pressed={period === "year"} onClick={() => setPeriod("year")}>
                            Yearly · {PRO_PRICES.year.note}
                        </Period>
                    </PeriodToggle>
                </Head>

                {upgraded && (
                    <Banner role="status">
                        {pro
                            ? "You're on Pro. Thanks for supporting ShapeShift!"
                            : slow
                              ? "Your payment went through, but your plan hasn't updated yet. Refresh this page in a minute."
                              : "Finishing your upgrade…"}
                    </Banner>
                )}

                <Cards>
                    <Card aria-label="Free plan" style={{ "--i": 1 } as CSSProperties}>
                        <h2>Free</h2>
                        <Price>
                            $0 <small>forever</small>
                        </Price>
                        <ul>
                            {FREE_FEATURES.map((f) => (
                                <li key={f}>
                                    <Check size={16} weight="bold" />
                                    {f}
                                </li>
                            ))}
                        </ul>
                        {user && !pro ? <Cta disabled>Your plan</Cta> : <Cta onClick={() => location.assign("/edit")}>Start creating</Cta>}
                    </Card>
                    <Card $featured aria-label="Pro plan" style={{ "--i": 2 } as CSSProperties}>
                        <h2>Pro</h2>
                        <Price>
                            ${price.amount} <small>/ {period}</small>
                        </Price>
                        {period === "year" && <PerMonth>That&apos;s ${(PRO_PRICES.year.amount / 12).toFixed(2)} a month</PerMonth>}
                        <ul>
                            {PRO_FEATURES.map((f) => (
                                <li key={f}>
                                    <Check size={16} weight="bold" />
                                    {f}
                                </li>
                            ))}
                        </ul>
                        {proButton}
                        {error && <Small role="alert">{error}</Small>}
                        {pro && usage?.status === "canceling" && renews && <Small>Pro ends on {renews}. You can turn it back on from Manage billing.</Small>}
                        {pro && usage?.status === "past_due" && <Small>Your last payment didn't go through. Update your card in Manage billing.</Small>}
                        {!pro && <Small>Cancel anytime. Payments are handled by Stripe. Pro also helps keep ShapeShift free for everyone.</Small>}
                    </Card>
                </Cards>

                {usage &&
                    (usage.plan !== "guest" ? (
                        <Usage>
                            This month you've used {usage.prompts.used} of {usage.prompts.limit} assistant prompts.
                        </Usage>
                    ) : (
                        <Usage>
                            As a visitor you get {usage.prompts.limit} prompts a month, and you've used {usage.prompts.used}.{" "}
                            <button type="button" onClick={() => useAccount.getState().setShowSignIn(true)}>
                                Sign in free
                            </button>{" "}
                            to get {PLANS.free.prompts}.
                        </Usage>
                    ))}

                <Faq>
                    <div>
                        <dt>What counts as a prompt?</dt>
                        <dd>Each message you send the assistant. However many steps it takes to build what you asked for, it's one prompt.</dd>
                    </div>
                    <div>
                        <dt>What happens to my scenes if I cancel?</dt>
                        <dd>Nothing is deleted. You keep everything you saved; you just can't add more cloud scenes past the free limit.</dd>
                    </div>
                    <div>
                        <dt>Do I need Pro to use hand control or export?</dt>
                        <dd>No. Everything that runs on your device, including hands, voice, templates and every export, is free.</dd>
                    </div>
                </Faq>
            </Hero>
        </SiteShell>
    );
}
