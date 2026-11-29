import type { components, operations } from "./schema";

/** Additive candidate types; the published response remains structurally assignable. */
export type ResearchCoverage = components["schemas"]["MetaCoverage"];

export type ResearchHolderSection = NonNullable<operations["listHolders"]["responses"][200]["content"]["application/json"]["meta"]["sections"]>[number];
