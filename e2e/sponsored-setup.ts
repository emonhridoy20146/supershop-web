import type { Page } from "@playwright/test";
import type { StoreBranchDto, StoreProductCardDto } from "@supershop/shared";
import { productWithStock } from "./helpers";

/**
 * What a sponsored-product spec needs (ADS-01, ADS-02): a branch that takes online orders and a
 * product of its own, shown online and in stock there. Made through the API rather than found,
 * so the spec never depends on what an earlier run left behind.
 */
export async function sponsoredSetup(page: Page) {
  const { api, name, branchId } = await productWithStock(page, { online: true });
  if (!branchId) throw new Error("The signed-in user has no branch");
  await api.put("/settings/online.enabled", { value: true, branchId });
  const shop = (await api.get<StoreBranchDto[]>("/store/branches")).find(
    (branch) => branch.id === branchId,
  );
  if (!shop) throw new Error("The branch turned online is not among the store's branches");
  const [card] = await api.get<StoreProductCardDto[]>(
    `/store/catalog/products?branchId=${shop.id}&q=${encodeURIComponent(name)}`,
  );
  if (!card) throw new Error(`${name} is not in the online catalogue of ${shop.name}`);
  if (card.variant.stock.state === "out") throw new Error(`${name} shows out of stock online`);
  return { api, shop, card };
}
