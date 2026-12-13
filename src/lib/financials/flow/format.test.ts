import { describe, expect, it } from "vitest";

import { formatFlowAmount } from "./format";

describe("formatFlowAmount", () => {
    it.each([
        [10, "USD", "$10"],
        [-5, "USD", "-$5"],
        [10.75, "USD", "$10.75"],
        [-10.125, "USD", "-$10.125"],
        [0.00000001, "USD", "$0.00000001"],
        [1e-30, "USD", "$0.000000000000000000000000000001"],
        [10.75, "invalid", "10.75"],
        [10.75, "EUR", "€10.75"],
        [10.75, "", "10.75"],
    ])("preserves %s with reporting currency %s", (value, currency, expected) => {
        expect(formatFlowAmount(value, currency)).toBe(expected);
    });
});
