/** Query keys and the page address of product proposals, shared by the staff screens. */
export const proposalKeys = {
  proposals: (query: object) => ["product-proposals", query] as const,
  proposal: (id: string) => ["product-proposals", "one", id] as const,
  dock: ["dock-appointments"] as const,
};

export const proposalRoute = (id: string) => `/purchasing/product-proposals/${id}`;
