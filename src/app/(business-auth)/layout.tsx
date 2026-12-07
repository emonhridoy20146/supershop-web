import { Building2 } from "lucide-react";

/** Centred card for the business portal's sign-in (B2B-03). */
export default function BusinessAuthLayout({ children }: LayoutProps<"/">) {
  return (
    <main className="flex min-h-dvh flex-col items-center justify-center gap-6 bg-muted/40 px-4 py-10">
      <div className="flex items-center gap-2 text-lg font-semibold">
        <span className="grid size-9 place-content-center rounded-lg bg-primary text-primary-foreground">
          <Building2 className="size-5" aria-hidden />
        </span>
        SuperShop
      </div>
      <div className="w-full max-w-sm rounded-xl border bg-card p-6 text-card-foreground">
        {children}
      </div>
      <p className="text-xs text-muted-foreground">
        Business portal · for the buyers of the shop&apos;s business customers
      </p>
    </main>
  );
}
