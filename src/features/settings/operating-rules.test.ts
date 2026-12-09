import { paisa, SETTING_DEFINITIONS } from "@supershop/shared";
import { describe, expect, it } from "vitest";
import { z } from "zod";
import { choicesOf, kindOf, OWN_SCREEN, settingDescription, settingLabel } from "./operating-rules";
import { configSummary } from "./config-fields";
import { parseSettingInput } from "./setting-input";
import { geofenceOf, roleNames, sendWindowText } from "./structured-settings";
import { IP_ALLOWLIST_ERROR, ROLE_LIFETIMES_ERROR } from "./access-rules-model";

describe("kindOf", () => {
  it("picks the editor from the key and default value", () => {
    expect(kindOf("loyalty.enabled", false)).toBe("boolean");
    expect(kindOf("loyalty.consentRequired", true)).toBe("boolean");
    expect(kindOf("sms.guardianAge", 18)).toBe("number");
    expect(kindOf("credit.monthInvoiceAccountTypes", ["institutional"])).toBe("accountTypes");
    expect(kindOf("credit.limitReviewMonths", 6)).toBe("number");
    expect(kindOf("credit.repaymentBankAccount", null)).toBe("bankAccount");
    expect(kindOf("payments.banglaQrSettlementAccountId", null)).toBe("settlementAccount");
    expect(kindOf("online.whatsappIntakeBranchId", null)).toBe("intakeBranch");
    expect(kindOf("online.whatsappAutoReply", "Thanks")).toBe("longtext");
    expect(kindOf("payments.payLinkChannels", ["whatsapp", "sms"])).toBe("payLinkChannels");
    expect(kindOf("credit.repaymentMinPaisa", 10_000)).toBe("money");
    expect(kindOf("credit.remoteRepayment", true)).toBe("boolean");
    expect(kindOf("credit.autoDebit", true)).toBe("boolean");
    expect(kindOf("credit.autoDebitRetries", 3)).toBe("number");
    expect(kindOf("sales.cashRoundingStepPaisa", 100)).toBe("choice");
    expect(kindOf("pos.scaleBarcodeValue", "weight")).toBe("choice");
    expect(kindOf("inventory.replenishFromWarehouseId", "")).toBe("warehouse");
    expect(kindOf("loyalty.earnUnitPaisa", 10000)).toBe("money");
    expect(kindOf("credit.overrideCeilingBp", 1000)).toBe("percent");
    expect(kindOf("loyalty.pointsPerUnit", 1)).toBe("number");
    expect(kindOf("pos.scaleBarcodePrefix", "2")).toBe("text");
    expect(kindOf("online.courierAllowedHazards", [])).toBe("courierAllowed");
    expect(kindOf("online.stockBufferMilli", 1000)).toBe("qty");
    expect(kindOf("online.refundPolicy", "")).toBe("longtext");
    expect(kindOf("online.weighedOverPickBp", 1000)).toBe("percent");
  });
});

