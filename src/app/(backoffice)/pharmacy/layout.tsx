import { PharmacyNav } from "@/features/pharmacy/screens";

export default function PharmacyLayout({ children }: LayoutProps<"/pharmacy">) {
  return (
    <>
      <PharmacyNav />
      {children}
    </>
  );
}
