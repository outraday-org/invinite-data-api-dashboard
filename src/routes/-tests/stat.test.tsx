// @vitest-environment jsdom
import { cleanup, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it } from "vitest";

import { Stat, StatGrid } from "@/components/ui/stat";

afterEach(cleanup);

describe("StatGrid / Stat", () => {
    it("a description list: label (dt), value and sub-line (dd); 2 / 3 / 4 columns", () => {
        render(
            <StatGrid>
                <Stat label="Market cap" sub="as of Nov 21, 2026" value="$3.95T" />
                <Stat label="Employees" value="164,000" />
            </StatGrid>,
        );

        expect(screen.getByText("Market cap").tagName).toBe("DT");

        expect(screen.getByText("$3.95T").tagName).toBe("DD");

        expect(screen.getByText("as of Nov 21, 2026").tagName).toBe("DD");

        const list = document.querySelector("dl")!;

        expect(list.className).toContain("grid-cols-2");

        expect(list.className).toContain("sm:grid-cols-3");

        expect(list.className).toContain("xl:grid-cols-4");

        // Hairlines between cells, not one bordered card per value.
        expect(document.querySelectorAll("[data-slot=card]")).toHaveLength(0);

        expect(document.querySelector("[data-slot=stat]")?.className).toContain("border-r");
    });

    it("keeps incomplete rows in their columns and clips only outer right and bottom edges", () => {
        render(
            <StatGrid>
                <Stat label="A" value="1" />
                <Stat label="B" value="2" />
                {null}
                <Stat label="C" value="3" />
                {false}
                <Stat label="D" value="4" />
                <Stat label="E" value="5" />
            </StatGrid>,
        );

        const cells = document.querySelectorAll("[data-slot=stat]");

        expect(cells).toHaveLength(5);

        for (const cell of cells) {
            expect(cell.className).not.toContain("col-span");

            expect(cell.className).toContain("border-r");

            expect(cell.className).toContain("border-b");
        }

        const list = document.querySelector("dl")!;

        expect(list.className).toContain("-mr-px");

        expect(list.className).toContain("-mb-px");

        expect(list.className).not.toContain("-ml-px");

        expect(list.parentElement?.className).toContain("overflow-hidden");
    });

    it("no sub-line when none is given", () => {
        render(<StatGrid><Stat label="Employees" value="164,000" /></StatGrid>);

        expect(document.querySelectorAll("dd")).toHaveLength(1);
    });
});
