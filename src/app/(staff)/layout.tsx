import type { Viewport } from "next";
import { SessionProvider } from "@/features/auth/session";

export const viewport: Viewport = {
  width: "device-width",
  initialScale: 1,
  themeColor: "#00754b",
};

/** Handheld staff screens `/m/*` (D-024): signed-in staff, no back-office frame. */
export default function StaffLayout({ children }: LayoutProps<"/">) {
  return (
    <SessionProvider
      fallback={<p className="grid h-dvh place-content-center text-muted-foreground">Opening…</p>}
    >
      {children}
    </SessionProvider>
  );
}
