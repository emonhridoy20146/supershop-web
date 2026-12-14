import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { OpenAccountForm } from "./credit";

const calls = vi.hoisted(() => ({ list: [] as { method: string; path: string; body: unknown }[] }));
vi.mock("@/lib/api", async (original) => {
  const actual = await original<typeof import("@/lib/api")>();
  const record = (method: string) => async (path: string, body?: unknown) => {
    calls.list.push({ method, path, body });
    return {};
  };
  return { ...actual, api: { ...actual.api, post: record("post"), patch: record("patch") } };
});
vi.mock("sonner", () => ({ toast: { success: vi.fn() } }));
vi.mock("@/features/auth/session", () => ({
  useSession: () => ({
    can: () => true,
    activeBranch: { id: "b-1", code: "MN", name: "Main branch" },
    me: { branches: [{ id: "b-1", code: "MN", name: "Main branch" }] },
  }),
}));

// The scope fields use a Radix control that measures itself; jsdom has no ResizeObserver.
vi.stubGlobal(
  "ResizeObserver",
  class {
    observe() {}
    unobserve() {}
    disconnect() {}
  },
);

function renderForm(customer: { id: string; name: string; givenName: string | null }) {
  const onDone = vi.fn();
  render(
    <QueryClientProvider client={new QueryClient()}>
      <OpenAccountForm customer={customer} onDone={onDone} />
    </QueryClientProvider>,
  );
  return onDone;
}

async function fillAccount() {
  await userEvent.type(screen.getByLabelText(/Credit limit/), "5000");
  await userEvent.type(screen.getByLabelText(/Reason/), "Regular buyer");
}

describe("opening credit for a customer known only by a number (D-276)", () => {
  beforeEach(() => {
    calls.list = [];
  });

  it("asks for the name, saves it on the customer, then opens the account", async () => {
    const onDone = renderForm({ id: "c-1", name: "0171****678", givenName: null });
    await fillAccount();
    await userEvent.click(screen.getByRole("button", { name: "Open credit account" }));
    expect(
      await screen.findByText("A credit account needs the customer's name"),
    ).toBeInTheDocument();
    expect(calls.list).toEqual([]);

    await userEvent.type(screen.getByLabelText(/Customer's name/), "Rahima Begum");
    await userEvent.click(screen.getByRole("button", { name: "Open credit account" }));
    await vi.waitFor(() => expect(onDone).toHaveBeenCalledWith("c-1"));
    expect(calls.list.map((call) => `${call.method} ${call.path}`)).toEqual([
      "patch /customers/c-1",
      "post /credit-accounts",
    ]);
    expect(calls.list[0]?.body).toEqual({ name: "Rahima Begum" });
  });

  it("does not ask a named customer again", async () => {
    renderForm({ id: "c-2", name: "Karim Mia", givenName: "Karim Mia" });
    expect(screen.queryByLabelText(/Customer's name/)).toBeNull();
    await fillAccount();
    await userEvent.click(screen.getByRole("button", { name: "Open credit account" }));
    await vi.waitFor(() =>
      expect(calls.list.map((call) => `${call.method} ${call.path}`)).toEqual([
        "post /credit-accounts",
      ]),
    );
  });
});
