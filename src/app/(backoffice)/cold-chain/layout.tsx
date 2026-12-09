import { ColdChainNav } from "@/features/cold-chain/cold-chain-nav";

export default function ColdChainLayout({ children }: LayoutProps<"/cold-chain">) {
  return (
    <>
      <ColdChainNav />
      {children}
    </>
  );
}
