import { cn } from "@/lib/cn";

const CHOICE =
  "flex cursor-pointer items-start gap-3 rounded-lg border p-3 has-[:checked]:border-primary has-[:checked]:bg-primary/5 has-[:focus-visible]:outline-2 has-[:focus-visible]:outline-ring";

/** A row of radio cards: one choice, each with a line under it. */
export function Choices<T extends string>({
  name,
  legend,
  value,
  options,
  onChange,
  columns = "sm:grid-cols-3",
}: {
  name: string;
  legend: string;
  value: T;
  options: readonly { value: T; label: string; note?: string; off?: boolean }[];
  onChange: (value: T) => void;
  columns?: string;
}) {
  return (
    <fieldset className={cn("grid gap-2", columns)}>
      <legend className="mb-1 text-sm font-medium">{legend}</legend>
      {options.map((option) => (
        <label
          key={option.value}
          className={cn(CHOICE, option.off && "cursor-not-allowed opacity-60")}
        >
          <input
            type="radio"
            name={name}
            value={option.value}
            checked={value === option.value}
            disabled={option.off}
            onChange={() => onChange(option.value)}
            className="mt-1 accent-primary"
          />
          <span className="flex flex-col">
            <span className="font-medium">{option.label}</span>
            {option.note ? (
              <span className="text-xs text-muted-foreground">{option.note}</span>
            ) : null}
          </span>
        </label>
      ))}
    </fieldset>
  );
}
