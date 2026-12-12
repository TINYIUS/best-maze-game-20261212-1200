// The game world: run state, movement and collision, pickups, traps, wisps, the lantern
// clock, tools (compass hint, wall break, click-to-move) and level flow. Pure logic — no DOM,
// no drawing — so the screenshot staging can drive the exact same rules a player gets.
//
// Screens: 'title' -> 'play' <-> 'pause' -> 'clear' -> next level ... -> 'win' | 'over'.

import { ENERGY, LEVELS, PLAYER, SCORE, WISP } from './config.js';
import { cellCenterTile, cellKey, findTilePath, generateMaze, isWallTile } from './maze.js';
import { createRandom } from './random.js';

export const SCREEN = { TITLE: 'title', PLAY: 'play', PAUSE: 'pause', CLEAR: 'clear', OVER: 'over', WIN: 'win' };

/** Create a fresh run. The seed fixes all five labyrinths. */
export function createGame(seed) {
  const game = {
    seed,
    screen: SCREEN.TITLE,
    levelIndex: 0,
    level: LEVELS[0],
    maze: null,
    player: { x: 1.5, y: 1.5, facing: { dx: 1, dy: 0 }, invulnerable: 0, slowed: 0, walkPhase: 0, moving: false },
    wisps: [],
    explored: new Set(), // tile indices the lantern has lit; this is the map that fills
    visitedCells: new Set(),
    hasKey: false,
    energy: ENERGY.start,
    time: 0, // seconds on this level's clock
    totalTime: 0,
    steps: 0, // cells entered this level
    totalSteps: 0,
    score: 0,
    starsTaken: 0,
    totalStars: 0,
    hintsLeft: 0,
    breaksLeft: 0,
    hintPath: null,
    hintTimer: 0,
    walkPath: null, // click-to-move waypoints
    message: '',
    messageTimer: 0,
    flashTimer: 0, // red vignette after a hurt
    clearBonus: 0,
    events: [], // sound cues for main.js to play: 'star', 'key', 'hurt', ...
    scoreAtLevelStart: 0,
    starsAtLevelStart: 0,
    timeAtLevelStart: 0,
    stepsAtLevelStart: 0,
    elapsed: 0, // animation clock, runs on every screen
  };
  loadLevel(game, 0);
  return game;
}

/** (Re)build one labyrinth and reset the per-level counters. */
export function loadLevel(game, levelIndex) {
  game.levelIndex = levelIndex;
  game.level = LEVELS[levelIndex];
  // Each level gets its own stream off the run seed, so retrying a level rebuilds it identically.
  game.maze = generateMaze(game.level, createRandom(game.seed + levelIndex * 7919));
  const start = cellCenterTile(game.maze.start.cx, game.maze.start.cy);
  game.player.x = start.x;
  game.player.y = start.y;
  game.player.facing = { dx: 1, dy: 0 };
  game.player.invulnerable = 0;
  game.player.slowed = 0;
  game.wisps = game.maze.wispSpawns.map((spawn, i) => {
    const centre = cellCenterTile(spawn.cx, spawn.cy);
    return { x: centre.x, y: centre.y, path: null, repath: i * 0.2, phase: i * 1.7 };
  });
  game.explored = new Set();
  game.visitedCells = new Set([cellKey(game.maze.start.cx, game.maze.start.cy)]);
  game.hasKey = false;
  game.energy = ENERGY.start;
  game.time = 0;
  game.steps = 0;
  game.starsTaken = 0;
  game.hintsLeft = game.level.hints;
  game.breaksLeft = game.level.breaks;
  game.hintPath = null;
  game.hintTimer = 0;
  game.walkPath = null;
  game.message = `Find the brass key, then reach the glowing exit.`;
  game.messageTimer = 5;
  game.scoreAtLevelStart = game.score;
  game.starsAtLevelStart = game.totalStars;
  game.timeAtLevelStart = game.totalTime;
  game.stepsAtLevelStart = game.totalSteps;
  revealAroundPlayer(game);
}

/** Start a brand-new run from level 1. */
export function startRun(game) {
  game.score = 0;
  game.totalTime = 0;
  game.totalSteps = 0;
  game.totalStars = 0;
  loadLevel(game, 0);
  game.screen = SCREEN.PLAY;
  game.events.push('start');
}

/** Retry the current level, rolling score and totals back to the level's start. */
export function retryLevel(game) {
  game.score = game.scoreAtLevelStart;
  game.totalStars = game.starsAtLevelStart;
  game.totalTime = game.timeAtLevelStart;
  game.totalSteps = game.stepsAtLevelStart;
  const keepScore = game.score;
  loadLevel(game, game.levelIndex);
  game.score = keepScore;
  game.scoreAtLevelStart = keepScore;
  game.screen = SCREEN.PLAY;
  game.events.push('start');
}

