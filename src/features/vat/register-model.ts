import type { SalesRegisterDocumentType, SalesRegisterRowDto } from "@supershop/shared";
import { adBillHref } from "@/features/ad-bookings/bills-model";

/** VAT-03 (D-227): each sales-register row opens the document it comes from. */

const DOCUMENT_ROUTES: Readonly<Record<SalesRegisterDocumentType, (id: string) => string>> = {
  sale: (id) => `/sales/${id}`,
  sale_return: (id) => `/sales/returns/${id}`,
  transfer: (id) => `/inventory/transfers/${id}`,
  ad_bill: adBillHref,
};

export const registerDocumentHref = (
  row: Pick<SalesRegisterRowDto, "documentType" | "documentId">,
) => DOCUMENT_ROUTES[row.documentType](row.documentId);

/**
 * What marks a row that is not a plain sale: a return, a transfer to another legal entity, an ad
 * bill to a supplier, or a cancelled ad bill (an ad bill row of kind "return").
 */
export function registerRowNote(
  row: Pick<SalesRegisterRowDto, "documentType" | "kind">,
): string | null {
  if (row.documentType === "ad_bill")
    return row.kind === "return" ? "Ad bill cancelled" : "Ad bill";
  if (row.documentType === "transfer")
    return row.kind === "return" ? "Transfer reversed" : "Transfer";
  return row.kind === "return" ? "Return" : null;
}
