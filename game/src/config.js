// Lantern Labyrinth tuning: logical size, layout, level table, palette and rules in one place.
// The renderer scales the fixed 1280x720 stage to the window, so gameplay never depends on
// the display size and screenshots always frame the same composition.

export const STAGE = { width: 1280, height: 720 };

/** Fixed simulation step (seconds): 60 updates a second whatever the display rate. */
export const STEP = 1 / 60;

/** Screen regions inside the stage: top HUD bar, maze board, and the sidebar with the map. */
export const LAYOUT = {
  hud: { x: 0, y: 0, w: 1280, h: 76 },
  board: { x: 24, y: 92, w: 856, h: 604 },
  sidebar: { x: 900, y: 92, w: 356, h: 604 },
  minimap: { x: 924, y: 150, w: 308, h: 252 },
};

/** Clickable sidebar / overlay buttons, in stage coordinates. Input hit-tests these rects. */
export const BUTTONS = [
  { id: 'hint', label: 'Hint  [H]', x: 924, y: 512, w: 148, h: 40 },
  { id: 'break', label: 'Break  [B]', x: 1084, y: 512, w: 148, h: 40 },
  { id: 'pause', label: 'Pause  [P]', x: 924, y: 562, w: 148, h: 40 },
  { id: 'restart', label: 'Restart  [R]', x: 1084, y: 562, w: 148, h: 40 },
  { id: 'start', label: 'Light the lantern  ▶', x: 92, y: 556, w: 330, h: 56 },
  { id: 'next', label: 'Next labyrinth  ▶', x: 475, y: 500, w: 330, h: 56 },
  { id: 'again', label: 'Play again  ▶', x: 475, y: 500, w: 330, h: 56 },
];

/**
 * Five hand-tuned labyrinths. Each is bigger, darker and hungrier than the last, and adds a
 * reason to route carefully: more thorn traps, more wisps, fewer spare tools per tile.
 * parSeconds is the time a clean run should beat for the time bonus.
 */
export const LEVELS = [
  { name: 'Ember Garden', cols: 15, rows: 11, stars: 8, oils: 3, traps: 4, wisps: 1, drain: 0.30, parSeconds: 90, hints: 3, breaks: 2 },
  { name: 'Tidewater Vault', cols: 19, rows: 13, stars: 10, oils: 3, traps: 7, wisps: 2, drain: 0.36, parSeconds: 130, hints: 3, breaks: 2 },
  { name: 'Thornwood Deep', cols: 23, rows: 15, stars: 12, oils: 4, traps: 10, wisps: 2, drain: 0.38, parSeconds: 175, hints: 2, breaks: 2 },
  { name: 'The Sunken Library', cols: 27, rows: 17, stars: 14, oils: 4, traps: 13, wisps: 3, drain: 0.42, parSeconds: 225, hints: 2, breaks: 1 },
  { name: 'Heart of the Labyrinth', cols: 31, rows: 19, stars: 16, oils: 5, traps: 16, wisps: 4, drain: 0.46, parSeconds: 285, hints: 2, breaks: 1 },
];

export const PLAYER = {
  radius: 0.32, // in tiles
  speed: 4.4, // tiles per second
  lanternRadius: 3.4, // tiles revealed around the player
  invulnerableSeconds: 1.6,
  slowSeconds: 1.4,
};

export const WISP = { speed: 1.75, sightTiles: 6.5, touchEnergyCost: 8 };

export const SCORE = {
  star: 100,
  key: 200,
  oil: 25,
  levelClear: 500,
  timeBonusPerSecond: 10,
  hintCost: 50,
  deadEndCost: 15, // wrong turns are not free: first entry into a dead end singes the lantern
};

export const ENERGY = {
  start: 100,
  oilRefill: 45,
  trapCost: 6,
  trapTimePenalty: 5, // seconds added to the clock
};

export const PALETTE = {
  backdrop: '#0b2229',
  panel: '#12333d',
  panelEdge: '#1e4a57',
  floorA: '#f2e2ba',
  floorB: '#ecd9ab',
  wall: '#1d5c55',
  wallTop: '#2a7a6e',
  wallEdge: '#123f3a',
  fog: 'rgba(7, 24, 30, 0.78)',
  fogSoft: 'rgba(7, 24, 30, 0.45)',
  ink: '#17303a',
  text: '#f6ecd2',
  muted: '#a8c4c2',
  amber: '#ffb340',
  amberDeep: '#e07b1f',
  exit: '#2ee6a8',
  exitDeep: '#0d8a5f',
  star: '#ffd94d',
  key: '#ffcf3f',
  oil: '#53d8e8',
  trap: '#e5488c',
  wisp: '#9b7bff',
  danger: '#ff6b5e',
  path: '#ff8a3d',
};

export const FONT = 'system-ui, -apple-system, "Segoe UI", sans-serif';
export const BEST_KEY = 'lantern-labyrinth.best';
