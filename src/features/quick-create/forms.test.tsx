import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, expect, it, vi } from "vitest";
import { CustomerQuickForm, ProductQuickForm, SupplierQuickForm } from "./forms";

// The real forms are tested on their own pages; here only the hand-back is checked.
const seen = vi.hoisted(() => ({ props: {} as Record<string, unknown> }));
vi.mock("@/features/catalog/product-form", () => ({
  ProductForm: (props: {
    prefill?: { name: string };
    onCreated: (created: { productId: string; variantId: string }) => void;
  }) => {
    seen.props = props;
    return (
      <button type="button" onClick={() => props.onCreated({ productId: "p1", variantId: "v1" })}>
        Add product
      </button>
    );
  },
}));
vi.mock("@/features/suppliers/supplier-form", () => ({
  SupplierForm: (props: {
    initialName?: string;
    onCreated: (created: { id: string; name: string }) => void;
  }) => {
    seen.props = props;
    return (
      <button type="button" onClick={() => props.onCreated({ id: "s1", name: "Karim Store" })}>
        Add supplier
      </button>
    );
  },
}));
vi.mock("@/features/customers/customer-form", () => ({
  CustomerForm: (props: {
    initialText?: string;
    onCreated: (created: { id: string; name: string; phone: string | null }) => void;
  }) => {
    seen.props = props;
    return (
      <button
        type="button"
        onClick={() => props.onCreated({ id: "c1", name: "Ayesha", phone: "01711000000" })}
      >
        Add customer
      </button>
    );
  },
}));
vi.mock("@/lib/api", () => ({
  api: { get: vi.fn(async () => ({ id: "v1", sku: "RICE-5KG" })) },
}));
// Unused here, but imported by the module.
vi.mock("@/features/catalog/brands", () => ({ BrandForm: () => null }));
vi.mock("@/features/catalog/units", () => ({ UnitForm: () => null }));
vi.mock("@/features/catalog/category-form", () => ({ CategoryForm: () => null }));
vi.mock("@/features/catalog/api", () => ({ useAllCategories: () => ({ isPending: true }) }));

describe("quick-create forms hand the new record back (05 §6a)", () => {
  it("product: starts from the typed name and is found again by its SKU", async () => {
    const onCreated = vi.fn();
    render(
      <ProductQuickForm initialText=" Miniket rice " onCreated={onCreated} onCancel={vi.fn()} />,
    );
    expect(seen.props.prefill).toMatchObject({ name: "Miniket rice" });
    await userEvent.click(screen.getByRole("button", { name: "Add product" }));
    await vi.waitFor(() =>
      expect(onCreated).toHaveBeenCalledWith({ id: "p1", variantId: "v1", label: "RICE-5KG" }),
    );
  });

  it("supplier: starts from the typed name and is found again by its name", async () => {
    const onCreated = vi.fn();
    render(<SupplierQuickForm initialText="Karim" onCreated={onCreated} onCancel={vi.fn()} />);
    expect(seen.props.initialName).toBe("Karim");
    await userEvent.click(screen.getByRole("button", { name: "Add supplier" }));
    expect(onCreated).toHaveBeenCalledWith({ id: "s1", label: "Karim Store" });
  });

  it("customer: starts from what was typed and is found again by phone", async () => {
    const onCreated = vi.fn();
    render(
      <CustomerQuickForm initialText="01711000000" onCreated={onCreated} onCancel={vi.fn()} />,
    );
    expect(seen.props.initialText).toBe("01711000000");
    await userEvent.click(screen.getByRole("button", { name: "Add customer" }));
    expect(onCreated).toHaveBeenCalledWith({ id: "c1", label: "01711000000" });
  });
});
