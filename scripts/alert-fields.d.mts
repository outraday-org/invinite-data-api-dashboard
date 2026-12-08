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

export type AlertFieldHint =
    | { vocabulary: "boolean" | "open" | "structure"; source: null; unit: null }
    | { vocabulary: "number"; source: null; unit: string }
    | { vocabulary: "closed"; source: { enum: ReadonlyArray<string> }; unit: null }
    | { vocabulary: "catalog"; source: { catalog: string; endpoint: string }; unit: null }
    | { vocabulary: "identifier" | "subject"; source: { lookup: string; endpoint: string }; unit: null }
    | { vocabulary: "open+known"; source: { known: "iana" | ReadonlyArray<{ value: string; label: string }>; free: true }; unit: null };

export type AlertFieldHints = Readonly<Partial<Record<string, AlertFieldHint>>>;

export type AlertTypeFields = {
    fieldHints: AlertFieldHints;
    condition: ReadonlyArray<AlertField>;
    trigger: ReadonlyArray<AlertField>;
    firedDetails: ReadonlyArray<AlertField>;
    example: JsonValue;
    firedExample: JsonValue;
    requestSchema: Record<string, unknown>;
};

export function alertTypeFields(spec: unknown, manifest: unknown): Record<string, AlertTypeFields>;

export type AlertTypeMetadata<T extends AlertType> = {
    fieldHints: AlertFieldHints;
    condition: Array<AlertField<AlertConditionField>>;
    trigger: Array<AlertField<AlertTriggerField>>;
    firedDetails: Array<AlertField>;
    example: Extract<CreateAlertRequest, { type: T }>;
    firedExample: AlertFiredData<T>;
    requestSchema: import("zod").core.JSONSchema.JSONSchema;
};
