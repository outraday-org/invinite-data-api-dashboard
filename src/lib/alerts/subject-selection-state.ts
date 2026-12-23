import type { ApiErrorParamProblem } from "@/lib/api/errors";

import { paramProblemText } from "@/lib/api/errors";

import type {
    AlertSubject,
    AlertSubjectContext,
    AlertSubjectIdentifier,
    AlertSubjectResolution,
} from "./subject-selection";

import {
    alertSubjectIdentifierKey,
    alertSubjectIssue,
    alertSubjectLimit,
} from "./subject-selection";

export type AlertSubjectEntry = {
    input: AlertSubjectIdentifier;
    /** Keep pre-existing source wire representations through no-op edits. */
    preserveWireIdentity?: boolean;
    status:
        | "ambiguous"
        | "error"
        | "found"
        | "pending"
        | "unknown"
        | "unverified";
    subject?: AlertSubject;
    candidates?: ReadonlyArray<AlertSubject>;
    error?: string;
};

export const PRIMARY_SUBJECT_FIELDS = new Set([
    "cik",
    "ciks",
    "symbol",
    "symbols",
]);

export function subjectEntriesPendingVerification(
    entries: ReadonlyArray<AlertSubjectEntry>,
    recheckFailures = true,
): Array<AlertSubjectEntry> {
    return entries.map<AlertSubjectEntry>(entry => !recheckFailures && entry.status === "error"
        ? entry
        : { ...entry, error: undefined, status: "pending" });
}

/** Search and exact resolution use different key formats; a trust's CIK never merges its distinct fund series. */
export function sameAlertSubject(left: AlertSubject | undefined, right: AlertSubject): boolean {
    if (!left) return false;

    if (left.key === right.key) return true;

    if (left.kind === right.kind && left.symbol && right.symbol)
        return alertSubjectIdentifierKey({ kind: "symbol", value: left.symbol }) === alertSubjectIdentifierKey({ kind: "symbol", value: right.symbol });

    if (left.cik && right.cik
        && ((left.kind === "filer" && right.ownRegistrant) || (right.kind === "filer" && left.ownRegistrant)))
        return alertSubjectIdentifierKey({ kind: "cik", value: left.cik }) === alertSubjectIdentifierKey({ kind: "cik", value: right.cik });

    return false;
}

export function subjectEntriesOf(
    condition: Readonly<Record<string, unknown>>,
): Array<AlertSubjectEntry> {
    const read = (
        kind: "cik" | "symbol",
        value: unknown,
    ): Array<AlertSubjectEntry> => {
        const values = Array.isArray(value)
            ? value.map(String)
            : typeof value === "string"
                ? value.split(/[\s,]+/u)
                : [];

        return values.filter(Boolean).map(identifier => ({
            input: { kind, value: identifier },
            preserveWireIdentity: true,
            status: "pending",
        }));
    };

    return [
        ...read("symbol", condition.symbol),
        ...read("symbol", condition.symbols),
        ...read("cik", condition.cik),
        ...read("cik", condition.ciks),
    ];
}

export function subjectEntryMessage(
    entry: AlertSubjectEntry,
    context: AlertSubjectContext,
    index: number,
): null | string {
    const label
        = entry.input.kind === "cik"
            ? `CIK ${entry.input.value}`
            : entry.input.value;

    if (index >= alertSubjectLimit(context))
        return `${label}: ${alertSubjectLimit(context) === 0 ? "this alert has no instrument selection; remove this selection" : `this alert allows at most ${alertSubjectLimit(context)} selection(s)`}.`;

    if (entry.status === "pending") return `${label}: checking…`;

    if (entry.status === "unknown")
        return `${label}: not found. Check the ticker or CIK, or use search.`;

    if (entry.status === "unverified")
        return `${label}: this CIK could not be verified as an organization.`;

    if (entry.status === "ambiguous")
        return `${label}: more than one match. Choose the intended instrument in search.`;

    if (entry.status === "error")
        return entry.error?.startsWith(`${label}:`)
            ? entry.error
            : `${label}: ${entry.error ?? "could not verify; try again"}`;

    if (!entry.subject) return `${label}: verification is incomplete.`;

    const issue = alertSubjectIssue(entry.subject, context);

    return issue === "unsupported_type"
        ? `${label}: this type is not supported by the selected alert.`
        : issue === "delisted"
            ? `${label}: delisted instruments cannot receive live alerts.`
            : issue === "no_own_registrant"
                ? `${label}: this alert requires the instrument’s own SEC registrant.`
                : issue === "not_covered"
                    ? `${label}: the required processed data is not covered.`
                    : issue === "coverage_unknown"
                        ? `${label}: the required data coverage could not be verified.`
                        : null;
}

