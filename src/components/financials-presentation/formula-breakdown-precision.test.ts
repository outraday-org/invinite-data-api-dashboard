import { describe, expect, it } from "vitest";

import { precisionPowerText } from "./formula-breakdown";

describe("disclosed precision (XBRL decimals)", () => {
    it("prints the power of ten a value is rounded to (FU3914: -6 was shown as 10^-6)", () => {
        expect(precisionPowerText(-6)).toBe("10^6");

        expect(precisionPowerText(2)).toBe("10^-2");

        expect(precisionPowerText(4)).toBe("10^-4");

        expect(precisionPowerText(0)).toBe("10^0");
    });
});
