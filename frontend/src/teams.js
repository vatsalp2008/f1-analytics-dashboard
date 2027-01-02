/**
 * Each team's garage: its colours, lettering and drivers. The whole site takes these on once a team is chosen.
 *
 * `data` is the team's name in the results, `was` any earlier one (Sauber became Audi in 2026).
 * Colours are the page's, not the timing screen's: two teams are red there, and dark blue text can't be read.
 *   wall   the garage wall, lit and unlit        pool  the light on the floor
 *   word   the big lettering, top to bottom      prim  buttons and highlights, with `ink` on top
 *   acc    small coloured text and lines
 */
export const TEAMS = [
  { id: 'mercedes', name: 'Mercedes', data: 'Mercedes', drivers: ['ANT', 'RUS'],
    wall: ['#17413d', '#050b0b'], pool: '#0fb9a8', word: ['#23e6d2', '#0a7a70'], prim: '#1fe0cc', ink: '#00221e', acc: '#8ff3e8' },
  { id: 'ferrari', name: 'Ferrari', data: 'Ferrari', drivers: ['LEC', 'HAM'],
    wall: ['#8d0114', '#1b0004'], pool: '#e0021f', word: ['#ff2a3f', '#a50018'], prim: '#ffd60a', ink: '#2a1a00', acc: '#ffd60a' },
  { id: 'redbull', name: 'Red Bull', data: 'Red Bull', drivers: ['VER', 'HAD'],
    wall: ['#14307c', '#040a1f'], pool: '#2f5fe0', word: ['#ff2148', '#a80a2b'], prim: '#ffc906', ink: '#1c1500', acc: '#ffd23c' },
  { id: 'mclaren', name: 'McLaren', data: 'McLaren', drivers: ['NOR', 'PIA'],
    wall: ['#7a3a00', '#140a02'], pool: '#ff8000', word: ['#ff9a2e', '#c95f00'], prim: '#ff8c1a', ink: '#1f0f00', acc: '#ffb566' },
  { id: 'racingbulls', name: 'Racing Bulls', data: 'RB F1 Team', drivers: ['LAW', 'LIN'],
    wall: ['#263fae', '#070d31'], pool: '#6b8bff', word: ['#ffffff', '#a9b9ff'], prim: '#ffffff', ink: '#101c5c', acc: '#b7c4ff' },
  { id: 'alpine', name: 'Alpine', data: 'Alpine F1 Team', drivers: ['GAS', 'COL'],
    wall: ['#0a4a8c', '#030d1c'], pool: '#1a93ea', word: ['#ff9bd0', '#e0559f'], prim: '#ff87c5', ink: '#33041d', acc: '#ffb3da' },
  { id: 'haas', name: 'Haas', data: 'Haas F1 Team', drivers: ['BEA', 'OCO'],
    wall: ['#3a3b41', '#070708'], pool: '#d9dde3', word: ['#ffffff', '#b9bcc4'], prim: '#ff2e3e', ink: '#1f0003', acc: '#ff8d95' },
  { id: 'audi', name: 'Audi', data: 'Audi', was: ['Sauber'], drivers: ['HUL', 'BOR'],
    wall: ['#6b7077', '#101113'], pool: '#c3c9d0', word: ['#ff3a22', '#c01505'], prim: '#ff4a33', ink: '#210400', acc: '#ff9d8f' },
  { id: 'williams', name: 'Williams', data: 'Williams', drivers: ['SAI', 'ALB'],
    wall: ['#0d4fd6', '#03123f'], pool: '#3f8dff', word: ['#8cc7ff', '#2f86ff'], prim: '#7cc0ff', ink: '#001a3d', acc: '#a9d5ff' },
  { id: 'astonmartin', name: 'Aston Martin', data: 'Aston Martin', drivers: ['ALO', 'STR'],
    wall: ['#007565', '#011a17'], pool: '#0db39c', word: ['#d9ee1f', '#8fa600'], prim: '#d4e81a', ink: '#1a1f00', acc: '#e2f25c' },
  { id: 'cadillac', name: 'Cadillac', data: 'Cadillac F1 Team', drivers: ['BOT', 'PER'],
    wall: ['#4a4238', '#0b0908'], pool: '#e9d3a6', word: ['#f7e7c3', '#b8955a'], prim: '#ecd19a', ink: '#241a06', acc: '#f0dcb2' },
];

/** The season the car photos and driver pairs above are from. */
export const GRID_SEASON = 2026;

export const teamById = (id) => TEAMS.find((t) => t.id === id) ?? null;

/** The team behind a name in the results, including the one it raced under before. */
export const teamByData = (name) => TEAMS.find((t) => t.data === name || t.was?.includes(name)) ?? null;

/** What the site calls a team in the results: "Racing Bulls" for "RB F1 Team", but still "Sauber" for Sauber. */
export const teamLabel = (name) => TEAMS.find((t) => t.data === name)?.name ?? name;

export const teamOfDriver = (code) => TEAMS.find((t) => t.drivers.includes(code)) ?? null;

/** A theme as CSS variables, for a style prop. */
export const themeVars = (team) => (team ? {
  '--wall1': team.wall[0], '--wall2': team.wall[1], '--pool': team.pool, '--word1': team.word[0], '--word2': team.word[1],
  '--prim': team.prim, '--ink': team.ink, '--acc': team.acc,
} : {});
