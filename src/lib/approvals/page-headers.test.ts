import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { describe, expect, it } from "vitest";

import { Route } from "@/routes/approve/$previewId";

import { APPROVAL_PAGE_HEADERS } from "./page-headers";

describe("the headers of /approve/*", () => {
    it("forbid framing, a referrer and indexing, on the rendered page", () => {
        expect((Route.options as { headers?: () => unknown }).headers?.()).toEqual({
            "Content-Security-Policy": "frame-ancestors 'none'",
            "Referrer-Policy": "no-referrer",
            "X-Frame-Options": "DENY",
            "X-Robots-Tag": "noindex",
        });
    });

    it("are the same in netlify.toml", () => {
        const toml = readFileSync(resolve(__dirname, "../../../netlify.toml"), "utf8");

        const rule = toml.slice(toml.indexOf("[[headers]]"));

        expect(rule).toContain("for = \"/approve/*\"");

        const values = Object.fromEntries([...rule.matchAll(/^ {4}([\w-]+) = "(.*)"$/gm)].map(match => [match[1], match[2]]));

        expect(values).toEqual(APPROVAL_PAGE_HEADERS);
    });
});
