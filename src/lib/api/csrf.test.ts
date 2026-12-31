import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { describe, expect, it } from "vitest";

/** `createStart` with its own entry gets no CSRF protection by default: it must stay listed. */
describe("server functions and other origins", () => {
    it("run behind the CSRF middleware", () => {
        const start = readFileSync(resolve(__dirname, "../../start.ts"), "utf8");

        expect(start).toContain("createCsrfMiddleware({ filter: ctx => ctx.handlerType === \"serverFn\" })");

        expect(start).toContain("requestMiddleware: [csrfMiddleware],");
    });
});
