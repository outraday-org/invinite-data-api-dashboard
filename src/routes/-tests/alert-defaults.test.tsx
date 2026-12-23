// @vitest-environment jsdom
import {
    cleanup,
    fireEvent,
    render,
    screen,
    within,
} from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";

import type { AlertType } from "@/lib/api/types";

import { AlertFormView, FieldInput } from "@/components/alerts/alert-form-view";
import { AlertStructuredValue, schemaMember } from "@/components/alerts/alert-structured-value";
import { emptyAlertForm, toCreateBody } from "@/lib/alerts/alert-form";
import {
    conditionFieldsFor,
    triggerFieldsFor,
} from "@/lib/alerts/condition-fields";
import { ALERT_TYPE_FIELDS } from "@/lib/api/operations.gen";

// The catalogued pickers (8-K items on a filing form) name codes through the reference cache; bare codes here.
vi.mock("@/lib/reference/catalog-labels", async importOriginal => ({
    ...await importOriginal<object>(),
    useDividendTypeNames: () => (code: string) => code,
    useFilingItemNames: () => (code: string) => code,
    useHaltReasonNames: () => (code: string) => code,
    useInsiderTransactionCodeNames: () => (code: string) => code,
}));

const specOf = (
    type: AlertType,
    group: "condition" | "trigger",
    name: string,
) => {
    const spec = (
        group === "condition"
            ? conditionFieldsFor(type)
            : triggerFieldsFor(type)
    ).find(field => field.name === name);

    if (!spec)
        throw new Error(`Missing fixture field ${type}.${group}.${name}`);

    return spec;
};

afterEach(cleanup);

