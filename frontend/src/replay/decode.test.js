import { Buffer } from 'node:buffer';
import { gunzipSync, gzipSync } from 'node:zlib';
import { readBytes, readData } from '../testing/data';
import { unpackSteps } from './decode';

// What utils/replay.py unpacks from the same files: [car, sample, steps]…, then the sum of everything
const PYTHON = [
  ['2026/R09', [[0, 0, 390], [0, 25, 475], [0, 1000, 129352], [0, 10559, 1305228], [7, 0, 82], [7, 1000, 124751], [21, 0, 46], [21, 10559, 913457]], 154809059443],
  ['2026/R06', [[0, 0, 34], [0, 17391, 1950012], [7, 0, -601], [7, 17391, 1950013], [21, 0, -40], [21, 1000, 23196], [21, 17391, 24949]], 397102154971],
  ['2025/R02', [[0, 0, 698], [0, 1000, 124998], [0, 11153, 1415698], [19, 0, 147], [19, 11153, 1407059]], 149401821462],
];

describe('unpackSteps', () => {
  it.each(PYTHON)('reads %s exactly as Python does', async (race, samples, total) => {
    const story = readData(`replay/${race}.json`);
    const steps = await unpackSteps(readBytes(`replay/${race}.bin.gz`), story.cars.length, story.samples);
    for (const [car, sample, value] of samples) expect(steps[car * story.samples + sample]).toBe(value);
    expect(steps.reduce((sum, v) => sum + v, 0)).toBe(total);
  });

  it('also reads a file the server has already unzipped', async () => {
    const story = readData('replay/2025/R02.json');
    const zipped = readBytes('replay/2025/R02.bin.gz');
    const plain = gunzipSync(Buffer.from(zipped));
    expect(await unpackSteps(plain, story.cars.length, story.samples)).toEqual(await unpackSteps(zipped, story.cars.length, story.samples));
  });

  it('refuses a file of the wrong length', async () => {
    await expect(unpackSteps(gzipSync(Buffer.alloc(10)), 2, 3)).rejects.toThrow('expected 12');
  });
});
