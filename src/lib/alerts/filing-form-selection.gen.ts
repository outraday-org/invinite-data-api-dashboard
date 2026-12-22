// Generated from the Data API's alert-only filing selector pin; do not edit.
/** Portable SEC filing selector. Consumers pin this source and the producer's classifier facts together. */
export type FilingFormClassifierFacts<Category extends string> = {
    readonly categoryByForm: Readonly<Record<string, Category>>;
    readonly otherCategory: Category;
    readonly itemFamilyForms: readonly string[];
};

export type FilingFormSelection = {
    readonly form_categories?: readonly string[];
    readonly form_types?: readonly string[];
    readonly include_amendments?: boolean;
    readonly items?: readonly string[];
};

export function isAmendmentFormType(formType: string): boolean {
    return /\/A$/iu.test(formType.trim());
}

/** Normalize exact base forms; SCHEDULE 13x and SC 13x are aliases, not prefix matches. */
export function normalizeFilingFormType(formType: string): string {
    const base = formType.trim().toUpperCase().replace(/\s+/gu, " ").replace(/\/A$/u, "");

    return base.startsWith("SCHEDULE ") ? `SC ${base.slice("SCHEDULE ".length)}` : base;
}

export function createFilingFormClassifier<Category extends string>(facts: FilingFormClassifierFacts<Category>) {
    const categoryByForm = new Map(Object.entries(facts.categoryByForm));

    const itemFamily = new Set(facts.itemFamilyForms);

    function categoryOfBaseForm(form: string): Category {
        return categoryByForm.get(form) ?? facts.otherCategory;
    }

    function filingFormMatchesSelectors(selection: FilingFormSelection, rawFormType: string): boolean {
        if (selection.include_amendments === false && isAmendmentFormType(rawFormType)) return false;

        const base = normalizeFilingFormType(rawFormType);

        return (
            (!selection.form_categories?.length || selection.form_categories.includes(categoryOfBaseForm(base))) &&
            (!selection.form_types?.length ||
                (base.length > 0 && selection.form_types.some((entry) => normalizeFilingFormType(entry) === base))) &&
            (!selection.items?.length || itemFamily.has(base))
        );
    }

    function filingSelectionConflict(selection: FilingFormSelection): boolean {
        const candidates = selection.items?.length ? facts.itemFamilyForms : selection.form_types;

        // The allowlist selects base forms; excluding amendments does not exclude their base forms.
        return Boolean(
            candidates?.length &&
            !candidates.some((form) => filingFormMatchesSelectors(selection, normalizeFilingFormType(form)))
        );
    }

    return {
        filingFormTypeToCategory: (formType: string) => categoryOfBaseForm(normalizeFilingFormType(formType)),
        filingFormMatchesSelectors,
        filingSelectionConflict
    };
}

export const FILING_FORM_CLASSIFIER_FACTS = {
    "categories": [
        "annual_report",
        "quarterly_report",
        "current_report",
        "insider_trade",
        "registration",
        "other"
    ],
    "categoryByForm": {
        "3": "insider_trade",
        "4": "insider_trade",
        "5": "insider_trade",
        "10-K": "annual_report",
        "10-Q": "quarterly_report",
        "8-K": "current_report",
        "S-1": "registration",
        "F-1": "registration"
    },
    "otherCategory": "other",
    "itemFamilyForms": [
        "8-K",
        "8-K12B",
        "8-K12G3",
        "8-K15D5"
    ]
} as const;

export const { filingFormTypeToCategory, filingFormMatchesSelectors, filingSelectionConflict } =
    createFilingFormClassifier(FILING_FORM_CLASSIFIER_FACTS);
