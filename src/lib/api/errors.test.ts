import { describe, expect, it } from "vitest";
import { z } from "zod";

import { ApiRequestError, errorDescription, fromSerialized, isNotEnabled, isNotFound, isSearchTimeout, isTierError, nextStepText, paramProblemsOf, paramProblemText, rethrowApiError, throwApiError } from "./errors";

describe("ApiRequestError", () => {
    it("survives a JSON round trip through fromSerialized", () => {
        const original = new ApiRequestError(503, { error: "media_unavailable", message: "Media is temporarily unavailable" });

        const revived = fromSerialized(JSON.parse(JSON.stringify(original)));

        expect(revived).toBeInstanceOf(ApiRequestError);

        expect(revived?.status).toBe(503);

        expect(revived?.code).toBe("media_unavailable");

        expect(revived?.message).toBe("Media is temporarily unavailable");
    });

    it("revives the plain Error a server function rethrows on the client", () => {
        const revived = Object.assign(new Error("PRO plan required"), { code: "Forbidden", status: 403 });

        const error = fromSerialized(revived);

        expect(error?.status).toBe(403);

        expect(error?.message).toBe("PRO plan required");

        expect(isTierError(error)).toBe(true);
    });

    it("returns null for anything that is not an API error", () => {
        expect(fromSerialized(new Error("network"))).toBeNull();

        expect(fromSerialized({ error: "not_found", message: "x" })).toBeNull();

        expect(fromSerialized(null)).toBeNull();
    });

    it("throwApiError keeps the status and falls back without a body", () => {
        expect(() => throwApiError(undefined, new Response(null, { status: 502 }))).toThrow(ApiRequestError);

        try {
            throwApiError({ error: "unavailable", message: "News search is not enabled" }, new Response(null, { status: 503 }));
        }
        catch (error) {
            expect((error as ApiRequestError).code).toBe("unavailable");

            expect((error as ApiRequestError).status).toBe(503);
        }
    });

    it("rethrowApiError passes non-API errors through unchanged", () => {
        const network = new Error("fetch failed");

        expect(() => rethrowApiError(network)).toThrow(network);
    });
});

const PROBLEM = {
    code: "not_covered",
    detail: "Company ZZZZ is not covered",
    docs_url: "https://data.invinite.com/docs/errors#not_covered",
    request_id: "req_01HXYZ",
    status: 404,
    title: "Not covered",
    type: "https://data.invinite.com/docs/errors#not_covered",
};

function thrownBy(body: unknown, status: number) {
    try {
        throwApiError(body, new Response(null, { status }));
    }
    catch (error) {
        return error as ApiRequestError;
    }

    throw new Error("throwApiError did not throw");
}

