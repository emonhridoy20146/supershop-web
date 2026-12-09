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
