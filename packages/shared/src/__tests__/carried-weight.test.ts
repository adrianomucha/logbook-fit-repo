import { describe, it, expect } from "vitest";
import { carriedWeight } from "../workout-execution";
import type { WorkoutSetCompletion } from "../types/api";

const set = (setNumber: number, actualWeight: number | null): WorkoutSetCompletion => ({
  id: `s${setNumber}`,
  setNumber,
  completed: actualWeight != null,
  actualWeight,
  actualReps: null,
  completedAt: null,
});

describe("carriedWeight", () => {
  it("is null when nothing before the set has a weight", () => {
    expect(carriedWeight([], 2)).toBeNull();
    expect(carriedWeight([set(1, null)], 2)).toBeNull();
  });

  it("takes the weight from the nearest earlier set", () => {
    expect(carriedWeight([set(1, 60), set(2, 70)], 3)).toBe(70);
    expect(carriedWeight([set(2, 70), set(1, 60)], 3)).toBe(70);
  });

  it("skips earlier sets without a weight", () => {
    expect(carriedWeight([set(1, 60), set(2, null)], 3)).toBe(60);
  });

  it("never looks at the set itself or later ones", () => {
    expect(carriedWeight([set(2, 70), set(3, 80)], 2)).toBeNull();
  });
});
