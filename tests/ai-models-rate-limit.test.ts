import assert from "node:assert/strict";
import { describe, it } from "node:test";
import {
  PRACTICE_MODEL,
  SOLVER_MODEL,
  parseVisionDetail,
} from "../lib/ai-models.ts";
import { SCAN_READ_DAILY_LIMITS } from "../lib/constants.ts";

describe("model defaults", () => {
  it("keeps the solver on gpt-5.4-mini and practice on gpt-5.4-nano", () => {
    if (!process.env.SOLVER_MODEL?.trim()) {
      assert.equal(SOLVER_MODEL, "gpt-5.4-mini");
    }

    if (!process.env.PRACTICE_MODEL?.trim()) {
      assert.equal(PRACTICE_MODEL, "gpt-5.4-nano");
    }
  });
});

describe("vision detail", () => {
  it("defaults unknown values to auto", () => {
    assert.equal(parseVisionDetail(undefined), "auto");
    assert.equal(parseVisionDetail("HIGH"), "auto");
    assert.equal(parseVisionDetail("high"), "high");
    assert.equal(parseVisionDetail("low"), "low");
    assert.equal(parseVisionDetail("auto"), "auto");
  });
});

describe("scan-read daily limits", () => {
  it("caps free photo reads at 20 signed-in and 10 guest", () => {
    assert.equal(SCAN_READ_DAILY_LIMITS.signedIn, 20);
    assert.equal(SCAN_READ_DAILY_LIMITS.guest, 10);
  });
});
