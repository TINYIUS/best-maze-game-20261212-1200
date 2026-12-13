// Boot and the one loop: input is read every frame, the world advances in fixed 1/60 s
// steps, and the renderer paints what is there. Clicks are routed to buttons first, then
// to the maze board / minimap as click-to-move destinations.
//
// ?seed=N fixes the five labyrinths. ?shot=cover|start|play|end (with &seed=N) stages that
// scene instead of running the loop, paints it twice and sets window.__shotReady.

import { BEST_KEY, LAYOUT, STEP } from './config.js';
import { createAudio } from './audio.js';
import { createInput } from './input.js';
import { boardGeometry, buttonAt, createRenderer, minimapGeometry } from './render.js';
import { stageShot } from './shots.js';
import {
  SCREEN, breakFacingWall, createGame, nextLevel, retryLevel, startDash, startRun, stepGame,
  useCompassHint, walkToTile,
} from './world.js';

const MAX_FRAME = 0.25; // longest frame the loop catches up on; longer stalls are dropped

const params = new URLSearchParams(window.location.search);
const shot = params.get('shot');
const seedParam = Number.parseInt(params.get('seed') ?? '', 10);
const seed = Number.isInteger(seedParam) ? seedParam : Math.floor(Math.random() * 4294967296);

const canvas = document.getElementById('game');
const status = document.getElementById('status');
const game = createGame(seed);
const renderer = createRenderer(canvas);
const audio = createAudio();

function readBest() {
  try {
    return Number.parseInt(window.localStorage.getItem(BEST_KEY) ?? '0', 10) || 0;
  } catch {
    return 0;
  }
}

function saveBest(value) {
  try {
    window.localStorage.setItem(BEST_KEY, String(value));
  } catch {
    // Storage can be off (private windows): the best score then lasts this visit only.
  }
}

function announce() {
  status.textContent = `Lantern Labyrinth, level ${game.levelIndex + 1}, score ${game.score}, `
    + `lantern oil ${Math.ceil(game.energy)}, ${game.hasKey ? 'key held' : 'key not found yet'}.`;
}

function runShot(name) {
  const scene = stageShot(name, game);
  let painted = 0;
  function paint() {
    renderer.draw(game, scene.best, false);
    painted += 1;
    if (painted < 2) requestAnimationFrame(paint);
    else window.__shotReady = true;
  }
  requestAnimationFrame(paint);
}

function handleAction(action) {
  audio.unlock();
  if (action === 'mute') {
    audio.toggleMute();
    return;
  }
  if (action === 'confirm') {
    if (game.screen === SCREEN.TITLE) startRun(game);
    else if (game.screen === SCREEN.CLEAR) nextLevel(game);
    else if (game.screen === SCREEN.WIN) startRun(game);
    else if (game.screen === SCREEN.OVER) retryLevel(game);
    return;
  }
  if (action === 'pause') {
    if (game.screen === SCREEN.PLAY) game.screen = SCREEN.PAUSE;
    else if (game.screen === SCREEN.PAUSE) game.screen = SCREEN.PLAY;
    return;
  }
  if (action === 'restart') {
    if (game.screen === SCREEN.PLAY || game.screen === SCREEN.PAUSE || game.screen === SCREEN.OVER) {
      retryLevel(game);
    }
    return;
  }
  if (action === 'hint') useCompassHint(game);
  if (action === 'break') breakFacingWall(game);
  if (action === 'dash') startDash(game);
}

function handleClick(point) {
  audio.unlock();
  const button = buttonAt(point.x, point.y, game.screen);
  if (button === 'start' || button === 'again') {
    if (game.screen === SCREEN.OVER) retryLevel(game);
    else startRun(game);
    return;
  }
  if (button === 'next') {
    nextLevel(game);
    return;
  }
  if (button) {
    handleAction(button);
    return;
  }
  if (game.screen !== SCREEN.PLAY) return;
  // Click a corridor on the board — or a filled-in spot on the map — to walk there.
  const board = boardGeometry(game.maze);
  const map = minimapGeometry(game.maze);
  const inBoard = point.x >= LAYOUT.board.x && point.x <= LAYOUT.board.x + LAYOUT.board.w
    && point.y >= LAYOUT.board.y && point.y <= LAYOUT.board.y + LAYOUT.board.h;
  const inMap = point.x >= LAYOUT.minimap.x && point.x <= LAYOUT.minimap.x + LAYOUT.minimap.w
    && point.y >= LAYOUT.minimap.y && point.y <= LAYOUT.minimap.y + LAYOUT.minimap.h;
  const geo = inBoard ? board : inMap ? map : null;
  if (!geo) return;
  const tx = Math.floor((point.x - geo.x) / geo.tile);
  const ty = Math.floor((point.y - geo.y) / geo.tile);
  walkToTile(game, tx, ty);
}

function runGame() {
  const input = createInput(canvas, renderer.toStage);
  let best = readBest();
  let accumulator = 0;
  let last = performance.now();
  let announcedSecond = -1;

  function frame(now) {
    accumulator += Math.min((now - last) / 1000, MAX_FRAME);
    last = now;
    for (const action of input.takeActions()) handleAction(action);
    for (const click of input.takeClicks()) handleClick(click);
    while (accumulator >= STEP) {
      stepGame(game, STEP, input.movement());
      accumulator -= STEP;
    }
    for (const event of game.events.splice(0)) audio.play(event);
    if (game.score > best) {
      best = game.score;
      saveBest(best);
    }
    const second = Math.floor(game.time);
    if (second !== announcedSecond) {
      announcedSecond = second;
      announce();
    }
    renderer.draw(game, best, audio.muted);
    requestAnimationFrame(frame);
  }
  requestAnimationFrame(frame);
}

if (shot) runShot(shot);
else runGame();
