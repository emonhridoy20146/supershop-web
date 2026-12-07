import {
  createBusinessCustomerBodySchema,
  normalizeBdPhone,
  paisa,
  uuidv7,
  type BeatWeekday,
  type BuyerRole,
  type BusinessCustomerDto,
  type Paisa,
} from "@supershop/shared";
import type { AddressInput } from "@/features/store/address";

/** One delivery address of the company as the form holds it. */
export interface AddressRow {
  readonly id: string;
  readonly label: string;
  readonly address: AddressInput;
  readonly contactName: string;
  readonly contactPhone: string;
  readonly isDefault: boolean;
}

export interface CompanyForm {
  /** A new customer record, or one that already buys at the shop. */
  readonly customerMode: "new" | "existing";
  readonly existing: { readonly id: string; readonly name: string } | null;
  readonly newName: string;
  readonly newPhone: string;
  readonly legalName: string;
  readonly bin: string;
  readonly tin: string;
  readonly tradeLicenceNo: string;
  readonly tradeLicenceExpiresOn: string;
  readonly branchId: string;
  readonly salesRep: { readonly id: string; readonly name: string } | null;
  readonly priceListId: string;
  readonly paymentTermsDays: string;
  readonly minOrder: Paisa | null;
  readonly deliveryCharge: Paisa | null;
  readonly freeDeliveryFrom: Paisa | null;
  readonly deliveryWeekdays: readonly BeatWeekday[];
  readonly notes: string;
  readonly addresses: readonly AddressRow[];
}

const EMPTY_ADDRESS_INPUT: AddressInput = {
  line: "",
  area: "",
  upazila: "",
  district: "",
  division: "",
  postcode: "",
  landmark: "",
};

export function newAddressRow(isDefault: boolean): AddressRow {
  return {
    id: uuidv7(),
    label: isDefault ? "Shop" : "",
    address: EMPTY_ADDRESS_INPUT,
    contactName: "",
    contactPhone: "",
    isDefault,
  };
}

export function emptyCompany(branchId: string): CompanyForm {
  return {
    customerMode: "new",
    existing: null,
    newName: "",
    newPhone: "",
    legalName: "",
    bin: "",
    tin: "",
    tradeLicenceNo: "",
    tradeLicenceExpiresOn: "",
    branchId,
    salesRep: null,
    priceListId: "",
    paymentTermsDays: "0",
    minOrder: paisa(0),
    deliveryCharge: paisa(0),
    freeDeliveryFrom: null,
    deliveryWeekdays: [],
    notes: "",
    addresses: [newAddressRow(true)],
  };
}

const text = (value: string | null | undefined) => value ?? "";

/** The form for editing a company the API sent. */
export function companyForm(company: BusinessCustomerDto): CompanyForm {
  return {
    customerMode: "existing",
    existing: { id: company.customer.id, name: company.customer.name },
    newName: "",
    newPhone: "",
    legalName: company.legalName,
    bin: text(company.bin),
    tin: text(company.tin),
    tradeLicenceNo: text(company.tradeLicenceNo),
    tradeLicenceExpiresOn: text(company.tradeLicenceExpiresOn),
    branchId: company.branch.id,
    salesRep: company.salesRep,
    priceListId: company.priceList?.id ?? "",
    paymentTermsDays: String(company.paymentTermsDays),
    minOrder: paisa(company.minOrderPaisa),
    deliveryCharge: paisa(company.deliveryChargePaisa),
    freeDeliveryFrom:
      company.freeDeliveryFromPaisa === null ? null : paisa(company.freeDeliveryFromPaisa),
    deliveryWeekdays: company.deliveryWeekdays,
    notes: text(company.notes),
    addresses: company.addresses.map((row) => ({
      id: row.id,
      label: row.label,
      address: {
        line: row.address.line,
        area: row.address.area,
        upazila: text(row.address.upazila),
        district: text(row.address.district),
        division: text(row.address.division),
        postcode: text(row.address.postcode),
        landmark: text(row.address.landmark),
        location: row.address.location ?? null,
      },
      contactName: text(row.contactName),
      contactPhone: text(row.contactPhone),
      isDefault: row.isDefault,
    })),
  };
}

const orNull = (value: string) => (value.trim() === "" ? null : value.trim());

function addressPart(input: AddressInput) {
  const optional = (key: "upazila" | "district" | "division" | "postcode" | "landmark") =>
    input[key].trim() ? { [key]: input[key].trim() } : {};
  return {
    line: input.line.trim(),
    area: input.area.trim(),
    ...optional("upazila"),
    ...optional("district"),
    ...optional("division"),
    ...optional("postcode"),
    ...optional("landmark"),
    ...(input.location ? { location: input.location } : {}),
  };
}

/** The company's terms, addresses and details: what create and edit both send. */
export function companyFields(form: CompanyForm) {
  const phoneOf = (value: string) => (value.trim() ? normalizeBdPhone(value) : null);
  return {
    legalName: form.legalName.trim(),
    bin: orNull(form.bin),
    tin: orNull(form.tin),
    tradeLicenceNo: orNull(form.tradeLicenceNo),
    tradeLicenceExpiresOn: orNull(form.tradeLicenceExpiresOn),
    branchId: form.branchId,
    salesRepId: form.salesRep?.id ?? null,
    priceListId: orNull(form.priceListId),
    paymentTermsDays: Number(form.paymentTermsDays),
    minOrderPaisa: form.minOrder ?? paisa(0),
    deliveryChargePaisa: form.deliveryCharge ?? paisa(0),
    freeDeliveryFromPaisa: form.freeDeliveryFrom,
    deliveryWeekdays: [...form.deliveryWeekdays],
    notes: orNull(form.notes),
    addresses: form.addresses.map((row) => ({
      id: row.id,
      label: row.label.trim(),
      address: addressPart(row.address),
      contactName: orNull(row.contactName),
      contactPhone: phoneOf(row.contactPhone) ?? orNull(row.contactPhone),
      isDefault: row.isDefault,
    })),
  };
}

