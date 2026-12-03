import { ColdChainNav } from "@/features/cold-chain/screens";

export default function ColdChainLayout({ children }: LayoutProps<"/cold-chain">) {
  return (
    <>
      <ColdChainNav />
      {children}
    </>
  );
}