describe("problem+json (v2)", () => {
    it("reads code, detail, param and request_id of a problem body", () => {
        const error = thrownBy({ ...PROBLEM, code: "unknown_parameter", detail: "Unknown parameter: offset", param: "offset", status: 400 }, 400);

        expect(error.status).toBe(400);

        expect(error.code).toBe("unknown_parameter");

        expect(error.message).toBe("Unknown parameter: offset");

        expect(error.body.param).toBe("offset");

        expect(error.requestId).toBe("req_01HXYZ");

        expect(error.reason).toBeNull();
    });

    it("keeps a v1 body unchanged (no request id)", () => {
        const error = thrownBy({ code: "scope_excluded", error: "excluded", message: "x" }, 403);

        expect(error.code).toBe("excluded");

        expect(error.reason).toBe("scope_excluded");

        expect(error.requestId).toBeNull();
    });

    it("the request id survives the server-function serialisation", () => {
        const original = thrownBy(PROBLEM, 404);

        const revived = fromSerialized(JSON.parse(JSON.stringify(original)));

        expect(revived).toBeInstanceOf(ApiRequestError);

        expect(revived?.code).toBe("not_covered");

        expect(revived?.message).toBe("Company ZZZZ is not covered");

        expect(revived?.requestId).toBe("req_01HXYZ");

        expect(errorDescription(revived as ApiRequestError)).toBe("Company ZZZZ is not covered (not_covered, request req_01HXYZ)");
    });

    it("keeps every parameter problem of errors[] across the serialisation", () => {
        const original = thrownBy({
            ...PROBLEM,
            code: "invalid_parameter",
            detail: "2 parameter problems",
            errors: [
                { code: "invalid_parameter", detail: "limit: must be at most 200.", param: "limit" },
                { code: "unknown_parameter", detail: "Unknown parameter: offset", param: "offset" },
                { code: 7 },
            ],
            status: 400,
        }, 400);

        const revived = fromSerialized(JSON.parse(JSON.stringify(original)));

        expect(revived?.body.errors).toEqual([
            { code: "invalid_parameter", detail: "limit: must be at most 200.", param: "limit" },
            { code: "unknown_parameter", detail: "Unknown parameter: offset", param: "offset" },
        ]);
    });

    it("keeps the candidates of an ambiguous_name 409 across the server-function boundary", () => {
        const candidates = [{ detail: "Senate · CA", id: "P000001", name: "Nancy Pelosi" }, { detail: null, id: "P000002", name: "Nancy Pelosi Jr." }];

        const original = thrownBy({ ...PROBLEM, candidates, code: "ambiguous_name", status: 409 }, 409);

        expect(original.candidates).toEqual(candidates);

        const revived = fromSerialized(JSON.parse(JSON.stringify(original)));

        expect(revived?.candidates).toEqual(candidates);
    });

    it("recognises the v2 plan gate (403 plan_required), not any other 403", () => {
        expect(isTierError(thrownBy({ ...PROBLEM, code: "plan_required", status: 403 }, 403))).toBe(true);

        expect(isTierError(thrownBy({ ...PROBLEM, code: "excluded", status: 403 }, 403))).toBe(false);
    });

    it("errorDescription is the plain message without a request id", () => {
        expect(errorDescription(new Error("fetch failed"))).toBe("fetch failed");
    });
});

/** A 400 as Data API 20.1 answers it. */
const TYPED_PROBLEM = {
    ...PROBLEM,
    action: "edit",
    code: "invalid_parameter",
    detail: "period: must be one of annual, quarterly, ytd, ttm",
    errors: [{
        code: "invalid_parameter",
        detail: "period: must be one of annual, quarterly, ytd, ttm",
        expected: { enum: ["annual", "quarterly", "ytd", "ttm"] },
        in: "query",
        param: "period",
        path: "/period",
        reason: "enum",
        remedy: "Set period to quarterly.",
        suggestion: "quarterly",
    }],
    omitted_count: 2,
    remedy: "Set period to quarterly.",
    retryable: false,
    status: 400,
};