/** The create body: the company and the customer record it trades as. */
export function createCompanyBody(form: CompanyForm, newCustomerId: string) {
  const customer =
    form.customerMode === "existing"
      ? { customerId: form.existing?.id ?? "" }
      : {
          newCustomer: {
            id: newCustomerId,
            name: form.newName.trim(),
            phone: form.newPhone.trim()
              ? (normalizeBdPhone(form.newPhone) ?? form.newPhone.trim())
              : null,
          },
        };
  return { ...customer, ...companyFields(form) };
}

/**
 * Whole days: "30" and "0" match, "7.5" and "-1" do not.
 * https://regex101.com/?regex=%5E%5Cd%2B%24&testString=30
 */
const WHOLE_DAYS = /^\d+$/;

/**
 * What stops the form, by field: the plain checks first, then the API's own schema for the
 * rest (BIN and TIN digits, phone numbers, dates). Address errors are keyed `address.<i>.<part>`.
 */
export function companyProblems(form: CompanyForm): Record<string, string> {
  const problems: Record<string, string> = {};
  if (form.customerMode === "existing" && !form.existing)
    problems.customer = "Choose the customer record";
  if (form.customerMode === "new" && !form.newName.trim())
    problems.newName = "Enter the name the shop knows them by";
  if (form.customerMode === "new" && form.newPhone.trim() && !normalizeBdPhone(form.newPhone))
    problems.newPhone = "Enter a Bangladeshi mobile number, e.g. 01712 345678";
  if (!form.legalName.trim()) problems.legalName = "Enter the company's legal name";
  if (!form.branchId) problems.branchId = "Choose the branch that serves them";
  if (!WHOLE_DAYS.test(form.paymentTermsDays.trim()))
    problems.paymentTermsDays = "Enter whole days, 0 for cash on delivery";
  if (!form.addresses.some((row) => row.isDefault))
    problems.addresses = "Mark one address as the default";
  form.addresses.forEach((row, index) => {
    if (!row.label.trim()) problems[`address.${index}.label`] = "Name this address";
    if (!row.address.line.trim()) problems[`address.${index}.line`] = "Enter the house and road";
    if (!row.address.area.trim()) problems[`address.${index}.area`] = "Enter the area";
  });
  const parsed = createCompanyBody(form, uuidv7());
  const checked = createBusinessCustomerBodySchema.safeParse(parsed);
  const fromSchema = checked.success
    ? []
    : checked.error.issues.flatMap((issue) => {
        const key = problemKey(issue.path);
        return key ? [[key, issue.message] as const] : [];
      });
  return { ...Object.fromEntries(fromSchema.reverse()), ...problems };
}

/** `["addresses", 0, "address", "line"]` → `address.0.line`; `["bin"]` → `bin`. */
function problemKey(path: readonly PropertyKey[]): string | null {
  const [head, index, , part] = path;
  if (head === "addresses" && typeof index === "number")
    return `address.${index}.${String(part ?? path[2] ?? "line")}`;
  if (head === "newCustomer") return path[1] === "phone" ? "newPhone" : "newName";
  return typeof head === "string" ? head : null;
}

/** Only one address is the default: marking one clears the others. */
export function makeDefault(rows: readonly AddressRow[], id: string): AddressRow[] {
  return rows.map((row) => ({ ...row, isDefault: row.id === id }));
}

/** Removes an address; the first left becomes the default if the default went. */
export function removeAddress(rows: readonly AddressRow[], id: string): AddressRow[] {
  const left = rows.filter((row) => row.id !== id);
  if (left.length === 0 || left.some((row) => row.isDefault)) return left;
  return left.map((row, index) => ({ ...row, isDefault: index === 0 }));
}

// Buyers (B2B-03) -------------------------------------------------------------------------------

export interface BuyerForm {
  readonly name: string;
  readonly phone: string;
  readonly email: string;
  readonly role: BuyerRole;
}

export const emptyBuyer: BuyerForm = { name: "", phone: "", email: "", role: "buyer" };

/**
 * A plain email check, enough to catch typing slips: "a@b.co" matches, "a@b" does not.
 * https://regex101.com/?regex=%5E%5B%5E%5Cs%40%5D%2B%40%5B%5E%5Cs%40%5D%2B%5C.%5B%5E%5Cs%40%5D%2B%24&testString=a%40b.co
 */
const EMAIL = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

/** The phone is the buyer's sign-in, so it is set once, when the buyer is added. */
export function buyerProblems(form: BuyerForm, adding: boolean): Record<string, string> {
  const problems: Record<string, string> = {};
  if (!form.name.trim()) problems.name = "Enter the buyer's name";
  if (adding && !normalizeBdPhone(form.phone))
    problems.phone = "Enter a Bangladeshi mobile number, e.g. 01712 345678";
  if (form.email.trim() && !EMAIL.test(form.email.trim())) problems.email = "Enter a valid email";
  return problems;
}

export function addBuyerBody(form: BuyerForm, id: string) {
  return {
    id,
    name: form.name.trim(),
    phone: normalizeBdPhone(form.phone) ?? form.phone.trim(),
    email: form.email.trim() || null,
    role: form.role,
  };
}

export function editBuyerBody(form: BuyerForm) {
  return { name: form.name.trim(), email: form.email.trim() || null, role: form.role };
}