describe("parseSettingInput", () => {
  it("turns a percentage into basis points", () => {
    expect(parseSettingInput("credit.overrideCeilingBp", "percent", "12.5", null)).toEqual({
      value: 1250,
    });
    expect(parseSettingInput("credit.overrideCeilingBp", "percent", "abc", null).error).toBe(
      "Write a percentage, e.g. 10 or 12.5",
    );
  });

  it("stores a quantity as milli-units", () => {
    expect(parseSettingInput("online.stockBufferMilli", "qty", "2", null)).toEqual({ value: 2000 });
    const account = {
      bankName: "City Bank",
      branchName: "Gulshan",
      accountName: "SuperShop Ltd",
      accountNumber: "1234567890",
      routingNumber: null,
    };
    expect(
      parseSettingInput("credit.repaymentBankAccount", "bankAccount", "", null, account),
    ).toEqual({ value: account });
    expect(
      parseSettingInput("credit.repaymentBankAccount", "bankAccount", "", null, {
        ...account,
        accountNumber: "",
      }).error,
    ).toBe("Account number: fill it in");
    expect(parseSettingInput("credit.repaymentBankAccount", "bankAccount", "", null, null)).toEqual(
      { value: null },
    );
    const key = "payments.banglaQrSettlementAccountId";
    const bankId = "0193a8b0-0000-7000-8000-000000000001";
    expect(parseSettingInput(key, "settlementAccount", "", null, bankId)).toEqual({
      value: bankId,
    });
    expect(parseSettingInput(key, "settlementAccount", "", null, null)).toEqual({ value: null });
    expect(parseSettingInput(key, "settlementAccount", "", null, "x").error).toBe(
      "Choose an active bank account",
    );
    const intake = "online.whatsappIntakeBranchId";
    expect(parseSettingInput(intake, "intakeBranch", "", null, bankId)).toEqual({ value: bankId });
    expect(parseSettingInput(intake, "intakeBranch", "", null, null)).toEqual({ value: null });
    expect(parseSettingInput(intake, "intakeBranch", "", null, "x").error).toBe("Choose a branch");
    const pilot = "inventory.shelfCameraPilotBranchId";
    expect(kindOf(pilot, null)).toBe("pilotBranch");
    expect(parseSettingInput(pilot, "pilotBranch", "", null, bankId)).toEqual({ value: bankId });
    expect(parseSettingInput(pilot, "pilotBranch", "", null, null)).toEqual({ value: null });
    expect(parseSettingInput(pilot, "pilotBranch", "", null, "x").error).toBe("Choose a branch");
    expect(parseSettingInput("online.lowStockMilli", "qty", "0.5", null)).toEqual({ value: 500 });
    expect(parseSettingInput("online.stockBufferMilli", "qty", "a lot", null).error).toBe(
      "Write a quantity, e.g. 1 or 0.5",
    );
  });

  it("accepts whole numbers only", () => {
    expect(parseSettingInput("loyalty.pointsPerUnit", "number", "2", null)).toEqual({ value: 2 });
    expect(parseSettingInput("loyalty.pointsPerUnit", "number", "1.5", null).error).toBe(
      "Enter a whole number",
    );
  });

  it("stores money as paisa and the rounding step as a number", () => {
    expect(parseSettingInput("loyalty.earnUnitPaisa", "money", "", paisa(20000))).toEqual({
      value: 20000,
    });
    expect(parseSettingInput("sales.cashRoundingStepPaisa", "choice", "500", null)).toEqual({
      value: 500,
    });
  });

  it("reports values the setting does not allow", () => {
    expect(parseSettingInput("loyalty.earnUnitPaisa", "money", "", null).error).toBeTruthy();
  });
});

describe("receipt and payment settings", () => {
  it("edits them with the matching editor", () => {
    expect(kindOf("receipt.paperWidthMm", 80)).toBe("choice");
    expect(kindOf("receipt.footerText", "")).toBe("longtext");
    expect(kindOf("payments.enabledMethods", ["cash"])).toBe("methods");
    expect(kindOf("payments.accounts", [])).toBe("accounts");
  });

  it("stores the paper width as a number", () => {
    expect(parseSettingInput("receipt.paperWidthMm", "choice", "58", null)).toEqual({ value: 58 });
  });

  it("keeps cash among the methods", () => {
    expect(parseSettingInput("payments.enabledMethods", "methods", "", null, ["bkash"]).error).toBe(
      "Cash is always taken",
    );
    expect(
      parseSettingInput("payments.enabledMethods", "methods", "", null, ["cash", "bkash"]),
    ).toEqual({ value: ["cash", "bkash"] });
  });

  it("names the account line that is wrong", () => {
    const result = parseSettingInput("payments.accounts", "accounts", "", null, [
      { method: "bkash", label: "Merchant", number: "01711000000" },
      { method: "nagad", label: "Nagad", number: "#" },
    ]);
    expect(result.error).toBe("Line 2: Use 3–40 letters, digits, spaces or dashes");
  });
});

describe("account lines", () => {
  it("asks for a missing label in plain words", () => {
    expect(
      parseSettingInput("payments.accounts", "accounts", "", null, [
        { method: "bkash", label: "", number: "01711000000" },
      ]).error,
    ).toBe("Line 1: give it a label");
  });
});

