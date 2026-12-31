import { FAVORITE_KEY, readFavorite, setFavorite } from './favorite';

function fakeWindow() {
  const store = new Map();
  const target = new EventTarget();
  return {
    localStorage: {
      getItem: (k) => (store.has(k) ? store.get(k) : null),
      setItem: (k, v) => store.set(k, String(v)),
      removeItem: (k) => store.delete(k),
    },
    addEventListener: target.addEventListener.bind(target),
    removeEventListener: target.removeEventListener.bind(target),
    dispatchEvent: target.dispatchEvent.bind(target),
  };
}

describe('favourite driver', () => {
  afterEach(() => vi.unstubAllGlobals());

  it('saves, announces and clears the choice', () => {
    const win = fakeWindow();
    vi.stubGlobal('window', win);
    const heard = vi.fn();
    win.addEventListener('rosso-fav-change', heard);
    expect(readFavorite()).toBeNull();
    setFavorite('NOR');
    expect(win.localStorage.getItem(FAVORITE_KEY)).toBe('NOR');
    expect(readFavorite()).toBe('NOR');
    setFavorite(null);
    expect(readFavorite()).toBeNull();
    expect(heard).toHaveBeenCalledTimes(2);
  });

  it('survives storage being unavailable', () => {
    const win = fakeWindow();
    win.localStorage.getItem = () => { throw new Error('blocked'); };
    win.localStorage.setItem = () => { throw new Error('blocked'); };
    vi.stubGlobal('window', win);
    expect(() => setFavorite('LEC')).not.toThrow();
    expect(readFavorite()).toBeNull();
  });
});
