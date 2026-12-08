import type { AlertFormState, FieldText } from "./alert-form";
import type { FilingFormSelection } from "./filing-form-selection.gen";

import { CONDITION_FIELDS } from "./condition-fields";
import { filingFormMatchesSelectors, filingSelectionConflict, normalizeFilingFormType } from "./filing-form-selection.gen";

export const FILING_FILTER_AXES = ["form_categories", "form_types", "items"] as const;
export type FilingFilterAxis = (typeof FILING_FILTER_AXES)[number];
export const isFilingFilterAxis = (field: string): field is FilingFilterAxis =>
    FILING_FILTER_AXES.some(axis => axis === field);
export const filingFilterLabel = (axis: FilingFilterAxis) => CONDITION_FIELDS.filing.find(field => field.name === axis)?.label ?? axis;

/** Form names may contain spaces; only commas and newlines separate codes. */
export const alertFormTypesOf = (text: string): Array<string> => [...new Set(text.split(/[,\n]/u).map(value => value.trim()).filter(Boolean))];

const valuesOf = (raw: FieldText | undefined) => Array.isArray(raw) ? [...new Set(raw.map(value => value.trim()).filter(Boolean))] : alertFormTypesOf(raw ?? "");

const selectorsOf = (condition: AlertFormState["condition"]) => ({
    form_categories: valuesOf(condition.form_categories),
    form_types: valuesOf(condition.form_types),
    include_amendments: condition.include_amendments === "false" ? false : undefined,
    items: valuesOf(condition.items),
});

const allows = (selection: FilingFormSelection, axis: FilingFilterAxis, value: string) =>
    axis === "form_types"
        ? filingFormMatchesSelectors({ ...selection, form_types: undefined }, normalizeFilingFormType(value))
        : !filingSelectionConflict({ ...selection, [axis]: [value] });

export function filingCompatibilityOf(condition: AlertFormState["condition"]) {
    const { include_amendments, ...filters } = selectorsOf(condition);

    const selection = { ...filters, include_amendments };

    const conflict = filingSelectionConflict(selection);

    return {
        allows: (axis: FilingFilterAxis, value: string) => allows(selection, axis, value),
        conflict,
        filters,
        hasFilters: FILING_FILTER_AXES.some(axis => selection[axis].length > 0),
        incompatible: FILING_FILTER_AXES.flatMap((axis) => {
            const values = selection[axis].filter(value => !allows(selection, axis, value));

            return values.length ? [{ axis, values }] : [];
        }),
        matchesForm: (form: string) => filingFormMatchesSelectors(selection, form),
    };
}

/** Keep the just-edited axis, then preserve the compatible members of the other axes. */
export function proposeFilingFilters(condition: AlertFormState["condition"], changed: FilingFilterAxis, value: FieldText) {
    const selection = selectorsOf({ ...condition, [changed]: value });

    const axes = changed === "items" ? ["form_types", "form_categories"] as const : FILING_FILTER_AXES;

    const removed: Array<{ axis: FilingFilterAxis; values: ReadonlyArray<string> }> = [];

    for (const axis of axes) {
        if (axis === changed) continue;

        const against = axis === "items"
            ? selection
            : {
                    ...selection,
                    ...(changed === "items" ? {} : { items: [] }),
                    ...(changed === "items" && axis === "form_types" ? { form_categories: [] } : {}),
                };

        const incompatible = selection[axis].filter(item => !allows(against, axis, item));

        if (!incompatible.length) continue;

        removed.push({ axis, values: incompatible });

        selection[axis] = selection[axis].filter(item => !incompatible.includes(item));
    }

    return {
        condition: { ...condition, form_categories: selection.form_categories, form_types: selection.form_types.join("\n"), items: selection.items },
        removed,
    };
}