/** Advance from the level-clear screen (or finish the run after the last labyrinth). */
export function nextLevel(game) {
  if (game.levelIndex >= LEVELS.length - 1) {
    game.screen = SCREEN.WIN;
    game.events.push('win');
    return;
  }
  loadLevel(game, game.levelIndex + 1);
  game.screen = SCREEN.PLAY;
  game.events.push('start');
}

/** The tile the player is standing on. */
export function playerTile(game) {
  return { x: Math.floor(game.player.x), y: Math.floor(game.player.y) };
}

/** The cell the player is in (clamped to the cell grid). */
export function playerCell(game) {
  return {
    cx: Math.min(game.maze.cols - 1, Math.max(0, Math.floor(game.player.x / 2))),
    cy: Math.min(game.maze.rows - 1, Math.max(0, Math.floor(game.player.y / 2))),
  };
}

/** Mark every tile inside the lantern radius as explored — the map filling in. */
export function revealAroundPlayer(game) {
  const { maze, player } = game;
  const r = PLAYER.lanternRadius;
  const minX = Math.max(0, Math.floor(player.x - r));
  const maxX = Math.min(maze.tileW - 1, Math.floor(player.x + r));
  const minY = Math.max(0, Math.floor(player.y - r));
  const maxY = Math.min(maze.tileH - 1, Math.floor(player.y + r));
  for (let ty = minY; ty <= maxY; ty += 1) {
    for (let tx = minX; tx <= maxX; tx += 1) {
      const dx = tx + 0.5 - player.x;
      const dy = ty + 0.5 - player.y;
      if (dx * dx + dy * dy <= r * r) game.explored.add(ty * maze.tileW + tx);
    }
  }
}

/** Fraction of the maze's floor tiles explored, 0..1, for the "map filled" readout. */
export function exploredFraction(game) {
  let floor = 0;
  let seen = 0;
  for (let i = 0; i < game.maze.walls.length; i += 1) {
    if (game.maze.walls[i] === 0) {
      floor += 1;
      if (game.explored.has(i)) seen += 1;
    }
  }
  return floor === 0 ? 0 : seen / floor;
}

/** Objective line for the sidebar: what to do next, given key/exit state. */
export function objectiveText(game) {
  if (!game.hasKey) return 'Find the brass key — the exit gate is locked.';
  return 'Key in hand! Reach the glowing green exit.';
}

/**
 * One fixed simulation step. input = { moveX, moveY } from keys (already normalised-ish);
 * discrete actions (hint/break/pause...) are called directly by main.js.
 */
export function stepGame(game, dt, input) {
  game.elapsed += dt;
  if (game.messageTimer > 0) game.messageTimer -= dt;
  if (game.flashTimer > 0) game.flashTimer -= dt;
  if (game.screen !== SCREEN.PLAY) return;

  game.time += dt;
  game.totalTime += dt;
  game.energy -= game.level.drain * dt;
  if (game.hintTimer > 0) {
    game.hintTimer -= dt;
    if (game.hintTimer <= 0) game.hintPath = null;
  }
  if (game.player.invulnerable > 0) game.player.invulnerable -= dt;
  if (game.player.slowed > 0) game.player.slowed -= dt;

  movePlayer(game, dt, input);
  stepWisps(game, dt);
  collectPickups(game);
  checkTrapsAndExit(game);

  if (game.energy <= 0 && game.screen === SCREEN.PLAY) {
    game.energy = 0;
    game.screen = SCREEN.OVER;
    game.events.push('over');
  }
}

function movePlayer(game, dt, input) {
  const player = game.player;
  let vx = input.moveX;
  let vy = input.moveY;
  if (vx !== 0 || vy !== 0) {
    game.walkPath = null; // keys always override click-to-move
  } else if (game.walkPath && game.walkPath.length > 0) {
    const target = game.walkPath[0];
    const dx = target.x - player.x;
    const dy = target.y - player.y;
    if (Math.hypot(dx, dy) < 0.08) {
      game.walkPath.shift();
    } else {
      vx = dx;
      vy = dy;
    }
  }
  const length = Math.hypot(vx, vy);
  player.moving = length > 0.01;
  if (!player.moving) return;
  vx /= length;
  vy /= length;
  if (Math.abs(vx) > Math.abs(vy)) player.facing = { dx: Math.sign(vx), dy: 0 };
  else player.facing = { dx: 0, dy: Math.sign(vy) };
  const speed = PLAYER.speed * (player.slowed > 0 ? 0.45 : 1);
  // Axis-separated movement with circle-vs-wall-tile collision: slide along walls, never clip.
  tryMoveAxis(game, vx * speed * dt, 0);
  tryMoveAxis(game, 0, vy * speed * dt);
  player.walkPhase += dt * 9;
  revealAroundPlayer(game);

  const cell = playerCell(game);
  const key = cellKey(cell.cx, cell.cy);
  if (!game.visitedCells.has(key)) {
    game.visitedCells.add(key);
    game.steps += 1;
    game.totalSteps += 1;
    // A wrong turn costs lantern oil the first time it dead-ends (unless it held the prize).
    if (game.maze.deadEnds.has(key)
      && !(cell.cx === game.maze.key.cx && cell.cy === game.maze.key.cy)
      && !(cell.cx === game.maze.exit.cx && cell.cy === game.maze.exit.cy)) {
      game.energy -= SCORE.deadEndCost / 15;
      say(game, 'Dead end — the lantern sputters (−1 oil).');
      game.events.push('deadend');
    }
  }
}

