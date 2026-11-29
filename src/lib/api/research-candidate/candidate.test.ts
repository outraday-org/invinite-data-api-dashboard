import { createHash } from "node:crypto";
import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";

import candidate from "./candidate.json";

describe("isolated 14.2 research candidate identity", () => {
    it("binds the normal generated projection to the immutable candidate without replacing published pins", () => {
        const schema = readFileSync(new URL("./schema.d.ts", import.meta.url));

        expect(createHash("sha256").update(schema).digest("hex")).toBe(candidate.schemaSha256);

        expect(candidate.specSha256).toBe("ac4ad781660fc19fddea8effed079cb6f859818f6a77253a277294579f54855c");

        expect(candidate.sdkContractSha256).toBe("0d1a53bf72bdb9bffdea774f3884735cb4a39a52954163fd06cf2eb67f19857b");

        expect(candidate.published).toBe(false);

        expect(candidate.deployed).toBe(false);
    });
});
