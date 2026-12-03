"use client";

import { useState } from "react";
import { Field } from "@/components/form/field";
import { Textarea } from "@/components/ui/textarea";
import { ApiError } from "@/lib/api";
import { parseSerials, serialCountProblem } from "./model";

/**
 * What the API asks for when serial-tracked units move without their serials (D-159, Q-SER1):
 * the line (by id or number) and how many serials it needs. Null for any other error.
 */
export function serialsRefusal(
  error: unknown,
): { itemId: string | null; lineNo: number | null; required: number } | null {
  if (!(error instanceof ApiError) || error.rule !== "SERIALS_REQUIRED") return null;
  const details = error.details;
  if (typeof details !== "object" || details === null) return null;
  const read = (key: string) => (key in details ? (details as Record<string, unknown>)[key] : null);
  const required = read("required");
  if (typeof required !== "number") return null;
  const itemId = read("itemId") ?? read("lineId");
  const lineNo = read("lineNo");
  return {
    itemId: typeof itemId === "string" ? itemId : null,
    lineNo: typeof lineNo === "number" ? lineNo : null,
    required,
  };
}

interface Asked {
  readonly key: string;
  readonly label: string;
  readonly required: number;
}

/**
 * WMS-11 / Q-SER1: a form's serial fields, added one line at a time as the API asks for them, or
 * up front when the screen already knows a line is serial-tracked. Keeps what was typed.
 */
export function useSerialPrompt(
  idPrefix: string,
  /** Lines already known to need serials, with those saved before (editing a draft). */
  initial: readonly (Asked & { readonly serialNos: readonly string[] })[] = [],
) {
  const [asked, setAsked] = useState<readonly Asked[]>(() =>
    initial.map(({ key, label, required }) => ({ key, label, required })),
  );
  const [texts, setTexts] = useState<Record<string, string>>(() =>
    Object.fromEntries(initial.map((entry) => [entry.key, entry.serialNos.join("\n")])),
  );
  const problems = Object.fromEntries(
    asked.flatMap((entry) => {
      const problem = serialCountProblem(parseSerials(texts[entry.key] ?? ""), entry.required);
      return problem ? [[entry.key, problem]] : [];
    }),
  );
  const ask = (entry: Asked) =>
    setAsked((current) =>
      current.some((item) => item.key === entry.key)
        ? current.map((item) => (item.key === entry.key ? entry : item))
        : [...current, entry],
    );
  return {
    asked,
    /** The serials typed for a line; empty when none were asked. */
    serialsOf: (key: string) =>
      asked.some((entry) => entry.key === key) ? parseSerials(texts[key] ?? "") : [],
    /** Serials for the lines asked, as `[{itemId, serialNos}]`. */
    serialList: () =>
      asked.map((entry) => ({
        itemId: entry.key,
        serialNos: parseSerials(texts[entry.key] ?? ""),
      })),
    complete: Object.keys(problems).length === 0,
    ask,
    reset: () => {
      setAsked([]);
      setTexts({});
    },
    fields: asked.map((entry) => {
      const serials = parseSerials(texts[entry.key] ?? "");
      const problem = problems[entry.key];
      const id = `${idPrefix}-serials-${entry.key}`;
      return (
        <Field
          key={entry.key}
          id={id}
          label={`Serials: ${entry.label}`}
          hint={`Scan the serial or IMEI of each of the ${entry.required} piece${entry.required === 1 ? "" : "s"}, one after another (${serials.length} of ${entry.required}).`}
          error={problem && serials.length > 0 ? problem : undefined}
          required
        >
          <Textarea
            id={id}
            rows={Math.min(8, Math.max(3, entry.required))}
            className="font-mono uppercase"
            value={texts[entry.key] ?? ""}
            onChange={(event) =>
              setTexts((current) => ({ ...current, [entry.key]: event.target.value }))
            }
          />
        </Field>
      );
    }),
  };
}
