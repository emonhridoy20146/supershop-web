/**
 * The unsent-export file check (docs/08 §7). Kept apart from `model.ts` because its Zod schema
 * pulls in the shared sync, sales and customer schemas: the upload dialog loads it only when a
 * file is chosen, so the desktop counters and sync review pages stay within budget (05 §11).
 */
import { unsentExportBodySchema, type UnsentExportBody } from "@supershop/shared";

export type ExportFileCheck =
  | {
      readonly ok: true;
      readonly body: UnsentExportBody;
      readonly documents: number;
      readonly exportedAt: string;
    }
  | { readonly ok: false; readonly problem: string };

/**
 * Reads a counter's unsent-export file (docs/08 §7) far enough to say what it is before it is
 * sent. The server checks the signature; this only catches the wrong file.
 */
export function checkExportFile(text: string, expectedTerminalId: string | null): ExportFileCheck {
  let parsed: unknown;
  try {
    parsed = JSON.parse(text);
  } catch {
    return { ok: false, problem: "This is not a JSON file. Choose the file the counter exported." };
  }
  const result = unsentExportBodySchema.safeParse(parsed);
  if (!result.success) {
    return {
      ok: false,
      problem:
        "This is not a desktop counter's unsent export. Choose the .json file from the counter's “Export unsent” button.",
    };
  }
  if (expectedTerminalId && result.data.terminalId !== expectedTerminalId) {
    return {
      ok: false,
      problem: "This file was exported by another counter. Upload it from that counter's row.",
    };
  }
  return {
    ok: true,
    body: parsed as UnsentExportBody,
    documents: result.data.documents.length,
    exportedAt: result.data.exportedAt,
  };
}
