import { PERMISSIONS, type Permission } from "@supershop/shared";
import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { useState } from "react";
import { describe, expect, it, vi } from "vitest";
import { PermissionMatrix } from "./permission-matrix";

vi.mock("sonner", () => ({ toast: { info: vi.fn(), success: vi.fn(), error: vi.fn() } }));

function Harness({
  initial = [],
  grantable = PERMISSIONS,
  defaults,
  disabled,
  onValue,
}: {
  initial?: Permission[];
  grantable?: readonly string[];
  defaults?: string[];
  disabled?: boolean;
  onValue?: (value: ReadonlySet<Permission>) => void;
}) {
  const [value, setValue] = useState<ReadonlySet<Permission>>(new Set(initial));
  return (
    <PermissionMatrix
      audience="staff"
      value={value}
      onChange={(next) => {
        setValue(next);
        onValue?.(next);
      }}
      grantable={new Set(grantable)}
      defaults={defaults ? new Set(defaults) : null}
      disabled={disabled}
    />
  );
}

async function openAll() {
  await userEvent.click(screen.getByRole("button", { name: "Expand all" }));
}

describe("PermissionMatrix", () => {
  it("starts collapsed with a count per group and opens a group on demand", async () => {
    render(<Harness initial={["branch.view"]} />);
    expect(screen.queryByLabelText(/View branches and regions/)).not.toBeInTheDocument();
    const group = screen.getByRole("button", { name: /Organisation/ });
    expect(group).toHaveAttribute("aria-expanded", "false");
    expect(group).toHaveTextContent("1 of");
    await userEvent.click(group);
    expect(screen.getByLabelText(/View branches and regions/)).toBeChecked();
  });

  it("ticking a permission also ticks what it needs", async () => {
    const onValue = vi.fn();
    render(<Harness onValue={onValue} />);
    await openAll();
    await userEvent.click(screen.getByLabelText(/Create and edit branches and regions/));
    expect([...onValue.mock.lastCall![0]].sort()).toEqual(["branch.manage", "branch.view"]);
    expect(screen.getByLabelText(/View branches and regions/)).toBeChecked();
  });

  it("unticking a permission also unticks what depends on it", async () => {
    const onValue = vi.fn();
    render(<Harness initial={["branch.view", "branch.manage"]} onValue={onValue} />);
    await openAll();
    await userEvent.click(screen.getByLabelText(/View branches and regions/));
    expect(onValue.mock.lastCall![0].size).toBe(0);
  });

  it("does not let someone change a permission they do not hold", async () => {
    const onValue = vi.fn();
    render(<Harness grantable={["branch.view"]} onValue={onValue} />);
    await openAll();
    const locked = screen.getByLabelText(/Create and edit branches and regions/);
    expect(locked).toBeDisabled();
    await userEvent.click(screen.getByLabelText(/View branches and regions/));
    expect([...onValue.mock.lastCall![0]]).toEqual(["branch.view"]);
  });

  it("a group checkbox ticks only what the person may grant", async () => {
    const onValue = vi.fn();
    render(<Harness grantable={["branch.view", "business.view"]} onValue={onValue} />);
    await userEvent.click(
      screen.getByRole("checkbox", { name: "All permissions in Organisation" }),
    );
    expect([...onValue.mock.lastCall![0]].sort()).toEqual(["branch.view", "business.view"]);
  });

  it("marks differences from a system role's defaults and sensitive permissions", async () => {
    render(
      <Harness
        initial={["branch.view", "branch.manage"]}
        defaults={["branch.view", "business.view"]}
      />,
    );
    await openAll();
    expect(screen.getByText("Added to default")).toBeInTheDocument();
    expect(screen.getByText("Removed from default")).toBeInTheDocument();
    expect(screen.getAllByText("Sensitive").length).toBeGreaterThan(0);
  });

  it("filters by search and shows an empty state with a way back", async () => {
    render(<Harness />);
    await userEvent.type(
      screen.getByRole("searchbox", { name: "Search permissions" }),
      "audit log",
    );
    expect(screen.getByLabelText(/View the audit log/)).toBeInTheDocument();
    expect(screen.queryByLabelText(/View branches and regions/)).not.toBeInTheDocument();
    await userEvent.clear(screen.getByRole("searchbox", { name: "Search permissions" }));
    await userEvent.type(screen.getByRole("searchbox", { name: "Search permissions" }), "zzzz");
    expect(screen.getByText("No permissions match")).toBeInTheDocument();
    await userEvent.click(screen.getByRole("button", { name: "Show all" }));
    expect(screen.getByRole("button", { name: /Organisation/ })).toBeInTheDocument();
  });

  it("is read-only when disabled", async () => {
    render(<Harness initial={["branch.view"]} disabled />);
    await openAll();
    expect(screen.getByLabelText(/View branches and regions/)).toBeDisabled();
    expect(
      screen.getByRole("checkbox", { name: "All permissions in Organisation" }),
    ).toBeDisabled();
  });
});
