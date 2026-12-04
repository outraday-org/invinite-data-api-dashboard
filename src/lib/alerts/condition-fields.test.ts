import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";

import type { AlertType } from "@/lib/api/types";

import { ALERT_TYPE_FIELDS } from "@/lib/api/operations.gen";

import type { AlertField } from "../../../scripts/alert-fields.mjs";
import type { FieldKind, FieldSpec } from "./condition-fields";

import { alertTypeFields } from "../../../scripts/alert-fields.mjs";
import { isCatalogMetricId } from "../reference/catalog";
import {
    ACTIVE_WINDOW_DAYS,
    ACTIVE_WINDOW_UNITS,
    CONDITION_FIELDS,
    conditionFieldsFor,
    DECIMAL_STRING_PATTERN,
    FIELD_SPECS,

    fieldLabel,
    kindMembersOf,
    knownValuesOf,
    omittedKindsAt,

    presentField,
    schemaMember,
    schemaNodeOf,
    structuredControlOf,
    triggerFieldsFor,
    TYPE_FIELDS,
} from "./condition-fields";

type Schema = {
    $ref?: string;
    allOf?: ReadonlyArray<Schema>;
    example?: unknown;
    description?: string;
    discriminator?: { mapping: Record<string, string>; propertyName: string };
    enum?: ReadonlyArray<string>;
    items?: Schema;
    maximum?: number;
    maxItems?: number;
    minimum?: number;
    properties?: Record<string, Schema>;
    required?: ReadonlyArray<string>;
};

const manifest: unknown = JSON.parse(
    readFileSync(join(__dirname, "..", "..", "..", "alert-field-manifest.json"), "utf8"),
);

const spec = JSON.parse(readFileSync(join(__dirname, "..", "..", "..", "openapi.json"), "utf8")) as {
    components: { schemas: Record<string, Schema> };
};

const schemas = spec.components.schemas;

function resolve(raw: Schema | undefined): Schema {
    if (!raw) throw new Error("Missing alert component or field");

    return raw.$ref ? resolve(schemas[raw.$ref.split("/").at(-1)!]) : raw;
}

const create = resolve(schemas.AlertCreateRequest);

const mapping = create.discriminator?.mapping;

if (!mapping) throw new Error("Create alert discriminator mapping is missing");

const types = Object.keys(ALERT_TYPE_FIELDS) as Array<AlertType>;

const presentation: Partial<Record<string, Partial<FieldSpec>>> = FIELD_SPECS;

const presentationKeys = ["help", "kind", "label", "placeholder", "splitOnCommasOnly"];

function verifyMetadata(fields: ReadonlyArray<AlertField>, raw: Schema | undefined) {
    const schema = resolve(raw);

    expect(fields.map(field => field.name)).toEqual(Object.keys(schema.properties ?? {}));

    for (const field of fields) {
        const rawField = schema.properties?.[field.name];

        const declared = resolve(rawField);

        const item = declared.items ? resolve(declared.items) : undefined;

        const bounds = item ?? declared;

        expect(field.required, field.name).toBe((schema.required ?? []).includes(field.name));

        expect(field.description, field.name).toBe(declared.description ?? "");

        expect(field.enum, field.name).toEqual(declared.enum ?? item?.enum);

        expect(field.min, field.name).toBe(bounds.minimum);

        expect(field.max, field.name).toBe(bounds.maximum);

        expect(field.maxItems, field.name).toBe(declared.maxItems);

        const ref = rawField?.$ref ?? (rawField?.allOf?.length === 1 ? rawField.allOf[0].$ref : undefined);

        expect(field.ref, field.name).toBe(ref);
    }
}

function verifyPresentation(field: FieldSpec, metadata: AlertField) {
    const kindOverrides: Partial<Record<AlertField["kind"], ReadonlyArray<FieldKind>>> = {
        "int-list": ["weekday-list"],
        "integer": ["time-of-day", "weekday"],
        "json": ["template"],
        "string": ["datetime"],
    };

    expect(field.label.trim().length, metadata.name).toBeGreaterThan(0);

    expect(typeof field.help, metadata.name).toBe("string");

    expect([metadata.kind, ...(kindOverrides[metadata.kind] ?? [])], metadata.name).toContain(field.kind);

    expect(field.required, metadata.name).toBe(metadata.required);

    expect(field.options, metadata.name).toEqual(metadata.enum);

    expect(field.min, metadata.name).toBe(metadata.min);

    expect(field.max, metadata.name).toBe(metadata.max);

    expect(field.maxItems, metadata.name).toBe(metadata.maxItems);
}

