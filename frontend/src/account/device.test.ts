import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { DEVICE_HEADER, isDeviceId } from "@shapeshift/shared/billing/plans";
import { deviceHeaders, deviceId, forgetDeviceId } from "./device";

function memoryStorage() {
    const data = new Map<string, string>();
    return {
        getItem: (k: string) => data.get(k) ?? null,
        setItem: (k: string, v: string) => void data.set(k, v),
        removeItem: (k: string) => void data.delete(k),
        data,
    };
}

let storage: ReturnType<typeof memoryStorage>;
beforeEach(() => {
    forgetDeviceId();
    storage = memoryStorage();
    vi.stubGlobal("localStorage", storage);
});
afterEach(() => vi.unstubAllGlobals());

describe("device id", () => {
    it("makes a valid id once and keeps it", () => {
        const id = deviceId();
        expect(isDeviceId(id)).toBe(true);
        expect(storage.data.get("shapeshift-device")).toBe(id);
        forgetDeviceId();
        expect(deviceId()).toBe(id);
        expect(deviceHeaders()).toEqual({ [DEVICE_HEADER]: id });
    });

    it("replaces a saved id that isn't valid", () => {
        storage.data.set("shapeshift-device", "nope");
        const id = deviceId();
        expect(id).not.toBe("nope");
        expect(isDeviceId(id)).toBe(true);
        expect(storage.data.get("shapeshift-device")).toBe(id);
    });

    it("still has an id for the visit when storage is blocked", () => {
        vi.stubGlobal("localStorage", {
            getItem: () => {
                throw new Error("blocked");
            },
        });
        const id = deviceId();
        expect(isDeviceId(id)).toBe(true);
        expect(deviceId()).toBe(id);
    });
});
