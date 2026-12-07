"use client";

import { Copy, Download } from "lucide-react";
import { toast } from "sonner";
import { downloadText, toCsv } from "@/components/data-table/csv";
import { Alert } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { batchRows, formatCardNumber } from "./model";

async function copy(text: string, done: string) {
  try {
    await navigator.clipboard.writeText(text);
    toast.success(done);
  } catch {
    toast.error("Could not copy; select the numbers instead");
  }
}

/**
 * Full card numbers, shown once (only their hashes are kept, D-169): a warning, the numbers in
 * groups of four, and copy and CSV download so they can be printed or handed over.
 */
export function ShownOnceCodes({
  codes,
  fileName,
}: {
  codes: readonly string[];
  fileName: string;
}) {
  if (codes.length === 0) return null;
  return (
    <div className="flex flex-col gap-3">
      <Alert tone="warning" title="Shown only now">
        Only the last four digits are kept. Copy or download the{" "}
        {codes.length === 1 ? "number" : "numbers"} before you close this.
      </Alert>
      <ol
        className="flex max-h-64 flex-col gap-1 overflow-y-auto rounded-md border bg-muted/40 p-3"
        aria-label={codes.length === 1 ? "Card number" : "Card numbers"}
      >
        {codes.map((code, index) => (
          <li key={code} className="flex items-baseline gap-3">
            {codes.length > 1 ? (
              <span className="w-10 text-right text-xs text-muted-foreground tabular-nums">
                {index + 1}.
              </span>
            ) : null}
            <span className="font-mono text-base tracking-wider tabular-nums">
              {formatCardNumber(code)}
            </span>
          </li>
        ))}
      </ol>
      <div className="flex flex-wrap gap-2">
        <Button
          type="button"
          variant="outline"
          onClick={() =>
            void copy(
              codes.map(formatCardNumber).join("\n"),
              codes.length === 1 ? "Number copied" : "Numbers copied",
            )
          }
        >
          <Copy aria-hidden />
          {codes.length === 1 ? "Copy number" : "Copy all"}
        </Button>
        <Button
          type="button"
          variant="outline"
          onClick={() =>
            downloadText(
              fileName,
              toCsv(batchRows(codes), [
                { header: "No.", value: (row) => row.serial },
                { header: "Card number", value: (row) => row.number },
                { header: "Digits", value: (row) => row.digits },
              ]),
            )
          }
        >
          <Download aria-hidden />
          Download CSV
        </Button>
      </div>
    </div>
  );
}
