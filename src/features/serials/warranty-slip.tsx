"use client";

import { type WarrantySlipDto } from "@supershop/shared";
import { useQuery } from "@tanstack/react-query";
import { itemName } from "@/features/inventory/item-name";
import { api } from "@/lib/api";
import { formatDate } from "@/lib/format";
import { serialKeys } from "./keys";

/** POS-24: the warranty slip of a sale — serial, product and warranty end per piece. */
export function WarrantySlipSheet({ slip }: { slip: WarrantySlipDto }) {
  return (
    <div className="flex flex-col gap-3 text-sm">
      <div>
        <h1 className="text-xl font-semibold">Warranty slip</h1>
        <p>
          {slip.branch.name} · invoice <span className="font-mono">{slip.invoiceNo}</span> · sold{" "}
          {formatDate(slip.soldOn)}
        </p>
        {slip.customer ? (
          <p>
            Customer: {slip.customer.name}
            {slip.customer.phone ? `, ${slip.customer.phone}` : ""}
          </p>
        ) : null}
      </div>
      <table className="w-full border-collapse">
        <thead>
          <tr className="border-b text-left">
            <th className="py-1 pr-2">Product</th>
            <th className="py-1 pr-2">Serial / IMEI</th>
            <th className="py-1">Warranty until</th>
          </tr>
        </thead>
        <tbody>
          {slip.lines.map((line) => (
            <tr key={line.serialNo} className="border-b">
              <td className="py-1 pr-2">{itemName(line.variant)}</td>
              <td className="py-1 pr-2 font-mono">{line.serialNo}</td>
              <td className="py-1">
                {line.warrantyUntil
                  ? `${formatDate(line.warrantyUntil)} (${line.warrantyMonths} months)`
                  : "No warranty"}
              </td>
            </tr>
          ))}
        </tbody>
      </table>
      <p className="text-xs">
        Keep this slip with the invoice. Warranty service needs the serial shown here.
      </p>
      <div className="mt-8 grid grid-cols-2 gap-6 text-center text-xs">
        <div className="border-t pt-1">Sold by</div>
        <div className="border-t pt-1">Customer</div>
      </div>
    </div>
  );
}

/** The sale's warranty slip, when it sold serial-tracked pieces. */
export function useWarrantySlip(saleId: string, enabled = true) {
  return useQuery({
    queryKey: serialKeys.slip(saleId),
    queryFn: () =>
      api.get<WarrantySlipDto>(`/serials/warranty-slips/${encodeURIComponent(saleId)}`),
    enabled,
    retry: false,
  });
}
