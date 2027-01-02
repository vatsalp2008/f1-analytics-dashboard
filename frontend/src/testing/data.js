/** For tests only: the site's published data, read from disk. */
import { existsSync, readFileSync } from 'node:fs';

const file = (path) => new URL(`../../public/${path}`, import.meta.url);

export const readData = (path) => JSON.parse(readFileSync(file(`data/${path}`), 'utf8'));
/** A season's official standings, or null for a new one: it has none until its first race has been counted. */
export const readTable = (season) => (existsSync(file(`data/${season}/standings.json`)) ? readData(`${season}/standings.json`) : null);
export const readBytes = (path) => { const b = readFileSync(file(`data/${path}`)); return b.buffer.slice(b.byteOffset, b.byteOffset + b.byteLength); };
