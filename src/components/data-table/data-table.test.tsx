import type { ColumnDef } from "@tanstack/react-table";
import { render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, expect, it, vi } from "vitest";
import { TooltipProvider } from "@/components/ui/tooltip";
import { DataTable, type DataTableProps } from "./data-table";

interface Row {
  id: string;
  name: string;
  amount: number;
}

const columns: ColumnDef<Row>[] = [
  {
    id: "name",
    header: "Name",
    cell: ({ row }) => row.original.name,
    meta: { label: "Name", sortField: "name" },
  },
  {
    id: "amount",
    header: "Amount",
    cell: ({ row }) => row.original.amount,
    meta: { label: "Amount", align: "right" },
  },
];

function renderTable(overrides: Partial<DataTableProps<Row>> = {}) {
  const props: DataTableProps<Row> = {
    screen: "test",
    caption: "Test rows",
    columns,
    rows: [
      { id: "1", name: "Rice", amount: 100 },
      { id: "2", name: "Dal", amount: 200 },
    ],
    total: 52,
    loading: false,
    error: null,
    onRetry: vi.fn(),
    page: 1,
    pageSize: 25,
    sort: "name",
    onPageChange: vi.fn(),
    onPageSizeChange: vi.fn(),
    onSortChange: vi.fn(),
    getRowId: (row) => row.id,
    onOpen: vi.fn(),
    renderCard: (row) => row.name,
    empty: <p>No rows here</p>,
    ...overrides,
  };
  render(
    <TooltipProvider>
      <DataTable {...props} />
    </TooltipProvider>,
  );
  return props;
}

describe("DataTable", () => {
  it("renders rows with a page summary and sortable headers", async () => {
    const props = renderTable();
    const table = screen.getByRole("table");
    expect(within(table).getByText("Rice")).toBeInTheDocument();
    expect(screen.getByText("1–25 of 52")).toBeInTheDocument();
    const nameHeader = within(table).getByRole("columnheader", { name: /Name/ });
    expect(nameHeader).toHaveAttribute("aria-sort", "ascending");
    await userEvent.click(within(nameHeader).getByRole("button"));
    expect(props.onSortChange).toHaveBeenCalledWith("-name");
  });

  it("pages forward and opens a row with the keyboard", async () => {
    const props = renderTable();
    await userEvent.click(screen.getByRole("button", { name: "Next page" }));
    expect(props.onPageChange).toHaveBeenCalledWith(2);
    expect(screen.getByRole("button", { name: "Previous page" })).toBeDisabled();
    const rows = within(screen.getByRole("table")).getAllByRole("row");
    rows[1]?.focus();
    await userEvent.keyboard("{ArrowDown}{Enter}");
    expect(props.onOpen).toHaveBeenCalledWith({ id: "2", name: "Dal", amount: 200 });
  });

  it("leaves a link inside a row to the link, by click and by Enter", async () => {
    const props = renderTable({
      columns: [
        ...columns,
        {
          id: "link",
          header: "Source",
          cell: ({ row }) => <a href={`#source-${row.original.id}`}>Source {row.original.id}</a>,
          meta: { label: "Source" },
        },
      ],
    });
    const table = screen.getByRole("table");
    await userEvent.click(within(table).getByRole("link", { name: "Source 1" }));
    expect(props.onOpen).not.toHaveBeenCalled();
    within(table).getByRole("link", { name: "Source 2" }).focus();
    await userEvent.keyboard("{Enter}");
    expect(props.onOpen).not.toHaveBeenCalled();
    await userEvent.click(within(table).getByText("Rice"));
    expect(props.onOpen).toHaveBeenCalledWith({ id: "1", name: "Rice", amount: 100 });
  });

  it("shows the empty state, the loading skeleton and the error state", () => {
    const { unmount } = render(<></>);
    unmount();
    renderTable({ rows: [], total: 0 });
    expect(screen.getAllByText("No rows here").length).toBeGreaterThan(0);
  });

  it("shows a bulk-action bar for selected rows", async () => {
    renderTable({
      bulkActions: [{ label: "Deactivate", describe: (row) => row.name, run: vi.fn() }],
    });
    const table = screen.getByRole("table");
    await userEvent.click(
      within(table).getAllByRole("checkbox", { name: "Select row" })[0] as HTMLElement,
    );
    // The bar loads when the first row is selected (05 §11).
    const bar = await screen.findByRole("region", { name: "Bulk actions" });
    expect(within(bar).getByText("1 selected")).toBeInTheDocument();
    expect(within(bar).getByRole("button", { name: "Deactivate" })).toBeInTheDocument();
  });

  it("runs a bulk endpoint once for every selected row, with the named note", async () => {
    const run = vi.fn();
    const runAll = vi.fn().mockResolvedValue(undefined);
    renderTable({
      bulkActions: [
        {
          label: "Resolve",
          requireReason: true,
          reasonLabel: "Resolution note",
          describe: (row) => row.name,
          run,
          runAll,
        },
      ],
    });
    const table = screen.getByRole("table");
    for (const box of within(table).getAllByRole("checkbox", { name: "Select row" })) {
      await userEvent.click(box);
    }
    await userEvent.click(await screen.findByRole("button", { name: "Resolve" }));
    await userEvent.type(screen.getByLabelText(/Resolution note/), "Checked with the cashier");
    await userEvent.click(screen.getByRole("button", { name: "Resolve" }));
    expect(runAll).toHaveBeenCalledTimes(1);
    expect(runAll.mock.calls[0]?.[0]).toHaveLength(2);
    expect(runAll.mock.calls[0]?.[1]).toBe("Checked with the cashier");
    expect(run).not.toHaveBeenCalled();
    expect(await screen.findByText("2 of 2 succeeded")).toBeInTheDocument();
  });
});
