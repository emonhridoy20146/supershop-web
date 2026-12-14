import { formatPercentChangeBp, paisa, type GoodsReceiptWarningDto } from "@supershop/shared";
import { Money } from "@/components/money";

/** One goods-receipt warning with the amounts behind it (PUR-05, PUR-12). */
export function WarningDetail({ warning }: { warning: GoodsReceiptWarningDto }) {
  const amounts: { label: string; value: number | undefined }[] = [
    { label: "old cost", value: warning.oldCostPaisa },
    { label: "new cost", value: warning.newCostPaisa },
    { label: "order cost", value: warning.orderCostPaisa },
    { label: "bill cost", value: warning.billCostPaisa },
    { label: "price", value: warning.pricePaisa },
    { label: "MRP", value: warning.mrpPaisa },
    { label: "Mushak VAT", value: warning.mushakVatPaisa },
    { label: "lines' VAT", value: warning.linesVatPaisa },
  ];
  const shown = amounts.filter((entry) => entry.value !== undefined);
  return (
    <li>
      {warning.lineNo > 0 ? `Line ${warning.lineNo}: ` : ""}
      {warning.message}
      {shown.length > 0 ? (
        <span className="text-muted-foreground">
          {" "}
          (
          {shown.map((entry, index) => (
            <span key={entry.label}>
              {index > 0 ? ", " : ""}
              {entry.label} <Money value={paisa(entry.value ?? 0)} />
            </span>
          ))}
          {warning.changeBp !== undefined ? `, ${formatPercentChangeBp(warning.changeBp)}` : ""})
        </span>
      ) : null}
    </li>
  );
}
