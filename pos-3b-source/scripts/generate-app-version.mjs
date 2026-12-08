/** Stub mínimo: genera metadatos de versión para Vite. */
import { writeFileSync, mkdirSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');

export function generarVersionApp({ maxCambios = 10 } = {}) {
  const meta = {
    version: '1.1.0',
    buildId: `local-${Date.now()}`,
    builtAt: new Date().toISOString(),
    cambios: [],
    maxCambios,
  };
  try {
    mkdirSync(join(root, 'public'), { recursive: true });
    writeFileSync(
      join(root, 'public', 'version.json'),
      JSON.stringify(meta, null, 2),
    );
  } catch {
    // ignore
  }
  return meta;
}

if (import.meta.url === `file://${process.argv[1]}`) {
  console.log(generarVersionApp());
}
