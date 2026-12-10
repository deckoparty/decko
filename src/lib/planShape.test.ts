import { describe, expect, it } from "vitest";
import { isPro, normPlan } from "./planShape";

describe("요금제 (planShape)", () => {
	it("모르는 값은 무료로 읽는다", () => {
		expect(normPlan(undefined)).toEqual({ pro: false, until: 0 });
		expect(normPlan({ pro: "yes", until: "x" })).toEqual({ pro: false, until: 0 });
	});
	it("기한이 지난 Pro 는 무료로 본다", () => {
		expect(isPro({ pro: true, until: 2000 }, 1000)).toBe(true);
		expect(isPro({ pro: true, until: 1000 }, 2000)).toBe(false);
		expect(isPro({ pro: false, until: 9e15 }, 0)).toBe(false);
	});
});
