/**
 * Unpack R{nn}.bin.gz: how far every car had driven at every sample, in whole steps
 * (divide by the race's `perLap` for laps), laid out [car][sample].
 *
 * Mirrors pack() in utils/replay.py: per car, the change in the change as 16-bit
 * numbers, with all the low bytes first and then all the high ones, gzipped.
 */
export async function unpackSteps(buffer, cars, samples) {
  let bytes = new Uint8Array(buffer);
  if (bytes[0] === 0x1f && bytes[1] === 0x8b) { // some servers unzip .gz files on the way out
    const stream = new Response(bytes).body.pipeThrough(new DecompressionStream('gzip'));
    bytes = new Uint8Array(await new Response(stream).arrayBuffer());
  }
  const half = cars * samples;
  if (bytes.length !== half * 2) throw new Error(`Replay has ${bytes.length} bytes, expected ${half * 2}`);
  const steps = new Int32Array(half);
  for (let car = 0, k = 0; car < cars; car += 1) {
    let change = 0;
    let value = 0;
    for (let s = 0; s < samples; s += 1, k += 1) {
      change += ((bytes[k] | (bytes[k + half] << 8)) << 16) >> 16; // signed
      value += change;
      steps[k] = value;
    }
  }
  return steps;
}
