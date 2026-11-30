import { SessionProvider } from "@/features/auth/session";

/** The POS and the customer display: full screen, no back-office frame (05 §9). */
export default function PosLayout({ children }: LayoutProps<"/">) {
  return (
    <SessionProvider
      fallback={
        <p className="grid h-dvh place-content-center text-muted-foreground">
          Opening the counter…
        </p>
      }
    >
      {children}
    </SessionProvider>
  );
}