describe("phone clock-in area (HRM-04)", () => {
  it("is edited as a geofence", () => {
    expect(kindOf("hr.clockInGeofence", null)).toBe("geofence");
  });

  it("takes a point in Bangladesh and a radius, or nothing", () => {
    const area = geofenceOf("24.374", "88.601", "150");
    expect(parseSettingInput("hr.clockInGeofence", "geofence", "", null, area)).toEqual({
      value: { lat: 24.374, lng: 88.601, radiusMeters: 150 },
    });
    expect(geofenceOf(" ", "", "")).toBeNull();
    expect(parseSettingInput("hr.clockInGeofence", "geofence", "", null, null)).toEqual({
      value: null,
    });
  });

  it("refuses a half-filled or out-of-country area", () => {
    for (const area of [
      geofenceOf("24.374", "", "150"),
      geofenceOf("51.5", "88.6", "150"),
      geofenceOf("24.3", "88.6", "5"),
    ])
      expect(parseSettingInput("hr.clockInGeofence", "geofence", "", null, area).error).toMatch(
        /^Latitude 20–27/,
      );
  });
});

describe("purchasing rules (PUR-12, PUR-13)", () => {
  it("edits the grade prices as percentages and the bad-label rule as a choice", () => {
    expect(kindOf("purchasing.farmGradeFactorsBp", { A: 10_000, B: 9_000, C: 7_500 })).toBe(
      "grades",
    );
    expect(kindOf("purchasing.labelNonCompliance", "quarantine")).toBe("choice");
    expect(
      parseSettingInput("purchasing.farmGradeFactorsBp", "grades", "", null, {
        A: 10_000,
        B: 9_250,
        C: 7_000,
      }),
    ).toEqual({ value: { A: 10_000, B: 9_250, C: 7_000 } });
    expect(
      parseSettingInput("purchasing.farmGradeFactorsBp", "grades", "", null, {
        A: Number.NaN,
        B: 9_000,
        C: 7_500,
      }).error,
    ).toBe("Write each grade as a percentage from 0 to 200");
  });

  it("shows descriptions without feature codes or storage units", () => {
    expect(
      settingDescription(
        "PUR-13: what each grade pays, as a share of the day's benchmark price (10,000 = the full benchmark).",
      ),
    ).toBe("What each grade pays, as a share of the day's benchmark price.");
  });

  it("drops units the editor already shows (PUR-14 settings)", () => {
    expect(settingLabel("Large order line (paisa)")).toBe("Large order line");
    expect(settingLabel("High waste (basis points of sales)")).toBe("High waste (of sales)");
    expect(settingLabel("Forecast gap (basis points)")).toBe("Forecast gap");
    expect(
      settingDescription(
        "An order is cut so that stock sells within this share of the product's shelf life, in basis points (7000 = 70 %).",
      ),
    ).toBe("An order is cut so that stock sells within this share of the product's shelf life.");
  });
});

describe("bank transfer rails (PAY-08)", () => {
  it("edits the rail limits as three amounts", () => {
    expect(
      kindOf("payments.railLimits", {
        rtgsMinPaisa: 10_000_000,
        npsbMaxPaisa: 50_000_000,
        beftnMaxPaisa: 5_000_000_000,
      }),
    ).toBe("railLimits");
    expect(
      parseSettingInput("payments.railLimits", "railLimits", "", null, {
        rtgsMinPaisa: Number.NaN,
        npsbMaxPaisa: 50_000_000,
        beftnMaxPaisa: 5_000_000_000,
      }).error,
    ).toBe("Enter all three amounts");
    expect(
      settingDescription(
        "PAY-08: RTGS from this amount, NPSB up to this amount, BEFTN up to this amount (paisa).",
      ),
    ).toBe("RTGS from this amount, NPSB up to this amount, BEFTN up to this amount.");
  });
});

