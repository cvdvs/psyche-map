// Opens a made-up atlas on its own port, so you can look around before writing anything.
// It's a fresh copy in demo/ every time; drag, add and reset as much as you like.
import { cpSync, rmSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = fileURLToPath(new URL('..', import.meta.url));
const demo = join(root, 'demo');
rmSync(demo, { recursive: true, force: true });
for (const from of ['starter', 'sample-atlas']) cpSync(join(root, from), demo, { recursive: true });
process.env.PSYCHE_ATLAS = demo;
process.env.PSYCHE_MAP_PORT ??= '4641';
await import('./serve.mjs');
