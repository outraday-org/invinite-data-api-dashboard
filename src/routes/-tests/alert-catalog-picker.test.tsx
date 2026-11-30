// @vitest-environment jsdom
import * as React from "react";
import {
    cleanup,
    fireEvent,
    render,
    screen,
    waitFor,
} from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { AlertFormTypePicker } from "@/components/alerts/alert-form-type-picker";
import { AlertMetricPicker } from "@/components/alerts/alert-metric-picker";
import { AlertTimeZonePicker } from "@/components/alerts/alert-time-zone-picker";
import { AlertStructuredValue } from "@/components/alerts/alert-structured-value";
import { emptyAlertForm, toCreateBody } from "@/lib/alerts/alert-form";
import { enumWords } from "@/lib/alerts/labels";
const controls = vi.hoisted(() => ({
    read: vi.fn(),
    next: vi.fn(),
    retry: vi.fn(),
    metricRead: vi.fn(),
    metricNext: vi.fn(),
    data: {
        pages: [
            {
                data: [
                    {
                        form: "SC 13D",
                        description: "Beneficial ownership",
                        family: "ownership",
                    },
                ],
            },
        ],
    },
    metricData: {
        pages: [
            {
                data: [
                    {
                        metric_id: "is_total_revenue",
                        name: "Revenue",
                        statement: "income-statement",
                        unit: "currency",
                        description: "Sales",
                    },
                    {
                        metric_id: "growth_revenue",
                        name: "Revenue",
                        statement: null,
                        unit: "percent",
                        description: "Year-on-year",
                    },
                    {
                        metric_id: "ratio_gross_margin",
                        name: "Gross margin",
                        statement: null,
                        unit: "percent",
                        description: "Ratio",
                    },
                    {
                        metric_id: "cagr_revenue",
                        name: "Revenue CAGR",
                        statement: null,
                        unit: "percent",
                        description: null,
                    },
                    {
                        metric_id: "seg_revenue",
                        name: "Segment revenue",
                        statement: null,
                        unit: "currency",
                        description: null,
                    },
                ],
            },
        ],
    },
    error: null as Error | null,
    hasNextPage: true,
}));
vi.mock("@/lib/api/queries", () => ({
    useMetricCatalogInfinite: (input: unknown) => {
        controls.metricRead(input);
        return {
            data: controls.metricData,
            error: null,
            hasNextPage: true,
            isLoading: false,
            isFetchingNextPage: false,
            isFetchNextPageError: false,
            fetchNextPage: controls.metricNext,
            refetch: controls.retry,
        };
    },
    useFormCatalogInfinite: (input: unknown) => {
        controls.read(input);
        return {
            data: controls.data,
            error: controls.error,
            hasNextPage: controls.hasNextPage,
            isLoading: false,
            isFetchingNextPage: false,
            isFetchNextPageError: false,
            fetchNextPage: controls.next,
            refetch: controls.retry,
        };
    },
}));
beforeEach(() => {
    vi.clearAllMocks();
    controls.data = {
        pages: [
            {
                data: [
                    {
                        form: "SC 13D",
                        description: "Beneficial ownership",
                        family: "ownership",
                    },
                ],
            },
        ],
    };
    controls.error = null;
    controls.hasNextPage = true;
});
afterEach(cleanup);
function Forms({ initial = "CUSTOM OLD" }: { initial?: string }) {
    const [value, setValue] = React.useState(initial);
    return (
        <>
            <AlertFormTypePicker id="forms" onChange={setValue} value={value} />
            <output aria-label="Wire forms">
                {JSON.stringify(
                    toCreateBody({
                        ...emptyAlertForm("filing"),
                        condition: { form_types: value },
                    }).body?.condition,
                )}
            </output>
        </>
    );
}
describe("alert catalog and choice controls", () => {
    it("loads the API catalog only on open, pages explicitly, and keeps saved unknown codes", async () => {
        const view = render(<Forms />);
        expect(controls.read).not.toHaveBeenCalled();
        fireEvent.click(screen.getByRole("button", { name: "Form types" }));
        const item = await screen.findByRole("menuitemcheckbox", {
            name: "SC 13D · Beneficial ownership",
        });
        expect(
            screen.getByRole("menuitemcheckbox", { name: "CUSTOM OLD" }),
        ).toHaveAttribute("aria-checked", "true");
        fireEvent.click(item);
        expect(
            screen.getByRole("status", { name: "Wire forms" }),
        ).toHaveTextContent('"SC 13D"');
        expect(
            screen.getByRole("status", { name: "Wire forms" }),
        ).toHaveTextContent('"CUSTOM OLD"');
        expect(controls.next).not.toHaveBeenCalled();
        expect(
            screen.getByText(/Search covers only loaded forms/),
        ).toBeInTheDocument();
        fireEvent.click(
            screen.getByRole("button", { name: "Load more forms" }),
        );
        expect(controls.next).toHaveBeenCalledTimes(1);
        controls.data = {
            pages: [
                ...controls.data.pages,
                {
                    data: [
                        {
                            form: "DEF 14A",
                            description: "Proxy",
                            family: "proxy",
                        },
                    ],
                },
            ],
        };
        controls.hasNextPage = false;
        view.rerender(<Forms />);
        expect(
            await screen.findByRole("menuitemcheckbox", {
                name: "DEF 14A · Proxy",
            }),
        ).toBeInTheDocument();
        expect(screen.getByText(/Loaded catalog complete/)).toBeInTheDocument();
    });
    it("filters forms and permits multiword custom codes without submitting the surrounding form", async () => {
        const submit = vi.fn();
        render(
            <form
                onSubmit={(event) => {
                    event.preventDefault();
                    submit();
                }}
            >
                <Forms initial="" />
            </form>,
        );
        fireEvent.click(screen.getByRole("button", { name: "Form types" }));
        const input = await screen.findByRole("textbox", {
            name: "Search Form types",
        });
        fireEvent.change(input, { target: { value: "def 14a" } });
        fireEvent.keyDown(input, { key: "Enter" });
        expect(submit).not.toHaveBeenCalled();
        expect(
            screen.getByRole("status", { name: "Wire forms" }),
        ).toHaveTextContent('{"form_types":["DEF 14A"]}');
        expect(
            screen.getByRole("menuitemcheckbox", { name: "DEF 14A" }),
        ).toHaveAttribute("aria-checked", "true");
    });
    it("catalog failures keep selected codes and provide explicit retry", async () => {
        controls.error = new Error("offline");
        render(<Forms />);
        fireEvent.click(screen.getByRole("button", { name: "Form types" }));
        expect(
            await screen.findByText(/Could not load the form catalog/),
        ).toBeInTheDocument();
        expect(
            screen.getByRole("menuitemcheckbox", { name: "CUSTOM OLD" }),
        ).toBeInTheDocument();
        fireEvent.click(screen.getByRole("button", { name: "Retry catalog" }));
        expect(controls.retry).toHaveBeenCalledTimes(1);
    });
    it("searches runtime time zones, retains aliases, and can clear a stored alias", async () => {
        const change = vi.fn();
        render(
            <AlertTimeZonePicker
                id="zone"
                onChange={change}
                value="US/Eastern"
            />,
        );
        fireEvent.click(screen.getByRole("button", { name: "Time zone" }));
        expect(
            await screen.findByRole("menuitemradio", { name: "US/Eastern" }),
        ).toHaveAttribute("aria-checked", "true");
        const search = screen.getByRole("textbox", {
            name: "Search time zones",
        });
        fireEvent.change(search, { target: { value: "New York" } });
        fireEvent.click(
            await screen.findByRole("menuitemradio", {
                name: "America/New_York",
            }),
        );
        expect(change).toHaveBeenCalledWith("America/New_York");
    });
    it("loads metric choices lazily, distinguishes growth/ratios, and preserves an unknown saved id", async () => {
        const change = vi.fn();
        render(
            <AlertMetricPicker
                id="metric"
                label="Metric id"
                onChange={change}
                value="old_metric_id"
            />,
        );
        expect(controls.metricRead).not.toHaveBeenCalled();
        expect(
            screen.getByText("Credits per catalog page: 1."),
        ).toBeInTheDocument();
        fireEvent.click(screen.getByRole("button", { name: "Metric id" }));
        expect(
            await screen.findByRole("menuitemradio", { name: "old_metric_id" }),
        ).toHaveAttribute("aria-checked", "true");
        expect(
            await screen.findByRole("menuitemradio", {
                name: "Income statement · Revenue · is_total_revenue",
            }),
        ).toBeInTheDocument();
        expect(
            screen.queryByRole("menuitemradio", { name: /cagr_revenue/ }),
        ).toBeNull();
        expect(
            screen.queryByRole("menuitemradio", { name: /seg_revenue/ }),
        ).toBeNull();
        expect(
            screen.getByText(/Search covers only loaded metrics/),
        ).toBeInTheDocument();
        expect(controls.metricNext).not.toHaveBeenCalled();
        fireEvent.click(
            screen.getByRole("button", { name: "Load more metrics" }),
        );
        expect(controls.metricNext).toHaveBeenCalledTimes(1);
        fireEvent.change(
            screen.getByRole("textbox", { name: "Search Metric id" }),
            { target: { value: "growth" } },
        );
        fireEvent.click(
            screen.getByRole("menuitemradio", {
                name: "Growth · Revenue · growth_revenue",
            }),
        );
        expect(change).toHaveBeenCalledWith("growth_revenue");
    });
    it("uses the metric catalog for a nested rule id without changing the surrounding rules", () => {
        render(
            <AlertStructuredValue
                id="rules-0-metric_id"
                label="Metric id"
                onChange={() => undefined}
                schema={{ type: "string" }}
                value="is_total_revenue"
            />,
        );
        expect(
            screen.getByRole("button", { name: "Metric id" }),
        ).toBeInTheDocument();
        expect(controls.metricRead).not.toHaveBeenCalled();
    });
    it("uses multi-selection for nested enum arrays while retaining unknown saved values", async () => {
        const change = vi.fn();
        render(
            <AlertStructuredValue
                id="days"
                label="Days"
                onChange={change}
                schema={{
                    type: "array",
                    items: { type: "string", enum: ["mo", "tu"] },
                }}
                value={["mo", "saved_day"]}
            />,
        );
        expect(screen.queryByRole("button", { name: "Add value" })).toBeNull();
        fireEvent.click(screen.getByRole("button", { name: "Days" }));
        fireEvent.click(
            await screen.findByRole("menuitemcheckbox", {
                name: enumWords("tu"),
            }),
        );
        expect(change).toHaveBeenCalledWith(["mo", "tu", "saved_day"]);
    });
    it("uses the same time-zone picker inside structured values", () => {
        render(
            <AlertStructuredValue
                id="schedule-timezone"
                label="Time zone"
                onChange={() => undefined}
                schema={{ type: "string" }}
                value="America/New_York"
            />,
        );
        expect(
            screen.getByRole("button", { name: "Time zone" }),
        ).toBeInTheDocument();
    });
});