describe("bill matching tolerance (SUP-08)", () => {
  it("edits the tolerance as a percentage and an amount", () => {
    expect(kindOf("purchasing.matchTolerance", { costBp: 0, amountPaisa: 100 })).toBe(
      "matchTolerance",
    );
    expect(
      parseSettingInput("purchasing.matchTolerance", "matchTolerance", "", null, {
        costBp: 250,
        amountPaisa: 5_000,
      }),
    ).toEqual({ value: { costBp: 250, amountPaisa: 5_000 } });
    expect(
      parseSettingInput("purchasing.matchTolerance", "matchTolerance", "", null, {
        costBp: Number.NaN,
        amountPaisa: 0,
      }).error,
    ).toBe("A cost tolerance of 0 to 50 % and an amount, or 0");
    expect(
      settingDescription(
        "SUP-08: how far a receipt cost may exceed the order cost (basis points) and an invoice total may differ from the receipt (paisa) and still match.",
      ),
    ).toBe(
      "How far a receipt cost may exceed the order cost and an invoice total may differ from the receipt and still match.",
    );
  });
});

describe("delivery appointments (SUP-16)", () => {
  const dock = {
    enabled: true,
    docks: 2,
    slotMinutes: 60,
    opensAt: "09:00",
    closesAt: "17:00",
    closedWeekdays: [5],
    bookAheadDays: 14,
  };
  it("edits the dock as one value and checks it with the shared rules", () => {
    expect(kindOf("purchasing.dock", dock)).toBe("dock");
    expect(parseSettingInput("purchasing.dock", "dock", "", null, dock)).toEqual({ value: dock });
    expect(
      parseSettingInput("purchasing.dock", "dock", "", null, { ...dock, closesAt: "08:00" }).error,
    ).toBe("Closing must be after opening");
    expect(
      parseSettingInput("purchasing.dock", "dock", "", null, { ...dock, docks: Number.NaN }).error,
    ).toBe("1–20 bays, slots of 15–240 minutes, and booking 1–90 days ahead");
  });

  it("edits the cold-chain settings as values (CLD-02, CLD-03)", () => {
    const monitoring = {
      criticalMarginDeci: 30,
      escalateAfterMinutes: 30,
      missedLogGraceMinutes: 30,
    };
    expect(kindOf("inventory.coldMonitoring", monitoring)).toBe("coldMonitoring");
    expect(
      parseSettingInput("inventory.coldMonitoring", "coldMonitoring", "", null, monitoring),
    ).toEqual({ value: monitoring });
    expect(
      parseSettingInput("inventory.coldMonitoring", "coldMonitoring", "", null, {
        ...monitoring,
        escalateAfterMinutes: Number.NaN,
      }).error,
    ).toMatch(/escalation after 5–1,440 minutes/);
    const dispatch = {
      required: true,
      maxAgeMinutes: 60,
      chilledMinDeci: -20,
      chilledMaxDeci: 80,
      frozenMaxDeci: -150,
    };
    expect(kindOf("online.coldDispatchCheck", dispatch)).toBe("coldDispatch");
    expect(
      parseSettingInput("online.coldDispatchCheck", "coldDispatch", "", null, dispatch),
    ).toEqual({ value: dispatch });
    expect(
      parseSettingInput("online.coldDispatchCheck", "coldDispatch", "", null, {
        ...dispatch,
        chilledMaxDeci: -30,
      }).error,
    ).toBe("The highest chilled temperature must be above the lowest");
  });

  it("edits production planning as one value (PRD-02)", () => {
    const planning = { lookbackWeeks: 4, safetyBp: 1000 };
    expect(kindOf("inventory.productionPlanning", planning)).toBe("productionPlanning");
    expect(
      parseSettingInput("inventory.productionPlanning", "productionPlanning", "", null, planning),
    ).toEqual({ value: planning });
    expect(
      parseSettingInput("inventory.productionPlanning", "productionPlanning", "", null, {
        lookbackWeeks: 13,
        safetyBp: 1000,
      }).error,
    ).toBe("1 to 12 weeks, and a margin of 0 to 100 %");
  });

  it("chooses how electronic payments are refunded (D-159, Q-PR6)", () => {
    expect(kindOf("sales.electronicRefundMethod", "cash")).toBe("choice");
    expect(
      parseSettingInput("sales.electronicRefundMethod", "choice", "store_credit", null),
    ).toEqual({ value: "store_credit" });
    expect(
      parseSettingInput("sales.electronicRefundMethod", "choice", "bkash", null).error,
    ).toBeTruthy();
  });

  it("picks the D-159 policies from fixed lists (Q-FIN18, Q-VAT13, Q-HR2)", () => {
    expect(kindOf("purchasing.psrMissing", "higher_rate")).toBe("choice");
    expect(kindOf("sales.belowDeclaredPrice", "refuse")).toBe("choice");
    expect(kindOf("hr.absenceDeductionMethod", "basic_days_in_month")).toBe("choice");
    expect(kindOf("hr.leaveSkipsDayOff", true)).toBe("boolean");
    expect(parseSettingInput("purchasing.psrMissing", "choice", "block", null)).toEqual({
      value: "block",
    });
    expect(parseSettingInput("hr.absenceDeductionMethod", "choice", "gross_30", null)).toEqual({
      value: "gross_30",
    });
  });
});

