import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import type { ReactNode } from "react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { Dialog, DialogContent } from "@/components/ui/dialog";
import { quickCreateVisible } from "./core";
import { DepartmentQuickForm, LocationQuickForm } from "./forms-setup";

const posted = vi.hoisted(() => ({ calls: [] as { path: string; body: unknown }[] }));
vi.mock("@/lib/api", async (original) => {
  const actual = await original<typeof import("@/lib/api")>();
  return {
    ...actual,
    api: {
      ...actual.api,
      post: async (path: string, body: unknown) => {
        posted.calls.push({ path, body });
        return body;
      },
    },
  };
});
vi.mock("sonner", () => ({ toast: { success: vi.fn() } }));
vi.mock("@/features/auth/session", () => ({
  useSession: () => ({ can: () => true, activeBranch: null, me: { branches: [] } }),
}));

// The location form's kind select measures itself; jsdom has no ResizeObserver.
vi.stubGlobal(
  "ResizeObserver",
  class {
    observe() {}
    unobserve() {}
    disconnect() {}
  },
);

/** The real create forms, as the "+" dialog shows them (D-274 round 2). */
function shown(form: ReactNode) {
  render(
    <QueryClientProvider client={new QueryClient()}>
      <Dialog open>
        <DialogContent>{form}</DialogContent>
      </Dialog>
    </QueryClientProvider>,
  );
}

describe("quick-create of set-up records (D-274 round 2)", () => {
  beforeEach(() => {
    posted.calls = [];
  });

  it("adds a stock location through its own form and hands it back", async () => {
    const onCreated = vi.fn();
    shown(<LocationQuickForm onCreated={onCreated} onCancel={vi.fn()} />);
    await userEvent.type(screen.getByLabelText(/^Code/), "BR1");
    await userEvent.type(screen.getByLabelText(/^Name/), "Back room 1");
    await userEvent.click(screen.getByRole("button", { name: "Add location" }));
    await vi.waitFor(() => expect(onCreated).toHaveBeenCalled());
    expect(posted.calls[0]?.path).toBe("/locations");
    const body = posted.calls[0]?.body as { id: string };
    expect(onCreated).toHaveBeenCalledWith({ id: body.id, label: "BR1 · Back room 1" });
  });

  it("adds a department through the HR form and hands it back", async () => {
    const onCreated = vi.fn();
    shown(<DepartmentQuickForm onCreated={onCreated} onCancel={vi.fn()} />);
    await userEvent.type(screen.getByLabelText(/^Name/), "Delivery");
    await userEvent.keyboard("{Enter}");
    await vi.waitFor(() => expect(onCreated).toHaveBeenCalled());
    expect(posted.calls[0]?.path).toBe("/departments");
    expect(onCreated.mock.calls[0]?.[0]).toMatchObject({ label: "Delivery" });
  });

  it("shows each + only with that record's own create permission", () => {
    const only = (permission: string) => (asked: string) => asked === permission;
    expect(quickCreateVisible("cashAccount", only("expense.manage"), 0)).toBe(false);
    expect(quickCreateVisible("cashAccount", only("cash_account.manage"), 0)).toBe(true);
    expect(quickCreateVisible("department", only("employee.manage"), 0)).toBe(true);
    expect(quickCreateVisible("customerGroup", only("customer.create"), 0)).toBe(false);
    expect(quickCreateVisible("location", only("location.manage"), 1)).toBe(true);
    expect(quickCreateVisible("location", only("location.manage"), 2)).toBe(false);
  });
});
