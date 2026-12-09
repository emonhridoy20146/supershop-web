"use client";

import { formatQty, milliQty, type BinDto } from "@supershop/shared";
import { Badge } from "@/components/ui/badge";
import { useSession } from "@/features/auth/session";
import { useLocations } from "@/features/inventory/api";
import { SelectControl } from "@/features/settings/form-controls";
import { binFillBp } from "./api";

/** "12 / 40" with the share full, or "12 (no limit)". */
export function BinFill({ bin }: { bin: Pick<BinDto, "capacityMilli" | "usedMilli"> }) {
  const fill = binFillBp(bin);
  if (fill === null)
    return (
      <span className="tabular-nums">
        {formatQty(milliQty(bin.usedMilli))}{" "}
        <span className="text-muted-foreground">(no limit)</span>
      </span>
    );
  return (
    <span className="flex items-center gap-2 tabular-nums">
      <span>
        {formatQty(milliQty(bin.usedMilli))} / {formatQty(milliQty(bin.capacityMilli ?? 0))}
      </span>
      <Badge tone={fill >= 10_000 ? "destructive" : fill >= 8_000 ? "warning" : "neutral"}>
        {Math.floor(fill / 100)}%
      </Badge>
    </span>
  );
}

export function LocationSelect({
  id,
  value,
  onChange,
  invalid,
}: {
  id: string;
  value: string;
  onChange: (value: string) => void;
  invalid?: boolean;
}) {
  const { activeBranch } = useSession();
  const locations = useLocations(activeBranch?.id ?? null);
  return (
    <SelectControl
      id={id}
      value={value}
      onChange={onChange}
      invalid={invalid}
      placeholder={locations.isPending ? "Loading…" : "Choose the location"}
      options={(locations.data ?? [])
        .filter((location) => location.type !== "quarantine")
        .map((location) => ({ value: location.id, label: `${location.code} · ${location.name}` }))}
    />
  );
}
