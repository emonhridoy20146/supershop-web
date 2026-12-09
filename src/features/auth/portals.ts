/**
 * The outside portals that sign in with a password and an SMS code (AUTH-05, AUTH-13): suppliers
 * (D-124) and investors (FRN-05, D-222). Each has its own address, sign-in page and words.
 */
export type PortalAudience = "supplier" | "investor";

/** Where the authenticator app is set up while a session may only do that (OPS-10, D-231). */
export const AUTHENTICATOR_SETUP_PATH = "/set-up-authenticator";

export interface Portal {
  /** The portal's home, where a sign-in lands. */
  readonly home: string;
  readonly login: string;
  readonly changePassword: string;
  /** Under the sign-in heading. */
  readonly signInHint: string;
  readonly forgotPassword: string;
}

export const PORTALS: Readonly<Record<PortalAudience, Portal>> = {
  supplier: {
    home: "/supplier",
    login: "/supplier/login",
    changePassword: "/supplier/change-password",
    signInHint: "For suppliers: use the phone number or e-mail the shop registered for you.",
    forgotPassword: "Forgot your password? Ask the shop to make you a new one.",
  },
  investor: {
    home: "/investor",
    login: "/investor/login",
    changePassword: "/investor/change-password",
    signInHint: "For investors: use the phone number or e-mail the business registered for you.",
    forgotPassword: "Forgot your password? Ask the business to make you a new one.",
  },
};

/** The portal a signed-in user belongs to; null for staff and shoppers. */
export function portalOf(userType: string | undefined): PortalAudience | null {
  if (userType === "supplier" || userType === "investor") return userType;
  return null;
}
