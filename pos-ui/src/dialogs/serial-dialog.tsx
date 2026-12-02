import { X } from "lucide-react";
import { useState } from "react";
import type { PosController } from "../use-pos";
import { PosButton } from "../ui/button";
import { PosDialog } from "../ui/dialog";
import { PosField, PosInput } from "../ui/field";

/**
 * POS-24: a serial-tracked product (phones, appliances) is sold piece by piece by its serial /
 * IMEI. Each scan here adds one piece; a piece is taken off by removing its serial. The dialog
 * stays open for the next piece until Done.
 */
export function SerialDialog({ pos }: { pos: PosController }) {
  const item = pos.serialFor;
  const [text, setText] = useState("");
  const [error, setError] = useState<string | null>(null);
  const line = item
    ? pos.cart.lines.find((entry) => entry.variantId === item.variantId && entry.serialNos)
    : undefined;
  const serials = line?.serialNos ?? [];
  const close = () => {
    setText("");
    setError(null);
    pos.closeSerialPrompt();
  };
  return (
    <PosDialog
      open={item !== null}
      onOpenChange={(open) => (open ? null : close())}
      title="Serial / IMEI"
      description={
        item
          ? `${item.name} is sold by serial: scan the serial or IMEI on each piece${item.warrantyMonths ? ` (warranty ${item.warrantyMonths} months)` : ""}.`
          : undefined
      }
      footer={
        <PosButton variant="primary" onClick={close}>
          Done
        </PosButton>
      }
    >
      <form
        id="pos-serial"
        className="flex flex-col gap-3"
        onSubmit={(event) => {
          event.preventDefault();
          const value = text.trim();
          if (!value) return setError("Scan or type the serial");
          if (pos.addSerial(value)) {
            setText("");
            setError(null);
          } else setError(`${value.toUpperCase()} was not added`);
        }}
      >
        <PosField id="pos-serial-input" label="Serial or IMEI" error={error ?? undefined}>
          <PosInput
            id="pos-serial-input"
            value={text}
            autoFocus
            autoComplete="off"
            autoCapitalize="characters"
            spellCheck={false}
            className="font-mono uppercase"
            aria-invalid={error ? true : undefined}
            onChange={(event) => {
              setText(event.target.value);
              setError(null);
            }}
          />
        </PosField>
        <PosButton type="submit">Add piece</PosButton>
      </form>
      {serials.length > 0 ? (
        <section aria-labelledby="pos-serial-list" className="flex flex-col gap-1">
          <h3 id="pos-serial-list" className="text-sm font-medium">
            On this bill ({serials.length} piece{serials.length === 1 ? "" : "s"})
          </h3>
          <ul className="flex flex-col divide-y rounded-md border">
            {serials.map((serialNo) => (
              <li key={serialNo} className="flex items-center justify-between gap-2 px-3 py-1.5">
                <span className="font-mono text-sm">{serialNo}</span>
                <PosButton
                  size="sm"
                  variant="ghost"
                  aria-label={`Take ${serialNo} off the bill`}
                  onClick={() =>
                    line && pos.dispatch({ type: "removeSerial", lineId: line.id, serialNo })
                  }
                >
                  <X aria-hidden />
                </PosButton>
              </li>
            ))}
          </ul>
        </section>
      ) : null}
    </PosDialog>
  );
}
