import { ServiceNav } from "@/features/service/nav";

export default function ServiceLayout({ children }: LayoutProps<"/service">) {
  return (
    <>
      <ServiceNav />
      {children}
    </>
  );
}
