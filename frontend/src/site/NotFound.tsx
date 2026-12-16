import { useEffect } from "react";
import styled from "styled-components";
import { Compass } from "@phosphor-icons/react";
import { seemsSignedIn } from "../account/store";
import { SiteShell } from "./SiteShell";
import { Container, Empty, PrimaryAction, SecondaryAction } from "./parts";

const Title = styled.h1`
    margin: 0;
    color: var(--text);
    font-size: 20px;
`;

const Actions = styled.div`
    display: flex;
    flex-wrap: wrap;
    justify-content: center;
    gap: 8px;
    margin-top: 6px;
`;

// Any address the site doesn't have, such as a typo, so it never drops
// someone into the editor without saying why.
export default function NotFound() {
    useEffect(() => {
        document.title = "Page not found · ShapeShift";
    }, []);
    return (
        <SiteShell page="notfound">
            <Container>
                <Empty>
                    <Compass size={32} />
                    <Title>We couldn't find that page</Title>
                    The link may have a typo, or the page has moved.
                    <Actions>
                        <PrimaryAction href="/edit">{seemsSignedIn() ? "Open editor" : "Start creating"}</PrimaryAction>
                        <SecondaryAction href="/explore">Explore</SecondaryAction>
                        <SecondaryAction href="/">Home</SecondaryAction>
                    </Actions>
                </Empty>
            </Container>
        </SiteShell>
    );
}
