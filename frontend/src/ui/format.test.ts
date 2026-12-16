import { describe, expect, it } from "vitest";
import { initials } from "./format";

describe("initials", () => {
    it("takes the first letters of a name's first two words", () => {
        expect(initials("Ada Lovelace")).toBe("AL");
        expect(initials("ada")).toBe("A");
        expect(initials("Mary Ann Smith")).toBe("MA");
    });

    it("takes one letter from before the @ of an email", () => {
        expect(initials("jsmith@gmail.com")).toBe("J");
        expect(initials("ada.lovelace@x.com")).toBe("A");
    });

    it("skips digits and other non-letters", () => {
        expect(initials("zzsite-17@e2e.test")).toBe("Z");
        expect(initials("17abc@x.com")).toBe("A");
        expect(initials("john.smith2@x.com")).toBe("J");
        expect(initials("123@x.com")).toBe("?");
        expect(initials("")).toBe("?");
    });
});
