/**
 * Barcode symbols for printed labels (CAT-12), as module strings ("1" bar, "0" space) that
 * `BarcodeSvg` draws. EAN-13, EAN-8 and UPC-A for retail codes (in-house codes are EAN-13);
 * Code 128 for anything else (SKUs). Rendering only: the check digit of a GTIN must already
 * be right (the API refuses wrong ones), so a wrong one is an error here.
 */
import { gtinCheckDigit, gtinKind } from "@supershop/shared";

const L = [
  "0001101",
  "0011001",
  "0010011",
  "0111101",
  "0100011",
  "0110001",
  "0101111",
  "0111011",
  "0110111",
  "0001011",
];
const R = L.map((code) => code.replace(/./g, (bit) => (bit === "1" ? "0" : "1")));
const G = R.map((code) => [...code].reverse().join(""));
/** Parity of the six left digits of an EAN-13, chosen by its first digit. */
const PARITY = [
  "LLLLLL",
  "LLGLGG",
  "LLGGLG",
  "LLGGGL",
  "LGLLGG",
  "LGGLLG",
  "LGGGLL",
  "LGLGLG",
  "LGLGGL",
  "LGGLGL",
];

function digitsOf(code: string): number[] {
  return [...code].map(Number);
}

function assertCheckDigit(code: string): void {
  const body = code.slice(0, -1);
  if (gtinCheckDigit(body) !== Number(code.at(-1))) {
    throw new RangeError(`${code} has a wrong check digit`);
  }
}

export function ean13Modules(code: string): string {
  if (!/^\d{13}$/.test(code)) throw new RangeError("EAN-13 needs 13 digits");
  assertCheckDigit(code);
  const [first = 0, ...rest] = digitsOf(code);
  const parity = PARITY[first] ?? "LLLLLL";
  const left = rest
    .slice(0, 6)
    .map((digit, index) => (parity[index] === "G" ? G : L)[digit])
    .join("");
  const right = rest
    .slice(6)
    .map((digit) => R[digit])
    .join("");
  return `101${left}01010${right}101`;
}

export function ean8Modules(code: string): string {
  if (!/^\d{8}$/.test(code)) throw new RangeError("EAN-8 needs 8 digits");
  assertCheckDigit(code);
  const digits = digitsOf(code);
  const left = digits
    .slice(0, 4)
    .map((digit) => L[digit])
    .join("");
  const right = digits
    .slice(4)
    .map((digit) => R[digit])
    .join("");
  return `101${left}01010${right}101`;
}

/** Bar/space widths of Code 128 values 0–105, then the stop pattern (106). */
export const CODE128_WIDTHS = [
  "212222",
  "222122",
  "222221",
  "121223",
  "121322",
  "131222",
  "122213",
  "122312",
  "132212",
  "221213",
  "221312",
  "231212",
  "112232",
  "122132",
  "122231",
  "113222",
  "123122",
  "123221",
  "223211",
  "221132",
  "221231",
  "213212",
  "223112",
  "312131",
  "311222",
  "321122",
  "321221",
  "312212",
  "322112",
  "322211",
  "212123",
  "212321",
  "232121",
  "111323",
  "131123",
  "131321",
  "112313",
  "132113",
  "132311",
  "211313",
  "231113",
  "231311",
  "112133",
  "112331",
  "132131",
  "113123",
  "113321",
  "133121",
  "313121",
  "211331",
  "231131",
  "213113",
  "213311",
  "213131",
  "311123",
  "311321",
  "331121",
  "312113",
  "312311",
  "332111",
  "314111",
  "221411",
  "431111",
  "111224",
  "111422",
  "121124",
  "121421",
  "141122",
  "141221",
  "112214",
  "112412",
  "122114",
  "122411",
  "142112",
  "142211",
  "241211",
  "221114",
  "413111",
  "241112",
  "134111",
  "111242",
  "121142",
  "121241",
  "114212",
  "124112",
  "124211",
  "411212",
  "421112",
  "421211",
  "212141",
  "214121",
  "412121",
  "111143",
  "111341",
  "131141",
  "114113",
  "114311",
  "411113",
  "411311",
  "113141",
  "114131",
  "311141",
  "411131",
  "211412",
  "211214",
  "211232",
  "2331112",
] as const;

const START_B = 104;
const START_C = 105;
const STOP = 106;

/** Code 128 values for the text: set C for an even run of digits, else set B (ASCII 32–126). */
export function code128Values(text: string): number[] {
  if (text.length === 0) throw new RangeError("Nothing to encode");
  const values =
    /^\d+$/.test(text) && text.length % 2 === 0 && text.length >= 4
      ? [START_C, ...(text.match(/\d\d/g) ?? []).map(Number)]
      : [
          START_B,
          ...[...text].map((char) => {
            const value = char.charCodeAt(0) - 32;
            if (value < 0 || value > 94) throw new RangeError(`Cannot encode "${char}"`);
            return value;
          }),
        ];
  const checksum =
    values.reduce((sum, value, index) => sum + value * (index === 0 ? 1 : index), 0) % 103;
  return [...values, checksum, STOP];
}

export function code128Modules(text: string): string {
  return code128Values(text)
    .map((value) =>
      [...(CODE128_WIDTHS[value] ?? "")]
        .map((width, index) => (index % 2 === 0 ? "1" : "0").repeat(Number(width)))
        .join(""),
    )
    .join("");
}

export interface BarcodeSymbol {
  readonly kind: "ean13" | "ean8" | "code128";
  readonly modules: string;
  /** The text printed under the bars. */
  readonly text: string;
}

/** The best symbol for a code: its GTIN form when it is one, else Code 128. */
export function barcodeSymbol(code: string): BarcodeSymbol {
  const kind = gtinKind(code);
  if (kind === "ean13") return { kind, modules: ean13Modules(code), text: code };
  if (kind === "ean8") return { kind, modules: ean8Modules(code), text: code };
  if (kind === "upca") return { kind: "ean13", modules: ean13Modules(`0${code}`), text: code };
  return { kind: "code128", modules: code128Modules(code), text: code };
}

/** Runs of bars as [start, width] in modules, to draw as rectangles. */
export function barRuns(modules: string): [number, number][] {
  const runs: [number, number][] = [];
  for (let index = 0; index < modules.length; index += 1) {
    if (modules[index] !== "1") continue;
    const start = index;
    while (modules[index + 1] === "1") index += 1;
    runs.push([start, index - start + 1]);
  }
  return runs;
}
