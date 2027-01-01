import { stored } from './stored';

describe('stored', () => {
  let kept;
  let full;
  beforeEach(() => {
    kept = new Map();
    full = false;
    const setItem = (key, text) => {
      if (full) throw new Error('QuotaExceededError');
      kept.set(key, text);
    };
    vi.stubGlobal('window', { localStorage: { getItem: (key) => kept.get(key) ?? null, setItem }, dispatchEvent: () => {} });
  });
  afterEach(() => vi.unstubAllGlobals());

  it('shows what was last written, even if there’s no room left to keep it', () => {
    const note = stored('note', JSON.parse);
    expect(note.read()).toBeNull();
    note.write('first');
    full = true;
    note.write('second');
    expect(note.read()).toBe('second');
    expect(kept.get('note')).toBe('"first"');
    full = false;
    note.write('third');
    expect([note.read(), kept.get('note')]).toEqual(['third', '"third"']);
    kept.set('note', '"from another tab"');
    expect(note.read()).toBe('from another tab');
  });
});
