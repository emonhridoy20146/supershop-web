import { StoreFrame } from "@/features/store/store-frame";

/** The customer-facing storefront (docs/02-architecture.md §5, 05 §10). */
export default function StoreLayout({ children }: LayoutProps<"/">) {
  return <StoreFrame>{children}</StoreFrame>;
}
