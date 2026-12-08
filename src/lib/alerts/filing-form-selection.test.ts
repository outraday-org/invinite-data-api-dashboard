import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";

import pin from "../../../filing-form-selection.json";
import { filingFormMatchesSelectors, filingSelectionConflict } from "./filing-form-selection.gen";
import fixtures from "./filingFormSelection.fixtures.json";

describe("Data API filing form selection", () => {
    it("keeps the portable source and fixture bytes from the owner pin", () => {
        expect(readFileSync(new URL("./filingFormSelection.fixtures.json", import.meta.url), "utf8")).toBe(pin.fixtureSource);

        expect(readFileSync(new URL("./filing-form-selection.gen.ts", import.meta.url), "utf8")).toContain(pin.selectorSource);
    });

    it.each(fixtures)("$name", ({ candidates, conflict, eligible, selection }) => {
        expect(candidates.filter(form => filingFormMatchesSelectors(selection, form))).toEqual(eligible);

        expect(filingSelectionConflict(selection)).toBe(conflict);
    });
});
