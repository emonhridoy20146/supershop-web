import type { Metadata } from "next";
import { SopLibrary } from "@/features/assistant/sops";
import { RequirePermission } from "@/features/auth/require-permission";

export const metadata: Metadata = { title: "SOP library" };

export default function Page() {
  return (
    <RequirePermission anyOf={["assistant.use"]}>
      <SopLibrary />
    </RequirePermission>
  );
}
