import { FarmNav } from "@/features/farm/farm-nav";

export default function FarmLayout({ children }: LayoutProps<"/purchasing/farm">) {
  return (
    <>
      <FarmNav />
      {children}
    </>
  );
}
