/** For tests only: the site's published data, read from disk. */
import { readFileSync } from 'node:fs';

const file = (path) => new URL(`../../public/${path}`, import.meta.url);

export const readData = (path) => JSON.parse(readFileSync(file(`data/${path}`), 'utf8'));
export const readBytes = (path) => { const b = readFileSync(file(`data/${path}`)); return b.buffer.slice(b.byteOffset, b.byteOffset + b.byteLength); };
