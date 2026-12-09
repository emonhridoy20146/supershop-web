/**
 * "Place a legal hold" on a record's own page (VAT-21): the form's address for that record. A
 * leaf, so every page that offers the action loads only this.
 */
import type { LegalHoldDocumentType, LegalHoldSubject } from "@supershop/shared";
import { Lock } from "lucide-react";
import { useRouter } from "next/navigation";
import type { HeaderAction } from "@/components/page-header";
import { useSession } from "@/features/auth/session";

export const LEGAL_HOLDS_PATH = "/compliance/legal-holds";

/** A record a "Place a legal hold" action on its own page hands to the form. */
export interface HoldPrefill {
  readonly subjectType: Exclude<LegalHoldSubject, "business">;
  readonly documentType: LegalHoldDocumentType | null;
  readonly subject: { readonly id: string; readonly label: string };
}

/** The form's address for one record, from the record's own page. */
export function newHoldHref(prefill: HoldPrefill): string {
  const params = new URLSearchParams({
    subjectType: prefill.subjectType,
    subjectId: prefill.subject.id,
    label: prefill.subject.label,
  });
  if (prefill.documentType) params.set("documentType", prefill.documentType);
  return `${LEGAL_HOLDS_PATH}/new?${params.toString()}`;
}

/**
 * The header action for a record's own page, for those who may place holds; none for anyone
 * else. Call it before the page's loading return; use the function it gives once the record is in.
 */
export function useLegalHoldActions(): (prefill: HoldPrefill) => HeaderAction[] {
  const { can } = useSession();
  const router = useRouter();
  const canManage = can("legal_hold.manage");
  return (prefill) =>
    canManage
      ? [
          {
            label: "Place a legal hold",
            icon: Lock,
            onSelect: () => router.push(newHoldHref(prefill)),
          },
        ]
      : [];
}
