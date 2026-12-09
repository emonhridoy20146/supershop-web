import { PharmacyNav } from "@/features/pharmacy/pharmacy-nav";

export default function PharmacyLayout({ children }: LayoutProps<"/pharmacy">) {
  return (
    <>
      <PharmacyNav />
      {children}
    </>
  );
}
