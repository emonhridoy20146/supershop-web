import type { Metadata } from "next";
import { RequirePermission } from "@/features/auth/require-permission";
import { TerminalsList } from "@/features/settings/terminals";

export const metadata: Metadata = { title: "Terminals" };

export default function Page() {
  return (
    <RequirePermission anyOf={["terminal.view"]}>
      <TerminalsList />
    </RequirePermission>
  );
}
