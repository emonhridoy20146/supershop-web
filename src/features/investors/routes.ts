/**
 * The investor-store section's paths. A plain module (not "use client"), so server pages can
 * redirect to them: a constant read from a client module reaches the server as a client
 * reference, not a string.
 */
export const FRANCHISE = "/franchise";
export const INVESTORS = `${FRANCHISE}/investors`;
export const INVESTOR_STORES = `${FRANCHISE}/stores`;
export const INVESTOR_CHARGES = `${FRANCHISE}/charges`;
export const INVESTOR_SETTLEMENTS = `${FRANCHISE}/settlements`;
