import { describe, expect, it } from "vitest";
import { registerDocumentHref, registerRowNote } from "./register-model";

describe("sales register rows", () => {
  it("open the document they come from", () => {
    expect(registerDocumentHref({ documentType: "sale", documentId: "a" })).toBe("/sales/a");
    expect(registerDocumentHref({ documentType: "sale_return", documentId: "b" })).toBe(
      "/sales/returns/b",
    );
    expect(registerDocumentHref({ documentType: "transfer", documentId: "c" })).toBe(
      "/inventory/transfers/c",
    );
    expect(registerDocumentHref({ documentType: "ad_bill", documentId: "d" })).toBe(
      "/accounting/ad-bills/d",
    );
  });

  it("say what a row is when it is not a plain sale", () => {
    expect(registerRowNote({ documentType: "sale", kind: "sale" })).toBeNull();
    expect(registerRowNote({ documentType: "sale_return", kind: "return" })).toBe("Return");
    expect(registerRowNote({ documentType: "transfer", kind: "sale" })).toBe("Transfer");
    expect(registerRowNote({ documentType: "ad_bill", kind: "sale" })).toBe("Ad bill");
    expect(registerRowNote({ documentType: "ad_bill", kind: "return" })).toBe("Ad bill cancelled");
  });
});
