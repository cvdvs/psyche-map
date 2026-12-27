// Where the atlas is and which port to use. `npm run new` writes psyche-map.config.json;
// PSYCHE_ATLAS and PSYCHE_MAP_PORT in the environment win over it.
import { existsSync, readFileSync } from 'node:fs';
import { homedir } from 'node:os';
import { join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

export const ROOT = fileURLToPath(new URL('..', import.meta.url));
export const CONFIG_FILE = join(ROOT, 'psyche-map.config.json');
export const fullPath = (path) => resolve(ROOT, path.replace(/^~(?=$|[\\/])/, homedir()));

let settings = {};
if (existsSync(CONFIG_FILE)) {
  try { settings = JSON.parse(readFileSync(CONFIG_FILE, 'utf8')); } catch (error) {
    console.error(`psyche-map.config.json can't be read: ${error.message}`);
    process.exit(1);
  }
}

export const ATLAS = fullPath(process.env.PSYCHE_ATLAS ?? settings.atlas ?? '~/Documents/Psyche Atlas');
export const PORT = Number(process.env.PSYCHE_MAP_PORT ?? settings.port ?? 4640);
export const PLACEMENTS_FILE = join(ATLAS, 'Psyche Map placements.json');
export const CAN_ADD = true; // the page may add new notes to the atlas

// What to do when it can't start.
export const HELP = {
  missing: 'Run "npm run new" to make one, or "npm run demo" to look around a made-up one first. If you moved yours, put the new place in psyche-map.config.json, and build the Mac app again if you use it.',
  port: 'If something else uses it, set "port" in psyche-map.config.json.',
};
