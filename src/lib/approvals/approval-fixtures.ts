import type { ChangeApproval } from "@/lib/api/types";

/** An alert update an assistant prepared, as `getChangeApproval` answers it. Tests only. */
export const APPROVAL_UPDATE: ChangeApproval = {
    body: { condition: { level: "275.5", op: "crosses_above", symbol: "AAPL" }, metadata: { desk: "tech" }, version: 4 },
    checked: "schema",
    created_at: "2026-12-23T10:00:00.000Z",
    credits: 0,
    current: { condition: { level: "250", op: "crosses_above", symbol: "AAPL" }, id: "alt_1", type: "price", version: 4 },
    effects: ["The listed fields replace the stored ones; the other fields stay."],
    expires_at: "2026-12-23T10:05:00.000Z",
    irreversible: false,
    operation_id: "updateAlert",
    path_params: { id: "alt_1" },
    preview_id: "chg_1",
    state: "pending",
    summary: "Change price alert alt_1: condition, metadata",
    version_check: { expected_version: 4, mode: "version" },
};

/** A permanent delete: no body, the object it hits. Tests only. */
export const APPROVAL_DELETE: ChangeApproval = {
    ...APPROVAL_UPDATE,
    body: null,
    effects: ["It stops firing and cannot be restored."],
    irreversible: true,
    operation_id: "deleteAlert",
    summary: "Delete price alert alt_1 permanently",
    version_check: { expected_version: null, mode: "no_version_check" },
};
