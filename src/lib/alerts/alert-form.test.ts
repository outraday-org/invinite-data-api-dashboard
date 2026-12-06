import { describe, expect, it } from "vitest";

import type { Alert } from "@/lib/api/types";

import { ApiRequestError } from "@/lib/api/errors";
import { ALERT_TYPE_FIELDS } from "@/lib/api/operations.gen";

import { isCreateAlertRequest } from "./alert-contract";
import {
    activeAlertSubjects,
    emptyAlertForm,
    fieldErrorsOf,
    fieldKeyOf,
    fromAlert,
    prefilledForm,
    readField,
    switchAlertType,
    switchFilingScope,
    toCreateBody,
    toUpdateBody,
} from "./alert-form";
import {
    ALERT_DIVIDEND,
    ALERT_EARNINGS_CALL,
    ALERT_FILING,
    ALERT_FUNDAMENTAL,
    ALERT_INDICATOR,
    ALERT_NEWS_KEYWORD,
    ALERT_PRICE,
    fixtureAlert,
    TEMPLATES_FIXTURE,
} from "./alerts-fixtures";
import { CONDITION_FIELDS } from "./condition-fields";

describe("SEC filing draft scope", () => {
    it("reads actual source subjects from a deep link and from stored edits or duplicates", () => {
        expect(activeAlertSubjects(emptyAlertForm("filing")).filingScope).toBe("all");
        expect(activeAlertSubjects(prefilledForm("filing", "AAPL"))).toMatchObject({
            entries: [{ input: { kind: "symbol", value: "AAPL" }, status: "pending" }],
            filingScope: "chosen",
        });

        const source = fixtureAlert("filing", { condition: { ciks: ["0000320193"] } });

        for (const duplicate of [false, true]) {
            const state = fromAlert(source, { duplicate });

            expect(activeAlertSubjects(state)).toMatchObject({
                entries: [{ input: { kind: "cik", value: "0000320193" }, status: "pending" }],
                filingScope: "chosen",
            });
        }
    });

    it("rejects empty named Filing even when a wide filter is set", () => {
        const state = { ...emptyAlertForm("filing"), condition: { form_types: ["8-K"] } };

        expect(toCreateBody(switchFilingScope(state, "chosen"))).toMatchObject({
            body: null,
            errors: { "condition.subjects": "Choose at least one company or filer." },
        });
    });

    it("uses newly selected subjects on entry to Filing unless the user already chose wide", () => {
        const price = switchAlertType(emptyAlertForm("filing"), "price");

        price.subjects = [{ input: { kind: "symbol", value: "AAPL" }, status: "pending" }];

        expect(activeAlertSubjects(switchAlertType(price, "filing")).filingScope).toBe("chosen");
        expect(activeAlertSubjects(switchAlertType({ ...price, filingScope: "all" }, "filing")).filingScope).toBe("all");
    });

    it.each([
        ["form_types", "8-K"],
        ["form_categories", "current_report"],
        ["items", "2.02"],
    ] as const)("accepts a wide Filing with %s and omits retained subject fields", (field, value) => {
        const state = switchFilingScope(fromAlert(ALERT_FILING), "all");

        state.condition = { [field]: [value], ciks: ["0000320193"], symbols: ["AAPL"] };

        expect(toCreateBody(state)).toMatchObject({
            body: { condition: { [field]: [value] }, type: "filing" },
            errors: {},
        });
        expect(toCreateBody(state).body?.condition).toEqual({ [field]: [value] });
    });

    it("rejects unfiltered wide, even with remembered subjects, and never mutates the source", () => {
        const source = fixtureAlert("filing", { condition: { ciks: ["0000320193"], symbols: ["AAPL"] } });

        const state = switchFilingScope(fromAlert(source), "all");

        expect(toUpdateBody(state, source.version)).toMatchObject({
            body: null,
            errors: { "condition.subjects": "To watch all companies, choose a form type, category or 8-K item." },
        });
        expect(source.condition).toEqual({ ciks: ["0000320193"], symbols: ["AAPL"] });
    });

    it("keeps a failed verification and unfinished input inactive until the named scope returns", () => {
        const state = {
            ...emptyAlertForm("filing"),
            condition: { form_types: ["8-K"] },
            subjectDraft: "unfinished",
            subjects: [{ error: "No connection", input: { kind: "symbol" as const, value: "AAPL" }, status: "error" as const }],
        };

        const wide = switchFilingScope(state, "all");

        const macro = switchAlertType(wide, "macro");

        expect(toCreateBody(macro).errors).toEqual({});
        expect(toCreateBody(wide).errors).toEqual({});
        expect(activeAlertSubjects(macro)).toMatchObject({ enabled: false, entries: [] });
        expect(activeAlertSubjects(switchAlertType(macro, "filing")).filingScope).toBe("all");
        expect(toCreateBody(switchFilingScope(wide, "chosen")).errors["condition.subjects"]).toMatch(/No connection.*Press Enter/u);
    });
});

