// @vitest-environment node
import { existsSync, readdirSync, readFileSync, statSync } from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";

const ROOT = path.resolve(import.meta.dirname, "..");

function pages(dir: string): string[] {
  return readdirSync(dir).flatMap((name) => {
    const full = path.join(dir, name);
    if (statSync(full).isDirectory()) return pages(full);
    return name === "page.tsx" || name === "layout.tsx" ? [full] : [];
  });
}

function moduleFile(specifier: string, from: string): string | null {
  const base = specifier.startsWith("@/")
    ? path.join(ROOT, specifier.slice(2))
    : specifier.startsWith(".")
      ? path.resolve(path.dirname(from), specifier)
      : null;
  if (!base) return null;
  return (
    [".ts", ".tsx", "/index.ts", "/index.tsx"].map((ext) => base + ext).find(existsSync) ?? null
  );
}

describe("server pages", () => {
  // A constant read from a "use client" module reaches a server component as a client
  // reference, so redirect() sent people to a garbage URL (/franchise, design pass N3).
  it("never redirect to a value imported from a client module", () => {
    const offenders: string[] = [];
    for (const file of pages(path.join(ROOT, "app"))) {
      const source = readFileSync(file, "utf8");
      if (source.startsWith('"use client"')) continue;
      for (const call of source.matchAll(/redirect\(\s*([A-Za-z_$][\w$]*)/g)) {
        const name = call[1] ?? "";
        const imported = new RegExp(`import\\s*\\{[^}]*\\b${name}\\b[^}]*\\}\\s*from\\s*"([^"]+)"`);
        const from = imported.exec(source)?.[1];
        const target = from ? moduleFile(from, file) : null;
        if (target && readFileSync(target, "utf8").startsWith('"use client"')) {
          offenders.push(`${path.relative(ROOT, file)}: ${name} from ${from}`);
        }
      }
    }
    expect(offenders).toEqual([]);
  });
});
