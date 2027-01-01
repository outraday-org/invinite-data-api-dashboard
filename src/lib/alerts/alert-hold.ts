import type { Alert, AlertHold } from "@/lib/api/types";

/**
 * Whether an alert waits for history (`hold`, Data API 21.7.0). Only an `active` alert does: every other status can
 * carry an old stored hold. `false` never means "enough history": after a create the API may not have checked yet. An
 * older API sends no `hold` at all.
 */
export function isHeld<T extends Pick<Alert, "status"> & { hold?: Alert["hold"] }>(alert: T): alert is T & { hold: AlertHold } {
    return alert.status === "active" && alert.hold != null;
}
