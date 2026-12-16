import { beforeEach, describe, expect, it, vi } from "vitest";
import { emptyDoc, useScene } from "../scene/store";
import { findTemplate } from "../scene/templates";
import { hideGuide, showGuide, useGuide } from "../components/guideStore";
import { openTemplate } from "./openTemplate";
import { useUI } from "./store";

vi.mock("../viewport/frame", () => ({ frameScene: () => {} }));
vi.mock("../telemetry", () => ({ track: () => {} }));

const s = () => useScene.getState();

beforeEach(() => {
    s().load(emptyDoc());
    hideGuide();
    useUI.getState().setShowInspector(false);
});

describe("opening a template", () => {
    it("picks the keychain's name, shows its details and points at the text box", () => {
        openTemplate(findTemplate("keychain")!);
        const name = s().doc.objects.find((o) => o.name === "Name")!;
        expect(s().selectedIds).toEqual([name.id]);
        expect(useUI.getState().showInspector).toBe(true);
        expect(useGuide.getState().guide?.target).toBe('[data-guide="shape-text"]');
    });

    it("puts the pointer away once the name isn't picked any more", () => {
        openTemplate(findTemplate("keychain")!);
        s().select(s().doc.objects.find((o) => o.name === "Tag")!.id);
        expect(useGuide.getState().guide).toBeNull();
    });

    it("puts the pointer away when undo takes the template back", () => {
        openTemplate(findTemplate("keychain")!);
        s().undo();
        expect(useGuide.getState().guide).toBeNull();
    });

    it("leaves a newer pointer alone", () => {
        openTemplate(findTemplate("keychain")!);
        showGuide({ target: "canvas", text: "Something else" });
        s().select(null);
        expect(useGuide.getState().guide?.text).toBe("Something else");
    });

    it("opens a scene template without a pointer", () => {
        openTemplate(findTemplate("snowman")!);
        expect(useGuide.getState().guide).toBeNull();
        expect(s().selectedIds).toEqual([]);
    });
});
