import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { act, render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { lazy, Suspense, type ComponentType, type ReactNode } from "react";
import { describe, expect, it, vi } from "vitest";
import { CREATE_PRODUCT, CREATE_SUPPLIER, EntityPicker } from "@/components/entity-picker";
import { MAX_QUICK_CREATE_DEPTH, QUICK_CREATE, quickCreateVisible } from "./entities";

// next/dynamic as React.lazy, so the lazily loaded dialog renders in the test.
vi.mock("next/dynamic", () => ({
  default: (loader: () => Promise<ComponentType<Record<string, unknown>>>) => {
    const Lazy = lazy(async () => ({ default: await loader() }));
    return function Dynamic(props: Record<string, unknown>) {
      return (
        <Suspense fallback={null}>
          <Lazy {...props} />
        </Suspense>
      );
    };
  },
}));

let permissions = new Set<string>();
vi.mock("@/features/auth/session", () => ({
  useSession: () => ({ can: (permission: string) => permissions.has(permission) }),
}));

// The dialog stands in for the real form: "Save" hands back a new record.
const created = vi.hoisted(() => ({
  value: { id: "s-new", label: "Rahim Traders" } as {
    id: string;
    label: string;
    variantId?: string;
  },
}));
vi.mock("./quick-create-dialog", () => ({
  QuickCreateDialog: ({
    entity,
    initialText,
    onCreated,
  }: {
    entity: string;
    initialText?: string;
    onCreated: (value: typeof created.value) => void;
  }) => (
    <div role="dialog" aria-label={`New ${entity}`}>
      <span>typed: {initialText ?? ""}</span>
      <button type="button" onClick={() => onCreated(created.value)}>
        Save
      </button>
    </div>
  ),
}));

interface Row {
  readonly id: string;
  readonly name: string;
  readonly variantId?: string;
}

function renderPicker(options: {
  search: (q: string) => Promise<readonly Row[]>;
  onChange: (value: Row | null) => void;
  product?: boolean;
}): void {
  const client = new QueryClient();
  const wrap = (children: ReactNode) => (
    <QueryClientProvider client={client}>{children}</QueryClientProvider>
  );
  render(
    wrap(
      <EntityPicker<Row>
        id="picker"
        value={null}
        onChange={options.onChange}
        search={options.search}
        getKey={(row) => (options.product ? (row.variantId ?? row.id) : row.id)}
        renderOption={(row) => row.name}
        renderValue={(row) => row.name}
        placeholder="Search"
        queryKey={["test"]}
        create={options.product ? CREATE_PRODUCT : CREATE_SUPPLIER}
      />,
    ),
  );
}

describe("quick-create (05 §6a)", () => {
  it("shows the + only to people who may create the record, one dialog deep", () => {
    const can = (permission: string) => permission === QUICK_CREATE.supplier.permission;
    expect(quickCreateVisible("supplier", can, 0)).toBe(true);
    expect(quickCreateVisible("supplier", can, 1)).toBe(true);
    expect(quickCreateVisible("supplier", can, MAX_QUICK_CREATE_DEPTH)).toBe(false);
    expect(quickCreateVisible("product", can, 0)).toBe(false);
  });

  it("creates a supplier from the picker and chooses it", async () => {
    permissions = new Set(["supplier.manage"]);
    created.value = { id: "s-new", label: "Rahim Traders" };
    const search = vi.fn(async (q: string) =>
      q === "Rahim Traders"
        ? [
            { id: "s-old", name: "Rahim & Sons" },
            { id: "s-new", name: "Rahim Traders" },
          ]
        : [],
    );
    const onChange = vi.fn();
    renderPicker({ search, onChange });

    await userEvent.click(await screen.findByRole("button", { name: "New supplier" }));
    const dialog = await screen.findByRole("dialog", { name: "New supplier" });
    await userEvent.click(dialog.querySelector("button") as HTMLButtonElement);

    expect(search).toHaveBeenCalledWith("Rahim Traders");
    await vi.waitFor(() =>
      expect(onChange).toHaveBeenCalledWith({ id: "s-new", name: "Rahim Traders" }),
    );
  });

  it("chooses a new product by its default variant", async () => {
    permissions = new Set(["product.create"]);
    created.value = { id: "p-new", variantId: "v-new", label: "RICE-5KG" };
    const search = vi.fn(async () => [{ id: "p-new", variantId: "v-new", name: "Rice 5 kg" }]);
    const onChange = vi.fn();
    renderPicker({ search, onChange, product: true });

    await userEvent.click(await screen.findByRole("button", { name: "New product" }));
    const dialog = await screen.findByRole("dialog", { name: "New product" });
    await userEvent.click(dialog.querySelector("button") as HTMLButtonElement);

    expect(search).toHaveBeenCalledWith("RICE-5KG");
    await vi.waitFor(() =>
      expect(onChange).toHaveBeenCalledWith({ id: "p-new", variantId: "v-new", name: "Rice 5 kg" }),
    );
  });

  it("has no + without the create permission", async () => {
    permissions = new Set();
    renderPicker({ search: async () => [], onChange: vi.fn() });
    // Let the lazily loaded "+" slot settle first, so its absence is real.
    await act(async () => {
      await import("./picker-slot");
    });
    expect(screen.getByRole("combobox")).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "New supplier" })).toBeNull();
  });
});