function tryMoveAxis(game, dx, dy) {
  const player = game.player;
  const nx = player.x + dx;
  const ny = player.y + dy;
  const r = PLAYER.radius;
  const minTx = Math.floor(nx - r);
  const maxTx = Math.floor(nx + r);
  const minTy = Math.floor(ny - r);
  const maxTy = Math.floor(ny + r);
  for (let ty = minTy; ty <= maxTy; ty += 1) {
    for (let tx = minTx; tx <= maxTx; tx += 1) {
      if (!isWallTile(game.maze, tx, ty)) continue;
      const closestX = Math.min(Math.max(nx, tx), tx + 1);
      const closestY = Math.min(Math.max(ny, ty), ty + 1);
      if (Math.hypot(nx - closestX, ny - closestY) < r) return; // blocked on this axis
    }
  }
  player.x = nx;
  player.y = ny;
}

function stepWisps(game, dt) {
  const player = game.player;
  for (const wisp of game.wisps) {
    wisp.repath -= dt;
    const distToPlayer = Math.hypot(player.x - wisp.x, player.y - wisp.y);
    if (wisp.repath <= 0) {
      wisp.repath = 0.45;
      if (distToPlayer <= WISP.sightTiles) {
        // Hunt: shortest corridor path to the player.
        wisp.path = findTilePath(game.maze,
          { x: Math.floor(wisp.x), y: Math.floor(wisp.y) }, playerTile(game));
      } else if (!wisp.path || wisp.path.length === 0) {
        // Wander to a random nearby floor tile.
        const tx = Math.floor(wisp.x) + Math.floor((Math.random() - 0.5) * 10);
        const ty = Math.floor(wisp.y) + Math.floor((Math.random() - 0.5) * 10);
        if (!isWallTile(game.maze, tx, ty)) {
          wisp.path = findTilePath(game.maze,
            { x: Math.floor(wisp.x), y: Math.floor(wisp.y) }, { x: tx, y: ty });
        }
      }
    }
    if (wisp.path && wisp.path.length > 0) {
      const target = wisp.path[0];
      const dx = target.x - wisp.x;
      const dy = target.y - wisp.y;
      const dist = Math.hypot(dx, dy);
      if (dist < 0.07) wisp.path.shift();
      else {
        wisp.x += (dx / dist) * WISP.speed * dt;
        wisp.y += (dy / dist) * WISP.speed * dt;
      }
    }
    if (distToPlayer < 0.55 && player.invulnerable <= 0) {
      player.invulnerable = PLAYER.invulnerableSeconds;
      game.energy -= WISP.touchEnergyCost;
      game.flashTimer = 0.5;
      say(game, 'A wisp brushes the lantern! (−8 oil)');
      game.events.push('hurt');
      // Knock the player back along the corridor, away from the wisp.
      const dx = player.x - wisp.x;
      const dy = player.y - wisp.y;
      const len = Math.hypot(dx, dy) || 1;
      tryMoveAxis(game, (dx / len) * 0.7, 0);
      tryMoveAxis(game, 0, (dy / len) * 0.7);
      revealAroundPlayer(game);
    }
  }
}

function collectPickups(game) {
  const cell = playerCell(game);
  const near = (item) => !item.taken && item.cx === cell.cx && item.cy === cell.cy;
  for (const star of game.maze.stars) {
    if (near(star)) {
      star.taken = true;
      game.starsTaken += 1;
      game.totalStars += 1;
      game.score += SCORE.star;
      say(game, `Star gathered  +${SCORE.star}`);
      game.events.push('star');
    }
  }
  for (const oil of game.maze.oils) {
    if (near(oil)) {
      oil.taken = true;
      game.energy = Math.min(ENERGY.start, game.energy + ENERGY.oilRefill);
      game.score += SCORE.oil;
      say(game, `Lantern oil  +${ENERGY.oilRefill}`);
      game.events.push('oil');
    }
  }
  if (!game.hasKey && cell.cx === game.maze.key.cx && cell.cy === game.maze.key.cy) {
    game.hasKey = true;
    game.score += SCORE.key;
    say(game, 'Brass key found! The exit gate is open.');
    game.events.push('key');
  }
}

