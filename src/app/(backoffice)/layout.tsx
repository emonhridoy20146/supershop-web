import { SessionProvider } from "@/features/auth/session";
import { AppShell } from "@/features/shell/app-shell";
import { ShellSkeleton } from "@/features/shell/shell-skeleton";

/** Every back-office screen: signed-in user, branch context and the app frame. */
export default function BackofficeLayout({ children }: LayoutProps<"/">) {
  return (
    <SessionProvider fallback={<ShellSkeleton />}>
      <AppShell>{children}</AppShell>
    </SessionProvider>
  );
}
