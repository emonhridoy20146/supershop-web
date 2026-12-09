const BYTES_PER_MB = 1024 * 1024;

/**
 * A file too large to send, said before it is read or uploaded (06 §7), so a person is not left
 * waiting on a long upload only to be refused. `maxBytes` is the limit the API applies.
 */
export function fileSizeProblem(
  file: { readonly size: number } | null | undefined,
  maxBytes: number,
): string | null {
  if (!file || file.size <= maxBytes) return null;
  return `The file is larger than ${Math.floor(maxBytes / BYTES_PER_MB)} MB. Split it and upload each part.`;
}

/**
 * Text read from a file that is longer than the API takes, said before it is sent. `maxChars` is
 * the API's limit in characters as JavaScript counts them (UTF-16 code units).
 */
export function textLengthProblem(text: string, maxChars: number): string | null {
  if (text.length <= maxChars) return null;
  return `The file is longer than ${maxChars.toLocaleString("en-US")} characters. Split it and upload each part.`;
}
