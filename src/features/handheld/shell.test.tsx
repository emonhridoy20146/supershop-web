import { render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, expect, it, vi } from "vitest";
import { HandheldShell } from "./shell";

const nav = vi.hoisted(() => ({ pathname: "/m/home" }));
vi.mock("next/navigation", () => ({
  usePathname: () => nav.pathname,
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
    can: () => true,
  }),
}));

function barLabels() {
  const bar = screen.getByRole("navigation", { name: "Handheld" });
  return within(bar)
    .getAllByRole("link")
    .map((link) => link.textContent)
    .concat(
      within(bar)
        .queryAllByRole("button")
        .map((button) => button.textContent),
    );
}

describe("staff app bottom bar (design pass S1)", () => {
  it("shows Home, three tasks and More when there are many tasks", () => {
    nav.pathname = "/m/home";
    render(<HandheldShell title="Home">x</HandheldShell>);
    expect(barLabels()).toEqual(["Home", "Me", "My deliveries", "Field sales", "More"]);
  });

  it("keeps the task you are in on the bar and lists the rest under More", async () => {
    nav.pathname = "/m/count";
    render(<HandheldShell title="Count">x</HandheldShell>);
    expect(barLabels()).toEqual(["Home", "Me", "My deliveries", "Count", "More"]);
    await userEvent.click(screen.getByRole("button", { name: "More" }));
    const sheet = await screen.findByRole("dialog", { name: "Other tasks" });
    expect(
      within(sheet)
        .getAllByRole("link")
        .map((link) => link.textContent),
    ).toEqual(["Field sales", "Put-away", "Pick", "Receive", "Farm produce"]);
  });

  it("puts the way to the back office in the header, not the bar", () => {
    nav.pathname = "/m/home";
    render(<HandheldShell title="Home">x</HandheldShell>);
    expect(screen.getByRole("link", { name: "Back office" })).toBeInTheDocument();
    expect(barLabels()).not.toContain("Back office");
  });
});
