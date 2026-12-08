import * as React from "react";

import type { V2FormCatalogResponse } from "@/lib/api/types";

import { Button } from "@/components/ui/button";
import { DropdownMultiSelect } from "@/components/ui/dropdown-select";
import { alertFormTypesOf } from "@/lib/alerts/filing-condition";
import { normalizeFilingFormType } from "@/lib/alerts/filing-form-selection.gen";
import { OPERATIONS } from "@/lib/api/operations.gen";
import { useFormCatalogInfinite } from "@/lib/api/queries";
import { useApiKeyStore } from "@/lib/stores/api-key-store";

type FormChoice = V2FormCatalogResponse["data"][number];

function FormCatalogPages({
    compatible,
    onLoaded,
}: {
    compatible?: (code: string) => boolean;
    onLoaded: (forms: ReadonlyArray<FormChoice>) => void;
}) {
    const query = useFormCatalogInfinite({ enabled: true });

    React.useEffect(() => {
        if (query.data) onLoaded(query.data.pages.flatMap(page => page.data));
    }, [query.data, onLoaded]);

    const noCompatible = query.data && !query.data.pages.some(page => page.data.some(form => !compatible || compatible(form.form)));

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
                    : !query.data
                            ? <p role="status">SEC form catalog unavailable. Your selections are kept.</p>
                            : query.hasNextPage
                                ? (
                                        <>
                                            <p className="text-muted-foreground" role={noCompatible ? "status" : undefined}>
                                                {noCompatible
                                                    ? "No compatible forms in the loaded pages. Load more catalog entries to search additional forms."
                                                    : "Search covers only loaded forms. Load more catalog entries to search additional forms."}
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
                                        <p className="text-muted-foreground" role={noCompatible ? "status" : undefined}>
                                            {noCompatible
                                                ? "No compatible forms in the catalog. You can enter a compatible code."
                                                : "Loaded catalog complete. You can also add a form code that is not listed."}
                                        </p>
                                    )}
        </div>
    );
}

/** Closed forms mount no catalog query. Selected and custom codes remain removable before the catalog loads. */
export function AlertFormTypePicker(props: {
    id: string;
    value: string;
    compatible?: (code: string) => boolean;
    onChange: (value: string) => void;
    required?: boolean;
    describedBy?: string;
    invalid?: boolean;
}) {
    const scope = useApiKeyStore(store => store.apiKeyUpdatedAt);

    return <AlertFormTypePickerBody {...props} key={scope} />;
}

function AlertFormTypePickerBody({
    compatible,
    describedBy,
    id,
    invalid,
    onChange,
    required,
    value,
}: {
    id: string;
    value: string;
    compatible?: (code: string) => boolean;
    onChange: (value: string) => void;
    required?: boolean;
    describedBy?: string;
    invalid?: boolean;
}) {
    const [open, setOpen] = React.useState(false);

    const [forms, setForms] = React.useState<ReadonlyArray<FormChoice>>([]);

    const selected = alertFormTypesOf(value);

    const options = [
        ...new Map(
            forms.filter(form => selected.includes(form.form) || !compatible || compatible(form.form)).map(form => [
                form.form,
                {
                    label: `${form.form} · ${form.description}`,
                    value: form.form,
                },
            ]),
        ).values(),
        ...selected.filter(code => !forms.some(form => form.form === code)).map((code) => {
            const base = normalizeFilingFormType(code);

            const matching = forms.find(form => normalizeFilingFormType(form.form) === base);

            return { label: matching ? `${code} · ${matching.description}` : code, value: code };
        }),
    ];

    return (
        <div className="flex flex-col gap-1">
            <DropdownMultiSelect
                aria-describedby={describedBy}
                aria-invalid={invalid}
                aria-label="Form types"
                aria-required={required}
                canAddCustom={compatible}
                className="w-fit max-w-full self-start"
                id={id}
                onAddCustom={(query) => {
                    const code = query.trim().replace(/\s+/gu, " ").toUpperCase();

                    onChange([...new Set([code, ...selected])].join("\n"));
                }}
                onOpenChange={setOpen}
                onValueChange={next => onChange(next.join("\n"))}
                options={options}
                placeholder="Choose form types"
                searchable
                value={selected}
            >
                {open ? <FormCatalogPages compatible={compatible} onLoaded={setForms} /> : null}
            </DropdownMultiSelect>
            <p className="text-muted-foreground text-xs">
                Credits per catalog page:
                {" "}
                {OPERATIONS.listFormCatalog.credits}
                .
            </p>
        </div>
    );
}
