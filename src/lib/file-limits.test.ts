import { describe, expect, it } from "vitest";
import { fileSizeProblem } from "./file-limits";

const ONE_MB = 1024 * 1024;

describe("fileSizeProblem", () => {
  it("lets a file up to the limit through", () => {
    expect(fileSizeProblem(null, ONE_MB)).toBeNull();
    expect(fileSizeProblem({ size: 0 }, ONE_MB)).toBeNull();
    expect(fileSizeProblem({ size: ONE_MB }, ONE_MB)).toBeNull();
  });

  it("refuses a larger one before it is sent, naming the limit", () => {
    expect(fileSizeProblem({ size: ONE_MB + 1 }, ONE_MB)).toBe(
      "The file is larger than 1 MB. Split it and upload each part.",
    );
    expect(fileSizeProblem({ size: 10 * ONE_MB + 1 }, 10 * ONE_MB)).toBe(
      "The file is larger than 10 MB. Split it and upload each part.",
    );
  });
});