describe("online payment set-up (INT-01, INT-02, D-170)", () => {
  const merchant = {
    tag: "26",
    guid: "bd.com.example",
    merchantId: "M12345",
    mcc: "5411",
    merchantName: "SuperShop",
    city: "Rajshahi",
    callback: true,
  };

  it("edits the gateways as a list and the QR merchant as an account or nothing", () => {
    expect(kindOf("payments.onlineGateways", [])).toBe("gateways");
    expect(kindOf("payments.banglaQrMerchant", null)).toBe("qrMerchant");
    expect(
      parseSettingInput("payments.onlineGateways", "gateways", "", null, ["bkash", "nagad"]),
    ).toEqual({ value: ["bkash", "nagad"] });
    expect(parseSettingInput("payments.banglaQrMerchant", "qrMerchant", "", null, null)).toEqual({
      value: null,
    });
    expect(
      parseSettingInput("payments.banglaQrMerchant", "qrMerchant", "", null, merchant).error,
    ).toBeUndefined();
  });

  it("edits a branch's couriers in order and its district or none (ONL-18)", () => {
    expect(kindOf("online.couriers", [])).toBe("couriers");
    expect(kindOf("online.courierHomeDistrict", null)).toBe("district");
    expect(kindOf("online.courierFeeInsidePaisa", 7000)).toBe("money");
    expect(
      parseSettingInput("online.couriers", "couriers", "", null, ["steadfast", "pathao"]),
    ).toEqual({ value: ["steadfast", "pathao"] });
    expect(parseSettingInput("online.courierHomeDistrict", "district", "", null, null)).toEqual({
      value: null,
    });
    expect(parseSettingInput("online.courierHomeDistrict", "district", "", null, "Bogura")).toEqual(
      { value: "Bogura" },
    );
  });

  it("names the merchant field that is wrong", () => {
    expect(
      parseSettingInput("payments.banglaQrMerchant", "qrMerchant", "", null, {
        ...merchant,
        mcc: "54",
      }).error,
    ).toBe("Category code: Four digits");
    expect(
      parseSettingInput("payments.banglaQrMerchant", "qrMerchant", "", null, {
        ...merchant,
        tag: "70",
      }).error,
    ).toBe("Account tag: A tag from 26 to 51");
  });
});

/** A setting's schema without its nullable, default or optional wrappers. */
function innerSchema(schema: z.ZodType): z.ZodType {
  const wrapped =
    schema instanceof z.ZodNullable ||
    schema instanceof z.ZodDefault ||
    schema instanceof z.ZodOptional;
  return wrapped ? innerSchema(schema.unwrap() as z.ZodType) : schema;
}