/** Instants compare as instants (the form keeps minutes in the viewer's zone; `.000Z` vs `Z` is the same time). */
const sameInstants = (value: unknown): unknown => {
    if (typeof value === "string" && /^\d{4}-\d{2}-\d{2}T/.test(value))
        return new Date(value).toISOString();

    if (Array.isArray(value)) return value.map(sameInstants);

    if (value && typeof value === "object")
        return Object.fromEntries(
            Object.entries(value).map(([key, item]) => [key, sameInstants(item)]),
        );

    return value;
};

describe("a stored alert reads back equal through the form (one type per group)", () => {
    it.each([
        ["Filings", ALERT_FILING],
        ["News", ALERT_NEWS_KEYWORD],
        ["Earnings", ALERT_EARNINGS_CALL],
        ["Corporate actions", ALERT_DIVIDEND],
        ["Fundamentals", ALERT_FUNDAMENTAL],
        ["Price", ALERT_PRICE],
        ["Indicators & scripts", ALERT_INDICATOR],
    ] as Array<[string, Alert]>)(
        "%s: fromAlert → toCreateBody gives the stored condition, trigger and delivery",
        (_group, alert) => {
            const { body, errors } = toCreateBody(
                fromAlert(alert),
                TEMPLATES_FIXTURE.data,
            );

            expect(errors).toEqual({});

            expect(body!.type).toBe(alert.type);

            expect(body!.condition).toEqual(alert.condition);

            expect(sameInstants(body!.trigger ?? {})).toEqual(
                sameInstants(alert.trigger),
            );

            expect(body!.webhook_ids ?? []).toEqual(alert.webhook_ids);

            expect(body!.metadata ?? {}).toEqual(alert.metadata);

            expect(body!.client_reference_id ?? null).toBe(alert.client_reference_id);

            expect(body!.external_user_id ?? null).toBe(alert.external_user_id);
        },
    );
});

describe("toCreateBody", () => {
    it("sends only the chosen type's fields and leaves unset ones out", () => {
        const state = emptyAlertForm("price");

        state.condition = {
            asset_class: "us_stock",
            level: "200.5",
            operator: "crosses_above",
            stage: "detected",
            symbol: "AAPL",
        };

        state.trigger = { cooldown_bars: "3", max_fires: "5", mode: "" };

        expect(toCreateBody(state).body).toEqual({
            condition: {
                asset_class: "us_stock",
                level: 200.5,
                operator: "crosses_above",
                symbol: "AAPL",
            },
            trigger: { max_fires: 5 },
            type: "price",
        });
    });

    it("lists split by type: keywords on commas / lines (they hold spaces), tickers on spaces too", () => {
        const state = emptyAlertForm("news_keyword");

        state.condition = {
            keywords: "supply chain, recall\nguidance cut",
            symbols: "AAPL MSFT,NVDA",
        };

        expect(toCreateBody(state).body!.condition).toEqual({
            keywords: ["supply chain", "recall", "guidance cut"],
            symbols: ["AAPL", "MSFT", "NVDA"],
        });
    });

    it("a field that cannot be read is an error under its key, never sent", () => {
        const state = emptyAlertForm("price_move");

        state.condition = { pct: "0.05", window_minutes: "1.5" };

        state.trigger = { expires_at: "tomorrow" };

        state.metadata = [{ key: "", value: "x" }];

        expect(toCreateBody(state).errors).toMatchObject({
            "condition.pct": "At least 0.1.",
            "condition.window_minutes": "Not a whole number.",
            "metadata": "Every value needs a key.",
            "trigger.expires_at": "Not a date and time.",
        });

        const json = emptyAlertForm("fundamental_metric");

        json.condition = { rules: "[{" };

        expect(toCreateBody(json).errors).toMatchObject({
            "condition.rules": "Not valid JSON.",
        });
    });

    it("the indicator sends either its template or its structured condition", () => {
        const state = emptyAlertForm("indicator");

        state.condition = {
            condition:
        "{\"comparator\": \"crossing_up\", \"lhs\": {\"kind\": \"price\"}, \"rhs\": {\"kind\": \"value\", \"value\": 1}}",
            interval: "1h",
            symbol: "SPY",
        };

        state.template = { inputs: { length: "21" }, key: "rsi-cross" };

        expect(toCreateBody(state, TEMPLATES_FIXTURE.data).body!.condition).toEqual(
            {
                interval: "1h",
                symbol: "SPY",
                template: { inputs: { length: 21 }, key: "rsi-cross" },
            },
        );

        state.indicatorMode = "structured";

        expect(toCreateBody(state, TEMPLATES_FIXTURE.data).body!.condition).toEqual(
            {
                condition: {
                    comparator: "crossing_up",
                    lhs: { kind: "price" },
                    rhs: { kind: "value", value: 1 },
                },
                interval: "1h",
                symbol: "SPY",
            },
        );

        state.indicatorMode = "template";

        state.template = {
            inputs: { direction: "sideways", length: "1" },
            key: "rsi-cross",
        };

        expect(toCreateBody(state, TEMPLATES_FIXTURE.data).errors).toEqual({
            "condition.template.inputs.direction": "One of up, down.",
            "condition.template.inputs.length": "At least 2.",
        });
    });

    it("an active window and the time / weekday editors", () => {
        const state = emptyAlertForm("price_reminder");

        state.condition = {
            days: ["1", "5"],
            frequency: "weekly",
            symbol: "AAPL",
            time_of_day_minutes: "09:30",
            weekday: "3",
        };

        state.window = {
            ...state.window,
            days: ["mo", "fr"],
            from: "09:30",
            timezone: "America/New_York",
            to: "16:00",
            type: "weekly",
        };

        const { body } = toCreateBody(state);

        expect(body!.condition).toEqual({
            days: [1, 5],
            frequency: "weekly",
            symbol: "AAPL",
            time_of_day_minutes: 570,
            weekday: 3,
        });

        expect(body!.trigger).toEqual({
            active_window: {
                days: ["mo", "fr"],
                from: "09:30",
                timezone: "America/New_York",
                to: "16:00",
                type: "weekly",
            },
        });
    });
});

