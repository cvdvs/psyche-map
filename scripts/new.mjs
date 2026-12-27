// Makes an atlas: a folder with the archetypes to start from and templates for your own notes.
//   npm run new                              -> ~/Documents/Psyche Atlas
//   npm run new -- "~/Notes/Inner Map"       -> wherever you like
// It never touches a note that's already there, so it's safe on a folder you're using.
import { cpSync, existsSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { CONFIG_FILE, ROOT, fullPath } from './config.mjs';

const where = process.argv[2] ?? '~/Documents/Psyche Atlas';
const atlas = fullPath(where);
cpSync(join(ROOT, 'starter'), atlas, { recursive: true, force: false });

const settings = existsSync(CONFIG_FILE) ? JSON.parse(readFileSync(CONFIG_FILE, 'utf8')) : {};
writeFileSync(CONFIG_FILE, `${JSON.stringify({ ...settings, atlas: where.startsWith('~') ? where : atlas }, null, 2)}\n`);
console.log(`Your atlas is at ${atlas}\nStart the map with "npm start" and add your first dream there.`);
