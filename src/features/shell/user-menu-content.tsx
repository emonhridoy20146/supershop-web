"use client";

import { Keyboard, LogOut, Monitor, Moon, Rows3, Sun, UserRound } from "lucide-react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import {
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuRadioGroup,
  DropdownMenuRadioItem,
  DropdownMenuSeparator,
} from "@/components/ui/dropdown-menu";
import { useLogout } from "@/features/auth/api";
import { useSession } from "@/features/auth/session";
import { useDensity, useTheme, type Density, type ThemePreference } from "@/lib/preferences";

/** The account menu's contents, loaded the first time it opens (05 §11). */
export function UserMenuContent({ onShowShortcuts }: { onShowShortcuts: () => void }) {
  const { me } = useSession();
  const router = useRouter();
  const logout = useLogout();
  const { preference, setPreference } = useTheme();
  const { density, setDensity } = useDensity();
  return (
    <DropdownMenuContent align="end" className="w-64">
      <DropdownMenuLabel className="flex flex-col gap-0.5">
        <span className="text-sm font-medium text-foreground">{me.user.name}</span>
        <span>{me.roles.map((role) => role.name).join(", ") || "No role"}</span>
      </DropdownMenuLabel>
      <DropdownMenuSeparator />
      <DropdownMenuItem asChild>
        <Link href="/account">
          <UserRound aria-hidden />
          My account
        </Link>
      </DropdownMenuItem>
      <DropdownMenuItem onSelect={onShowShortcuts}>
        <Keyboard aria-hidden />
        Keyboard shortcuts
      </DropdownMenuItem>
      <DropdownMenuSeparator />
      <DropdownMenuLabel>Theme</DropdownMenuLabel>
      <DropdownMenuRadioGroup
        value={preference}
        onValueChange={(value) => setPreference(value as ThemePreference)}
      >
        <DropdownMenuRadioItem value="light">
          <Sun aria-hidden />
          Light
        </DropdownMenuRadioItem>
        <DropdownMenuRadioItem value="dark">
          <Moon aria-hidden />
          Dark
        </DropdownMenuRadioItem>
        <DropdownMenuRadioItem value="system">
          <Monitor aria-hidden />
          Same as device
        </DropdownMenuRadioItem>
      </DropdownMenuRadioGroup>
      <DropdownMenuSeparator />
      <DropdownMenuLabel>Table density</DropdownMenuLabel>
      <DropdownMenuRadioGroup
        value={density}
        onValueChange={(value) => setDensity(value as Density)}
      >
        <DropdownMenuRadioItem value="comfortable">
          <Rows3 aria-hidden />
          Comfortable
        </DropdownMenuRadioItem>
        <DropdownMenuRadioItem value="compact">
          <Rows3 aria-hidden />
          Compact
        </DropdownMenuRadioItem>
      </DropdownMenuRadioGroup>
      <DropdownMenuSeparator />
      <DropdownMenuItem
        destructive
        disabled={logout.isPending}
        onSelect={() => logout.mutate(undefined, { onSettled: () => router.replace("/login") })}
      >
        <LogOut aria-hidden />
        Sign out
      </DropdownMenuItem>
    </DropdownMenuContent>
  );
}