describe("toUpdateBody", () => {
    it("sends the loaded version, the whole condition / trigger / delivery, and null for an emptied reference", () => {
        const state = fromAlert(ALERT_FILING);

        state.clientReferenceId = "";

        const { body } = toUpdateBody(state, 7);

        expect(body).toMatchObject({
            client_reference_id: null,
            external_user_id: "user_8812",
            trigger: { mode: "every_time" },
            version: 7,
            webhook_ids: ALERT_FILING.webhook_ids,
        });

        expect(body).toHaveProperty("type", ALERT_FILING.type);
    });
});

describe("fromAlert / prefilledForm", () => {
    it("metadata that was not a string is sent back as its value, not as text", () => {
        const alert = {
            ...ALERT_FILING,
            metadata: { empty: null, enabled: false, list: "tech", tier: 3, zero: 0 },
        };

        const state = fromAlert(alert);

        expect(toCreateBody(state).body!.metadata).toEqual({
            empty: null,
            enabled: false,
            list: "tech",
            tier: 3,
            zero: 0,
        });

        state.metadata = state.metadata.map(row =>
            row.key === "tier" ? { ...row, value: "{" } : row,
        );

        expect(toCreateBody(state).errors.metadata).toContain("tier");
    });

    it("an instant with seconds keeps them through the form", () => {
        const alert = {
            ...ALERT_PRICE,
            trigger: {
                ...ALERT_PRICE.trigger,
                activate_at: "2026-12-01T14:30:45.123Z",
            },
        };

        expect(
            new Date(
                String(toCreateBody(fromAlert(alert)).body!.trigger?.activate_at),
            ).toISOString(),
        ).toBe("2026-12-01T14:30:45.123Z");
    });

    it("a duplicate drops the client reference id (unique per account)", () => {
        expect(fromAlert(ALERT_FILING).clientReferenceId).toBe("watchlist-aapl-8k");

        expect(fromAlert(ALERT_FILING, { duplicate: true }).clientReferenceId).toBe(
            "",
        );
    });

    it("?type=&symbol= puts the symbol into the type's company field", () => {
        expect(prefilledForm("price", "AAPL").condition).toEqual({
            symbol: "AAPL",
        });

        expect(prefilledForm("filing", "AAPL").condition).toEqual({
            symbols: "AAPL",
        });

        expect(prefilledForm(undefined, undefined)).toEqual(emptyAlertForm());
    });
});

