/**
 * The Howlader Supershop logo (D-249), drawn by `.brand-logo` in `globals.css`: three mask
 * layers, each painted with a design token, so it follows the theme. Size it with a height
 * class (`h-7`); the width follows.
 *
 * `layout="mark"` is the cart alone: only where the full name is beside it or there is no room
 * for it. `reversed` is for a brand-green surface: everything in that surface's text colour,
 * the disc still in the accent.
 *
 * The back-office shell writes the same element by hand (`features/shell`), because every byte
 * there is in the JavaScript of every back-office route (05 §11).
 */
const LAYOUT = { horizontal: "", stacked: " brand-stacked", mark: " brand-mark" } as const;

export function BrandLogo({
  layout = "horizontal",
  reversed = false,
  label = "Howlader Supershop",
  className = "",
}: {
  layout?: keyof typeof LAYOUT;
  reversed?: boolean;
  label?: string;
  className?: string;
}) {
  return (
    <span
      role="img"
      aria-label={label}
      className={`brand-logo${LAYOUT[layout]}${reversed ? " brand-reversed" : ""} ${className}`}
    >
      <i />
    </span>
  );
}
