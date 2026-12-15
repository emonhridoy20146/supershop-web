"use client";

import {
  DropdownMenuCheckboxItem,
  DropdownMenuContent,
  DropdownMenuLabel,
} from "@/components/ui/dropdown-menu";

/** "Columns": which columns show (05 §6). Loaded the first time the menu opens (05 §11). */
export function ColumnsMenu({
  columns,
}: {
  columns: readonly {
    id: string;
    label: string;
    visible: boolean;
    toggle: (show: boolean) => void;
  }[];
}) {
  return (
    <DropdownMenuContent align="end">
      <DropdownMenuLabel>Show columns</DropdownMenuLabel>
      {columns.map((column) => (
        <DropdownMenuCheckboxItem
          key={column.id}
          checked={column.visible}
          onCheckedChange={(value) => column.toggle(value === true)}
          onSelect={(event) => event.preventDefault()}
        >
          {column.label}
        </DropdownMenuCheckboxItem>
      ))}
    </DropdownMenuContent>
  );
}