describe("API problems on the form's fields", () => {
    it("fieldKeyOf maps a problem param to a form key", () => {
        expect(fieldKeyOf("condition.rules.0.value")).toBe("condition.rules");

        expect(fieldKeyOf("condition.symbols[3]")).toBe("condition.symbols");

        expect(fieldKeyOf("condition.template.inputs.length")).toBe(
            "condition.template.inputs.length",
        );

        expect(fieldKeyOf("trigger.active_window.from")).toBe(
            "trigger.active_window",
        );

        expect(fieldKeyOf("webhook_ids[0]")).toBe("webhook_ids");

        expect(fieldKeyOf("limit")).toBeNull();

        expect(fieldKeyOf(null)).toBeNull();
    });

    it("fieldErrorsOf: every errors[] entry under its field, the rest under form", () => {
        const error = new ApiRequestError(400, {
            error: "invalid_parameter",
            errors: [
                {
                    code: "invalid_parameter",
                    detail: "level: must be > 0",
                    param: "condition.level",
                },
                {
                    code: "invalid_parameter",
                    detail: "unknown webhook",
                    param: "webhook_ids[1]",
                },
                { code: "invalid_parameter", detail: "something else", param: null },
            ],
            message: "3 problems",
        });

        expect(fieldErrorsOf(error)).toEqual({
            "condition.level": "level: must be > 0",
            "form": "something else",
            "webhook_ids": "unknown webhook",
        });

        // The type and the version have no field to show it under: the form says it.
        expect(
            fieldErrorsOf(
                new ApiRequestError(400, {
                    error: "invalid_parameter",
                    message: "type: refused",
                    param: "type",
                }),
            ),
        ).toEqual({ form: "type: refused" });

        expect(fieldKeyOf("version")).toBeNull();

        expect(fieldKeyOf("metadata")).toBe("metadata");
    });

    it("readField keeps the schema's bounds", () => {
        expect(
            readField(
                CONDITION_FIELDS.earnings_call_keyword.find(
                    field => field.name === "min_mentions",
                )!,
                "1001",
            ),
        ).toEqual({ error: "At most 1000." });

        expect(
            readField(
                CONDITION_FIELDS.event_countdown.find(
                    field => field.name === "offsets_days",
                )!,
                "1, 7, 30",
            ),
        ).toEqual({ value: [1, 7, 30] });

        expect(
            readField(
                CONDITION_FIELDS.filing.find(field => field.name === "symbols")!,
                "",
            ),
        ).toEqual({ value: undefined });
    });
});

describe("SDK 13 per-type form contract", () => {
    it.each(
        Object.keys(ALERT_TYPE_FIELDS) as Array<keyof typeof ALERT_TYPE_FIELDS>,
    )("%s: the published create example round-trips through the form", (type) => {
        const example: unknown = structuredClone(ALERT_TYPE_FIELDS[type].example);

        expect(isCreateAlertRequest(example)).toBe(true);

        if (!isCreateAlertRequest(example))
            throw new Error("Invalid published example");

        const state = fromAlert(fixtureAlert(type));

        state.trigger = {};

        expect(toCreateBody(state)).toEqual({ body: example, errors: {} });
    });

    it("required fields block requests and report the missing field", () => {
        expect(toCreateBody(emptyAlertForm("price"))).toEqual({
            body: null,
            errors: {
                "condition.level": "Required for Price level.",
                "condition.operator": "Required for Price level.",
                "condition.symbol": "Required for Price level.",
            },
        });
    });

    it("a shared enum value is cleared when another type rejects it, while compatible text and delivery remain", () => {
        const state = emptyAlertForm("news_keyword");

        state.condition = {
            keywords: "supply chain",
            scope: "headline",
            symbols: "AAPL",
        };

        state.trigger = { cooldown_seconds: "60", mode: "every_time" };

        state.webhookIds = "whk_keep";

        state.externalUserId = "user_keep";

        state.metadata = [{ key: "list", value: "tech" }];

        state.template = { inputs: { length: "14" }, key: "stale" };

        const next = switchAlertType(state, "filing_keyword");

        expect(next.condition).toEqual({
            keywords: "supply chain",
            symbols: "AAPL",
        });

        expect(next.trigger).toEqual(state.trigger);

        expect(next.webhookIds).toBe(state.webhookIds);

        expect(next.externalUserId).toBe(state.externalUserId);

        expect(next.metadata).toEqual(state.metadata);

        expect(next.template).toEqual({ inputs: {}, key: "" });
    });

    it("type switches apply the new field's pattern and length constraints", () => {
        const state = emptyAlertForm("script");

        state.condition.symbol = "0xcrypto";

        expect(
            switchAlertType(state, "fundamental_metric").condition.symbol,
        ).toBeUndefined();

        state.condition.symbol = "a-very-long-crypto-coin-slug";

        expect(
            switchAlertType(state, "fundamental_metric").condition.symbol,
        ).toBeUndefined();

        state.condition.symbol = "AAPL";

        expect(switchAlertType(state, "fundamental_metric").condition.symbol).toBe(
            "AAPL",
        );
    });

    it("type switches reject incompatible intervals and trigger fields, and restore macro defaults", () => {
        const state = emptyAlertForm("script");

        state.condition = { interval: "4h", symbol: "AAPL" };

        state.trigger = { cooldown_bars: "3", cooldown_seconds: "30" };

        expect(switchAlertType(state, "volume_spike")).toMatchObject({
            condition: { symbol: "AAPL" },
            trigger: { cooldown_seconds: "30" },
        });

        expect(switchAlertType(state, "macro").condition).toEqual({
            macro_events: ["macro.released", "macro.revised"],
        });
    });
});