describe("per-type alert editor fields", () => {
    it("carries the manifest's vocabulary on every condition field: known values, identifiers, catalogs", () => {
        const field = (type: AlertType, name: string) =>
            ALERT_TYPE_FIELDS[type].condition.find(entry => entry.name === name);

        expect(field("news", "sources")).toMatchObject({ source: { free: true }, vocabulary: "open+known" });

        expect(field("insider_sale_notice", "relationships")).toMatchObject({ vocabulary: "open+known" });

        expect(field("insider_trade", "owners")).toMatchObject({ source: { lookup: "reporting_owner" }, vocabulary: "identifier" });

        expect(field("filing", "items")).toMatchObject({ source: { catalog: "form-8k-items" }, vocabulary: "catalog" });

        for (const type of Object.keys(ALERT_TYPE_FIELDS) as Array<AlertType>) {
            for (const entry of ALERT_TYPE_FIELDS[type].condition) expect(entry.vocabulary, `${type}.${entry.name}`).toBeTruthy();
        }
    });

    it("regenerates exactly from the pinned contract, without interpreting descriptions", () => {
        expect(alertTypeFields(spec, manifest)).toEqual(ALERT_TYPE_FIELDS);

        expect(create.discriminator?.propertyName).toBe("type");

        expect(types).toHaveLength(23);

        expect([...types].sort()).toEqual(Object.keys(mapping).sort());

        expect(Object.keys(CONDITION_FIELDS).sort()).toEqual([...types].sort());

        expect(Object.keys(TYPE_FIELDS).sort()).toEqual([...types].sort());
    });

    it.each(types)("%s uses its own condition, trigger and fired-detail schemas", (type) => {
        const request = resolve({ $ref: mapping[type] });

        const generated = ALERT_TYPE_FIELDS[type];

        const condition: ReadonlyArray<AlertField> = generated.condition;

        const trigger: ReadonlyArray<AlertField> = generated.trigger;

        const firedMapping = schemas.AlertFiredData.discriminator?.mapping;

        const payload = resolve({ $ref: firedMapping?.[type] });

        const reason = resolve(payload.properties?.reason);

        expect(request.properties?.type.enum).toEqual([type]);

        verifyMetadata(condition, request.properties?.condition);

        verifyMetadata(trigger, request.properties?.trigger);

        verifyMetadata(generated.firedDetails, reason.properties?.details);

        expect(generated.example).toEqual(request.example);

        expect(generated.firedExample).toEqual(payload.example);

        const presented = conditionFieldsFor(type);

        expect(presented.map(field => field.name)).toEqual(condition.map(field => field.name));

        expect(CONDITION_FIELDS[type]).toEqual(presented);

        expect(TYPE_FIELDS[type]).toEqual(condition.map(field => field.name));

        for (const [index, field] of presented.entries()) verifyPresentation(field, condition[index]);

        const scalarTriggers = trigger.filter(field => field.name !== "active_window");

        const triggerEditors = triggerFieldsFor(type);

        expect(triggerEditors.map(field => field.name)).toEqual(scalarTriggers.map(field => field.name));

        for (const [index, field] of triggerEditors.entries()) verifyPresentation(field, scalarTriggers[index]);
    });

    it("keeps presentation entries applicable and free of schema constraints", () => {
        const names = new Set<string>(types.flatMap(type => ALERT_TYPE_FIELDS[type].condition.map(field => field.name)));

        for (const [name, entry] of Object.entries(FIELD_SPECS)) {
            expect(names.has(name), name).toBe(true);

            expect(Object.keys(entry).filter(key => !presentationKeys.includes(key)), name).toEqual([]);
        }

        for (const type of types) {
            for (const metadata of ALERT_TYPE_FIELDS[type].condition) {
                const field = presentField(metadata, presentation[metadata.name]);

                verifyPresentation(field, metadata);
            }
        }
    });

    it("provides a usable default for an added field without a presentation entry", () => {
        const metadata: AlertField = {
            description: "A newly published optional label.",
            kind: "string",
            name: "future_signal_label",
            required: false,
        };

        const field = presentField(metadata);

        expect(field.label).toBe(fieldLabel(metadata.name));

        expect(field.help).toBe(metadata.description);

        verifyPresentation(field, metadata);
    });

    it("takes active-window choices from the per-type trigger schema", () => {
        for (const type of types) {
            const request = resolve({ $ref: mapping[type] });

            const trigger = resolve(request.properties?.trigger);

            const window = resolve(trigger.properties?.active_window);

            expect(ACTIVE_WINDOW_DAYS).toEqual(resolve(resolve(window.properties?.days).items).enum);

            expect(ACTIVE_WINDOW_UNITS).toEqual(resolve(window.properties?.unit).enum);
        }
    });
});

