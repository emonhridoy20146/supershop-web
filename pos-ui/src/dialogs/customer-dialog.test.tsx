import type { CreateCustomerBody, CustomerDto } from "@supershop/shared";
import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, expect, it, vi } from "vitest";
import type { PosController } from "../use-pos";
import { CustomerDialog } from "./customer-dialog";

function customer(overrides: Partial<CustomerDto>): CustomerDto {
  return {
    id: "c-1",
    code: "C000123",
    name: "0171****678",
    givenName: null,
    phone: "0171****678",
    email: null,
    group: null,
    marketingConsent: false,
    loyaltyConsent: true,
    notes: null,
    homeBranch: null,
    isActive: true,
    pointsBalance: 0,
    addresses: [],
    createdAt: "2026-12-14T00:00:00.000Z",
    updatedAt: "2026-12-14T00:00:00.000Z",
    ...overrides,
  };
}

/** The few parts of the POS controller the customer dialog uses. */
function controller(found: CustomerDto | null) {
  const lookupCustomer = vi.fn(async () => found);
  const createCustomer = vi.fn(async (body: CreateCustomerBody) =>
    customer({ id: body.id, name: "0171****678", phone: body.phone ?? null }),
  );
  const setCustomer = vi.fn(async () => undefined);
  const pos = {
    cart: { customer: null },
    notify: vi.fn(),
    setCustomer,
    source: {
      session: { can: () => true },
      lookupCustomer,
      createCustomer,
      enrolLoyalty: vi.fn(),
    },
  } as unknown as PosController;
  return { pos, lookupCustomer, createCustomer, setCustomer };
}

describe("POS customer by mobile number (D-276)", () => {
  it("adds a new number with two Enters and no name", async () => {
    const { pos, lookupCustomer, createCustomer, setCustomer } = controller(null);
    render(<CustomerDialog pos={pos} open onOpenChange={vi.fn()} />);
    await userEvent.type(
      screen.getByLabelText("Mobile number or customer code"),
      "01712-345678{Enter}",
    );
    expect(lookupCustomer).toHaveBeenCalledWith({ phone: "01712345678" });
    expect(await screen.findByText(/Press Enter to add them/)).toBeInTheDocument();
    expect(createCustomer).not.toHaveBeenCalled();

    await userEvent.type(screen.getByLabelText("Mobile number or customer code"), "{Enter}");
    expect(createCustomer).toHaveBeenCalledWith(
      expect.objectContaining({ name: null, phone: "01712345678" }),
    );
    expect(setCustomer).toHaveBeenCalledWith(expect.objectContaining({ name: "0171****678" }));
  });

  it("takes a name when the cashier types one", async () => {
    const { pos, createCustomer } = controller(null);
    render(<CustomerDialog pos={pos} open onOpenChange={vi.fn()} />);
    await userEvent.type(
      screen.getByLabelText("Mobile number or customer code"),
      "01712345678{Enter}",
    );
    await userEvent.type(await screen.findByLabelText(/Name \(optional\)/), "Rahima{Enter}");
    expect(createCustomer).toHaveBeenCalledWith(expect.objectContaining({ name: "Rahima" }));
  });

  it("puts the existing customer on the bill instead of adding a second one", async () => {
    const known = customer({ id: "c-known", name: "Karim Mia", givenName: "Karim Mia" });
    const { pos, createCustomer, setCustomer } = controller(known);
    render(<CustomerDialog pos={pos} open onOpenChange={vi.fn()} />);
    await userEvent.type(
      screen.getByLabelText("Mobile number or customer code"),
      "01712345678{Enter}",
    );
    expect(setCustomer).toHaveBeenCalledWith(expect.objectContaining({ id: "c-known" }));
    expect(createCustomer).not.toHaveBeenCalled();
  });
});
