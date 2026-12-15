import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { render, screen } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import { HandheldHome } from "./home";

vi.mock("next/navigation", () => ({
  usePathname: () => "/m/home",
  useRouter: () => ({ replace: vi.fn() }),
}));
vi.mock("@/features/auth/api", () => ({
  useLogout: () => ({ isPending: false, mutate: vi.fn() }),
}));
vi.mock("@/features/auth/session", () => ({
  useSession: () => ({
    me: { user: { name: "Karim" }, branches: [{ id: "b-1", code: "MN", name: "Main branch" }] },
    activeBranch: { id: "b-1", code: "MN", name: "Main branch" },
    setActiveBranch: vi.fn(),
    can: (permission: string) =>
      ["hr.self", "putaway.perform", "pick.perform", "stock.count"].includes(permission),
  }),
}));
vi.mock("@/lib/api", () => ({
  api: { get: vi.fn(async () => ({ counts: { putaway: 0, pick: 0, count: 2 } })) },
}));

describe("staff app home (design pass S2)", () => {
  it("shows the waiting work on each task and puts those with work first", async () => {
    render(
      <QueryClientProvider client={new QueryClient()}>
        <HandheldHome />
      </QueryClientProvider>,
    );
    expect(await screen.findByText("2 waiting")).toBeInTheDocument();
    const tiles = screen
      .getAllByRole("link")
      .filter((link) => link.closest("main"))
      .map((link) => link.querySelector("span.text-lg")?.textContent);
    expect(tiles).toEqual(["Count", "Me", "Put-away", "Pick"]);
    expect(screen.queryByText("0 waiting")).toBeNull();
  });
});
