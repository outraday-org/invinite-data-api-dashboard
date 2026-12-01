import { describe, expect, it } from "vitest";

import { apiFamilyOf, navGroupOfPath } from "@/lib/navigation";

describe("Screen route navigation", () => {
    it("shows Screen in the security navigation and serves its operation there", () => {
        expect(navGroupOfPath("/screen")?.pages).toContainEqual(expect.objectContaining({ label: "Company screen", to: "/screen" }));

        expect(apiFamilyOf("/v1/screen")).toMatchObject({ id: "screen", link: { to: "/screen" } });
    });

    it("keeps Matrix and the field catalog in their respective families", () => {
        expect(apiFamilyOf("/v1/metrics/matrix")?.id).toBe("financials");

        expect(apiFamilyOf("/v1/catalog/screen-fields")?.id).toBe("reference");
    });
});
