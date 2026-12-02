import { describe, expect, it } from "vitest";
import { cameraProblem } from "./tracker";

const err = (name: string) => Object.assign(new Error(name), { name });

describe("cameraProblem", () => {
    it("tells people what to do about each way the camera can fail", () => {
        expect(cameraProblem(err("NotAllowedError"))).toMatch(/blocked.*address bar/);
        expect(cameraProblem(err("NotFoundError"))).toMatch(/No camera found/);
        expect(cameraProblem(err("NotReadableError"))).toMatch(/Another app/);
        expect(cameraProblem(err("TypeError"))).toMatch(/Try again/);
        expect(cameraProblem("nope")).toMatch(/Try again/);
    });
});
