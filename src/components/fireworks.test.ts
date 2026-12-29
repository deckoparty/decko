import { describe, expect, it } from "vitest";
import { isNewYear } from "./Fireworks";

describe("isNewYear", () => {
	it("1월 1일 0시부터 10일 23시 59분까지", () => {
		expect(isNewYear(new Date(2027, 0, 1, 0, 0))).toBe(true);
		expect(isNewYear(new Date(2027, 0, 10, 23, 59))).toBe(true);
	});

	it("그 앞뒤와 다른 달은 아니다", () => {
		expect(isNewYear(new Date(2026, 11, 31, 23, 59))).toBe(false);
		expect(isNewYear(new Date(2027, 0, 11))).toBe(false);
		expect(isNewYear(new Date(2027, 1, 1))).toBe(false);
	});
});
