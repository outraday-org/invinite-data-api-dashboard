import { describe, expect, it } from "vitest";

import { isHeld } from "./alert-hold";
import { ALERT_HELD_ZONE, ALERT_PRICE } from "./alerts-fixtures";
import { ALERT_STATUSES } from "./labels";

describe("isHeld", () => {
    it("holds for an active alert with a hold only: every other status can carry an old one", () => {
        expect(ALERT_STATUSES.filter(status => isHeld({ ...ALERT_HELD_ZONE, status }))).toEqual(["active"]);

        expect(isHeld(ALERT_PRICE)).toBe(false);
    });

    it("accepts the answer of an older API without the field", () => {
        expect(isHeld({ status: "active" })).toBe(false);
    });
});
