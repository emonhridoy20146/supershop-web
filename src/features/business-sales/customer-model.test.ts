import { paisa, type BusinessCustomerDto } from "@supershop/shared";
import { describe, expect, it } from "vitest";
import { addBuyerBody, buyerProblems, editBuyerBody, emptyBuyer } from "./buyer-model";
import {
  companyFields,
  companyForm,
  companyProblems,
  createCompanyBody,
  emptyCompany,
  makeDefault,
  newAddressRow,
  removeAddress,
  type CompanyForm,
} from "./customer-model";

const BRANCH = "01a24f66-e023-70b6-9ed9-2ac59229baeb";
const CUSTOMER = "01a24f66-e049-720e-9d00-000000000001";
const NEW_CUSTOMER = "01a24f66-e049-720e-9d00-000000000002";
const TERMS_DAYS = 15;
const CHARGE_PAISA = 20_000;

function filled(): CompanyForm {
  const base = emptyCompany(BRANCH);
  const [address] = base.addresses;
  if (!address) throw new Error("The empty form has no address");
  return {
    ...base,
    newName: "Rahman Store",
    newPhone: "01712 345678",
    legalName: "Rahman General Store",
    paymentTermsDays: String(TERMS_DAYS),
    deliveryCharge: paisa(CHARGE_PAISA),
    addresses: [
      { ...address, address: { ...address.address, line: "4 Bazar Road", area: "Sadar" } },
    ],
  };
}

describe("business customer form (B2B-01, B2B-08)", () => {
  it("accepts a filled form and builds the API's body", () => {
    const form = filled();
    expect(companyProblems(form)).toEqual({});
    const body = createCompanyBody(form, NEW_CUSTOMER);
    expect(body).toMatchObject({
      newCustomer: { id: NEW_CUSTOMER, name: "Rahman Store", phone: "01712345678" },
      legalName: "Rahman General Store",
      bin: null,
      paymentTermsDays: TERMS_DAYS,
      deliveryChargePaisa: CHARGE_PAISA,
      freeDeliveryFromPaisa: null,
    });
    expect(body.addresses[0]).toMatchObject({
      label: "Shop",
      address: { line: "4 Bazar Road", area: "Sadar" },
      contactName: null,
      isDefault: true,
    });
  });

  it("says what is missing, field by field", () => {
    const base = emptyCompany(BRANCH);
    const problems = companyProblems({ ...base, paymentTermsDays: "7.5" });
    expect(problems).toMatchObject({
      newName: "Enter the name the shop knows them by",
      legalName: "Enter the company's legal name",
      paymentTermsDays: "Enter whole days, 0 for cash on delivery",
      "address.0.line": "Enter the house and road",
      "address.0.area": "Enter the area",
    });
    expect(
      companyProblems({ ...filled(), customerMode: "existing", existing: null }).customer,
    ).toBe("Choose the customer record");
    expect(companyProblems({ ...filled(), newPhone: "12345" }).newPhone).toBeDefined();
    expect(companyProblems({ ...filled(), bin: "12" }).bin).toBeDefined();
  });

  it("uses an existing customer record when one is chosen", () => {
    const body = createCompanyBody(
      { ...filled(), customerMode: "existing", existing: { id: CUSTOMER, name: "Rahman" } },
      NEW_CUSTOMER,
    );
    expect(body).toMatchObject({ customerId: CUSTOMER });
    expect("newCustomer" in body).toBe(false);
  });

  it("keeps exactly one default address", () => {
    const first = newAddressRow(true);
    const second = newAddressRow(false);
    expect(makeDefault([first, second], second.id).map((row) => row.isDefault)).toEqual([
      false,
      true,
    ]);
    expect(removeAddress([first, second], first.id)).toEqual([{ ...second, isDefault: true }]);
    expect(companyProblems({ ...filled(), addresses: [second] }).addresses).toBe(
      "Mark one address as the default",
    );
  });

  it("round-trips a company from the API", () => {
    const fields = companyFields(filled());
    const dto = {
      ...fields,
      customer: { id: CUSTOMER, code: "C1", name: "Rahman Store", phone: null },
      branch: { id: BRANCH, code: "MN", name: "Main" },
      salesRep: null,
      priceList: null,
      addresses: fields.addresses.map((row) => ({ ...row, address: row.address })),
    } as unknown as BusinessCustomerDto;
    const form = companyForm(dto);
    expect(form.customerMode).toBe("existing");
    expect(companyFields(form)).toEqual(fields);
  });
});

describe("company buyers (B2B-03)", () => {
  it("needs a name and, when added, a mobile number to sign in with", () => {
    expect(buyerProblems(emptyBuyer, true)).toEqual({
      name: "Enter the buyer's name",
      phone: "Enter a Bangladeshi mobile number, e.g. 01712 345678",
    });
    expect(buyerProblems({ ...emptyBuyer, name: "Karim" }, false)).toEqual({});
    expect(buyerProblems({ ...emptyBuyer, name: "Karim", email: "karim@" }, false).email).toBe(
      "Enter a valid email",
    );
  });

  it("sends the phone only when adding", () => {
    const form = { name: " Karim ", phone: "01812-345678", email: "", role: "approver" as const };
    expect(addBuyerBody(form, "b")).toEqual({
      id: "b",
      name: "Karim",
      phone: "01812345678",
      email: null,
      role: "approver",
    });
    expect(editBuyerBody(form)).toEqual({ name: "Karim", email: null, role: "approver" });
  });
});
