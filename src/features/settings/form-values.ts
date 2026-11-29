import { z } from "zod";

/**
 * Text boxes always hold strings; the API takes `null` for "not set". These helpers turn an
 * empty box into `null` and check anything else with the shared schema, keeping its message.
 */
export function blankToNull<S extends z.ZodType>(schema: S) {
  return z.string().transform((value, ctx): z.output<S> | null => {
    const trimmed = value.trim();
    if (trimmed === "") return null;
    const result = schema.safeParse(trimmed);
    if (!result.success) {
      for (const issue of result.error.issues)
        ctx.addIssue({ code: "custom", message: issue.message });
      return z.NEVER;
    }
    return result.data;
  });
}

/** A whole number typed into a text box (counts, areas); empty is `null`. */
export function wholeNumber(options: { min: number; max: number; label: string }) {
  return z.string().transform((value, ctx): number | null => {
    const trimmed = value.trim().replace(/,/g, "");
    if (trimmed === "") return null;
    if (!/^\d+$/.test(trimmed)) {
      ctx.addIssue({ code: "custom", message: `Enter ${options.label} as a whole number` });
      return z.NEVER;
    }
    const parsed = Number(trimmed);
    if (parsed < options.min || parsed > options.max) {
      ctx.addIssue({
        code: "custom",
        message: `Use a number from ${options.min.toLocaleString("en-US")} to ${options.max.toLocaleString("en-US")}`,
      });
      return z.NEVER;
    }
    return parsed;
  });
}

/** Only the fields whose value differs from the loaded record (PATCH sends changes only). */
export function changedValues<T extends Record<string, unknown>>(
  next: T,
  previous: Record<string, unknown>,
): Partial<T> {
  const changes: Partial<T> = {};
  for (const key of Object.keys(next) as (keyof T & string)[]) {
    if (JSON.stringify(next[key]) !== JSON.stringify(previous[key])) changes[key] = next[key];
  }
  return changes;
}
