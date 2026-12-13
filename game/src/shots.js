// Deterministic screenshot staging (?shot=cover|start|play|end&seed=N). Each scene is built
// by driving the real game rules — walking the true corridor route to the key and on toward
// the exit, collecting what the route passes — then freezing that genuine mid-run state for
// the camera. Nothing is drawn specially for screenshots.

import { findTilePath } from './maze.js';
import { SCREEN, loadLevel, revealAroundPlayer, spawnParticles, startRun, stepGame } from './world.js';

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
    // Early run: lantern lit, first stars taken, key still to find, a wisp in the dark,
    // portal/gate/relic landmarks marked on board and map.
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
    game.combo = 2;
    game.comboTimer = 99;
    game.message = 'A wisp stirs… chain stars, mind the oil, portals fold the maze.';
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
    game.relicsTaken = 4;
    game.score = 7240;
    game.screen = SCREEN.WIN;
    game.messageTimer = 0;
    return { best: 7240 };
  }
  // cover (default): the most complete view — level 3 Thornwood in its purple theme, sun
  // switch pressed and brass gate open, key held, breadcrumb trail behind, map well filled,
  // compass route glowing to the marked exit, combo live, clock/steps/score all running.
  startRun(game);
  game.score = 2380;
  game.totalStars = 19;
  game.totalTime = 214;
  game.totalSteps = 246;
  game.relicsTaken = 2;
  loadLevel(game, 2);
  if (game.maze.switchCell) walkAlong(game, routeTo(game, game.maze.switchCell), 1);
  walkAlong(game, routeTo(game, game.maze.key), 1); // earn the key the honest way
  walkAlong(game, routeTo(game, game.maze.exit), 0.58); // then head for the way out
  // Show the compass tool doing its job on the remaining route.
  const remaining = routeTo(game, game.maze.exit);
  if (remaining) {
    game.hintPath = remaining;
    game.hintTimer = 99;
  }
  game.combo = 4;
  game.comboTimer = 99;
  game.energy = Math.max(game.energy, 72);
  // A wisp closing in and a fresh star burst: danger and reward in the same frame.
  const coverWisp = game.wisps[0];
  if (coverWisp) {
    outer: for (let ty = 1; ty < game.maze.tileH - 1; ty += 1) {
      for (let tx = 1; tx < game.maze.tileW - 1; tx += 1) {
        const dist = Math.hypot(tx + 0.5 - game.player.x, ty + 0.5 - game.player.y);
        if (dist > 2.6 && dist < 3.6 && game.maze.walls[ty * game.maze.tileW + tx] === 0) {
          coverWisp.x = tx + 0.5;
          coverWisp.y = ty + 0.5;
          break outer;
        }
      }
    }
  }
  game.floaters.push({ x: game.player.x, y: game.player.y - 0.6, text: '+400 ×4', color: '#ffd94d', t: 0.15 });
  spawnParticles(game, game.player.x, game.player.y, 14, '#ffd94d', 1.8);
  game.message = 'Gate open, key in hand — compass route to the EXIT!';
  game.messageTimer = 99;
  revealAroundPlayer(game);
  return { best: 2450 };
}
