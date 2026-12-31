import { imageUrl, loadRace, loadSeason } from './data-source';

describe('data-source', () => {
  afterEach(() => vi.unstubAllGlobals());

  it('builds static JSON paths under the site base', async () => {
    const fetch = vi.fn(async () => ({ ok: true, json: async () => ({ ok: 1 }) }));
    vi.stubGlobal('fetch', fetch);
    await loadRace(2025, 3);
    await loadSeason(2026);
    expect(fetch).toHaveBeenCalledWith('/data/2025/races/R03.json');
    expect(fetch).toHaveBeenCalledWith('/data/2026/season.json');
    expect(imageUrl('img/hero.webp')).toBe('/img/hero.webp');
  });

  it('caches successful loads and retries failed ones', async () => {
    const fetch = vi.fn()
      .mockResolvedValueOnce({ ok: false, status: 404 })
      .mockResolvedValue({ ok: true, json: async () => ({ round: 9 }) });
    vi.stubGlobal('fetch', fetch);
    await expect(loadRace(2025, 9)).rejects.toThrow('404');
    await expect(loadRace(2025, 9)).resolves.toEqual({ round: 9 });
    await expect(loadRace(2025, 9)).resolves.toEqual({ round: 9 });
    expect(fetch).toHaveBeenCalledTimes(2);
  });
});
