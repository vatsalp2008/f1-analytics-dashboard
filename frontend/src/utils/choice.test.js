import { CHOICE_KEY, parseChoice, readChoice, setChoice } from './choice';

test('parseChoice only accepts a team and a driver that exist', () => {
  expect(parseChoice('{"team":"ferrari","driver":"LEC"}')).toEqual({ team: 'ferrari', driver: 'LEC' });
  expect(parseChoice('{"team":"ferrari","driver":"VER"}')).toEqual({ team: 'ferrari', driver: 'VER' }); // anyone's driver will do
  for (const bad of [null, '', '{', 'null', '{"team":"toyota","driver":"LEC"}', '{"team":"ferrari","driver":"MSC"}', '{"team":"ferrari"}']) expect(parseChoice(bad)).toBeNull();
});

describe('the stored choice', () => {
  let kept;
  let heard;
  beforeEach(() => {
    kept = new Map();
    heard = vi.fn();
    vi.stubGlobal('window', { localStorage: { getItem: (k) => kept.get(k) ?? null, setItem: (k, v) => kept.set(k, v) }, dispatchEvent: heard });
  });
  afterEach(() => vi.unstubAllGlobals());

  it('is kept, announced, and the same object until it changes', () => {
    expect(readChoice()).toBeNull();
    setChoice({ team: 'haas', driver: 'OCO' });
    expect(heard).toHaveBeenCalledTimes(1);
    expect(JSON.parse(kept.get(CHOICE_KEY))).toEqual({ team: 'haas', driver: 'OCO' });
    expect(readChoice()).toBe(readChoice());
  });

  it('still works for this visit where storage is blocked', () => {
    const blocked = () => { throw new Error('blocked'); };
    window.localStorage = { getItem: blocked, setItem: blocked };
    setChoice({ team: 'haas', driver: 'BEA' });
    expect(readChoice()).toEqual({ team: 'haas', driver: 'BEA' });
  });
});
