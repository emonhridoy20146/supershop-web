import { render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { TooltipProvider } from "@/components/ui/tooltip";
import { Sidebar } from "./sidebar";

const push = vi.fn();
vi.mock("next/navigation", () => ({
  usePathname: () => "/dashboard",
  useRouter: () => ({ push }),
}));
vi.mock("@/features/auth/session", () => ({ useSession: () => ({ canAny: () => true }) }));
vi.mock("./navigation-keywords", () => ({
  NAV_KEYWORDS: { "/expenses": ["generator fuel", "rent"] },
}));

const wide = vi.fn(() => ({ matches: true }) as MediaQueryList);

function renderSidebar() {
  const onSearchEverything = vi.fn();
  render(
    <TooltipProvider>
      <Sidebar collapsed={false} onToggle={vi.fn()} onSearchEverything={onSearchEverything} />
    </TooltipProvider>,
  );
  return onSearchEverything;
}

async function openBox() {
  await userEvent.click(screen.getByRole("button", { name: /Find a screen/ }));
  return screen.findByRole("searchbox", { name: "Find a screen in the menu" });
}

describe("sidebar search (design pass)", () => {
  beforeEach(() => {
    push.mockReset();
    wide.mockReturnValue({ matches: true } as MediaQueryList);
    vi.stubGlobal("matchMedia", wide);
  });
  afterEach(() => vi.unstubAllGlobals());

  it("lists the matching screens instead of the menu and opens the first on Enter", async () => {
    renderSidebar();
    const box = await openBox();
    expect(box).toHaveFocus();
    await userEvent.type(box, "cash bank");
    const found = screen.getByRole("list", { name: "Screens found" });
    expect(
      within(found)
        .getAllByRole("link")
        .map((link) => link.textContent),
    ).toEqual(["Cash and bank"]);
    expect(screen.queryByRole("navigation", { name: "Main navigation" })).toBeNull();
    await userEvent.keyboard("{Enter}");
    expect(push).toHaveBeenCalledWith("/cash");
    // Cleared after opening: the whole menu is back.
    expect(screen.getByRole("navigation", { name: "Main navigation" })).toBeInTheDocument();
  });

  it("finds a screen by a keyword", async () => {
    renderSidebar();
    await userEvent.type(await openBox(), "rent");
    const found = screen.getByRole("list", { name: "Screens found" });
    expect(within(found).getByRole("link", { name: "Expenses" })).toBeInTheDocument();
  });

  it("hands what was typed to the full search, and says when no screen matches", async () => {
    const onSearchEverything = renderSidebar();
    await userEvent.type(await openBox(), "Rahima");
    expect(screen.getByRole("status")).toHaveTextContent("No screen is called “Rahima”");
    await userEvent.click(screen.getByRole("button", { name: /Search everything for “Rahima”/ }));
    expect(onSearchEverything).toHaveBeenCalledWith("Rahima");
  });

  it("opens with Alt+M, or the full search on a narrow rail", async () => {
    const onSearchEverything = renderSidebar();
    await userEvent.keyboard("{Alt>}m{/Alt}");
    expect(await screen.findByRole("searchbox")).toHaveFocus();
    wide.mockReturnValue({ matches: false } as MediaQueryList);
    await userEvent.keyboard("{Alt>}m{/Alt}");
    expect(onSearchEverything).toHaveBeenCalledWith("");
  });
});