describe("settings with a fixed list of values", () => {
  /** Edited by a picker of their own rather than the choice list. */
  const OWN_PICKER = new Set(["online.courierHomeDistrict"]);

  it("are each picked from exactly the values the API takes (D-172 delivery proof included)", () => {
    const enums = Object.entries(SETTING_DEFINITIONS).flatMap(([key, definition]) => {
      const schema = innerSchema(definition.schema as z.ZodType);
      return schema instanceof z.ZodEnum && !OWN_PICKER.has(key)
        ? [{ key, values: schema.options.map(String), fallback: definition.defaultValue }]
        : [];
    });
    expect(enums.map((entry) => entry.key)).toContain("online.deliveryProof");
    enums.forEach(({ key, values, fallback }) => {
      expect(kindOf(key, fallback), key).toBe("choice");
      expect(
        choicesOf(key)
          .map((choice) => choice.value)
          .sort(),
        key,
      ).toEqual([...values].sort());
    });
  });
});

describe("analytics settings (BIZ-03, BIZ-04, SRM-06)", () => {
  it("edits each as fields and refuses a B share below A", () => {
    const rules = SETTING_DEFINITIONS["inventory.assortmentRules"].defaultValue;
    expect(kindOf("inventory.forecasting", {})).toBe("forecasting");
    expect(kindOf("inventory.assortmentRules", rules)).toBe("assortmentRules");
    expect(kindOf("purchasing.supplierScoreWeights", {})).toBe("scoreWeights");
    expect(
      parseSettingInput("inventory.assortmentRules", "assortmentRules", "", null, {
        ...rules,
        bShareBp: rules.aShareBp,
      }).error,
    ).toBe("4–52 weeks; A from 10 to 99 % with B above it; X from 5 to 200 % with Y above it");
    expect(
      parseSettingInput("inventory.assortmentRules", "assortmentRules", "", null, rules).value,
    ).toEqual(rules);
  });
});

describe("promotional send window (NTF-06)", () => {
  it("is edited as two times, to midnight at most, and refuses a backwards window", () => {
    expect(kindOf("sms.promoSendWindow", { from: "09:00", to: "20:00" })).toBe("sendWindow");
    expect(sendWindowText({ from: "09:00", to: "20:00" })).toBe("09:00–20:00, Dhaka time");
    expect(sendWindowText({ from: "10:00", to: "24:00" })).toBe("10:00 to midnight, Dhaka time");
    const window = { from: "08:30", to: "24:00" };
    expect(parseSettingInput("sms.promoSendWindow", "sendWindow", "", null, window)).toEqual({
      value: window,
    });
    expect(
      parseSettingInput("sms.promoSendWindow", "sendWindow", "", null, {
        from: "20:00",
        to: "09:00",
      }).error,
    ).toBe("Choose both times; the window ends after it starts, on the same day");
  });

  it("leaves no setting stored as an object to a plain text box", () => {
    const objects = Object.entries(SETTING_DEFINITIONS).filter(
      ([, definition]) =>
        typeof definition.defaultValue === "object" && definition.defaultValue !== null,
    );
    expect(objects.map(([key]) => key)).toContain("sms.promoSendWindow");
    objects.forEach(([key, definition]) =>
      expect(kindOf(key, definition.defaultValue), key).not.toBe("text"),
    );
  });
});

