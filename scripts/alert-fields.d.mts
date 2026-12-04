import type { AlertConditionField, AlertTriggerField, AlertType, CreateAlertRequest, AlertFiredData, JsonValue } from "../src/lib/api/types";

export type AlertField<Name extends string = string> = {
    name: Name;
    kind: "boolean" | "datetime" | "enum" | "enum-list" | "int-list" | "integer" | "json" | "number" | "string" | "string-list";
    required: boolean;
    description: string;
    enum?: ReadonlyArray<string>;
    min?: number;
    max?: number;
    maxItems?: number;
    ref?: string;
};

/** The Data API alert field manifest's vocabulary kind of a condition field (`alert-field-manifest.json`). */
export type AlertFieldVocabulary = "boolean" | "catalog" | "closed" | "identifier" | "number" | "open" | "open+known" | "structure" | "subject";

export type AlertFieldSource =
    | { catalog: string; endpoint: string }
    | { enum: ReadonlyArray<string> }
    | { known: "iana" | ReadonlyArray<{ value: string; label: string }>; free: true }
    | { lookup: string; endpoint: string }
    | null;

/** A condition field: its editor shape plus the manifest's vocabulary, value source and unit. */
export type AlertConditionFieldSpec<Name extends string = string> = AlertField<Name> & {
    vocabulary: AlertFieldVocabulary;
    source: AlertFieldSource;
    unit: null | string;
};

export type AlertTypeFields = {
    condition: ReadonlyArray<AlertConditionFieldSpec>;
    trigger: ReadonlyArray<AlertField>;
    firedDetails: ReadonlyArray<AlertField>;
    example: JsonValue;
    firedExample: JsonValue;
    requestSchema: Record<string, unknown>;
};

export function alertTypeFields(spec: unknown, manifest: unknown): Record<string, AlertTypeFields>;

export type AlertTypeMetadata<T extends AlertType> = {
    condition: Array<AlertConditionFieldSpec<AlertConditionField>>;
    trigger: Array<AlertField<AlertTriggerField>>;
    firedDetails: Array<AlertField>;
    example: Extract<CreateAlertRequest, { type: T }>;
    firedExample: AlertFiredData<T>;
    requestSchema: import("zod").core.JSONSchema.JSONSchema;
};
