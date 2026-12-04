import * as React from "react";

import type { KnownValue, KnownValueCatalog } from "@/lib/alerts/condition-fields";
import type { V2FormCatalogResponse } from "@/lib/api/types";

import { Button } from "@/components/ui/button";
import { DropdownMultiSelect } from "@/components/ui/dropdown-select";
import { OPERATIONS } from "@/lib/api/operations.gen";
import { useFormCatalogInfinite } from "@/lib/api/queries";
import { useApiKeyStore } from "@/lib/stores/api-key-store";

type FormChoice = V2FormCatalogResponse["data"][number];

/** Values of an open+known list may contain spaces (form names, relationships): only commas and newlines separate them. */
export const knownValuesIn = (text: string): Array<string> => [
    ...new Set(
        text
            .split(/[,\n]/u)
            .map(value => value.trim())
            .filter(Boolean),
    ),
];

function FormCatalogPages({
    onLoaded,
}: {
    onLoaded: (forms: ReadonlyArray<FormChoice>) => void;
}) {
    const query = useFormCatalogInfinite({ enabled: true });

    React.useEffect(() => {
        if (query.data) onLoaded(query.data.pages.flatMap(page => page.data));
    }, [query.data, onLoaded]);

    return (
        <div className="border-t mt-1 flex flex-col items-start gap-2 px-2 pt-2 pb-1 text-xs">
            {query.isLoading
                ? (
                        <p className="text-muted-foreground" role="status">
                            Loading SEC form catalog…
                        </p>
                    )
                : query.error
                    ? (
                            <>
                                <p className="text-destructive" role="alert">
                                    Could not load the form catalog. Your selections are
                                    kept.
                                </p>
                                <Button
                                    onClick={() => {
                                        void (query.isFetchNextPageError
                                            ? query.fetchNextPage()
                                            : query.refetch());
                                    }}
                                    size="sm"
                                    type="button"
                                    variant="outline"
                                >
                                    Retry catalog
                                </Button>
                            </>
                        )
                    : query.hasNextPage
                        ? (
                                <>
                                    <p className="text-muted-foreground">
                                        Search covers only loaded forms. Load more catalog
                                        entries to search additional forms.
                                    </p>
                                    <Button
                                        disabled={query.isFetchingNextPage}
                                        onClick={() => {
                                            void query.fetchNextPage();
                                        }}
                                        size="sm"
                                        type="button"
                                        variant="outline"
                                    >
                                        {query.isFetchingNextPage
                                            ? "Loading more…"
                                            : "Load more forms"}
                                    </Button>
                                </>
                            )
                        : (
                                <p className="text-muted-foreground">
                                    Loaded catalog complete. You can also add a form code that
                                    is not listed.
                                </p>
                            )}
        </div>
    );
}

/**
 * An `open+known` list field (invinite alert-surface-parity Task 11, G10): the manifest's known values offered by name,
 * any other value added as typed ("Add “…”", the schema still checks it). `form_types` also pages the SEC form catalog
 * (`catalog="forms"`), mounted only while the menu is open. The field's text is new-line joined (`alert-form.ts` splits
 * an open+known list on commas and new lines only); a stored value no list names stays selectable and removable.
 */
export function KnownValuePicker(props: {
    catalog?: KnownValueCatalog;
    describedBy?: string;
    id: string;
    invalid?: boolean;
    known: ReadonlyArray<KnownValue>;
    label: string;
    onChange: (value: string) => void;
    required?: boolean;
    value: string;
}) {
    const scope = useApiKeyStore(store => store.apiKeyUpdatedAt);

    return <KnownValuePickerBody {...props} key={scope} />;
}

function KnownValuePickerBody({
    catalog,
    describedBy,
    id,
    invalid,
    known,
    label,
    onChange,
    required,
    value,
}: {
    catalog?: KnownValueCatalog;
    describedBy?: string;
    id: string;
    invalid?: boolean;
    known: ReadonlyArray<KnownValue>;
    label: string;
    onChange: (value: string) => void;
    required?: boolean;
    value: string;
}) {
    const [open, setOpen] = React.useState(false);

    const [forms, setForms] = React.useState<ReadonlyArray<FormChoice>>([]);

    const selected = knownValuesIn(value);

    // The catalog's richer row wins over the known value of the same code.
    const options = [
        ...new Map([
            ...known.map(entry => [entry.value, { label: entry.label, value: entry.value }] as const),
            ...forms.map(form => [form.form, { label: `${form.form} · ${form.description}`, value: form.form }] as const),
        ]).values(),
    ];

    return (
        <div className="flex flex-col gap-1">
            <DropdownMultiSelect
                aria-describedby={describedBy}
                aria-invalid={invalid}
                aria-label={label}
                aria-required={required}
                className="w-fit max-w-full self-start"
                id={id}
                onAddCustom={(query) => {
                    const typed = query.trim().replace(/\s+/gu, " ");

                    const entry = catalog === "forms" ? typed.toUpperCase() : typed;

                    onChange([...new Set([entry, ...selected])].join("\n"));
                }}
                onOpenChange={setOpen}
                onValueChange={next => onChange(next.join("\n"))}
                options={options}
                placeholder={`Choose ${label.toLowerCase()}`}
                searchable
                value={selected}
            >
                {open && catalog === "forms" ? <FormCatalogPages onLoaded={setForms} /> : null}
            </DropdownMultiSelect>
            {catalog === "forms" && (
                <p className="text-muted-foreground text-xs">
                    Credits per catalog page:
                    {" "}
                    {OPERATIONS.listFormCatalog.credits}
                    .
                </p>
            )}
        </div>
    );
}