describe("sign-in security and due reminders (AUTH-03, CRD-08, D-228)", () => {
  it("edits every setting stored as an object or a list as that value, never as typed text", () => {
    const values = Object.entries(SETTING_DEFINITIONS).filter(
      ([key, definition]) =>
        typeof definition.defaultValue === "object" &&
        definition.defaultValue !== null &&
        // Settings with a screen of their own are edited there, not here.
        !(key in OWN_SCREEN),
    );
    expect(values.map(([key]) => key)).toEqual(
      expect.arrayContaining([
        "credit.dueReminders",
        "security.staffSecondFactorRoles",
        "security.totpRequiredRoles",
        "security.healthThresholds",
        "security.backOfficeIpAllowList",
        "security.roleSessionLifetimes",
      ]),
    );
    values.forEach(([key, definition]) =>
      expect(
        parseSettingInput(
          key,
          kindOf(key, definition.defaultValue),
          "",
          null,
          definition.defaultValue,
        ),
        key,
      ).toEqual({ value: definition.defaultValue }),
    );
  });

  it("edits the authenticator roles and the health thresholds", () => {
    const totpRoles = SETTING_DEFINITIONS["security.totpRequiredRoles"].defaultValue;
    expect(kindOf("security.totpRequiredRoles", totpRoles)).toBe("staffRoles");
    const thresholds = SETTING_DEFINITIONS["security.healthThresholds"].defaultValue;
    expect(kindOf("security.healthThresholds", thresholds)).toBe("healthThresholds");
    expect(configSummary("healthThresholds", thresholds)).toBe(
      "Till offline after 10 min · behind after 60 min · backup older than 26 h · restore test older than 35 days · jobs silent 10 min",
    );
    const retention = SETTING_DEFINITIONS["security.dataRetention"].defaultValue;
    expect(kindOf("security.dataRetention", retention)).toBe("dataRetention");
    expect(configSummary("dataRetention", retention)).toBe(
      "Sign-in records 90 days · logs 12 months · message text 24 months · carts 30 days · archive after 24 months · sales, stock, accounts and audit kept 12 years",
    );
    expect(
      kindOf(
        "security.smsSecondFactorFallback",
        SETTING_DEFINITIONS["security.smsSecondFactorFallback"].defaultValue,
      ),
    ).toBe("boolean");
  });

  it("edits the network allow-list and the role sign-in lifetimes (06 §12a, D-232)", () => {
    const allowList = SETTING_DEFINITIONS["security.backOfficeIpAllowList"].defaultValue;
    expect(kindOf("security.backOfficeIpAllowList", allowList)).toBe("ipAllowList");
    const lifetimes = SETTING_DEFINITIONS["security.roleSessionLifetimes"].defaultValue;
    expect(kindOf("security.roleSessionLifetimes", lifetimes)).toBe("roleLifetimes");
    const on = { enabled: true, ranges: [], clients: ["web"] };
    expect(
      parseSettingInput("security.backOfficeIpAllowList", "ipAllowList", "", null, on),
    ).toEqual({ error: IP_ALLOWLIST_ERROR });
    const twice = [...lifetimes, lifetimes[0]];
    expect(
      parseSettingInput("security.roleSessionLifetimes", "roleLifetimes", "", null, twice),
    ).toEqual({ error: ROLE_LIFETIMES_ERROR });
    const tooShort = [{ role: "owner", idleMinutes: 1, absoluteMinutes: 60 }];
    expect(
      parseSettingInput("security.roleSessionLifetimes", "roleLifetimes", "", null, tooShort),
    ).toEqual({ error: ROLE_LIFETIMES_ERROR });
  });

  it("picks the role list and the reminder fields, and words them", () => {
    const roles = SETTING_DEFINITIONS["security.staffSecondFactorRoles"].defaultValue;
    expect(kindOf("security.staffSecondFactorRoles", roles)).toBe("staffRoles");
    expect(roleNames(roles)).toBe("Owner, Manager, Area manager, System administrator");
    expect(roleNames([])).toBe("");
    const reminders = SETTING_DEFINITIONS["credit.dueReminders"].defaultValue;
    expect(kindOf("credit.dueReminders", reminders)).toBe("dueReminders");
    expect(configSummary("dueReminders", reminders)).toBe(
      "2 days before it is due · when overdue, then every 7 days",
    );
    expect(
      configSummary("dueReminders", { ...reminders, daysBefore: 0, overdueEveryDays: 1 }),
    ).toBe("On the due date · when overdue, then every 1 day");
    expect(configSummary("dueReminders", { ...reminders, overdueEveryDays: 0 })).toBe(
      "2 days before it is due · once when overdue",
    );
    expect(configSummary("dueReminders", { ...reminders, enabled: false })).toBe("Off");
    expect(
      kindOf(
        "security.trustedDeviceDays",
        SETTING_DEFINITIONS["security.trustedDeviceDays"].defaultValue,
      ),
    ).toBe("number");
  });
});
