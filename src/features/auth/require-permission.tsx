"use client";

import type { Permission } from "@supershop/shared";
import { Lock } from "lucide-react";
import type { ReactNode } from "react";
import { EmptyState } from "@/components/states";
import { useSession } from "./session";

/** Shows a screen only to people holding one of the permissions; the API enforces regardless. */
export function RequirePermission({
  anyOf,
  children,
}: {
  anyOf: readonly Permission[];
  children: ReactNode;
}) {
  const { canAny } = useSession();
  if (!canAny(...anyOf)) {
    return (
      <EmptyState
        icon={Lock}
        title="You do not have access to this screen"
        description="Ask the owner if you need it for your work."
      />
    );
  }
  return <>{children}</>;
}
