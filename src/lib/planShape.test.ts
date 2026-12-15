import { describe, expect, it } from "vitest";
import { normPlan } from "./planShape";

describe("요금제 (planShape)", () => {
	it("모르는 값은 무료로 읽는다", () => {
		expect(normPlan(undefined)).toEqual({ pro: false, until: 0 });
		expect(normPlan({ pro: "yes", until: "x" })).toEqual({ pro: false, until: 0 });
	});
	it("이전 버전의 기한과 상태를 바꾸지 않는다", () => {
		const prior = { pro: true, until: 2000 };
		expect(normPlan(prior)).toEqual(prior);
	});
});
