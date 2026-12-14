import { render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { useState } from "react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { BranchLockProvider, useBranchLock } from "./branch-lock";
import { HandheldBranch } from "./branch-switcher";

const MAIN = { id: "b-1", code: "MN", name: "Main branch" };
const BAZAR = { id: "b-2", code: "BZ", name: "Bazar branch" };

const session = vi.hoisted(() => ({
  branches: [] as { id: string; code: string; name: string }[],
  active: null as { id: string; code: string; name: string } | null,
  setActiveBranch: vi.fn(),
}));
vi.mock("@/features/auth/session", () => ({
  useSession: () => ({
    me: { branches: session.branches },
    activeBranch: session.active,
    setActiveBranch: session.setActiveBranch,
  }),
}));
vi.mock("sonner", () => ({ toast: { success: vi.fn() } }));

/** A task screen that holds the branch while its count is open. */
function CountScreen() {
  const [open, setOpen] = useState(true);
  useBranchLock(
    open ? "A count is open. Send it or go back to the list, then change branch." : null,
  );
  return (
    <button type="button" onClick={() => setOpen(false)}>
      Back to the list
    </button>
  );
}

function renderShell(withTask = false) {
  return render(
    <BranchLockProvider>
      <HandheldBranch />
      {withTask ? <CountScreen /> : null}
    </BranchLockProvider>,
  );
}

describe("handheld branch switcher", () => {
  beforeEach(() => {
    session.setActiveBranch.mockReset();
    session.branches = [MAIN, BAZAR];
    session.active = MAIN;
  });

  it("shows the only branch as plain text", () => {
    session.branches = [MAIN];
    renderShell();
    expect(screen.getByLabelText("Branch")).toHaveTextContent("Main branch");
    expect(screen.queryByRole("button", { name: /Change branch/ })).toBeNull();
  });

  it("changes branch from the sheet", async () => {
    renderShell();
    await userEvent.click(
      screen.getByRole("button", { name: "Branch: Main branch. Change branch" }),
    );
    const sheet = await screen.findByRole("dialog", { name: "Work in branch" });
    await userEvent.click(within(sheet).getByRole("button", { name: /Bazar branch/ }));
    expect(session.setActiveBranch).toHaveBeenCalledWith("b-2");
  });

  it("refuses while a task is open, and allows it once the task is closed", async () => {
    renderShell(true);
    await userEvent.click(screen.getByRole("button", { name: /Change branch/ }));
    let sheet = await screen.findByRole("dialog", { name: "Work in branch" });
    expect(within(sheet).getByText(/A count is open/)).toBeInTheDocument();
    const bazar = within(sheet).getByRole("button", { name: /Bazar branch/ });
    expect(bazar).toBeDisabled();
    await userEvent.click(bazar);
    expect(session.setActiveBranch).not.toHaveBeenCalled();

    await userEvent.keyboard("{Escape}");
    await userEvent.click(screen.getByRole("button", { name: "Back to the list" }));
    await userEvent.click(screen.getByRole("button", { name: /Change branch/ }));
    sheet = await screen.findByRole("dialog", { name: "Work in branch" });
    expect(within(sheet).queryByText(/A count is open/)).toBeNull();
    await userEvent.click(within(sheet).getByRole("button", { name: /Bazar branch/ }));
    expect(session.setActiveBranch).toHaveBeenCalledWith("b-2");
  });

  it("says so when no branch is assigned", () => {
    session.branches = [];
    session.active = null;
    renderShell();
    expect(screen.getByText(/No branch assigned/)).toBeInTheDocument();
  });
});
