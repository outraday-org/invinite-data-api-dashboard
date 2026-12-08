// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen, within } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";

import type { ScriptOptions } from "@/components/alerts/alert-form-pickers";

import { declaredInputsOf, ReferenceCodePicker, ScriptInputsFields, ScriptVersionPicker, webhookIdsOf, WebhookPicker, withInput } from "@/components/alerts/alert-form-pickers";
import { AlertFormView } from "@/components/alerts/alert-form-view";
import { emptyAlertForm, toCreateBody } from "@/lib/alerts/alert-form";
import { SCRIPT_FIXTURE, SCRIPT_V1_ERROR, SCRIPT_V2_OK, TEMPLATES_FIXTURE } from "@/lib/alerts/alerts-fixtures";
import { manifestInputs } from "@/lib/alerts/scripts";
import { WEBHOOK_ACTIVE, WEBHOOK_DISABLED } from "@/lib/alerts/webhooks-fixtures";

vi.mock("@/lib/api/queries", () => ({ WEBHOOK_QUERY_KEYS: { list: [] } }));

vi.mock("@/lib/api/mutations", () => ({ useApiMutation: () => ({ isPending: false, mutateAsync: vi.fn() }), useIdempotencyKey: () => ({ keyFor: vi.fn(), settle: vi.fn() }) }));

afterEach(cleanup);

const webhooks = { data: [WEBHOOK_ACTIVE, WEBHOOK_DISABLED], error: null, isLoading: false };

const scriptOptions = (patch: Partial<ScriptOptions> = {}): ScriptOptions => ({
    error: null,
    isLoading: false,
    onScript: vi.fn(),
    scriptId: SCRIPT_FIXTURE.id,
    scripts: [SCRIPT_FIXTURE],
    versions: [SCRIPT_V2_OK, SCRIPT_V1_ERROR],
    ...patch,
});

describe("webhook picker", () => {
    it("picks and unpicks into the form's id text; a disabled webhook says so; an unlisted id stays as a chip", () => {
        const onChange = vi.fn();

        render(<WebhookPicker onChange={onChange} options={webhooks} value={`whk_gone\n${WEBHOOK_DISABLED.id}`} />);

        expect(screen.getByText(/Disabled: deliveries stop/)).toBeInTheDocument();

        fireEvent.click(screen.getByRole("checkbox", { name: WEBHOOK_ACTIVE.description ?? WEBHOOK_ACTIVE.url }));

        expect(onChange).toHaveBeenLastCalledWith(`whk_gone\n${WEBHOOK_DISABLED.id}\n${WEBHOOK_ACTIVE.id}`);

        fireEvent.click(screen.getByRole("button", { name: "Remove whk_gone" }));

        expect(onChange).toHaveBeenLastCalledWith(WEBHOOK_DISABLED.id);

        expect(screen.getByText("2 of 10 picked.")).toBeInTheDocument();
    });

    it("at 10 picked the others cannot be added", () => {
        const ten = Array.from({ length: 10 }, (_, at) => `whk_${at}`).join("\n");

        render(<WebhookPicker onChange={vi.fn()} options={{ ...webhooks, onNew: vi.fn() }} value={ten} />);

        expect(screen.getByRole("checkbox", { name: WEBHOOK_ACTIVE.description ?? WEBHOOK_ACTIVE.url })).toBeDisabled();

        expect(screen.getByRole("button", { name: "New webhook…" })).toBeDisabled();

        expect(webhookIdsOf(ten)).toHaveLength(10);
    });

    it("the form sends the picked ids as before (toCreateBody unchanged)", () => {
        const state = { ...emptyAlertForm("filing"), condition: { form_types: "10-K" }, webhookIds: [WEBHOOK_ACTIVE.id, WEBHOOK_DISABLED.id].join("\n") };

        expect(toCreateBody(state).body!.webhook_ids).toEqual([WEBHOOK_ACTIVE.id, WEBHOOK_DISABLED.id]);
    });
});