describe("the next step of a problem (Data API 20.1)", () => {
    it("keeps the typed fields, the remedy and the docs page across the server-function boundary", () => {
        const original = thrownBy({ ...TYPED_PROBLEM, docs_url: "https://data.invinite.com/docs/errors#invalid_parameter" }, 400);

        const revived = fromSerialized(JSON.parse(JSON.stringify(original)));

        for (const error of [original, revived]) {
            expect(error?.body).toMatchObject({
                action: "edit",
                docsUrl: "https://data.invinite.com/docs/errors#invalid_parameter",
                errors: TYPED_PROBLEM.errors,
                omittedCount: 2,
                remedy: "Set period to quarterly.",
                retryable: false,
            });

            // Known members never show up twice.
            expect(error?.extensions).toEqual({});
        }

        expect(errorDescription(original)).toBe("period: must be one of annual, quarterly, ytd, ttm. Set period to quarterly. (invalid_parameter, request req_01HXYZ)");
    });

    it("keeps an object-valued extension as sent", () => {
        const quota = { active_alerts: 25, active_alerts_limit: 25 };

        expect(thrownBy({ ...PROBLEM, limit: "alerts", meta: { quota } }, 403).extensions).toEqual({ limit: "alerts", meta: { quota } });
    });

    it("links only to the Invinite docs", () => {
        for (const url of ["https://evil.example/docs/errors#x", "javascript:alert(1)", "https://data.invinite.com.evil.example/docs/x", "https://data.invinite.com/billing", "not a url", 7]) {
            expect(thrownBy({ ...PROBLEM, docs_url: url }, 404).body.docsUrl).toBeUndefined();
        }
    });

    it("says wait or stop; an unknown action stops, an older answer names no step", () => {
        const step = (patch: object) => nextStepText(thrownBy({ ...PROBLEM, ...patch }, 429));

        expect(step({ action: "wait", retry_after_ms: 1500 })).toBe("Try again in 2 s.");

        expect(step({ action: "wait" })).toBe("Try again in a moment.");

        expect(step({ action: "stop" })).toBe("Sending the same request again does not help.");

        expect(step({ action: "teleport", code: "a_code_of_the_future" })).toBe("Sending the same request again does not help.");

        expect(step({ action: "edit" })).toBeNull();

        // The API's own 500: its remedy already says to try once more.
        expect(step({ action: "stop", code: "internal", remedy: "Retry once, and report the request_id if it repeats." })).toBeNull();

        expect(step({ action: "stop", code: "internal" })).toBe("Sending the same request again does not help.");

        expect(step({})).toBeNull();
    });

    it("a form gets every problem with its fix, and how many are missing", () => {
        const problems = paramProblemsOf(thrownBy(TYPED_PROBLEM, 400));

        expect(problems.map(problem => [problem.param, paramProblemText(problem)])).toEqual([
            ["period", "period: must be one of annual, quarterly, ytd, ttm. Set period to quarterly."],
            [null, "2 more problems are not listed."],
        ]);

        expect(paramProblemsOf(thrownBy({ ...PROBLEM, param: "url", remedy: "Use https." }, 400))).toEqual([{ code: "not_covered", detail: PROBLEM.detail, param: "url", remedy: "Use https." }]);
    });
});

describe("a server function's own input check", () => {
    const refusal = (schema: z.ZodType, input: unknown) => {
        const { error } = schema.safeParse(input);

        // What the server function throws, as the browser revives it.
        return new Error(JSON.stringify(error?.issues, undefined, 2));
    };

    it("reads as a 400 on the fields of the form, never as raw JSON", () => {
        const schema = z.object({ body: z.object({ condition: z.object({ symbols: z.array(z.string().max(3)) }), url: z.string().min(1) }) });

        const error = fromSerialized(refusal(schema, { body: { condition: { symbols: ["AAPL"] }, url: "" } }));

        expect(error).toMatchObject({ code: "invalid_parameter", message: "2 values are not valid; nothing was sent to the API", status: 400 });

        expect(error?.body.errors?.map(problem => problem.param).sort()).toEqual(["condition.symbols[0]", "url"]);

        expect(() => rethrowApiError(refusal(schema, { body: { condition: { symbols: [] }, url: "" } }))).toThrow(/^url: Too small/);
    });

    it("leaves every other error alone", () => {
        for (const message of ["[object Object]", "[]", "[1,2]", "[{\"a\":1}]", "fetch failed"]) expect(fromSerialized(new Error(message))).toBeNull();
    });
});

describe("isNotEnabled", () => {
    it("tells a switched-off 503 from a search timeout", () => {
        const off = new ApiRequestError(503, { error: "unavailable", message: "Historical financial screen data is not enabled" });

        const slow = new ApiRequestError(503, { error: "unavailable", message: "Search is temporarily unavailable" });

        expect([isNotEnabled(off), isSearchTimeout(off)]).toEqual([true, false]);

        expect([isNotEnabled(slow), isSearchTimeout(slow)]).toEqual([false, true]);
    });
});

describe("isNotFound", () => {
    it("a 404 API answer only; a plain error or another status is not", () => {
        expect(isNotFound(new ApiRequestError(404, { error: "not_covered", message: "CIK 9999999999 is not in the SEC registry." }))).toBe(true);

        expect(isNotFound(new ApiRequestError(503, { error: "unavailable", message: "x" }))).toBe(false);

        expect(isNotFound(new Error("404"))).toBe(false);

        expect(isNotFound(null)).toBe(false);
    });
});
