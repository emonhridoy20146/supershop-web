import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { useState } from "react";
import { describe, expect, it, vi } from "vitest";
import { CartBar, CategoryNav, ProductGrid } from "./browse";
import { nextQty, qtyLabel, qtyStep, savingLabel, type StoreItem } from "./model";
import { ProductCard } from "./product-card";
import { StoreHeader } from "./store-header";

const rice: StoreItem = {
  variantId: "v-rice",
  slug: "miniket-rice-5kg",
  name: "Miniket rice 5 kg",
  unitLabel: "5 kg bag",
  saleType: "piece",
  pricePaisa: 37_800,
  mrpPaisa: 42_000,
  imageUrl: null,
  stock: "in_stock",
  maxQtyMilli: 3000,
  blockedReason: null,
};

function Card({ item = rice, onChange }: { item?: StoreItem; onChange?: (qty: number) => void }) {
  const [qty, setQty] = useState(0);
  return (
    <ProductCard
      item={item}
      href={`/p/${item.slug}`}
      qtyMilli={qty}
      onChange={(next) => {
        setQty(next);
        onChange?.(next);
      }}
    />
  );
}

describe("storefront model", () => {
  it("steps by a piece or half a kilo", () => {
    expect(qtyStep("piece")).toBe(1000);
    expect(qtyStep("weight")).toBe(500);
    expect(nextQty(0, 1000, null, "up")).toBe(1000);
    expect(nextQty(2000, 1000, 2500, "up")).toBe(2500);
    expect(nextQty(2500, 1000, 2500, "up")).toBe(2500);
    // Above a lowered limit it stays where it is rather than jumping down.
    expect(nextQty(4000, 1000, 3000, "up")).toBe(4000);
    expect(nextQty(500, 1000, null, "down")).toBe(0);
  });

  it("labels quantities and savings", () => {
    expect(qtyLabel(2000, "piece")).toBe("2");
    expect(qtyLabel(1500, "weight")).toBe("1.5 kg");
    expect(qtyLabel(500, "volume")).toBe("0.5 L");
    expect(qtyLabel(1250, "weight")).toBe("1.25 kg");
    expect(savingLabel(37_800, 42_000)).toBe("10% off");
    expect(savingLabel(8710, 10_000)).toBe("12% off");
    expect(savingLabel(9950, 10_000)).toBeNull();
    expect(savingLabel(10_000, null)).toBeNull();
  });
});

describe("product card", () => {
  it("shows price, MRP struck through and the saving", () => {
    render(<Card />);
    expect(screen.getByRole("heading", { name: "Miniket rice 5 kg" })).toBeInTheDocument();
    expect(screen.getByText("10% off")).toBeInTheDocument();
    expect(screen.getByText("৳378.00")).toBeInTheDocument();
    expect(screen.getByText("৳420.00").closest("s")).not.toBeNull();
  });

  it("turns Add into a stepper that stops at the limit", async () => {
    const user = userEvent.setup();
    const onChange = vi.fn();
    render(<Card onChange={onChange} />);
    await user.click(screen.getByRole("button", { name: "Add Miniket rice 5 kg to the cart" }));
    const group = screen.getByRole("group", { name: "Quantity of Miniket rice 5 kg" });
    expect(group).toHaveTextContent("1");
    await user.click(screen.getByRole("button", { name: "One more Miniket rice 5 kg" }));
    await user.click(screen.getByRole("button", { name: "One more Miniket rice 5 kg" }));
    expect(group).toHaveTextContent("3");
    expect(
      screen.getByRole("button", { name: "No more Miniket rice 5 kg available" }),
    ).toBeDisabled();
    await user.click(screen.getByRole("button", { name: "One less Miniket rice 5 kg" }));
    await user.click(screen.getByRole("button", { name: "One less Miniket rice 5 kg" }));
    await user.click(screen.getByRole("button", { name: "Remove Miniket rice 5 kg" }));
    expect(screen.getByRole("button", { name: "Add Miniket rice 5 kg to the cart" })).toBeVisible();
    expect(onChange.mock.calls.map(([qty]) => qty)).toEqual([1000, 2000, 3000, 2000, 1000, 0]);
  });

  it("cannot be added when out of stock", () => {
    render(<Card item={{ ...rice, stock: "out" }} />);
    expect(screen.getByRole("button", { name: "Out of stock" })).toBeDisabled();
  });
});

describe("browsing", () => {
  it("marks the open category", () => {
    render(
      <CategoryNav
        categories={[
          { slug: "rice", name: "Rice" },
          { slug: "oil", name: "Oil" },
        ]}
        active="oil"
        hrefOf={(slug) => `/c/${slug}`}
        allHref="/"
      />,
    );
    const nav = screen.getByRole("navigation", { name: "Categories" });
    expect(nav.querySelector("[aria-current=page]")).toHaveTextContent("Oil");
    expect(screen.getByRole("link", { name: "All" })).toHaveAttribute("href", "/");
    expect(screen.getByRole("link", { name: "Rice" })).toHaveAttribute("href", "/c/rice");
  });

  it("shows loading, error and empty states", () => {
    const { rerender } = render(
      <ProductGrid
        loading
        error={null}
        onRetry={() => {}}
        count={0}
        emptyTitle="None"
        emptyDescription=""
      >
        {null}
      </ProductGrid>,
    );
    expect(screen.getByLabelText("Loading products")).toHaveAttribute("aria-busy", "true");
    rerender(
      <ProductGrid
        loading={false}
        error={null}
        onRetry={() => {}}
        count={0}
        emptyTitle="Nothing matches"
        emptyDescription="Try another word."
      >
        {null}
      </ProductGrid>,
    );
    expect(screen.getByText("Nothing matches")).toBeInTheDocument();
  });

  it("shows the cart bar only with items in the cart", () => {
    const { rerender, container } = render(<CartBar count={0} totalPaisa={0} href="/cart" />);
    expect(container).toBeEmptyDOMElement();
    rerender(<CartBar count={3} totalPaisa={113_400} href="/cart" />);
    expect(screen.getByRole("link", { name: /3 items · ৳1,134.00/ })).toHaveAttribute(
      "href",
      "/cart",
    );
  });

  it("searches and links the cart from the header", async () => {
    const user = userEvent.setup();
    const onSubmit = vi.fn();
    render(
      <StoreHeader
        shopName="SuperShop"
        homeHref="/"
        customerName="Rahima Begum"
        accountHref="/my-account"
        search={{ initial: "", onSubmit }}
        cart={{ href: "/cart", count: 12 }}
      />,
    );
    expect(screen.getByRole("link", { name: "Rahima" })).toHaveAttribute("href", "/my-account");
    expect(screen.getByRole("link", { name: "Cart, 12 items" })).toHaveTextContent("9+");
    await user.type(
      screen.getByRole("searchbox", { name: "Search products" }),
      " mustard oil {Enter}",
    );
    expect(onSubmit).toHaveBeenCalledWith("mustard oil");
  });
});
