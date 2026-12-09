import type { Metadata } from "next";
import { RequirePermission } from "@/features/auth/require-permission";
import { ProcessingRegister } from "@/features/privacy/register";

export const metadata: Metadata = { title: "Processing register" };

export default function Page() {
  return (
    <RequirePermission anyOf={["privacy.view"]}>
      <ProcessingRegister />
    </RequirePermission>
  );
}
