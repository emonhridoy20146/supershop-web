import { describe, expect, it } from "vitest";
import { summaryLabel } from "./import-wizard";

describe("import summary labels", () => {
  it("turns summary keys into sentence-case labels", () => {
    expect(summaryLabel("productsCreated")).toBe("Products created");
    expect(summaryLabel("valuePaisa")).toBe("Stock value");
    expect(summaryLabel("lines")).toBe("Lines");
  });
});
