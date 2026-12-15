"use client";

import { lazy, Suspense, useState } from "react";
import { Button } from "@/components/ui/button";
import { DropdownMenu, DropdownMenuTrigger } from "@/components/ui/dropdown-menu";
import { Avatar } from "@/components/ui/misc";
import { useSession } from "@/features/auth/session";

// The menu's contents load the first time it opens, so no page carries them up front (05 §11).
const UserMenuContent = lazy(async () => ({
  default: (await import("./user-menu-content")).UserMenuContent,
}));

/** Account, theme, density, shortcuts and sign-out (05 §6 AppShell). */
export function UserMenu({ onShowShortcuts }: { onShowShortcuts: () => void }) {
  const { me } = useSession();
  const [open, setOpen] = useState(false);
  return (
    <DropdownMenu open={open} onOpenChange={setOpen}>
      <DropdownMenuTrigger asChild>
        <Button variant="ghost" size="icon" aria-label={`Account menu for ${me.user.name}`}>
          <Avatar name={me.user.name} />
        </Button>
      </DropdownMenuTrigger>
      {open ? (
        <Suspense fallback={null}>
          <UserMenuContent onShowShortcuts={onShowShortcuts} />
        </Suspense>
      ) : null}
    </DropdownMenu>
  );
}
