import styled from "styled-components";

// Read out by screen readers and not shown. Keep it mounted and change its
// text: a live region added together with its text is often not read.
export const Announce = styled.span.attrs({ "aria-live": "polite", "aria-atomic": true })`
    position: absolute;
    width: 1px;
    height: 1px;
    margin: -1px;
    padding: 0;
    overflow: hidden;
    clip: rect(0 0 0 0);
    white-space: nowrap;
    border: 0;
`;