describe("display-only alert defaults", () => {
    it("checks Detected as the actual filing default and explains stages in a clicked popup", async () => {
        const change = vi.fn();

        render(
            <FieldInput
                alertType="filing"
                fieldKey="condition.stage"
                onChange={change}
                spec={specOf("filing", "condition", "stage")}
                value={undefined}
            />,
        );

        expect(screen.getByRole("button", { name: "Stage" })).toHaveTextContent(
            "Detected",
        );

        fireEvent.click(screen.getByRole("button", { name: "Stage" }));

        const detected = await screen.findByRole("menuitemradio", {
            name: "Detected (as the SEC publishes it)",
        });

        expect(detected).toHaveAttribute("aria-checked", "true");

        fireEvent.click(detected);

        expect(change).not.toHaveBeenCalled();

        fireEvent.click(screen.getByRole("button", { name: "About Stage" }));

        // The same help is the field's hidden description: look at the popup.
        const popup = await screen.findByRole("dialog", { name: "About Stage" });

        for (const text of ["A saved alert with no stage uses Detected.", "fires as soon as the filing appears in the SEC feed", "covered by that processing"]) expect(popup).toHaveTextContent(text);

        expect(change).not.toHaveBeenCalled();
    });

    it("shows the actual amendments default, while preserving an explicit false", () => {
        const change = vi.fn();

        const view = render(
            <FieldInput
                alertType="filing"
                fieldKey="condition.include_amendments"
                onChange={change}
                spec={specOf("filing", "condition", "include_amendments")}
                value={undefined}
            />,
        );

        expect(
            screen.getByRole("checkbox", { name: "Include amendments" }),
        ).toBeChecked();

        view.rerender(
            <FieldInput
                alertType="filing"
                fieldKey="condition.include_amendments"
                onChange={change}
                spec={specOf("filing", "condition", "include_amendments")}
                value="false"
            />,
        );

        expect(
            screen.getByRole("checkbox", { name: "Include amendments" }),
        ).not.toBeChecked();

        expect(change).not.toHaveBeenCalled();
    });

    it("uses published keyword defaults but requires a real price operator selection", async () => {
        const change = vi.fn();

        const view = render(
            <FieldInput
                alertType="news_keyword"
                fieldKey="condition.scope"
                onChange={change}
                spec={specOf("news_keyword", "condition", "scope")}
                value={undefined}
            />,
        );

        expect(screen.getByRole("button", { name: "Scope" })).toHaveTextContent(
            "Headline",
        );

        view.unmount();

        render(
            <FieldInput
                alertType="price"
                fieldKey="condition.operator"
                onChange={change}
                spec={specOf("price", "condition", "operator")}
                value={undefined}
            />,
        );

        expect(
            screen.getByRole("button", { name: "Operator" }),
        ).toHaveTextContent("Select operator");

        fireEvent.click(screen.getByRole("button", { name: "Operator" }));

        const options = await screen.findAllByRole("menuitemradio");

        expect(
            options.every(
                option => option.getAttribute("aria-checked") !== "true",
            ),
        ).toBe(true);

        expect(
            screen.queryByRole("menuitemradio", { name: "Not set" }),
        ).toBeNull();

        expect(change).not.toHaveBeenCalled();
    });

    it("keeps Any available to clear an explicit optional filter that has no fixed API default", async () => {
        const change = vi.fn();

        render(
            <FieldInput
                alertType="ipo_stage"
                fieldKey="condition.is_spac"
                onChange={change}
                spec={specOf("ipo_stage", "condition", "is_spac")}
                value="true"
            />,
        );

        fireEvent.click(screen.getByRole("button", { name: "SPAC" }));

        fireEvent.click(
            await screen.findByRole("menuitemradio", { name: "Any" }),
        );

        expect(change).toHaveBeenCalledWith("");
    });

    it("shows Every time, zero extra cooldown and Unlimited without materializing them", () => {
        const change = vi.fn();

        const view = render(
            <>
                <FieldInput
                    alertType="filing"
                    fieldKey="trigger.mode"
                    onChange={change}
                    spec={specOf("filing", "trigger", "mode")}
                    value={undefined}
                />
                <FieldInput
                    alertType="filing"
                    fieldKey="trigger.cooldown_seconds"
                    onChange={change}
                    spec={specOf("filing", "trigger", "cooldown_seconds")}
                    value={undefined}
                />
                <FieldInput
                    alertType="filing"
                    fieldKey="trigger.max_fires"
                    onChange={change}
                    spec={specOf("filing", "trigger", "max_fires")}
                    value={undefined}
                />
            </>,
        );

        expect(screen.getByRole("button", { name: "Mode" })).toHaveTextContent(
            "Every time",
        );

        expect(screen.getByLabelText("Cooldown (seconds)")).toHaveAttribute(
            "placeholder",
            "0",
        );

        expect(screen.getByLabelText("Max fires")).toHaveAttribute(
            "placeholder",
            "Unlimited",
        );

        view.unmount();

        render(
            <AlertFormView
                errors={{}}
                mode="create"
                onChange={change}
                onSubmit={() => undefined}
                pending={{ check: false, submit: false }}
                state={{ ...emptyAlertForm("filing"), trigger: { mode: "once" } }}
                templates={{ data: [], error: null, isLoading: false }}
            />,
        );

        expect(screen.queryByLabelText("Max fires")).toBeNull();

        expect(change).not.toHaveBeenCalled();
    });

    it("keeps weekly timezone explicit even though optional countdown timezone defaults to New York", () => {
        const change = vi.fn();

        const view = render(
            <FieldInput
                alertType="event_countdown"
                fieldKey="condition.timezone"
                onChange={change}
                spec={specOf("event_countdown", "condition", "timezone")}
                value={undefined}
            />,
        );

        expect(
            screen.getByRole("button", { name: "Time zone" }),
        ).toHaveTextContent("America/New_York");

        view.unmount();

        const initial = emptyAlertForm("filing");

        render(
            <AlertFormView
                errors={{}}
                mode="create"
                onChange={change}
                onSubmit={() => undefined}
                pending={{ check: false, submit: false }}
                state={{
                    ...initial,
                    window: { ...initial.window, type: "weekly" },
                }}
                templates={{ data: [], error: null, isLoading: false }}
            />,
        );

        expect(
            screen.getByRole("button", { name: "Time zone" }),
        ).toHaveTextContent("Select a time zone");

        expect(
            screen.getByRole("button", { name: "Time zone" }),
        ).toHaveAttribute("aria-required", "true");

        expect(change).not.toHaveBeenCalled();
    });

    it("projects schema false and zero in structured controls, but never repairs a malformed evaluation object", () => {
        const change = vi.fn();

        const view = render(
            <AlertStructuredValue
                alertType="script"
                id="bool"
                label="Flag"
                onChange={change}
                path="condition.inputs.flag"
                required
                schema={{ default: false, type: "boolean" }}
                value={undefined}
            />,
        );

        expect(screen.getByRole("button", { name: "Flag" })).toHaveTextContent(
            "No",
        );

        view.unmount();

        const zero = render(
            <AlertStructuredValue
                alertType="script"
                id="zero"
                label="Zero choice"
                onChange={change}
                path="condition.inputs.zero"
                required
                schema={{ default: 0, enum: [0, 1], type: "number" }}
                value={undefined}
            />,
        );

        expect(
            screen.getByRole("button", { name: "Zero choice" }),
        ).toHaveTextContent("0");

        zero.unmount();

        const schema = {
            oneOf: [
                {
                    properties: {
                        kind: { enum: ["bar_close"], type: "string" },
                    },
                    required: ["kind"],
                    type: "object",
                },
                {
                    properties: {
                        kind: { enum: ["pre_close"], type: "string" },
                    },
                    required: ["kind"],
                    type: "object",
                },
            ],
        };

        const malformed = render(
            <AlertStructuredValue
                alertType="script"
                id="evaluation"
                label="Evaluation"
                onChange={change}
                path="condition.evaluation"
                schema={schema}
                value={{}}
            />,
        );

        expect(screen.queryByText("At bar close")).toBeNull();

        expect(
            screen.getByRole("button", { name: "Evaluation variant" }),
        ).toHaveTextContent("Choose a configuration");

        malformed.unmount();

        render(
            <AlertStructuredValue
                alertType="script"
                id="evaluation"
                label="Evaluation"
                onChange={change}
                path="condition.evaluation"
                schema={schema}
                value={undefined}
            />,
        );

        expect(screen.getByText("At bar close")).toBeInTheDocument();

        expect(change).not.toHaveBeenCalled();
    });

    it("projects the flat producer Evaluation default through its actual control without writing it", async () => {
        const change = vi.fn();

        const schema = schemaMember(ALERT_TYPE_FIELDS.script.requestSchema, "properties", "condition", "properties", "evaluation");

        render(
            <AlertStructuredValue
                alertType="script"
                id="evaluation"
                label="Evaluation"
                onChange={change}
                path="condition.evaluation"
                schema={schema}
                value={undefined}
            />,
        );

        const trigger = screen.getByRole("button", { name: "Evaluate" });

        expect(trigger).toHaveTextContent("bar close");

        expect(screen.queryByRole("button", { name: "Configure" })).toBeNull();

        expect(change).not.toHaveBeenCalled();

        fireEvent.click(trigger);

        expect(await screen.findByRole("menuitemradio", { name: "bar close" })).toHaveAttribute("aria-checked", "true");

        fireEvent.click(screen.getByRole("menuitemradio", { name: "pre close" }));

        expect(change).toHaveBeenCalledExactlyOnceWith({ kind: "pre_close" });
    });

    it("preserves explicit null and unknown enum values instead of applying a default", () => {
        const change = vi.fn();

        const view = render(
            <AlertStructuredValue
                id="unknown"
                label="Unknown mode"
                onChange={change}
                required
                schema={{ default: "a", enum: ["a", "b"], type: "string" }}
                value="legacy"
            />,
        );

        expect(
            screen.getByRole("button", { name: "Unknown mode" }),
        ).toHaveTextContent("legacy");

        view.unmount();

        render(
            <AlertStructuredValue
                id="null"
                label="Null flag"
                onChange={change}
                schema={{ default: true, type: "boolean" }}
                value={null}
            />,
        );

        expect(
            screen.getByRole("button", { name: "Null flag" }),
        ).toHaveTextContent("No value");

        expect(change).not.toHaveBeenCalled();
    });

    it("renders one subject-led summary and orders responsive layout by available form width", () => {
        const change = vi.fn();

        const state = {
            ...emptyAlertForm("filing"),
            condition: { form_types: "8-K" },
        };

        const before = toCreateBody(state);

        const { container } = render(
            <AlertFormView
                errors={{}}
                mode="create"
                onChange={change}
                onSubmit={() => undefined}
                pending={{ check: false, submit: false }}
                state={state}
                templates={{ data: [], error: null, isLoading: false }}
            />,
        );

        expect(screen.getAllByTestId("alert-form-summary")).toHaveLength(1);

        expect(
            within(screen.getByTestId("alert-form-summary")).getByText(
                "Every matching event",
            ),
        ).toBeInTheDocument();

        expect(
            within(screen.getByTestId("alert-form-summary")).getByText(
                "All matching filers",
            ),
        ).toBeInTheDocument();

        expect(container.querySelector("form")?.className).toContain(
            "@min-[48rem]/alert-form:grid-cols",
        );

        expect(
            container.querySelector("[data-slot=\"form-section\"]")?.className,
        ).toContain("@min-[64rem]/alert-form:grid-cols");

        expect(
            container.querySelector("form")?.parentElement?.className,
        ).toContain("@container/alert-form");

        expect(toCreateBody(state)).toEqual(before);

        expect(before.body?.condition).not.toHaveProperty("stage");

        expect(before.body?.condition).not.toHaveProperty("include_amendments");

        expect(change).not.toHaveBeenCalled();
    });
});
