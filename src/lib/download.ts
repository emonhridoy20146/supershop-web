/** Hands a file to the browser's download (CSV exports, PDFs, import templates, labels). */
export function saveBlob(fileName: string, blob: Blob): void {
  const url = URL.createObjectURL(blob);
  const link = document.createElement("a");
  link.href = url;
  link.download = fileName;
  link.click();
  // Revoked a moment later: some browsers start the download only after the click returns.
  window.setTimeout(() => URL.revokeObjectURL(url), 1000);
}