describe("script version picker", () => {
    it("offers the picked script's compiled versions only", async () => {
        render(<ScriptVersionPicker id="sv" onChange={vi.fn()} options={scriptOptions()} value="" />);

        fireEvent.click(screen.getByRole("button", { name: "Script version" }));

        const items = within(await screen.findByRole("menu")).getAllByRole("menuitemradio").map(option => option.textContent);

        expect(items).toEqual(["Pick a version", `Version 2 · ${SCRIPT_V2_OK.id}`]);
    });

    it("a version id the lists do not show is kept and named", () => {
        render(<ScriptVersionPicker id="sv" onChange={vi.fn()} options={scriptOptions()} value="scv_older" />);

        expect(screen.getByText(/Version scv_older is kept/)).toBeInTheDocument();
    });

    it("the version's declared inputs become fields writing the inputs JSON; empty = the default", () => {
        const inputs = manifestInputs(SCRIPT_V2_OK.manifest);

        expect(declaredInputsOf(scriptOptions(), SCRIPT_V2_OK.id)).toEqual(inputs);

        expect(withInput("", inputs[0], "12")).toBe(JSON.stringify({ fast: 12 }, null, 2));

        expect(withInput(JSON.stringify({ fast: 12, slow: 30 }), inputs[0], "")).toBe(JSON.stringify({ slow: 30 }, null, 2));

        expect(withInput(JSON.stringify({ fast: 12 }), inputs[0], "")).toBe("");

        const onChange = vi.fn();

        render(<ScriptInputsFields inputs={inputs} onChange={onChange} text={JSON.stringify({ slow: 30 })} />);

        expect(screen.getByLabelText("Slow length")).toHaveValue(30);

        fireEvent.change(screen.getByLabelText("fast"), { target: { value: "5" } });

        expect(JSON.parse(onChange.mock.lastCall?.[0] as string)).toEqual({ fast: 5, slow: 30 });
    });

    it("shows exact-version alert titles while checking and saving the original IDs", () => {
        const [id] = SCRIPT_V2_OK.alert_ids;

        const version = { ...SCRIPT_V2_OK, manifest: { alertConditions: { [id]: { title: "Momentum crossing" } } } };

        const state = { ...emptyAlertForm("script"), condition: { alert_ids: "orphan", script_version_id: version.id } };

        const onChange = vi.fn();

        render(
            <AlertFormView
                errors={{}}
                mode="create"
                onChange={onChange}
                onSubmit={vi.fn()}
                pending={{ check: false, submit: false }}
                scriptOptions={scriptOptions({ verifiedVersions: new Map([[version.id, version]]) })}
                state={state}
                templates={{ data: [], error: null, isLoading: false }}
                webhookOptions={webhooks}
            />,
        );

        expect(screen.getByRole("checkbox", { name: "orphan (not in this version)" })).toBeChecked();

        const option = screen.getByRole("checkbox", { name: "Momentum crossing" });

        expect(option).not.toBeChecked();

        fireEvent.click(option);

        expect(onChange).toHaveBeenLastCalledWith({ ...state, condition: { ...state.condition, alert_ids: `orphan\n${id}` } });
    });

    it("in the form: a script alert shows the pickers instead of the id / JSON fields", () => {
        const state = { ...emptyAlertForm("script"), condition: { script_version_id: SCRIPT_V2_OK.id } };

        render(
            <AlertFormView
                errors={{}}
                mode="create"
                onChange={vi.fn()}
                onSubmit={vi.fn()}
                pending={{ check: false, submit: false }}
                scriptOptions={scriptOptions()}
                state={state}
                templates={{ data: TEMPLATES_FIXTURE.data, error: null, isLoading: false }}
                webhookOptions={webhooks}
            />,
        );

        expect(screen.getByTestId("script-version-picker")).toBeInTheDocument();

        expect(screen.getByTestId("script-input-fields")).toBeInTheDocument();

        expect(screen.getByTestId("webhook-picker")).toBeInTheDocument();

        expect(screen.queryByLabelText("Script version id")).toBeNull();
    });
});

describe("catalog-labelled reference codes", () => {
    it("named dividend/halt options still emit the exact schema code", async () => {
        const onChange = vi.fn();

        render(<ReferenceCodePicker codes={["CD", "SC"]} label="Dividend types" labelOf={code => code === "CD" ? "Regular cash" : "Special cash"} onChange={onChange} value={[]} />);

        fireEvent.click(screen.getByRole("button", { name: "Dividend types" }));

        fireEvent.click(await screen.findByRole("menuitemcheckbox", { name: "CD · Regular cash" }));

        expect(onChange).toHaveBeenCalledWith(["CD"]);
    });

    it("without catalog labels, the code remains a usable option", async () => {
        render(<ReferenceCodePicker codes={["T1"]} label="Reason codes" labelOf={code => code} onChange={vi.fn()} value={["T1"]} />);

        fireEvent.click(screen.getByRole("button", { name: "Reason codes" }));

        expect(await screen.findByRole("menuitemcheckbox", { name: "T1" })).toBeChecked();
    });
});
