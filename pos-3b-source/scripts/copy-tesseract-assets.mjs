/** Stub: en el POS original copia assets de tesseract; aquí no-op. */
export function copyTesseractAssets() {
  return false;
}

if (import.meta.url === `file://${process.argv[1]}`) {
  copyTesseractAssets();
}