function checkTrapsAndExit(game) {
  const cell = playerCell(game);
  for (const trap of game.maze.traps) {
    if (!trap.taken && trap.cx === cell.cx && trap.cy === cell.cy) {
      trap.taken = true;
      game.energy -= ENERGY.trapCost;
      game.time += ENERGY.trapTimePenalty;
      game.totalTime += ENERGY.trapTimePenalty;
      game.player.slowed = PLAYER.slowSeconds;
      game.flashTimer = 0.5;
      say(game, `Thorn trap! −${ENERGY.trapCost} oil, +${ENERGY.trapTimePenalty}s on the clock.`);
      game.events.push('hurt');
    }
  }
  if (cell.cx === game.maze.exit.cx && cell.cy === game.maze.exit.cy) {
    if (!game.hasKey) {
      say(game, 'The exit gate is locked — find the brass key first.');
      return;
    }
    const timeBonus = Math.max(0, Math.round(game.level.parSeconds - game.time)) * SCORE.timeBonusPerSecond;
    game.clearBonus = SCORE.levelClear + timeBonus;
    game.score += game.clearBonus;
    game.screen = SCREEN.CLEAR;
    game.events.push('clear');
  }
}

function say(game, text) {
  game.message = text;
  game.messageTimer = 3.2;
}

/** Compass hint: briefly draw the true corridor route to the key (or exit), for a score fee. */
export function useCompassHint(game) {
  if (game.screen !== SCREEN.PLAY) return false;
  if (game.hintsLeft <= 0) {
    say(game, 'No compass hints left on this level.');
    return false;
  }
  const goal = game.hasKey ? game.maze.exit : game.maze.key;
  const path = findTilePath(game.maze, playerTile(game),
    { x: 2 * goal.cx + 1, y: 2 * goal.cy + 1 });
  if (!path) return false;
  game.hintsLeft -= 1;
  game.score = Math.max(0, game.score - SCORE.hintCost);
  game.hintPath = path;
  game.hintTimer = 5;
  say(game, `Compass glows toward the ${game.hasKey ? 'exit' : 'key'}  (−${SCORE.hintCost} score)`);
  game.events.push('hint');
  return true;
}

/** Break the wall tile the player faces, opening a shortcut. Border walls never break. */
export function breakFacingWall(game) {
  if (game.screen !== SCREEN.PLAY) return false;
  if (game.breaksLeft <= 0) {
    say(game, 'No wall-break charges left on this level.');
    return false;
  }
  const tile = playerTile(game);
  const tx = tile.x + game.player.facing.dx;
  const ty = tile.y + game.player.facing.dy;
  if (tx <= 0 || ty <= 0 || tx >= game.maze.tileW - 1 || ty >= game.maze.tileH - 1
    || !isWallTile(game.maze, tx, ty)) {
    say(game, 'Face a wall to break through it.');
    return false;
  }
  game.maze.walls[ty * game.maze.tileW + tx] = 0;
  game.explored.add(ty * game.maze.tileW + tx);
  game.breaksLeft -= 1;
  game.walkPath = null;
  say(game, 'Cracked stone gives way — new shortcut!');
  game.events.push('break');
  return true;
}

/** Click-to-move: walk the shortest corridor route to a floor tile (mouse control). */
export function walkToTile(game, tx, ty) {
  if (game.screen !== SCREEN.PLAY) return false;
  if (isWallTile(game.maze, tx, ty)) return false;
  // The locked exit tile is not a legal destination until the key is held.
  const exitTile = { x: 2 * game.maze.exit.cx + 1, y: 2 * game.maze.exit.cy + 1 };
  const blocked = game.hasKey ? null : exitTile;
  const path = findTilePath(game.maze, playerTile(game), { x: tx, y: ty }, blocked);
  if (!path || path.length < 2) return false;
  game.walkPath = path.slice(1);
  game.events.push('click');
  return true;
}

/** mm:ss formatting for the HUD clock. */
export function formatTime(seconds) {
  const total = Math.max(0, Math.floor(seconds));
  const mm = String(Math.floor(total / 60)).padStart(2, '0');
  const ss = String(total % 60).padStart(2, '0');
  return `${mm}:${ss}`;
}
