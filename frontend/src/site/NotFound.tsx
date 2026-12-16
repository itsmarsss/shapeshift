import { useEffect } from "react";
import styled from "styled-components";
import { Compass } from "@phosphor-icons/react";
import { SiteShell } from "./SiteShell";
import { Container, Empty, PrimaryAction, SecondaryAction } from "./parts";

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
                    <h1 style={{ margin: 0, fontSize: 20 }}>We couldn't find that page</h1>
                    The link may have a typo, or the page has moved.
                    <Actions>
                        <PrimaryAction href="/edit">Start creating</PrimaryAction>
                        <SecondaryAction href="/explore">Explore</SecondaryAction>
                        <SecondaryAction href="/">Home</SecondaryAction>
                    </Actions>
                </Empty>
            </Container>
        </SiteShell>
    );
}
