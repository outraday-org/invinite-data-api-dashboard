import { describe, expect, it } from "vitest";

import { apiFamilyOf, navGroupOfPath } from "@/lib/navigation";
import { screenSearchSchema } from "@/routes/screen";

describe("Screen route navigation", () => {
    it("shows Screen in the security navigation and serves its operation there", () => {
        expect(navGroupOfPath("/screen")?.pages).toContainEqual(expect.objectContaining({ label: "Company screen", to: "/screen" }));

        expect(apiFamilyOf("/v1/screen")).toMatchObject({ id: "screen", link: { to: "/screen" } });
    });

    it("uses an explicit canonical tab for invalid URL values", () => {
        expect(screenSearchSchema.parse({})).toEqual({});

        for (const tab of ["screen", "matrix", "catalog"]) expect(screenSearchSchema.parse({ tab })).toEqual({ tab });

        for (const tab of ["unknown", "", 42, true, null, ["matrix", "catalog"]]) {
            expect(screenSearchSchema.parse({ tab })).toEqual({ tab: "screen" });
        }
    });

    it("keeps Matrix and the field catalog in their respective families", () => {
        expect(apiFamilyOf("/v1/metrics/matrix")?.id).toBe("financials");

        expect(apiFamilyOf("/v1/catalog/screen-fields")?.id).toBe("reference");
    });
});
