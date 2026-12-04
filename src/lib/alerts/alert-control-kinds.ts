import { isRecord } from "@/lib/guards";

import type { AlertFieldVocabulary } from "../../../scripts/alert-fields.mjs";
import type { AlertFieldControl } from "./condition-fields";

/**
 * The typed reader of the pinned `alert-field-manifest.json`'s `controlKinds` (which control classes are legal for each
 * vocabulary kind) and of its field rows. The table itself lives ONLY in the manifest (invinite alert-surface-parity
 * Task 2 Requirement 2); this module never restates it. Read by the parity census (`alert-surface-parity.test.ts`).
 */
export const ALERT_CONTROL_CLASSES = [
    "named_picker",
    "combobox_free_entry",
    "free_text",
    "name_search",
    "numeric_with_unit",
    "check",
    "tri_state",
    "structured_editor",
    "subject_picker",
] as const;

export type AlertControlClass = (typeof ALERT_CONTROL_CLASSES)[number];

export type AlertManifestField = {
    type: string;
    path: string;
    kind: AlertFieldVocabulary;
};

export type AlertFieldManifest = {
    controlKinds: Record<AlertFieldVocabulary, ReadonlyArray<AlertControlClass>>;
    fields: ReadonlyArray<AlertManifestField>;
};

const isControlClass = (value: unknown): value is AlertControlClass =>
    (ALERT_CONTROL_CLASSES as ReadonlyArray<unknown>).includes(value);

/** Parses the manifest's JSON; a control class outside `ALERT_CONTROL_CLASSES` or a kind without a row throws. */
export function readAlertFieldManifest(raw: unknown): AlertFieldManifest {
    if (!isRecord(raw) || !isRecord(raw.controlKinds) || !Array.isArray(raw.fields) || !Array.isArray(raw.kinds))
        throw new Error("alert-field-manifest.json: no kinds / controlKinds / fields section");

    const kinds = raw.kinds.filter((kind): kind is AlertFieldVocabulary => typeof kind === "string");

    const table = raw.controlKinds;

    const controlKinds = Object.fromEntries(kinds.map((kind) => {
        const entry = table[kind];

        const controls = isRecord(entry) && Array.isArray(entry.controls) ? entry.controls : undefined;

        if (!controls || controls.length === 0)
            throw new Error(`alert-field-manifest.json: kind \`${kind}\` has no controlKinds row`);

        const unknown = controls.filter(control => !isControlClass(control));

        if (unknown.length > 0)
            throw new Error(`alert-field-manifest.json: kind \`${kind}\` names unknown control classes ${unknown.join(", ")}`);

        return [kind, controls.filter(isControlClass)];
    })) as unknown as AlertFieldManifest["controlKinds"];

    const fields = raw.fields.map((field): AlertManifestField => {
        if (!isRecord(field) || typeof field.type !== "string" || typeof field.path !== "string" || typeof field.kind !== "string" || !kinds.includes(field.kind as AlertFieldVocabulary))
            throw new Error(`alert-field-manifest.json: malformed field row ${JSON.stringify(field)}`);

        return { kind: field.kind as AlertFieldVocabulary, path: field.path, type: field.type };
    });

    return { controlKinds, fields };
}

/** Whether `control` is legal for a field of vocabulary `kind`, per the manifest's `controlKinds`. */
export function isLegalControl(
    manifest: Pick<AlertFieldManifest, "controlKinds">,
    kind: AlertFieldVocabulary,
    control: AlertControlClass,
): boolean {
    // `readAlertFieldManifest` refuses a manifest with a kind that has no row.
    return manifest.controlKinds[kind].includes(control);
}

/**
 * THE mapping from the dashboard's editor ids (`resolveAlertFieldControl`) to the manifest's control classes. `null` =
 * nothing a person can set. Exhaustive over `AlertFieldControl`, so a new editor id does not compile until it is classed.
 */
export const CONTROL_CLASS_OF_EDITOR: Record<AlertFieldControl, AlertControlClass | null> = {
    "catalog-picker": "named_picker",
    "checkbox-group": "named_picker",
    "choice-select": "named_picker",
    "datetime-input": "free_text",
    // An indicator operand's indicator / series from `GET /v1/catalog/indicators`, by name; its id / key is stored.
    "indicator-params": "structured_editor",
    "indicator-picker": "name_search",
    "indicator-series-picker": "name_search",
    // The manifest's known values by name, any other value addable as typed (G10).
    "known-value-picker": "combobox_free_entry",
    "macro-events": "named_picker",
    "macro-families": "named_picker",
    "macro-series": "named_picker",
    "macro-threshold": "structured_editor",
    "macro-threshold-select": "named_picker",
    // The threshold's value field is labelled with the chosen series field's unit.
    "macro-threshold-value": "numeric_with_unit",
    "metric-picker": "named_picker",
    "multi-select": "named_picker",
    "not-drawn": null,
    "number-input": "numeric_with_unit",
    // The selected issuers' insiders / 13F managers picked by name; their CIKs are stored. No typed CIK.
    "person-picker": "name_search",
    // The picked version's alert ids as a checklist named from its manifest (G9).
    "script-alert-ids": "name_search",
    "script-inputs": "structured_editor",
    // A script picked by name, then one of its compiled versions; the version id is stored.
    "script-version-picker": "name_search",
    // A decimal string (a rule's threshold) drawn as a number in the metric's unit, sent as text.
    "structured-decimal": "numeric_with_unit",
    "structured-list": "structured_editor",
    "structured-multi-select": "named_picker",
    "structured-null": null,
    "structured-number": "numeric_with_unit",
    "structured-object": "structured_editor",
    "structured-select": "named_picker",
    "structured-text": "free_text",
    "structured-yes-no": "tri_state",
    "subject-picker": "subject_picker",
    "template-inputs": "structured_editor",
    "template-picker": "structured_editor",
    "template-select": "named_picker",
    "text-input": "free_text",
    // A minute count drawn as a clock time: the number with its unit.
    "time-input": "numeric_with_unit",
    "timezone-picker": "combobox_free_entry",
    "token-input": "free_text",
    "weekday-checkboxes": "named_picker",
    "weekday-select": "named_picker",
    // Any / Yes / No: absence keeps its own meaning.
    "yes-no-select": "tri_state",
};
