import * as React from "react";

import type { V2FormCatalogResponse } from "@/lib/api/types";

import { Button } from "@/components/ui/button";
import { DropdownMultiSelect } from "@/components/ui/dropdown-select";
import { OPERATIONS } from "@/lib/api/operations.gen";
import { useFormCatalogInfinite } from "@/lib/api/queries";
import { useApiKeyStore } from "@/lib/stores/api-key-store";

type FormChoice = V2FormCatalogResponse["data"][number];

/** Form names may contain spaces; only commas and newlines separate values. */
export const alertFormTypesOf = (text: string): Array<string> => [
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

/** Closed forms mount no catalog query. Selected and custom codes remain removable before the catalog loads. */
export function AlertFormTypePicker(props: {
    id: string;
    value: string;
    onChange: (value: string) => void;
    required?: boolean;
    describedBy?: string;
    invalid?: boolean;
}) {
    const scope = useApiKeyStore(store => store.apiKeyUpdatedAt);

    return <AlertFormTypePickerBody {...props} key={scope} />;
}

function AlertFormTypePickerBody({
    describedBy,
    id,
    invalid,
    onChange,
    required,
    value,
}: {
    id: string;
    value: string;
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
            forms.map(form => [
                form.form,
                {
                    label: `${form.form} · ${form.description}`,
                    value: form.form,
                },
            ]),
        ).values(),
    ];

    return (
        <div className="flex flex-col gap-1">
            <DropdownMultiSelect
                aria-describedby={describedBy}
                aria-invalid={invalid}
                aria-label="Form types"
                aria-required={required}
                className="w-fit max-w-full self-start"
                id={id}
                onAddCustom={(query) => {
                    const code = query
                        .trim()
                        .replace(/\s+/gu, " ")
                        .toUpperCase();

                    onChange([...new Set([code, ...selected])].join("\n"));
                }}
                onOpenChange={setOpen}
                onValueChange={next => onChange(next.join("\n"))}
                options={options}
                placeholder="Choose form types"
                searchable
                value={selected}
            >
                {open ? <FormCatalogPages onLoaded={setForms} /> : null}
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
