import { describe, expect, it, vi } from "vitest";

import type { Alert, ScriptVersion } from "@/lib/api/types";

import { ApiRequestError } from "@/lib/api/errors";
import { ALERT_TYPE_FIELDS } from "@/lib/api/operations.gen";

import { isCreateAlertRequest } from "./alert-contract";
import indicatorFixtures from "./alert-editor-indicator-presets.fixtures.json";
import {
    activeAlertSubjects,
    changeTriggerField,
    emptyAlertForm,
    fieldErrorsOf,
    fieldKeyOf,
    fromAlert,
    prefilledForm,
    readField,
    removedAlertFilters,
    setIndicatorPreset,
    switchAlertEditorKind,
    switchAlertType,
    switchFilingScope,
    toCreateBody,
    toUpdateBody,
} from "./alert-form";
import { alertFormSummaryCard } from "./alert-form-summary";
import {
    ALERT_DIVIDEND,
    ALERT_EARNINGS_CALL,
    ALERT_FILING,
    ALERT_FUNDAMENTAL,
    ALERT_INDICATOR,
    ALERT_NEWS_KEYWORD,
    ALERT_PRICE,
    fixtureAlert,
    SCRIPT_V2_OK,
    TEMPLATES_FIXTURE,
} from "./alerts-fixtures";
import { CONDITION_FIELDS } from "./condition-fields";
import { changeEventField, eventFieldOffered, eventFieldVisible } from "./event-condition";
import { filingCompatibilityOf, proposeFilingFilters } from "./filing-condition";
import filingFixtures from "./filingFormSelection.fixtures.json";
import { macroScopeOf, proposeMacroScope } from "./macro-condition";
import { changeMarketConditionField, ROLLING_PRICE_MOVE } from "./market-condition";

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

        state.condition = { ciks: ["0000320193"], [field]: [value], symbols: ["AAPL"] };

        expect(toCreateBody(state)).toMatchObject({
            body: { condition: { [field]: [value] }, type: "filing" },
            errors: {},
        });

        expect(toCreateBody(state).body?.condition).toEqual({ [field]: [value] });
    });

    it("rejects unfiltered wide, even with remembered subjects, and never mutates the source", () => {
        const source = fixtureAlert("filing", { condition: { ciks: ["0000320193"], symbols: ["AAPL"] } });

        const state = switchFilingScope(fromAlert(source), "all");

        expect(toUpdateBody(state, { state: fromAlert(source), version: source.version })).toMatchObject({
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

            const expectedTrigger = { ...alert.trigger };

            if (expectedTrigger.mode === "once") delete expectedTrigger.max_fires;

            expect(sameInstants(body!.trigger ?? {})).toEqual(sameInstants(expectedTrigger));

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
    it("sends only changed settings and null for an emptied reference", () => {
        const saved = fromAlert(ALERT_FILING);

        const state = { ...saved, clientReferenceId: "", webhookIds: "" };

        expect(toUpdateBody(state, { state: saved, version: 7 })).toEqual({
            body: { client_reference_id: null, version: 7, webhook_ids: [] },
            errors: {},
        });
    });

    it("does not validate or send a legacy condition and trigger on settings edits", () => {
        const saved = fromAlert(fixtureAlert("filing", {
            condition: { form_categories: ["annual_report"], form_types: ["8-K"] },
            trigger: { cooldown_seconds: -1 },
            version: 7,
        }));

        const baseline = { state: saved, version: 7 };

        const state = { ...saved, metadata: [{ key: "owner", value: "ops" }] };

        expect(toUpdateBody(state, baseline)).toEqual({ body: { metadata: { owner: "ops" }, version: 7 }, errors: {} });

        expect(toUpdateBody({ ...state, condition: { ...state.condition, stage: "detected" } }, baseline).errors).toHaveProperty(["condition.form_types"]);

        expect(toUpdateBody({ ...state, trigger: { cooldown_seconds: "10" } }, baseline)).toEqual({
            body: { metadata: { owner: "ops" }, trigger: { cooldown_seconds: 10 }, type: "filing", version: 7 },
            errors: {},
        });

        expect(toUpdateBody({ ...state, trigger: {} }, baseline).body).toEqual({ metadata: { owner: "ops" }, trigger: {}, type: "filing", version: 7 });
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
            stage: "processed",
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

        const versions = new Map(type === "script" && typeof state.condition.script_version_id === "string"
            ? [[state.condition.script_version_id, { ...SCRIPT_V2_OK, id: state.condition.script_version_id }]]
            : []);

        expect(toCreateBody(state, [], Date.now(), versions)).toEqual({ body: example, errors: {} });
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
] as const)("%s trigger edits do not send its condition or delivery", (type) => {
    const alert = fixtureAlert(type);

    const saved = fromAlert(alert);

    const result = toUpdateBody({ ...saved, trigger: { ...saved.trigger, cooldown_seconds: "60" } }, { state: saved, version: 7 });

    expect(result).toEqual({
        body: { trigger: { ...alert.trigger, cooldown_seconds: 60 }, type, version: 7 },
        errors: {},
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

    const saved = toUpdateBody(fromAlert(source), { state: emptyAlertForm("price"), version: source.version });

    expect(saved.errors).toEqual({});

    expect(saved.body).toMatchObject({
        client_reference_id: " ref ",
        external_user_id: " user ",
        metadata: { " customer_id ": false },
    });
});

describe("Filing condition projection", () => {
    it.each(filingFixtures)("matches the producer fixture: $name", ({ candidates, conflict, eligible, selection }) => {
        const state = emptyAlertForm("filing");

        state.condition = {
            ...state.condition,
            form_categories: selection.form_categories,
            form_types: selection.form_types,
            include_amendments: selection.include_amendments === false ? "false" : undefined,
            items: selection.items,
            symbols: "AAPL",
        };

        const compatibility = filingCompatibilityOf(state.condition);

        expect(candidates.filter(compatibility.matchesForm)).toEqual(eligible);

        expect(compatibility.conflict).toBe(conflict);

        expect(toCreateBody(state).body !== null).toBe(!conflict);
    });

    it("keeps the legal 8-K12B branch and names filters a proposal would drop", () => {
        const saved = { ...emptyAlertForm("filing"), condition: { form_categories: ["current_report", "other"], form_types: "8-K, 8-K12B", include_amendments: "false", items: ["2.02"], stage: "processed" } };

        const proposal = proposeFilingFilters(saved.condition, "form_types", "8-K12B");

        const candidate = toUpdateBody({ ...saved, condition: proposal.condition }, { state: saved, version: 8 });

        expect(proposal.removed).toEqual([{ axis: "form_categories", values: ["current_report"] }]);

        expect(candidate).toEqual({
            body: { condition: { form_categories: ["other"], form_types: ["8-K12B"], include_amendments: false, items: ["2.02"], stage: "processed" }, type: "filing", version: 8 }, errors: {},
        });

        expect(removedAlertFilters(saved, { form_types: ["8-K12B"], stage: "processed" })).toEqual(["Filing categories", "8-K items", "Exclude amendments"]);
    });

    it("defaults only fresh Filing to Processed and preserves a stage-less duplicate on type switches", () => {
        const source = fixtureAlert("filing", { condition: { form_types: ["8-K"] } });

        const saved = fromAlert(source);

        const duplicate = fromAlert(source, { duplicate: true });

        expect(toCreateBody({ ...emptyAlertForm(), condition: { ...emptyAlertForm().condition, form_types: ["8-K"] } }).body?.condition).toEqual({ form_types: ["8-K"], stage: "processed" });

        expect(toCreateBody(duplicate).body?.condition).toEqual({ form_types: ["8-K"] });

        expect(switchAlertType(switchAlertType(duplicate, "macro"), "filing").condition.stage).toBeUndefined();

        expect(switchAlertType(emptyAlertForm("macro"), "filing").condition.stage).toBe("processed");

        expect(toUpdateBody({ ...saved, condition: { ...saved.condition, items: ["2.02"] } }, { state: saved, version: 1 }).body).toEqual({ condition: { form_types: ["8-K"], items: ["2.02"] }, type: "filing", version: 1 });
    });

    it("keeps resolved named entries across scope changes", () => {
        const subject = { input: { kind: "symbol", value: "AAPL" }, status: "found" } as const;

        const state = { ...emptyAlertForm(), subjects: [subject] };

        expect(switchFilingScope(switchFilingScope(state, "all"), "chosen").subjects).toBe(state.subjects);
    });
});

describe("Macro scope proposal", () => {
    const threshold = { field: "value", operator: "gt", series_id: "treasury_par_y10", value: 4 } as const;

    const saved = fromAlert(fixtureAlert("macro", { condition: { macro_events: ["macro.released"], macro_series_ids: ["treasury_par_y10", "cpi_all_sa"], macro_threshold: threshold } }));

    it("keeps a valid threshold in a partial intersection and names the dropped values", () => {
        const proposal = proposeMacroScope(saved.condition, ["yield_curve"], ["treasury_par_y10", "cpi_all_sa"], "filtered");

        expect(proposal.conditionNotice).toEqual(["Removed series outside the new scope: cpi_all_sa."]);

        expect(toCreateBody({ ...saved, ...proposal }).body?.condition).toEqual({ macro_events: ["macro.released"], macro_families: ["yield_curve"], macro_series_ids: ["treasury_par_y10"], macro_threshold: threshold });
    });

    it("retains an empty intersection as a repair state until explicitly allowing any in the selected families", () => {
        const proposal = proposeMacroScope(saved.condition, ["inflation"], ["treasury_par_y10"], "filtered");

        const conflict = { ...saved, ...proposal };

        expect(macroScopeOf(conflict)).toMatchObject({ candidates: [], conflict: true, selected: ["treasury_par_y10"] });

        expect(proposal.conditionNotice.join(" ")).toContain("Cleared the numeric threshold");

        expect(toCreateBody(conflict)).toEqual({ body: null, errors: { "condition.macro_series_ids": "Choose compatible series or explicitly allow any series." } });

        const broadened = { ...saved, ...proposeMacroScope(proposal.condition, ["inflation"], [], "any") };

        expect(toCreateBody(broadened).body?.condition).toEqual({ macro_events: ["macro.released"], macro_families: ["inflation"] });

        expect(removedAlertFilters(saved, toCreateBody(broadened).body?.condition)).toEqual(["Series and tenors", "Numeric threshold"]);
    });
});

describe("event condition proposals", () => {
    it("uses every selected lifecycle event to decide scope, without dropping the saved issuer ledger", () => {
        const state = emptyAlertForm("earnings_call");

        state.condition = { events: ["started"] };

        expect(toCreateBody(state).body?.condition).toEqual({ events: ["started"] });

        for (const event of ["guidance_flash", "keyword_hit"]) {
            const condition = changeEventField(state, "events", ["started", event]);

            expect(toCreateBody({ ...state, condition }).errors["condition.subjects"]).toMatch(/choose at least one company/iu);
        }

        const named = { ...state, condition: { events: ["started", "keyword_hit"], symbols: "AAPL, MSFT" } };

        expect(toCreateBody(named).errors["condition.keywords"]).toMatch(/enter at least one keyword/iu);

        const filled = { ...named, condition: changeEventField(named, "keywords", "profit margin") };

        expect(toCreateBody(filled).body?.condition).toEqual({ events: ["started", "keyword_hit"], keywords: ["profit margin"], symbols: ["AAPL", "MSFT"] });

        const edited = { ...filled, condition: changeEventField(filled, "events", ["started"]) };

        expect(toCreateBody(edited).body?.condition).toEqual({ events: ["started"], symbols: ["AAPL", "MSFT"] });
    });

    it("switches countdown units and keeps a changed primary in the ladder", () => {
        const state = { ...emptyAlertForm("event_countdown"), condition: { days_before: "0", event: "earnings_call", offsets_days: "0, 7", symbol: "AAPL" } };

        const days = { ...state, condition: changeEventField(state, "days_before", "2") };

        expect(toCreateBody(days).body?.condition).toEqual({ days_before: 2, event: "earnings_call", offsets_days: [2, 7], symbol: "AAPL" });

        const minutes = { ...days, condition: changeEventField(days, "minutes_before", "1440") };

        expect(toCreateBody(minutes).body?.condition).toEqual({ days_before: 2, event: "earnings_call", minutes_before: 1440, symbol: "AAPL" });

        expect(toCreateBody({ ...minutes, condition: { ...minutes.condition, minutes_before: "1441" } }).errors["condition.minutes_before"]).toBeDefined();

        const dividend = { ...minutes, condition: changeEventField(minutes, "event", "ex_dividend") };

        expect(eventFieldVisible(dividend.type, dividend.condition, "minutes_before")).toBe(false);

        expect(toCreateBody(dividend).body?.condition).toEqual({ days_before: 2, event: "ex_dividend", symbol: "AAPL" });

        expect(toCreateBody({ ...state, condition: { ...state.condition, offsets_days: "1, 7" } }).errors["condition.offsets_days"]).toBeDefined();
    });

    it("offers the moment of a 10-Q / 10-K only with the switch, and never drops or invents a stored one", () => {
        const plain = { report_kinds: ["preliminary", "final"], symbol: "AAPL" };

        const stored = { ...plain, financials_stage: "complete" };

        expect(eventFieldOffered(plain, "financials_stage", false)).toBe(false);

        expect(eventFieldOffered(plain, "financials_stage", true)).toBe(true);

        expect(eventFieldOffered(stored, "financials_stage", false)).toBe(true);

        expect(eventFieldOffered(plain, "report_kinds", false)).toBe(true);

        const state = emptyAlertForm("earnings_results");

        expect(toCreateBody({ ...state, condition: plain }).body?.condition).toEqual(plain);

        expect(toCreateBody({ ...state, condition: stored }).body?.condition).toEqual(stored);

        // A results 8-K has one moment: the API refuses the field beside it alone, so it is not sent.
        const release = { ...stored, report_kinds: ["preliminary"] };

        expect(eventFieldVisible("earnings_results", release, "financials_stage")).toBe(false);

        expect(toCreateBody({ ...state, condition: release }).body?.condition).toEqual({ report_kinds: ["preliminary"], symbol: "AAPL" });
    });

    it("rejects repeated YoY metrics and permits the same fundamental metric in different periods", () => {
        const yoy = { comparator: "above", metric: "eps", pct: -1000 };

        const earnings = { ...emptyAlertForm("earnings_results"), condition: { report_kinds: ["final"], symbol: "AAPL", yoy_rules: JSON.stringify([yoy, { ...yoy, metric: "revenue" }]) } };

        expect(toCreateBody(earnings).body?.condition).toEqual({ report_kinds: ["final"], symbol: "AAPL", yoy_rules: [yoy, { ...yoy, metric: "revenue" }] });

        expect(toCreateBody({ ...earnings, condition: { ...earnings.condition, yoy_rules: JSON.stringify([yoy, yoy]) } }).errors["condition.yoy_rules"]).toContain("Rule 2");

        const threshold = { metric_id: "is_net_income", operator: "gt", period_type: "quarterly", value: "0.01" };

        const metric = { ...emptyAlertForm("fundamental_metric"), condition: { rules: JSON.stringify([threshold, { ...threshold, period_type: "annual" }]), symbol: "AAPL" } };

        expect(toCreateBody(metric).body?.condition).toEqual({ rules: [threshold, { ...threshold, period_type: "annual" }], symbol: "AAPL" });

        for (const row of [threshold, { ...threshold, metric_id: "cagr_revenue" }, { ...threshold, value: undefined }]) {
            expect(toCreateBody({ ...metric, condition: { ...metric.condition, rules: JSON.stringify([threshold, row]) } }).errors["condition.rules"]).toContain("Rule 2");
        }
    });

    it("distinguishes an unrestricted source selection from a dead selection", () => {
        const state = { ...emptyAlertForm("news"), condition: { earnings_only: "true", kinds: ["results_date"], sources: ["edgar", "ir"] } };

        expect(toCreateBody(state).body?.condition).toEqual({ earnings_only: true, kinds: ["results_date"], sources: ["edgar", "ir"] });

        expect(toCreateBody({ ...state, condition: { ...state.condition, sources: [] } }).body?.condition).not.toHaveProperty("sources");

        expect(toCreateBody({ ...state, condition: { ...state.condition, sources: ["massive"] } })).toEqual({ body: null, errors: { "condition.sources": "Remove unavailable sources: massive." } });
    });

    it("clears keyword-only News selectors and preserves false versus unset", () => {
        const state = { ...emptyAlertForm("news_keyword"), condition: { earnings_only: "true", keywords: "supply chain", match: "all", scope: "headline_and_description", sources: ["ir"] } };

        expect(toCreateBody(state).body?.condition).toEqual({ earnings_only: true, keywords: ["supply chain"], match: "all", scope: "headline_and_description", sources: ["ir"] });

        const cleared = { ...state, condition: changeEventField(state, "keywords", "") };

        expect(toCreateBody(cleared).body?.condition).toEqual({ earnings_only: true, sources: ["ir"] });

        expect(toCreateBody({ ...cleared, condition: { ...cleared.condition, earnings_only: "false" } }).errors["condition.keywords"]).toBeDefined();
    });

    it.each(["full", "risk_factors", "mdna", "legal_proceedings"])("keeps Filing keywords scope %s and raw form aliases", (scope) => {
        const state = { ...emptyAlertForm("filing_keyword"), condition: { form_types: "SC 13D\nSCHEDULE 13G\nDEF 14A\nCUSTOM", keywords: "board approval", scope, symbols: "AAPL" } };

        expect(toCreateBody(state).body?.condition).toEqual({ form_types: ["SC 13D", "SCHEDULE 13G", "DEF 14A", "CUSTOM"], keywords: ["board approval"], scope, symbols: ["AAPL"] });

        expect(toCreateBody({ ...state, condition: { ...state.condition, form_types: "" } }).body?.condition).not.toHaveProperty("form_types");
    });

    it("sends Dividend event and percent-based change and yield independently", () => {
        const amount = { direction: "cut", min_pct: 5 };

        const yieldRule = { comparator: "above", pct: 4 };

        const state = { ...emptyAlertForm("dividend"), condition: { amount_change: JSON.stringify(amount), kinds: ["declared", "ex_date", "payment"], yield_rule: JSON.stringify(yieldRule) } };

        expect(toCreateBody(state).body?.condition).toEqual({ amount_change: amount, kinds: ["declared", "ex_date", "payment"], yield_rule: yieldRule });

        expect(toCreateBody({ ...state, condition: { ...state.condition, amount_change: "" } }).body?.condition).toEqual({ kinds: ["declared", "ex_date", "payment"], yield_rule: yieldRule });
    });

    it("keeps transcript scope, role, count and prior-call delta separate", () => {
        const change = { direction: "down", min_delta: 2 };

        const state = { ...emptyAlertForm("earnings_call_keyword"), condition: { keywords: "cash flow", mention_delta_rule: JSON.stringify(change), min_mentions: "3", scope: "qna", speaker_roles: ["analyst"] } };

        expect(toCreateBody(state).body?.condition).toEqual({ keywords: ["cash flow"], mention_delta_rule: change, min_mentions: 3, scope: "qna", speaker_roles: ["analyst"] });

        expect(toCreateBody({ ...state, condition: { ...state.condition, min_mentions: "0", speaker_roles: [] } }).errors["condition.min_mentions"]).toBeDefined();
    });

    it("keeps combined halt statuses and reasons; removing the sole reason omits the axis", () => {
        const state = { ...emptyAlertForm("halt"), condition: { reason_codes: ["T1"], statuses: ["halted", "resumed"], symbols: "AAPL" } };

        expect(toCreateBody(state).body?.condition).toEqual({ reason_codes: ["T1"], statuses: ["halted", "resumed"], symbols: ["AAPL"] });

        expect(toCreateBody({ ...state, condition: { ...state.condition, reason_codes: [] } }).body?.condition).toEqual({ statuses: ["halted", "resumed"], symbols: ["AAPL"] });
    });

    it("keeps Form 4 sides, codes and owners independent and omits only a cleared owner list", () => {
        const state = { ...emptyAlertForm("insider_trade"), condition: { codes: ["P", "F"], include_derivatives: "false", owners: "1214156", sides: ["buy", "sell"], symbols: "AAPL" } };

        expect(toCreateBody(state).body?.condition).toEqual({ codes: ["P", "F"], include_derivatives: false, owners: ["1214156"], sides: ["buy", "sell"], symbols: ["AAPL"] });

        expect(toCreateBody({ ...state, condition: { ...state.condition, owners: "" } }).body?.condition).not.toHaveProperty("owners");
    });

    it("allows 13F value for new and sold-out positions but flags a new-only percentage threshold", () => {
        const state = { ...emptyAlertForm("holder_change"), condition: { kinds: ["sold_out"], managers: "1214156", min_change_pct: "100", min_value_usd: "1000", symbols: "AAPL" } };

        expect(toCreateBody(state).body?.condition).toEqual({ kinds: ["sold_out"], managers: ["1214156"], min_change_pct: 100, min_value_usd: 1000, symbols: ["AAPL"] });

        const fresh = { ...state, condition: { ...state.condition, kinds: ["new"], min_change_pct: "" } };

        expect(toCreateBody(fresh).body?.condition).toEqual({ kinds: ["new"], managers: ["1214156"], min_value_usd: 1000, symbols: ["AAPL"] });

        expect(toCreateBody({ ...fresh, condition: { ...fresh.condition, min_change_pct: "0" } }).errors["condition.min_change_pct"]).toContain("prior holding");
    });

    it("keeps all seven IPO stages and distinct SPAC states", () => {
        const stages = ["draft", "registered", "price_range", "exchange_approved", "effective", "priced", "withdrawn"];

        const state = { ...emptyAlertForm("ipo_stage"), condition: { stages } };

        for (const value of ["", "true", "false"]) {
            const condition = toCreateBody({ ...state, condition: { ...state.condition, is_spac: value } }).body?.condition;

            expect(condition).toEqual(value ? { is_spac: value === "true", stages } : { stages });
        }
    });

    it("clears only Crossing on an ownership threshold clear, and keeps custom Form 144 relationships whole", () => {
        const ownership = { ...emptyAlertForm("beneficial_ownership"), condition: { crossing: "down", include_amendments: "false", min_percent_of_class: "100", schedule: "13G" } };

        expect(toCreateBody(ownership).body?.condition).toEqual({ crossing: "down", include_amendments: false, min_percent_of_class: 100, schedule: "13G" });

        expect(toCreateBody({ ...ownership, condition: changeEventField(ownership, "min_percent_of_class", "") }).body?.condition).toEqual({ include_amendments: false, schedule: "13G" });

        const notice = { ...emptyAlertForm("insider_sale_notice"), condition: { min_market_value_usd: "1000", relationships: "Officer, 10% Stockholder, Custom relationship" } };

        expect(toCreateBody(notice).body?.condition).toEqual({ min_market_value_usd: 1000, relationships: ["Officer", "10% Stockholder", "Custom relationship"] });

        expect(toCreateBody({ ...notice, condition: { ...notice.condition, min_market_value_usd: "-1" } }).errors["condition.min_market_value_usd"]).toBeDefined();
    });
});

describe("native market proposal", () => {
    it.each(["crosses_above", "crosses_below", "crosses", "above", "below"])("keeps the distinct %s price operator", (operator) => {
        const state = { ...emptyAlertForm("price"), condition: { level: "200", operator, symbol: "AAPL" } };

        expect(toCreateBody(state)).toEqual({ body: { condition: { level: 200, operator, symbol: "AAPL" }, type: "price" }, errors: {} });
    });

    it.each(["prior_close", "intraday_open", "session_high", "session_low", "gap_open"])("keeps %s distinct through rolling and back", (baseline) => {
        const state = { ...emptyAlertForm("price_move"), condition: { baseline, direction: "up", pct: "5", symbol: "AAPL" } };

        const rolling = { ...state, ...changeMarketConditionField(state, "baseline", ROLLING_PRICE_MOVE) };

        const withMinutes = (window_minutes: string) => ({ ...rolling, condition: { ...rolling.condition, window_minutes } });

        expect(toCreateBody(state).body?.condition).toEqual({ baseline, direction: "up", pct: 5, symbol: "AAPL" });

        expect(toCreateBody(rolling).errors).toHaveProperty(["condition.window_minutes"]);

        for (const minutes of [1, 1440]) expect(toCreateBody(withMinutes(String(minutes))).body?.condition).toEqual({ baseline: baseline === "gap_open" ? "prior_close" : baseline, direction: "up", pct: 5, symbol: "AAPL", window_minutes: minutes });

        for (const minutes of [0, 1441, 1.5]) expect(toCreateBody(withMinutes(String(minutes)))).toMatchObject({ body: null, errors: { "condition.window_minutes": expect.any(String) } });

        const windowed = withMinutes("30");

        const back = { ...windowed, ...changeMarketConditionField(windowed, "baseline", baseline) };

        expect(toCreateBody(back).body).toEqual(toCreateBody(state).body);

        expect(back.condition.window_minutes).toBeUndefined();
    });

    it("switches absolute/relative and lookback units; bar intervals come from the public policy", () => {
        const relative = { ...emptyAlertForm("volume_spike"), condition: { asset_class: "crypto", interval: "1m", lookback_bars: "5", mode: "relative", multiple: "2", symbol: "bitcoin", threshold: "300" } };

        const switched = { ...relative, ...changeMarketConditionField(relative, "mode", "absolute") };

        const absolute = { ...switched, condition: { ...switched.condition, threshold: "300" } };

        const sameSlot = { ...absolute, ...changeMarketConditionField(absolute, "baseline_mode", "rvol_slot") };

        const restoredBars = { ...sameSlot, ...changeMarketConditionField({ ...sameSlot, condition: { ...sameSlot.condition, lookback_bars: "12" } }, "baseline_mode", "median") };

        expect(toCreateBody(relative).body?.condition).toEqual({ asset_class: "crypto", interval: "1m", lookback_bars: 5, mode: "relative", multiple: 2, symbol: "bitcoin" });

        expect(absolute.condition.multiple).toBeUndefined();

        expect(switched.condition.threshold).toBeUndefined();

        expect(toCreateBody(absolute).body?.condition).toEqual({ asset_class: "crypto", interval: "1m", lookback_bars: 5, mode: "absolute", symbol: "bitcoin", threshold: 300 });

        for (const next of [sameSlot, restoredBars]) expect(next.condition.lookback_bars).toBeUndefined();

        for (const lookback_bars of ["2", "20"]) expect(toCreateBody({ ...sameSlot, condition: { ...sameSlot.condition, lookback_bars } }).body).not.toBeNull();

        for (const lookback_bars of ["1", "21"]) expect(toCreateBody({ ...sameSlot, condition: { ...sameSlot.condition, lookback_bars } }).errors).toHaveProperty(["condition.lookback_bars"]);

        for (const lookback_bars of ["4", "201"]) expect(toCreateBody({ ...relative, condition: { ...relative.condition, lookback_bars } }).errors).toHaveProperty(["condition.lookback_bars"]);

        for (const interval of ["1m", "5m", "15m", "30m", "1h", "1d", "1w", "1mo"]) expect(toCreateBody({ ...sameSlot, condition: { ...sameSlot.condition, interval, lookback_bars: "12" } }).body).not.toBeNull();

        expect(toCreateBody({ ...sameSlot, condition: { ...sameSlot.condition, interval: "2h", lookback_bars: "12" } }).errors).toHaveProperty(["condition.interval"]);

        expect(toCreateBody({ ...absolute, condition: { ...absolute.condition, threshold: "0" } }).errors).toHaveProperty(["condition.threshold"]);

        expect(toCreateBody({ ...relative, condition: { ...relative.condition, multiple: "" } }).errors).toHaveProperty(["condition.multiple"]);
    });

    it("keeps public Session multiplier-only and cannot use it with a resolved crypto asset", () => {
        const state = { ...emptyAlertForm("volume_spike"), condition: { asset_class: "us_stock", interval: "1m", lookback_bars: "20", mode: "session", multiple: "2", symbol: "AAPL", threshold: "45" } };

        const crypto = { ...state, condition: { ...state.condition, asset_class: "crypto", symbol: "bitcoin" }, subjects: [{ input: { kind: "symbol", value: "bitcoin" }, status: "found", subject: { cik: null, coverage: "unknown", exchange: null, isActive: true, key: "crypto:bitcoin", kind: "crypto", logoUrl: null, name: "Bitcoin", ownRegistrant: false, symbol: "bitcoin" } }] } satisfies Parameters<typeof toCreateBody>[0];

        expect(toCreateBody(state).body?.condition).toEqual({ asset_class: "us_stock", mode: "session", multiple: 2, symbol: "AAPL" });

        expect(toCreateBody(crypto)).toMatchObject({ body: null, errors: { "condition.subjects": expect.any(String) } });
    });

    it("uses producer weekday precedence, converts only edited schedules, and omits hourly leftovers", () => {
        const snapshot = fixtureAlert("price_reminder", { condition: { frequency: "weekly", symbol: "AAPL", time_of_day_minutes: 0, timezone: "America/New_York", weekday: 0 }, version: 3 });

        const state = fromAlert(snapshot);

        const edited = { ...state, condition: { ...state.condition, time_of_day_minutes: "08:30" } };

        const precedence = { ...state, condition: { ...state.condition, days: ["1", "3"] } };

        const daily = { ...state, condition: { ...state.condition, frequency: "daily" } };

        const hourly = { ...state, condition: { ...state.condition, days: ["3"], frequency: "hourly" } };

        expect(alertFormSummaryCard(state).frequency).toBe("Sunday at 00:00 (America/New_York, local time)");

        expect(toUpdateBody({ ...state, clientReferenceId: "label" }, { state, version: 3 }).body).toEqual({ client_reference_id: "label", version: 3 });

        expect(toUpdateBody(edited, { state, version: 3 }).body).toEqual({ condition: { days: [0], frequency: "weekly", symbol: "AAPL", time_of_day_minutes: 510, timezone: "America/New_York" }, type: "price_reminder", version: 3 });

        expect(toCreateBody(precedence).body?.condition).toEqual({ days: [1, 3], frequency: "weekly", symbol: "AAPL", time_of_day_minutes: 0, timezone: "America/New_York" });

        expect(toCreateBody(daily).body?.condition).toEqual({ frequency: "daily", symbol: "AAPL", time_of_day_minutes: 0, timezone: "America/New_York" });

        expect(toCreateBody(hourly).body?.condition).toEqual({ frequency: "hourly", symbol: "AAPL" });

        expect(alertFormSummaryCard(hourly).frequency).toBe("Every hour, on the hour (UTC)");

        const weeklyAfterHourly = { ...hourly, ...changeMarketConditionField(hourly, "frequency", "weekly") };

        expect(toCreateBody(weeklyAfterHourly)).toMatchObject({ body: null, errors: { "condition.days": expect.any(String), "condition.time_of_day_minutes": expect.any(String) } });
    });

    it("converts device-local Once to UTC, refuses the missing DST hour, and preserves a saved repeated hour", () => {
        vi.stubEnv("TZ", "America/Los_Angeles");

        try {
            expect(Intl.DateTimeFormat().resolvedOptions().timeZone).toBe("America/Los_Angeles");

            const now = Date.parse("2027-01-01T00:00:00Z");

            const once = { ...emptyAlertForm("price_reminder"), condition: { at: "2027-03-14T03:30", frequency: "once", symbol: "AAPL", timezone: "America/New_York" } };

            const skipped = { ...once, condition: { ...once.condition, at: "2027-03-14T02:30" } };

            const repeated = fromAlert(fixtureAlert("price_reminder", { condition: { at: "2027-11-07T09:30:00.000Z", frequency: "once", symbol: "AAPL" } }));

            const recurring = { ...once, condition: { days: ["0"], frequency: "weekly", symbol: "AAPL", time_of_day_minutes: "02:30", timezone: "America/New_York" } };

            expect(toCreateBody(once, [], now).body?.condition).toEqual({ at: "2027-03-14T10:30:00.000Z", frequency: "once", symbol: "AAPL" });

            expect(toCreateBody(once, [], Date.parse("2027-03-14T10:30:00.000Z")).errors).toHaveProperty(["condition.at"]);

            expect(toCreateBody(skipped, [], now)).toMatchObject({ body: null, errors: { "condition.at": expect.any(String) } });

            expect(repeated.condition.at).toBe("2027-11-07T01:30");

            expect(toCreateBody(repeated, [], now).body?.condition).toEqual({ at: "2027-11-07T09:30:00.000Z", frequency: "once", symbol: "AAPL" });

            expect(alertFormSummaryCard(recurring).frequency).toBe("Sunday at 02:30 (America/New_York, local time)");
        }
        finally {
            vi.unstubAllEnvs();
        }
    });

    it("replaces a dirty trigger and preserves false, zero, expiry and active windows independently of its condition", () => {
        const source = fixtureAlert("price", { trigger: { activate_at: "2027-11-07T09:30:00.000Z", active_window: { active_duration_seconds: 900, anchor_at: "2027-11-07T09:30:00.000Z", interval: 1, type: "every", unit: "days" }, cooldown_seconds: 0, delete_on_expiry: false, max_fires: 2, pause_until: "2027-11-07T09:30:00.000Z", rearm: "cross_back", rearm_distance_pct: 0 }, version: 4 });

        const state = fromAlert(source);

        const baseline = { state, version: 4 };

        const once = { ...state, trigger: changeTriggerField(state, "mode", "once") };

        const auto = { ...state, trigger: changeTriggerField(state, "rearm", "auto") };

        const { activate_at, active_window, pause_until } = source.trigger;

        expect(toUpdateBody(state, baseline).body).toEqual({ version: 4 });

        expect(toUpdateBody(once, baseline).body).toEqual({ trigger: { activate_at, active_window, delete_on_expiry: false, mode: "once", pause_until }, type: "price", version: 4 });

        expect(toUpdateBody(auto, baseline).body).toEqual({ trigger: { activate_at, active_window, cooldown_seconds: 0, delete_on_expiry: false, max_fires: 2, pause_until, rearm: "auto" }, type: "price", version: 4 });

        const expiring = { ...state, trigger: { ...state.trigger, delete_on_expiry: "true", expires_at: "2027-12-01T10:30" } };

        const cleared = { ...expiring, trigger: changeTriggerField(expiring, "expires_at", "") };

        expect(toUpdateBody(cleared, { state: expiring, version: 5 }).body).toEqual({ trigger: { activate_at, active_window, cooldown_seconds: 0, max_fires: 2, pause_until, rearm: "cross_back", rearm_distance_pct: 0 }, type: "price", version: 5 });
    });

    it("keeps only re-arm modes honored by the evaluator and leaves a hidden legacy choice untouched during settings edits", () => {
        const cases = [
            ["price", { level: "100", operator: "crosses", symbol: "AAPL" }, true],
            ["price_move", { baseline: "prior_close", direction: "up", pct: "5", symbol: "AAPL", window_minutes: "1" }, true],
            ["price_move", { baseline: "gap_open", direction: "up", pct: "5", symbol: "AAPL" }, false],
            ["volume_spike", { mode: "session", multiple: "2", symbol: "AAPL" }, true],
            ["volume_spike", { interval: "1m", lookback_bars: "10", mode: "absolute", symbol: "AAPL", threshold: "2000" }, false],
            ["price_reminder", { frequency: "hourly", symbol: "AAPL" }, false],
        ] as const;

        for (const [type, condition, supported] of cases) {
            const state = { ...emptyAlertForm(type), condition, trigger: { rearm: "cross_back", rearm_distance_pct: "0" } };

            expect(toCreateBody(state).body?.trigger).toEqual(supported ? { rearm: "cross_back", rearm_distance_pct: 0 } : undefined);

            expect(toUpdateBody({ ...state, clientReferenceId: "label" }, { state, version: 1 }).body).toEqual({ client_reference_id: "label", version: 1 });
        }
    });
});

describe("Indicator shortcut and versioned Script wire", () => {
    it.each(indicatorFixtures.cases)("$id keeps the producer's exact nested condition and interval", ({ condition, evaluation, preset }) => {
        const request = { condition, type: "indicator" };

        if (!isCreateAlertRequest(request) || request.type !== "indicator") throw new Error("Invalid producer vector");

        const resolved = { evaluation: evaluation === "shared" ? "shared" as const : "script" as const, inputs: {}, script_version_id: "system-version", summary: "Producer cache" };

        const source = fixtureAlert("indicator", { condition: { ...request.condition, resolved } });

        const reopened = fromAlert(source);

        expect(reopened.indicatorPreset?.preset).toBe(preset);

        expect(toCreateBody(reopened).body?.condition).toEqual(condition);

        expect(toUpdateBody({ ...reopened, clientReferenceId: "ref" }, { state: reopened, version: 3 }).body)
            .toEqual({ client_reference_id: "ref", version: 3 });

        const filtered = { ...source.condition, filters: { children: [], op: "and" as const } };

        expect(fromAlert({ ...source, condition: filtered }).indicatorPreset).toBeUndefined();
    });

    it("won't reopen a modified operand, comparator, or non-daily high/low as a preset", () => {
        const range = setIndicatorPreset(switchAlertEditorKind(prefilledForm("indicator", "AAPL"), "rangeHighLow"), {
            direction: "low", lookbackWeeks: "2", preset: "rangeHighLow",
        });

        const body = toCreateBody(range).body;

        if (body?.type !== "indicator" || !body.condition.condition || !("lhs" in body.condition.condition)) throw new Error("Expected comparator");

        const condition = body.condition;

        const comparison = body.condition.condition;

        for (const alternate of [
            { ...condition, interval: "1h" as const },
            { ...condition, condition: { ...comparison, comparator: "crossing_up" as const } },
            { ...condition, condition: { ...comparison, lhs: { kind: "price" as const, source: "high" as const } } },
        ]) {
            const candidate = { ...fixtureAlert("indicator"), condition: alternate };

            const reopened = fromAlert(candidate);

            expect(reopened.indicatorPreset).toBeUndefined();

            expect(reopened.condition.condition && JSON.parse(String(reopened.condition.condition))).toEqual(alternate.condition);
        }
    });

    it("preserves nested filters and whole-zone operands in the generic editor and refuses a mismatched crossing", () => {
        const condition = {
            asset_class: "us_stock" as const, condition: {
                comparator: "entering" as const, lhs: { kind: "price" as const, source: "close" as const },
                rhs: { indicator_id: "rectangle", kind: "indicator" as const, params: { x1: 1, x2: 2, y1: 3, y2: 4 }, series_key: "band" },
            }, filters: { children: [{ children: [{
                condition: { comparator: "greater_than" as const, interval: "1d" as const, lhs: { kind: "volume" as const }, rhs: { kind: "value" as const, value: 0 } },
                kind: "condition" as const,
            }], kind: "group" as const, op: "or" as const }], op: "and" as const },
            interval: "1h" as const,
            symbol: "AAPL",
        };

        const saved = fixtureAlert("indicator", { condition, trigger: {} });

        const reopened = fromAlert(saved);

        expect(reopened.indicatorPreset).toBeUndefined();

        expect(toCreateBody(reopened)).toEqual({ body: { condition, type: "indicator" }, errors: {} });

        const invalid = fromAlert({ ...saved, condition: { ...condition, condition: { ...condition.condition, comparator: "crossing_up" } } });

        expect(toCreateBody(invalid)).toMatchObject({ body: null, errors: { "condition.condition": expect.stringMatching(/validated band/u) } });
    });

    it("checks root external inputs, producer versions and exact plot slots, never an empty catalog", () => {
        const producer = { ...SCRIPT_V2_OK, id: "scv_01JD2Q6B0000000000000000V3", manifest: { inputs: {}, plots: [{ slotId: "plot-a" }] } };

        const consumer = { ...SCRIPT_V2_OK, manifest: { inputs: { count: { kind: "int", min: 0 }, enabled: { kind: "bool" }, signal: { kind: "external-series" } } } };

        const versions = new Map<string, ScriptVersion>([[consumer.id, consumer], [producer.id, producer]]);

        const condition = {
            alert_ids: consumer.alert_ids,
            asset_class: "us_stock" as const,
            inputs: { count: 0, enabled: false },
            interval: "1h" as const,
            nodes: [{ node_key: "producer", script_version_id: producer.id }],
            script_version_id: consumer.id,
            series_inputs: { signal: { kind: "script_output" as const, node_key: "producer", slot_id: "plot-a" } },
            symbol: "AAPL",
        };

        const state = fromAlert(fixtureAlert("script", { condition, trigger: {} }));

        const serialize = (draft: typeof state, catalog = versions) => toCreateBody(draft, [], Date.now(), catalog);

        expect(serialize(state)).toEqual({ body: { condition, type: "script" }, errors: {} });

        expect(serialize(state, new Map()).errors).toHaveProperty(["condition.script_version_id"]);

        expect(serialize(state, new Map([[consumer.id, consumer]])).errors).toHaveProperty(["condition.nodes.0.script_version_id"]);

        const stale = { ...state, condition: { ...state.condition, series_inputs: JSON.stringify({ signal: { ...condition.series_inputs.signal, slot_id: "gone" } }) } };

        expect(serialize(stale).errors).toHaveProperty(["condition.series_inputs"]);

        expect(toUpdateBody(stale, { state, version: 7 }, [], Date.now(), versions).body).toBeNull();

        expect(toUpdateBody({ ...state, clientReferenceId: "keep" }, { state, version: 7 }).body).toEqual({ client_reference_id: "keep", version: 7 });
    });
});
