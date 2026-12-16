import { useMemo } from "react";
import { UNIT_SCALE, useSettings, type Units } from "../settings/store";
import { useScene } from "../scene/store";
import { PRINT_MM_PER_UNIT } from "../scene/io";

const DIGITS: Record<Units, number> = { m: 3, cm: 2, mm: 1 };

// How lengths read and are typed in. Usually the units picked in Settings,
// with one unit a metre. A scene made for printing always reads in
// millimetres at the print scale (one unit prints as 100 mm), so what it
// says is what comes off the printer.
export type LengthUnit = {
    label: Units;
    // Shown per scene unit.
    perUnit: number;
    // A step for moving things, in scene units.
    move: number;
    // A step for sizes, in shown units.
    size: number;
};

export function lengthUnit(units: Units, forPrint?: boolean): LengthUnit {
    if (forPrint) return { label: "mm", perUnit: PRINT_MM_PER_UNIT, move: 0.01, size: 1 };
    return { label: units, perUnit: UNIT_SCALE[units], move: 0.1, size: units === "m" ? 0.05 : units === "cm" ? 1 : 5 };
}

export function useLengthUnit(): LengthUnit {
    const units = useSettings((s) => s.units);
    const forPrint = useScene((s) => !!s.doc.forPrint);
    return useMemo(() => lengthUnit(units, forPrint), [units, forPrint]);
}

export function formatLength(value: number, unit: LengthUnit): string {
    return `${Number((value * unit.perUnit).toFixed(DIGITS[unit.label]))} ${unit.label}`;
}
