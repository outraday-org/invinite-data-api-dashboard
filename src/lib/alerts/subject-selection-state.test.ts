import { describe, expect, it } from "vitest";

import { ALERT_TYPE_FIELDS } from "@/lib/api/operations.gen";

import type { AlertSubject } from "./subject-selection";

import {
    conditionWithSubjects,
    emptyAlertForm,
    subjectErrorsOf,
    switchAlertType,
    toCreateBody,
} from "./alert-form";
import { ALERT_SUBJECT_KINDS, alertSubjectIssue, alertSubjectKinds } from "./subject-selection";
import {
    appendSubjectEntries,
    deduplicateResolvedSubjectEntries,
    subjectEntriesOf,
    subjectEntriesWithApiProblems,
} from "./subject-selection-state";
import matrix from "./subject-selection.matrix.json";

const stock: AlertSubject = {
    cik: "0000320193",
    coverage: "covered",
    exchange: null,
    isActive: true,
    key: "instrument:AAPL",
    kind: "stock",
    logoUrl: null,
    name: "Apple",
    ownRegistrant: true,
    symbol: "AAPL",
};

const entry = (symbol: string, subject = stock) => ({
    input: { kind: "symbol" as const, value: symbol },
    status: "found" as const,
    subject,
});

describe("alert subject policy and wire selection", () => {
    it("matches the API-owned compatibility matrix for every published context and instrument kind", () => {
        for (const fixture of matrix)
            for (const kind of ALERT_SUBJECT_KINDS)
                expect(alertSubjectIssue({ ...stock, kind }, fixture.context), `${JSON.stringify(fixture.context)} / ${kind}`)
                    .toBe(fixture.allowedKinds.includes(kind) ? null : "unsupported_type");
    });

    it("maps every API refusal to its submitted identity after selections were reordered", () => {
        const entries = [entry("MSFT", { ...stock, key: "instrument:MSFT", symbol: "MSFT" }), entry("AAPL"), {
            input: { kind: "cik" as const, value: "1" },
            status: "found" as const,
            subject: { ...stock, cik: "0000000001", key: "filer:1", symbol: null },
        }];

        const mapped = subjectEntriesWithApiProblems(entries, { ciks: ["0000000001"], symbols: ["AAPL", "MSFT"] }, [
            { code: "not_covered", detail: "AAPL: required data is not covered", param: "condition.symbols[0]" },
            { code: "unavailable", detail: "CIK 1: verification unavailable", param: "condition.ciks[0]" },
            { code: "invalid_parameter", detail: "Unrelated", param: "trigger.mode" },
        ]);

        expect(mapped[0]).toBe(entries[0]);

        expect(mapped[1]).toMatchObject({ error: "AAPL: required data is not covered", status: "error" });

        expect(mapped[2]).toMatchObject({ error: "CIK 1: verification unavailable", status: "error" });

        expect(mapped[2].input).toEqual(entries[2].input);
    });

    it("maps scalar instrument API errors back to an entered CIK without changing its identity", () => {
        const selected = { input: { kind: "cik" as const, value: "320193" }, status: "found" as const, subject: stock };

        expect(subjectEntriesWithApiProblems([selected], { symbol: "AAPL" }, [
            { code: "invalid_parameter", detail: "AAPL: delisted", param: "condition.symbol" },
        ])[0]).toMatchObject({ error: "AAPL: delisted", input: selected.input, status: "error" });

        expect(subjectEntriesWithApiProblems([entry("MSFT")], { symbol: "AAPL" }, [
            { code: "invalid_parameter", detail: "AAPL: delisted", param: "condition.symbol" },
        ])[0].status).toBe("found");
    });

    it("decides all 24 published types, with specific ETF, filer and coverage rules", () => {
        expect(Object.keys(ALERT_TYPE_FIELDS)).toHaveLength(24);

        for (const type of Object.keys(ALERT_TYPE_FIELDS))
            expect(Array.isArray(alertSubjectKinds({ type }))).toBe(true);

        const etf = {
            ...stock,
            coverage: "unknown" as const,
            kind: "etf" as const,
            ownRegistrant: false,
        };

        expect(alertSubjectIssue(etf, { type: "news" })).toBe(
            "unsupported_type",
        );

        expect(alertSubjectIssue(etf, { type: "filing_keyword" })).toBeNull();

        expect(alertSubjectIssue(etf, { type: "halt" })).toBe(
            "no_own_registrant",
        );

        expect(
            alertSubjectIssue(etf, {
                event: "earnings_call",
                type: "event_countdown",
            }),
        ).toBe("unsupported_type");

        expect(alertSubjectKinds({ type: "ipo_stage" })).toContain("filer");

        for (const type of [
            "insider_trade",
            "filing_keyword",
            "fundamental_metric",
            "earnings_results",
        ])
            expect(
                alertSubjectIssue(
                    { ...stock, coverage: "not_covered" },
                    { type },
                ),
            ).toBe("not_covered");
    });

    it("retains selected identities and uncommitted text across macro and single-target changes", () => {
        const source = {
            ...emptyAlertForm("filing"),
            condition: { ciks: "320193", symbols: "AAPL, MSFT" },
            subjectDraft: "IBM",
        };

        const macro = switchAlertType(source, "macro");

        expect(macro.subjects).toHaveLength(3);

        expect(macro.subjectDraft).toBe("IBM");

        expect(subjectErrorsOf(macro)).toEqual({});

        expect(toCreateBody(macro).body).toEqual({
            condition: { macro_events: ["macro.released", "macro.revised"] },
            type: "macro",
        });

        const price = switchAlertType(macro, "price");

        expect(price.subjects).toEqual(macro.subjects);

        expect(subjectErrorsOf(price)["condition.subjects"]).toMatch(/at most 1.*Press Enter/u);
    });

    it("serializes a verified original CIK as CIK instead of changing it to its listing ticker", () => {
        const source = {
            ...emptyAlertForm("filing"),
            condition: { form_types: "8-K" },
            subjects: [
                {
                    input: { kind: "cik" as const, value: "0000320193" },
                    status: "found" as const,
                    subject: stock,
                },
            ],
        };

        expect(conditionWithSubjects(source)).toEqual({
            ciks: "0000320193",
            form_types: "8-K",
        });

        expect(toCreateBody(source).body).toMatchObject({
            condition: { ciks: ["0000320193"] },
        });
    });

    it("blocks unresolved, unknown, failed and excess choices at the serializer boundary", () => {
        for (const status of [
            "pending",
            "unknown",
            "ambiguous",
            "error",
        ] as const) {
            const source = {
                ...emptyAlertForm("filing"),
                subjects: [
                    {
                        input: { kind: "symbol" as const, value: "AAPL" },
                        status,
                    },
                ],
            };

            expect(toCreateBody(source).body).toBeNull();
        }

        expect(
            subjectErrorsOf({
                ...emptyAlertForm("price"),
                subjects: [
                    entry("AAPL"),
                    entry("MSFT", {
                        ...stock,
                        key: "instrument:MSFT",
                        symbol: "MSFT",
                    }),
                ],
            })["condition.subjects"],
        ).toContain("at most 1");
    });

    it("collapses newly resolved aliases but preserves seeded symbol and CIK wire representations", () => {
        const symbol = entry("AAPL");

        const cik = {
            input: { kind: "cik" as const, value: "0000320193" },
            status: "found" as const,
            subject: stock,
        };

        expect(deduplicateResolvedSubjectEntries([symbol, cik])).toHaveLength(
            1,
        );

        expect(
            deduplicateResolvedSubjectEntries([
                { ...symbol, preserveWireIdentity: true },
                { ...cik, preserveWireIdentity: true },
            ]),
        ).toHaveLength(2);

        expect(
            subjectErrorsOf({
                ...emptyAlertForm("filing"),
                subjects: [
                    {
                        input: { kind: "cik", value: "1" },
                        status: "unverified",
                    },
                ],
            })["condition.subjects"],
        ).toContain("could not be verified as an organization");
    });

    it("deduplicates same-instrument aliases but keeps different trust series and filer identities", () => {
        const initial = [
            {
                input: { kind: "cik" as const, value: "320193" },
                status: "found" as const,
                subject: stock,
            },
        ];

        expect(appendSubjectEntries(initial, [entry("AAPL")])).toHaveLength(1);

        expect(
            appendSubjectEntries(initial, [
                entry("AAPL", {
                    ...stock,
                    key: "instrument:OTHER",
                    symbol: "OTHER",
                }),
            ]),
        ).toHaveLength(2);

        expect(
            subjectEntriesOf({ ciks: "320193", symbols: "AAPL, MSFT" }),
        ).toHaveLength(3);
    });
});
