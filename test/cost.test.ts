import { expect, test } from "vitest";
import { cost } from "../src/harness/cost.ts";
import { usage } from "./events.ts";

test("cached input is billed at the cached rate, the rest at the input rate", () => {
    expect(cost("gpt-6.1-terra", usage(1000, 200, 100))).toBeCloseTo(0.00131, 10);
});
