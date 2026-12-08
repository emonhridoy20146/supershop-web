import { createPromotionBodySchema, paisa, milliQty, type PromotionDto } from "@supershop/shared";
import { describe, expect, it } from "vitest";
import {
  blankTier,
  bodyOf,
  describeOffer,
  fundingText,
  emptyForm,
  formOf,
  fromLocalInput,
  toLocalInput,
  type PromotionForm,
} from "./promotion-model";

const now = new Date("2026-11-30T04:00:00.000Z");
const id = "01a22900-0000-7000-8000-000000000001";
const product = {
  type: "product" as const,
  id: "01a22900-0000-7000-8000-000000000002",
  name: "Rice",
};

function valid(form: PromotionForm) {
  return createPromotionBodySchema.safeParse({ id, ...bodyOf(form) });
}

describe("promotion form", () => {
  it("reads and writes Dhaka local times", () => {
    expect(toLocalInput("2026-11-30T04:00:00.000Z")).toBe("2026-11-30T10:00");
    expect(fromLocalInput("2026-11-30T10:00")).toBe("2026-11-30T04:00:00.000Z");
    expect(fromLocalInput("")).toBeNull();
  });

  it("builds a valid percentage promotion", () => {
    const form = { ...emptyForm(now), name: "Rice week", percent: "12.5", targets: [product] };
    const result = valid(form);
    expect(result.success).toBe(true);
    expect(bodyOf(form)).toMatchObject({
      config: { type: "percent", percentBp: 1250 },
      targets: [{ type: "product", id: product.id }],
      funding: { source: "shop", funderId: null, shareBp: 0 },
    });
  });

  it("builds bill discounts and bundles without a target list", () => {
    const bill: PromotionForm = {
      ...emptyForm(now),
      name: "Big basket",
      type: "bill_discount",
      targets: [product],
      tiers: [{ ...blankTier(), minBill: paisa(200_000), percent: "5" }],
    };
    expect(bodyOf(bill)).toMatchObject({ targets: [], appliesToAll: false });
    expect(valid(bill).success).toBe(true);
    const bundle: PromotionForm = {
      ...emptyForm(now),
      name: "Tea set",
      type: "bundle_price",
      bundlePrice: paisa(25_000),
      components: [
        { key: "a", target: product, qty: milliQty(1000) },
        {
          key: "b",
          target: { ...product, id: "01a22900-0000-7000-8000-000000000003" },
          qty: milliQty(2000),
        },
      ],
    };
    expect(valid(bundle).success).toBe(true);
  });

  it("makes group offers member-only and checks the funder share", () => {
    const form = {
      ...emptyForm(now),
      name: "Staff",
      percent: "10",
      appliesToAll: true,
      groupIds: ["01a22900-0000-7000-8000-000000000004"],
      fundingSource: "supplier" as const,
      funder: { id: "01a22900-0000-7000-8000-000000000005", name: "ACI" },
      fundingShare: "50",
    };
    expect(bodyOf(form)).toMatchObject({
      eligibility: { memberOnly: true },
      funding: { source: "supplier", shareBp: 5000 },
    });
    expect(valid(form).success).toBe(true);
    expect(valid({ ...form, percent: "abc" }).success).toBe(false);
  });

  it("limits an offer to membership tiers (MKT-01) and keeps them on edit", () => {
    const gold = "01a22900-0000-7000-8000-000000000006";
    const form = {
      ...emptyForm(now),
      name: "Gold week",
      percent: "5",
      appliesToAll: true,
      tierIds: [gold],
    };
    expect(bodyOf(form)).toMatchObject({
      eligibility: { memberOnly: true, customerGroupIds: [], tierIds: [gold] },
    });
    expect(valid(form).success).toBe(true);
  });

  it("describes offers and round-trips a saved promotion", () => {
    const dto = {
      id,
      name: "B2G1",
      description: null,
      type: "buy_x_get_y",
      config: {
        type: "buy_x_get_y",
        buyQtyMilli: 2000,
        getQtyMilli: 1000,
        rewardTargets: [],
        rewardPercentBp: 10_000,
        maxApplications: null,
        autoAddRewardVariantId: null,
      },
      startsAt: "2026-11-30T04:00:00.000Z",
      endsAt: null,
      schedule: { daysOfWeek: [5, 6], windows: [{ from: "17:00", to: "21:00" }] },
      priority: 3,
      status: "running",
      branches: [],
      channels: [],
      appliesToAll: false,
      targets: [product],
      exclusions: [],
      eligibility: { memberOnly: false, customerGroupIds: [], tierIds: [] },
      couponOnly: false,
      couponCount: 0,
      tender: null,
      limits: {
        maxDiscountPerBillPaisa: null,
        campaignBudgetPaisa: null,
        perCustomerBudgetPaisa: null,
        maxUses: null,
        maxUsesPerCustomer: null,
      },
      funding: { source: "shop", funderId: null, shareBp: 0 },
      usage: { uses: 0, discountPaisa: 0 },
      isActive: true,
      createdBy: null,
      createdAt: "2026-11-30T04:00:00.000Z",
      updatedAt: "2026-11-30T04:00:00.000Z",
    } as unknown as PromotionDto;
    expect(describeOffer(dto)).toBe("Buy 2 get 1 free");
    expect(describeOffer({ config: { type: "percent", percentBp: 1250 } })).toBe("12.5% off");
    expect(
      describeOffer({
        config: {
          type: "multi_buy",
          qtyMilli: milliQty(3000),
          pricePaisa: paisa(10_000),
          maxApplications: null,
        },
      }),
    ).toBe("3 for ৳100.00");
    const form = formOf(dto, now);
    expect(form).toMatchObject({
      type: "buy_x_get_y",
      rewardPercent: "100",
      scheduled: true,
      days: [5, 6],
      priority: "3",
    });
    expect(bodyOf(form)).toMatchObject({
      config: dto.config,
      schedule: dto.schedule,
      startsAt: dto.startsAt,
    });
  });
});

describe("promotion editor messages", () => {
  it("rewords schema messages for empty fields", async () => {
    const { friendlyIssue } = await import("./promotion-form");
    expect(friendlyIssue("name", "Required")).toBe("Enter a name");
    expect(friendlyIssue("config.percentBp", "Rate must be a whole number of basis points")).toBe(
      "Write a percentage, e.g. 10 or 12.5",
    );
    expect(
      friendlyIssue("config.pricePaisa", "Invalid input: expected number, received null"),
    ).toBe("Enter the amount");
    expect(friendlyIssue("targets", "Choose the items the promotion applies to")).toBe(
      "Choose the items the promotion applies to",
    );
  });
});

describe("funding in words (PRC-15, PRC-19)", () => {
  const base = {
    source: "bank" as const,
    funderId: "f",
    shareBp: 5_000,
    campaignCapPaisa: paisa(5_000_000),
    perCustomerCapPaisa: paisa(50_000),
  };
  it("names the funder, share and caps", () => {
    expect(fundingText(base, "Eastern Bank")).toBe(
      "Eastern Bank (bank), 50% of each discount; up to ৳50,000.00 in all, up to ৳500.00 per customer",
    );
    expect(
      fundingText(
        { ...base, source: "mfs", campaignCapPaisa: null, perCustomerCapPaisa: null },
        "bKash",
      ),
    ).toBe("bKash (wallet), 50% of each discount");
    expect(
      fundingText(
        {
          source: "shop",
          funderId: null,
          shareBp: 0,
          campaignCapPaisa: null,
          perCustomerCapPaisa: null,
        },
        "",
      ),
    ).toBe("The shop");
  });
});