describe("JSON editor placeholders", () => {
    it("parses every effective JSON placeholder and uses a catalog metric in the rule example", () => {
        for (const type of types) {
            for (const field of conditionFieldsFor(type)) {
                if (field.kind === "json" && field.placeholder) expect(() => JSON.parse(field.placeholder!)).not.toThrow();
            }
        }

        const ruleField = conditionFieldsFor("fundamental_metric").find(field => field.name === "rules");

        const [rule] = JSON.parse(ruleField?.placeholder ?? "[]") as Array<{ metric_id: string }>;

        expect(isCatalogMetricId(rule.metric_id)).toBe(true);
    });
});

describe("schema helpers of the structured editor (invinite alert-surface-parity Task 11)", () => {
    it("schemaNodeOf: no allOf returns the node; members merge with the wrapper's own description winning", () => {
        expect(schemaNodeOf({ description: "plain", type: "string" })).toEqual({ description: "plain", type: "string" });

        expect(schemaNodeOf(undefined)).toEqual({});

        expect(schemaNodeOf({
            allOf: [
                { description: "member", properties: { a: { type: "string" } }, required: ["a"], title: "First", type: "object" },
                { allOf: [{ properties: { b: { type: "number" } }, required: ["b", "a"] }] },
            ],
            description: "wrapper",
        })).toEqual({
            description: "wrapper",
            properties: { a: { type: "string" }, b: { type: "number" } },
            required: ["a", "b"],
            title: "First",
            type: "object",
        });
    });

    it("the indicator condition's operands resolve to objects, never a text box (G22)", () => {
        const condition = schemaNodeOf(schemaMember(ALERT_TYPE_FIELDS.indicator.requestSchema, "properties", "condition", "properties", "condition"));

        const lhs = schemaNodeOf(schemaMember(condition, "properties", "lhs"));

        expect(lhs.title).toBe("IndicatorOperandInput");

        expect(structuredControlOf(lhs, false, undefined, "condition-lhs")).toBe("structured-object");
    });

    it("kindMembersOf: the chosen kind's members, only `kind` before a pick, every member for an unknown kind or title", () => {
        const operand = { title: "IndicatorOperandInput" };

        expect(kindMembersOf(operand, {})).toEqual(["kind"]);

        expect(kindMembersOf(operand, { kind: "price" })).toEqual(["kind", "source"]);

        expect(kindMembersOf(operand, { kind: "future_kind" })).toBeNull();

        expect(kindMembersOf({ title: "SomethingElse" }, { kind: "price" })).toBeNull();
    });

    it("omittedKindsAt: a left operand never takes a constant; a right operand may", () => {
        const operand = { title: "IndicatorOperandInput" };

        expect(omittedKindsAt(operand, "lhs")).toEqual(["value"]);

        expect(omittedKindsAt(operand, "filters.children-0.condition.lhs")).toEqual(["value"]);

        expect(omittedKindsAt(operand, "rhs")).toEqual([]);
    });

    it("structuredControlOf: a decimal-pattern string is the decimal control; named leaves get their pickers", () => {
        expect(structuredControlOf({ pattern: DECIMAL_STRING_PATTERN, type: "string" }, false, undefined, "rules-0-value")).toBe("structured-decimal");

        expect(structuredControlOf({ type: "string" }, false, undefined, "condition-lhs-indicator_id")).toBe("indicator-picker");

        expect(structuredControlOf({ type: "string" }, false, undefined, "condition-lhs-series_key")).toBe("indicator-series-picker");

        expect(structuredControlOf({ type: "object" }, false, undefined, "condition-lhs-params")).toBe("indicator-params");

        expect(structuredControlOf({ type: "string" }, false, undefined, "condition-nodes-0-script_version_id")).toBe("script-version-picker");
    });

    it("knownValuesOf: labels by value from a manifest source; any other source names nothing", () => {
        expect(knownValuesOf({ free: true, known: [{ label: "Former Officer", value: "Former Officer" }, { value: "Trustee" }, 3] }))
            .toEqual([{ label: "Former Officer", value: "Former Officer" }, { label: "Trustee", value: "Trustee" }]);

        expect(knownValuesOf({ lookup: "indicator" })).toBeNull();
    });
});
