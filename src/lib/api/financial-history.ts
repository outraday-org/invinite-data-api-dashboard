import { z } from "zod";

import type { V2FactSelector, V2IpoFinancialBasis, V2IpoFinancialSelector, V2StatementsResponse } from "./types";

import { ApiRequestError } from "./errors";
import { fileRequests, requestsOf } from "./request-meta";

export type PointInTime = NonNullable<V2StatementsResponse["meta"]["point_in_time"]>;
export type PointInTimeSelection = { asOf?: string; filing?: string };

export const asOfDay = z.iso.date();

export const filingAccession = z.string().trim().regex(/^(\d{10}-\d{2}-\d{6}|\d{18})$/).transform(value =>
    value.length === 18 ? `${value.slice(0, 10)}-${value.slice(10, 12)}-${value.slice(12)}` : value);

export function exclusivePointInTime(input: PointInTimeSelection) {
    return !(input.asOf && input.filing);
}

export const pointInTimeValidation = { message: "Choose an as-of date or a filing accession.", path: ["filing"] };

/** Keep request recordings attached when a response cannot confirm the selected historical scope. */
export function requireHistoricalEcho<T>(response: T, isMatch: boolean): T {
    if (!isMatch) {
        const error = new ApiRequestError(502, {
            error: "historical_scope_mismatch",
            message: "The API response did not confirm the requested historical selection.",
        });

        fileRequests(error, requestsOf(response));
        throw error;
    }

    return response;
}

export function matchesPointInTime(actual: null | PointInTime | undefined, requested: PointInTimeSelection) {
    const normal = requested.filing ? filingAccession.safeParse(requested.filing) : undefined;

    return (actual?.as_of ?? undefined) === requested.asOf
        && (actual?.filing ?? undefined) === (normal?.data ?? requested.filing);
}

/** Fail closed unless a fact explanation echoes the exact requested mode and cutoff selector. */
export function matchesFactSelector(actual: null | undefined | V2FactSelector, requested: PointInTimeSelection): boolean {
    if (!actual) return false;

    if (requested.asOf && requested.filing) return false;

    if (requested.asOf) {
        return actual.mode === "as_of" && actual.as_of === requested.asOf && actual.filing === null;
    }

    if (requested.filing) {
        const normal = filingAccession.safeParse(requested.filing);

        return actual.mode === "filing" && actual.as_of === null && actual.filing === (normal.data ?? requested.filing);
    }

    return actual.mode === "current" && actual.as_of === null && actual.filing === null;
}

export type IpoSelectorExpectation = PointInTimeSelection & {
    basis?: V2IpoFinancialBasis;
    reportedOnly?: boolean;
    withFormula?: boolean;
};

/** Fail closed unless an offering financials response echoes the exact requested basis, cutoff, and filters. */
export function matchesIpoSelector(
    actual: null | undefined | V2IpoFinancialSelector,
    requested: IpoSelectorExpectation,
): boolean {
    if (!actual) return false;

    if (requested.asOf && requested.filing) return false;

    const expectedBasis: V2IpoFinancialBasis = requested.basis ?? "as_reported";

    if (actual.basis !== expectedBasis) return false;

    if (actual.reported_only !== Boolean(requested.reportedOnly)) return false;

    if (actual.with_formula !== Boolean(requested.withFormula)) return false;

    if (requested.asOf) {
        return actual.mode === "as_of" && actual.as_of === requested.asOf && actual.filing === null;
    }

    if (requested.filing) {
        const normal = filingAccession.safeParse(requested.filing);

        return actual.mode === "filing" && actual.as_of === null && actual.filing === (normal.data ?? requested.filing);
    }

    return actual.mode === "current" && actual.as_of === null && actual.filing === null;
}
