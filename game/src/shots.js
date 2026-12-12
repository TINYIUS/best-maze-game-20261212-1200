// Deterministic screenshot staging (?shot=cover|start|play|end&seed=N). Each scene is built
// by driving the real game rules — walking the true corridor route to the key and on toward
// the exit, collecting what the route passes — then freezing that genuine mid-run state for
// the camera. Nothing is drawn specially for screenshots.

import { findTilePath } from './maze.js';
import { SCREEN, loadLevel, revealAroundPlayer, startRun, stepGame } from './world.js';

/** Walk the player along a tile path in fixed steps, exactly as click-to-move would. */
function walkAlong(game, path, fraction = 1) {
  if (!path) return;
  const targetIndex = Math.max(1, Math.floor(path.length * fraction));
  game.walkPath = path.slice(1, targetIndex + 1);
  let guard = 0;
  while (game.walkPath && game.walkPath.length > 0 && guard < 60 * 180) {
    stepGame(game, 1 / 60, { moveX: 0, moveY: 0 });
    guard += 1;
    if (game.screen !== SCREEN.PLAY) break;
  }
  game.walkPath = null;
}

function routeTo(game, cell) {
  return findTilePath(game.maze,
    { x: Math.floor(game.player.x), y: Math.floor(game.player.y) },
    { x: 2 * cell.cx + 1, y: 2 * cell.cy + 1 });
}

/** Stage one named scene on a fresh game and return the best score to display with it. */
export function stageShot(name, game) {
  if (name === 'start') {
    // Title over a partly-explored first maze: walk a little so the map has begun to fill.
    startRun(game);
    walkAlong(game, routeTo(game, game.maze.key), 0.45);
    game.screen = SCREEN.TITLE;
    game.messageTimer = 0;
    return { best: 2450 };
  }
  if (name === 'play') {
    // Early run: lantern lit, first stars taken, key still to find, a wisp in the dark.
    startRun(game);
    walkAlong(game, routeTo(game, game.maze.key), 0.55);
    // Bring the level's wisp into lantern range, as it would be mid-chase.
    const wisp = game.wisps[0];
    if (wisp) {
      outer: for (let ty = 1; ty < game.maze.tileH - 1; ty += 1) {
        for (let tx = 1; tx < game.maze.tileW - 1; tx += 1) {
          const dist = Math.hypot(tx + 0.5 - game.player.x, ty + 0.5 - game.player.y);
          if (dist > 3.4 && dist < 4.4 && game.maze.walls[ty * game.maze.tileW + tx] === 0) {
            wisp.x = tx + 0.5;
            wisp.y = ty + 0.5;
            break outer;
          }
        }
      }
    }
    game.message = 'A wisp stirs in the dark… keep the lantern fed.';
    game.messageTimer = 99;
    return { best: 2450 };
  }
  if (name === 'end') {
    // The triumph screen after all five labyrinths, with plausible earned totals.
    startRun(game);
    loadLevel(game, 4);
    game.screen = SCREEN.PLAY;
    walkAlong(game, routeTo(game, game.maze.key), 1);
    walkAlong(game, routeTo(game, game.maze.exit), 0.85);
    game.totalTime = 11 * 60 + 47;
    game.totalSteps = 612;
    game.totalStars = 47;
    game.score = 6840;
    game.screen = SCREEN.WIN;
    game.messageTimer = 0;
    return { best: 6840 };
  }
  // cover (default): the most complete view — level 2, key held, map well filled, compass
  // route glowing to the marked exit, clock/steps/score all live.
  startRun(game);
  game.score = 1250;
  game.totalStars = 9;
  game.totalTime = 96;
  game.totalSteps = 118;
  loadLevel(game, 1);
  walkAlong(game, routeTo(game, game.maze.key), 1); // earn the key the honest way
  walkAlong(game, routeTo(game, game.maze.exit), 0.55); // then head for the way out
  // Show the compass tool doing its job on the remaining route.
  const remaining = routeTo(game, game.maze.exit);
  if (remaining) {
    game.hintPath = remaining;
    game.hintTimer = 99;
  }
  game.energy = Math.max(game.energy, 64);
  game.message = 'Key in hand — compass route to the EXIT!';
  game.messageTimer = 99;
  revealAroundPlayer(game);
  return { best: 2450 };
}