export function resolvedSubjectEntry(
    input: AlertSubjectIdentifier,
    resolution: AlertSubjectResolution,
): AlertSubjectEntry {
    return {
        input,
        status: resolution.status,
        ...(resolution.status === "found" && resolution.subjects[0]
            ? { subject: resolution.subjects[0] }
            : {}),
        ...(resolution.status === "ambiguous"
            ? { candidates: resolution.subjects }
            : {}),
    };
}

/** Match the submitted wire identity, never a current list index that may have moved while the request ran. */
export function subjectEntriesWithApiProblems(
    entries: ReadonlyArray<AlertSubjectEntry>,
    condition: Readonly<Record<string, unknown>>,
    problems: ReadonlyArray<ApiErrorParamProblem>,
): Array<AlertSubjectEntry> {
    const messages = new Map<string, Array<string>>();

    for (const problem of problems) {
        const match = /^condition\.(symbols?|ciks?)(?:\[(\d+)\])?$/u.exec(problem.param ?? "");

        if (!match) continue;

        const field = match[1];

        const kind = field.startsWith("cik") ? "cik" : "symbol";

        const submitted = condition[field];

        const values = Array.isArray(submitted)
            ? submitted.filter((value): value is string => typeof value === "string")
            : typeof submitted === "string"
                ? [submitted]
                : [];

        const affected = match[2] ? values.slice(Number(match[2]), Number(match[2]) + 1) : values;

        for (const value of affected) {
            const key = alertSubjectIdentifierKey({ kind, value });

            messages.set(key, [...(messages.get(key) ?? []), paramProblemText(problem)]);
        }
    }

    return entries.map((entry) => {
        const keys = [alertSubjectIdentifierKey(entry.input)];

        // Instrument-only conditions serialize an entered CIK as its verified symbol.
        if (entry.input.kind === "cik" && entry.subject?.symbol)
            keys.push(alertSubjectIdentifierKey({ kind: "symbol", value: entry.subject.symbol }));

        const details = [...new Set(keys.flatMap(key => messages.get(key) ?? []))];

        return details.length
            ? { ...entry, error: details.join(" "), status: "error" as const }
            : entry;
    });
}

/** Deduplicate exact aliases of one instrument, while keeping fund-series and filer identities distinct. */
export function appendSubjectEntries(
    existing: ReadonlyArray<AlertSubjectEntry>,
    incoming: ReadonlyArray<AlertSubjectEntry>,
): Array<AlertSubjectEntry> {
    const entries = [...existing];

    for (const entry of incoming) {
        const duplicate = entries.some(
            previous =>
                alertSubjectIdentifierKey(previous.input)
                === alertSubjectIdentifierKey(entry.input)
                || (previous.subject?.key !== undefined
                    && previous.subject.key === entry.subject?.key),
        );

        if (!duplicate) entries.push(entry);
    }

    return entries;
}

/** Collapse newly added aliases after metadata arrives, without rewriting seeded dual representations. */
export function deduplicateResolvedSubjectEntries(
    entries: ReadonlyArray<AlertSubjectEntry>,
): Array<AlertSubjectEntry> {
    const result: Array<AlertSubjectEntry> = [];

    for (const entry of entries) {
        const duplicateIndex
            = entry.status === "found" && entry.subject
                ? result.findIndex(
                        previous =>
                            previous.status === "found"
                            && previous.subject?.key === entry.subject?.key,
                    )
                : -1;

        if (duplicateIndex < 0 || entry.preserveWireIdentity) {
            if (
                duplicateIndex >= 0
                && !result[duplicateIndex].preserveWireIdentity
            )
                result.splice(duplicateIndex, 1);

            result.push(entry);
        }
    }

    return result;
}
