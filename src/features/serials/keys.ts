/** React Query keys of the serial-number screens (WMS-11) and warranty slips (POS-24). */
export const serialKeys = {
  all: ["serials"] as const,
  list: (query: object) => ["serials", "list", query] as const,
  one: (id: string) => ["serials", "one", id] as const,
  slip: (saleId: string) => ["serials", "slip", saleId] as const,
};
