// @vitest-environment jsdom
import { cleanup, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it } from "vitest";

import { ApiRequestError } from "@/lib/api/errors";

import { ErrorState } from "./error-state";
import { ProblemDetails } from "./problem-details";

afterEach(cleanup);

describe("ErrorState of an API refusal", () => {
    it("every parameter with its fix, how many are missing, when to try again, the code and the request id", () => {
        render(
            <ErrorState error={new ApiRequestError(400, {
                action: "wait",
                error: "a_code_of_the_future",
                errors: [
                    { code: "invalid_parameter", detail: "limit: must be at most 200.", param: "limit", remedy: "Pass a limit of at most 200." },
                    { code: "unknown_parameter", detail: "Unknown parameter: offset", param: "offset" },
                ],
                message: "2 parameters are not valid",
                omittedCount: 1,
                remedy: "Correct the request.",
                requestId: "req_1",
                retryAfterMs: 3000,
            })}
            />,
        );

        expect(screen.getByText("2 parameters are not valid")).toBeInTheDocument();

        expect(screen.getAllByRole("listitem").map(item => item.textContent)).toEqual([
            "limitlimit: must be at most 200. Pass a limit of at most 200.",
            "offsetUnknown parameter: offset",
        ]);

        for (const text of ["1 more problem is not listed.", "Correct the request. Try again in 3 s.", "a_code_of_the_future", "req_1"]) expect(screen.getByText(text)).toBeInTheDocument();
    });

    it("says nothing twice and adds nothing to an error that is no API answer", () => {
        const { rerender } = render(<ErrorState error={new Error("fetch failed")} />);

        expect(screen.queryByTestId("problem-details")).toBeNull();

        rerender(<ProblemDetails error={new ApiRequestError(404, { error: "not_found", message: "No such alert" })} />);

        expect(screen.queryByTestId("problem-details")).toBeNull();

        rerender(<ErrorState error={new ApiRequestError(400, { error: "invalid_parameter", errors: [{ code: "invalid_parameter", detail: "url: must be https", param: "url", remedy: "Use https." }], message: "url: must be https", remedy: "Use https." })} />);

        expect(screen.getAllByText(/Use https\./)).toHaveLength(1);

        expect(screen.getAllByText(/must be https/)).toHaveLength(1);
    });
});