describe("filed-row and IPO alert controls", () => {
    it("retains combined insider filters, nullable defaults and exact decimal threshold inputs", () => {
        const state = emptyAlertForm("insider_trade");

        state.condition = {
            include_derivatives: "false",
            min_value_usd: "1234.5",
            owners: "0001214156",
            roles: "officer",
            sides: "buy",
            symbols: "AAPL",
        };

        const { body, errors } = toCreateBody(state);

        expect(errors).toEqual({});

        expect(body).toMatchObject({
            condition: {
                include_derivatives: false,
                min_value_usd: 1234.5,
                owners: ["0001214156"],
                roles: ["officer"],
                sides: ["buy"],
                symbols: ["AAPL"],
            },
            type: "insider_trade",
        });
    });

    it("keeps market-wide IPO optional subjects and SPAC unknown selection unset", () => {
        const state = emptyAlertForm("ipo_stage");

        state.condition = { is_spac: "", stages: "registered,priced" };

        expect(toCreateBody(state)).toMatchObject({
            body: {
                condition: { stages: ["registered", "priced"] },
                type: "ipo_stage",
            },
            errors: {},
        });

        expect(toCreateBody(state).body?.condition).not.toHaveProperty("is_spac");
    });

    it("refuses an empty holder subject rule and preserves ownership crossing fields", () => {
        expect(toCreateBody(emptyAlertForm("holder_change")).body).toBeNull();

        const missingThreshold = emptyAlertForm("beneficial_ownership");

        missingThreshold.condition = { crossing: "up" };

        expect(toCreateBody(missingThreshold).body).toBeNull();

        const state = emptyAlertForm("beneficial_ownership");

        state.condition = {
            ciks: "320193",
            crossing: "down",
            include_amendments: "true",
            min_percent_of_class: "5.5",
            schedule: "13D",
        };

        expect(toCreateBody(state)).toMatchObject({
            body: {
                condition: {
                    ciks: ["320193"],
                    crossing: "down",
                    include_amendments: true,
                    min_percent_of_class: 5.5,
                    schedule: "13D",
                },
                type: "beneficial_ownership",
            },
            errors: {},
        });
    });
});

it.each([
    "insider_trade",
    "holder_change",
    "ipo_stage",
    "beneficial_ownership",
    "insider_sale_notice",
] as const)("%s edit retains type, version, condition and delivery", (type) => {
    const alert = fixtureAlert(type);

    const result = toUpdateBody(fromAlert(alert), 7);

    expect(result.errors).toEqual({});

    expect(result.body).toMatchObject({
        condition: alert.condition,
        type,
        version: 7,
        webhook_ids: alert.webhook_ids,
    });
});

it("rejects non-scalar metadata types and enforces UTF-8 bytes and key bounds", () => {
    const state = emptyAlertForm("filing");

    state.metadata = [{ key: "field", value: "{}" }];

    Object.assign(state.metadata[0], { type: "object" });

    expect(toCreateBody(state).body).toBeNull();

    expect(toCreateBody(state).errors.metadata).toContain("only string");

    state.metadata = [{ key: "too-large", value: "🚀".repeat(2200) }];

    expect(toCreateBody(state).errors.metadata).toContain("8 KiB");

    state.metadata = [{ key: "a".repeat(41), value: "x" }];

    expect(toCreateBody(state).errors.metadata).toContain("40 characters");
});

it("round-trips customer metadata keys and reference spacing without normalization", () => {
    const source = {
        ...ALERT_PRICE,
        client_reference_id: " ref ",
        external_user_id: " user ",
        metadata: { " customer_id ": false },
    };

    const saved = toUpdateBody(fromAlert(source), source.version);

    expect(saved.errors).toEqual({});

    expect(saved.body).toMatchObject({
        client_reference_id: " ref ",
        external_user_id: " user ",
        metadata: { " customer_id ": false },
    });
});
