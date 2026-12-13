// Canvas renderer: the maze board with lantern fog, the sidebar map that fills as you
// explore, the timed/counted HUD, tool buttons and the title/clear/win overlays.
// Everything is drawn with paths and gradients — no images, no fonts to load.

import { BUTTONS, FONT, LAYOUT, LEVELS, PALETTE, PLAYER, STAGE } from './config.js';
import { SCREEN, exploredFraction, formatTime, gradeFor, objectiveText } from './world.js';

/** Deterministic per-tile variation (0..1) so stonework texture never flickers between frames. */
function tileHash(tx, ty) {
  let h = (tx * 374761393 + ty * 668265263) ^ 0x5bf03635;
  h = Math.imul(h ^ (h >>> 13), 1274126177);
  return ((h ^ (h >>> 16)) >>> 0) / 4294967296;
}

/** Geometry of the maze board for a maze: origin (stage px) and tile size. */
export function boardGeometry(maze) {
  const { board } = LAYOUT;
  const tile = Math.min(board.w / maze.tileW, board.h / maze.tileH);
  return {
    x: board.x + (board.w - tile * maze.tileW) / 2,
    y: board.y + (board.h - tile * maze.tileH) / 2,
    tile,
  };
}

/** Geometry of the sidebar minimap for a maze. */
export function minimapGeometry(maze) {
  const { minimap } = LAYOUT;
  const tile = Math.min(minimap.w / maze.tileW, minimap.h / maze.tileH);
  return {
    x: minimap.x + (minimap.w - tile * maze.tileW) / 2,
    y: minimap.y + (minimap.h - tile * maze.tileH) / 2,
    tile,
  };
}

/** Which button (if any) is under a stage point on the given screen. */
export function buttonAt(x, y, screen) {
  for (const button of BUTTONS) {
    if (button.id === 'start' && screen !== SCREEN.TITLE) continue;
    if (button.id === 'next' && screen !== SCREEN.CLEAR) continue;
    if (button.id === 'again' && screen !== SCREEN.WIN && screen !== SCREEN.OVER) continue;
    if ((button.id === 'hint' || button.id === 'break' || button.id === 'pause' || button.id === 'restart')
      && screen === SCREEN.TITLE) continue;
    if (x >= button.x && x <= button.x + button.w && y >= button.y && y <= button.y + button.h) return button.id;
  }
  return null;
}

export function createRenderer(canvas) {
  const ctx = canvas.getContext('2d');
  let scale = 1;
  let offsetX = 0;
  let offsetY = 0;

  function resize() {
    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    canvas.width = Math.round(window.innerWidth * dpr);
    canvas.height = Math.round(window.innerHeight * dpr);
    scale = Math.min(canvas.width / STAGE.width, canvas.height / STAGE.height);
    offsetX = (canvas.width - STAGE.width * scale) / 2;
    offsetY = (canvas.height - STAGE.height * scale) / 2;
  }
  window.addEventListener('resize', resize);
  resize();

  /** Convert client (CSS pixel) coordinates to stage coordinates, or null outside. */
  function toStage(clientX, clientY) {
    const rect = canvas.getBoundingClientRect();
    const px = (clientX - rect.left) * (canvas.width / rect.width);
    const py = (clientY - rect.top) * (canvas.height / rect.height);
    const x = (px - offsetX) / scale;
    const y = (py - offsetY) / scale;
    if (x < 0 || y < 0 || x > STAGE.width || y > STAGE.height) return null;
    return { x, y };
  }

  function draw(game, best, muted) {
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    ctx.fillStyle = PALETTE.backdrop;
    ctx.fillRect(0, 0, canvas.width, canvas.height);
    ctx.setTransform(scale, 0, 0, scale, offsetX, offsetY);
    drawBackdrop(game);
    drawBoard(game);
    drawSidebar(game, muted);
    drawHud(game);
    if (game.screen === SCREEN.TITLE) drawTitle(game, best);
    if (game.screen === SCREEN.PAUSE) drawPause();
    if (game.screen === SCREEN.CLEAR) drawClear(game);
    if (game.screen === SCREEN.OVER) drawOver(game);
    if (game.screen === SCREEN.WIN) drawWin(game, best);
    if (game.flashTimer > 0) {
      ctx.strokeStyle = `rgba(255, 80, 60, ${Math.min(0.65, game.flashTimer)})`;
      ctx.lineWidth = 26;
      ctx.strokeRect(0, 0, STAGE.width, STAGE.height);
    }
  }

  return { draw, toStage };

  // ---- shared helpers -------------------------------------------------------

  function roundRect(x, y, w, h, r) {
    ctx.beginPath();
    ctx.moveTo(x + r, y);
    ctx.arcTo(x + w, y, x + w, y + h, r);
    ctx.arcTo(x + w, y + h, x, y + h, r);
    ctx.arcTo(x, y + h, x, y, r);
    ctx.arcTo(x, y, x + w, y, r);
    ctx.closePath();
  }

  function panel(x, y, w, h, fill = PALETTE.panel) {
    roundRect(x, y, w, h, 16);
    ctx.fillStyle = fill;
    ctx.fill();
    ctx.strokeStyle = PALETTE.panelEdge;
    ctx.lineWidth = 2;
    ctx.stroke();
  }

  function text(str, x, y, size, color = PALETTE.text, align = 'left', weight = 600) {
    ctx.font = `${weight} ${size}px ${FONT}`;
    ctx.fillStyle = color;
    ctx.textAlign = align;
    ctx.textBaseline = 'middle';
    ctx.fillText(str, x, y);
  }

  function drawBackdrop(game) {
    const theme = game.level.theme;
    const gradient = ctx.createLinearGradient(0, 0, 0, STAGE.height);
    gradient.addColorStop(0, theme.wallDark);
    gradient.addColorStop(1, '#081a20');
    ctx.fillStyle = gradient;
    ctx.fillRect(0, 0, STAGE.width, STAGE.height);
    // Fireflies: deterministic specks so screenshots are stable.
    ctx.fillStyle = 'rgba(255, 205, 110, 0.55)';
    for (let i = 0; i < 46; i += 1) {
      const x = (i * 173) % STAGE.width;
      const y = (i * 97) % STAGE.height;
      ctx.beginPath();
      ctx.arc(x, y, i % 3 === 0 ? 2 : 1.2, 0, Math.PI * 2);
      ctx.fill();
    }
  }

  // ---- HUD ------------------------------------------------------------------

  function drawHud(game) {
    panel(16, 12, 1248, 64, 'rgba(18, 51, 61, 0.92)');
    text('🏮 Lantern Labyrinth', 36, 36, 25, PALETTE.amber, 'left', 800);
    text(`${game.levelIndex + 1}. ${game.level.name}`, 38, 62, 16, game.level.theme.trim, 'left', 700);
    const stats = [
      ['LEVEL', `${game.levelIndex + 1} / 5`],
      ['TIME', formatTime(game.time)],
      ['STEPS', String(game.steps)],
      ['SCORE', String(game.score)],
      ['STARS', `${game.starsTaken} / ${game.maze.stars.length}`],
      ['KEY', game.hasKey ? '✓ held' : 'missing'],
    ];
    let x = 340;
    for (const [label, value] of stats) {
      text(label, x, 30, 13, PALETTE.muted, 'left', 700);
      text(value, x, 55, 23, label === 'KEY' && game.hasKey ? PALETTE.exit : PALETTE.text, 'left', 800);
      x += label === 'LEVEL' ? 104 : 108;
    }
    // Lantern oil bar: the run's real clock.
    text('LANTERN OIL', 1096, 30, 13, PALETTE.muted, 'left', 700);
    roundRect(1096, 44, 148, 16, 8);
    ctx.fillStyle = '#0a2027';
    ctx.fill();
    const frac = Math.max(0, game.energy / 100);
    if (frac > 0) {
      roundRect(1096, 44, 148 * frac, 16, 8);
      ctx.fillStyle = frac < 0.25 ? PALETTE.danger : PALETTE.amber;
      ctx.fill();
    }
    text(String(Math.ceil(game.energy)), 1170, 52, 14, '#17303a', 'center', 800);
    // Star combo flame + dash readiness: the two moment-to-moment tensions, always readable.
    if (game.combo >= 2) {
      roundRect(964, 26, 116, 36, 18);
      ctx.fillStyle = '#8a3a10';
      ctx.fill();
      ctx.strokeStyle = PALETTE.amber;
      ctx.lineWidth = 2;
      ctx.stroke();
      text(`🔥 COMBO ×${game.combo}`, 1022, 45, 16.5, '#ffe6b0', 'center', 800);
    } else {
      text(game.dashCooldown <= 0 ? '💨 dash [Space]' : 'dash…',
        1022, 45, 15, game.dashCooldown <= 0 ? PALETTE.exit : PALETTE.muted, 'center', 700);
    }
  }

  // ---- maze board -----------------------------------------------------------

  function drawBoard(game) {
    const { board } = LAYOUT;
    const theme = game.level.theme;
    panel(board.x - 8, board.y - 8, board.w + 16, board.h + 16, theme.wallDark);
    const geo = boardGeometry(game.maze);
    const { maze, player } = game;
    const t = geo.tile;

    for (let ty = 0; ty < maze.tileH; ty += 1) {
      for (let tx = 0; tx < maze.tileW; tx += 1) {
        const px = geo.x + tx * t;
        const py = geo.y + ty * t;
        if (maze.walls[ty * maze.tileW + tx] === 1) {
          // Bevelled themed stone: bright cap, brick courses, dark foot, rare accent glint.
          ctx.fillStyle = theme.wall;
          ctx.fillRect(px, py, t + 0.5, t + 0.5);
          ctx.fillStyle = theme.wallTop;
          ctx.fillRect(px, py, t + 0.5, Math.max(3, t * 0.38));
          ctx.fillStyle = 'rgba(255,255,255,0.34)';
          ctx.fillRect(px, py, t + 0.5, Math.max(1.2, t * 0.08));
          ctx.fillStyle = 'rgba(0,0,0,0.28)';
          ctx.fillRect(px, py + t * 0.8, t + 0.5, t * 0.2);
          ctx.fillStyle = 'rgba(0,0,0,0.16)';
          ctx.fillRect(px, py + t * 0.52, t + 0.5, Math.max(1, t * 0.05));
          const jointX = px + ((tx + ty) % 2 === 0 ? t * 0.5 : t * 0.18);
          ctx.fillRect(jointX, py + t * 0.3, Math.max(1, t * 0.05), t * 0.5);
          const hash = tileHash(tx, ty);
          if (hash > 0.86) {
            ctx.fillStyle = theme.accent;
            ctx.beginPath();
            ctx.arc(px + t * (0.2 + hash * 0.55), py + t * 0.46, Math.max(2.2, t * 0.1), 0, Math.PI * 2);
            ctx.fill();
          }
        } else {
          ctx.fillStyle = (tx + ty) % 2 === 0 ? theme.floorA : theme.floorB;
          ctx.fillRect(px, py, t + 0.5, t + 0.5);
          ctx.strokeStyle = 'rgba(122, 90, 40, 0.16)';
          ctx.lineWidth = 1;
          ctx.strokeRect(px + 0.5, py + 0.5, t - 1, t - 1);
          // Wall shadow spilling onto the corridor below a wall: depth at a glance.
          if (ty > 0 && maze.walls[(ty - 1) * maze.tileW + tx] === 1) {
            ctx.fillStyle = 'rgba(60, 40, 10, 0.20)';
            ctx.fillRect(px, py, t + 0.5, t * 0.22);
          }
        }
      }
    }

    // Golden breadcrumb trail: the route walked so far, fading with age.
    for (const point of game.trail) {
      const age = game.elapsed - point.t;
      const alpha = Math.max(0, 0.55 - age * 0.045);
      if (alpha <= 0) continue;
      ctx.fillStyle = `rgba(255, 150, 40, ${alpha})`;
      ctx.beginPath();
      ctx.arc(geo.x + point.x * t, geo.y + point.y * t, Math.max(2.6, t * 0.14), 0, Math.PI * 2);
      ctx.fill();
    }

    for (const trap of maze.traps) if (!trap.taken && isSeen(game, trap)) drawTrap(geo, trap);
    for (const oil of maze.oils) if (!oil.taken && isSeen(game, oil)) drawOil(geo, oil);
    for (const star of maze.stars) if (!star.taken && isSeen(game, star)) drawStar(geo, star, game.elapsed);
    if (!game.hasKey && isSeen(game, maze.key)) drawKey(geo, maze.key, game.elapsed);
    drawStartMarker(game, geo);

    // Fog: unexplored ground is tinted dark (walls still read); explored ground beyond the
    // lantern stays dim. The lantern itself cuts a warm hole in the dark.
    for (let ty = 0; ty < maze.tileH; ty += 1) {
      for (let tx = 0; tx < maze.tileW; tx += 1) {
        const dist = Math.hypot(tx + 0.5 - player.x, ty + 0.5 - player.y);
        const seen = game.explored.has(ty * maze.tileW + tx);
        let alpha = 0;
        if (!seen) alpha = dist < PLAYER.lanternRadius ? 0 : 0.3;
        else if (dist > PLAYER.lanternRadius + 0.6) alpha = 0.09;
        if (alpha > 0) {
          ctx.fillStyle = `rgba(${theme.fogRgb}, ${alpha})`;
          ctx.fillRect(geo.x + tx * t, geo.y + ty * t, t + 0.5, t + 0.5);
        }
      }
    }
    const glowX = geo.x + player.x * t;
    const glowY = geo.y + player.y * t;
    const flicker = 1 + Math.sin(game.elapsed * 7.3) * 0.03;
    const glow = ctx.createRadialGradient(glowX, glowY, t * 0.4, glowX, glowY, t * PLAYER.lanternRadius * flicker);
    glow.addColorStop(0, 'rgba(255, 205, 95, 0.52)');
    glow.addColorStop(0.55, 'rgba(255, 182, 70, 0.24)');
    glow.addColorStop(1, 'rgba(255, 176, 64, 0)');
    ctx.fillStyle = glow;
    ctx.fillRect(geo.x, geo.y, maze.tileW * t, maze.tileH * t);

    drawLandmarks(game, geo);
    drawExit(game, geo);
    if (game.hintPath) drawRoute(game.hintPath, geo, PALETTE.path, 6, [11, 8]);
    if (game.walkPath && game.walkPath.length > 0) {
      drawRoute([{ x: player.x, y: player.y }, ...game.walkPath], geo, 'rgba(23,48,58,0.55)', 3, [2, 7]);
    }
    for (const wisp of game.wisps) {
      const dist = Math.hypot(wisp.x - player.x, wisp.y - player.y);
      if (dist < PLAYER.lanternRadius + 1.5) drawWisp(geo, wisp, game.elapsed, dist < 5.5);
    }
    drawPlayer(game, geo);
    drawParticles(game, geo);
    drawFloaters(game, geo);

    // Toast message along the board's foot.
    if (game.messageTimer > 0 && game.screen === SCREEN.PLAY) {
      const label = game.message;
      ctx.font = `700 19px ${FONT}`;
      const w = ctx.measureText(label).width + 36;
      roundRect(board.x + (board.w - w) / 2, board.y + board.h - 46, w, 36, 18);
      ctx.fillStyle = 'rgba(10, 32, 39, 0.88)';
      ctx.fill();
      ctx.strokeStyle = PALETTE.amber;
      ctx.lineWidth = 1.5;
      ctx.stroke();
      text(label, board.x + board.w / 2, board.y + board.h - 27, 19, PALETTE.text, 'center', 700);
    }
  }

  function isSeen(game, cell) {
    return game.explored.has((2 * cell.cy + 1) * game.maze.tileW + (2 * cell.cx + 1));
  }

  function cellCentrePx(geo, cell) {
    return { x: geo.x + (2 * cell.cx + 1.5) * geo.tile, y: geo.y + (2 * cell.cy + 1.5) * geo.tile };
  }

  function drawExit(game, geo) {
    const { x, y } = cellCentrePx(geo, game.maze.exit);
    const t = geo.tile;
    const pulse = 1 + Math.sin(game.elapsed * 3.2) * 0.08;
    // Beacon pillar: the way out is always marked, even through fog — worth finding.
    const beam = ctx.createLinearGradient(0, y - t * 2.6, 0, y);
    beam.addColorStop(0, 'rgba(46, 230, 168, 0)');
    beam.addColorStop(1, 'rgba(46, 230, 168, 0.4)');
    ctx.fillStyle = beam;
    ctx.fillRect(x - t * 0.32, y - t * 2.6, t * 0.64, t * 2.6);
    const halo = ctx.createRadialGradient(x, y, 2, x, y, t * 1.5 * pulse);
    halo.addColorStop(0, 'rgba(46, 230, 168, 0.75)');
    halo.addColorStop(1, 'rgba(46, 230, 168, 0)');
    ctx.fillStyle = halo;
    ctx.beginPath();
    ctx.arc(x, y, t * 1.5 * pulse, 0, Math.PI * 2);
    ctx.fill();
    // Portal arch.
    ctx.strokeStyle = game.hasKey ? PALETTE.exit : '#7fae9d';
    ctx.lineWidth = Math.max(4, t * 0.2);
    ctx.beginPath();
    ctx.arc(x, y + t * 0.3, t * 0.64 * pulse, Math.PI, 0);
    ctx.stroke();
    ctx.beginPath();
    ctx.moveTo(x - t * 0.64 * pulse, y + t * 0.3);
    ctx.lineTo(x - t * 0.64 * pulse, y + t * 0.72);
    ctx.moveTo(x + t * 0.64 * pulse, y + t * 0.3);
    ctx.lineTo(x + t * 0.64 * pulse, y + t * 0.72);
    ctx.stroke();
    const exitLabel = game.hasKey ? 'EXIT ➜' : 'EXIT 🔒';
    const labelSize = Math.max(17, t * 0.78);
    ctx.font = `800 ${labelSize}px ${FONT}`;
    const labelW = ctx.measureText(exitLabel).width + 16;
    roundRect(x - labelW / 2, y - t * 0.95 - labelSize * 0.72, labelW, labelSize * 1.44, 8);
    ctx.fillStyle = 'rgba(6, 40, 32, 0.88)';
    ctx.fill();
    ctx.strokeStyle = PALETTE.exit;
    ctx.lineWidth = 1.6;
    ctx.stroke();
    text(exitLabel, x, y - t * 0.95, labelSize, PALETTE.exit, 'center', 800);
    // Rising sparkles so the exit feels alive even in a still frame.
    ctx.fillStyle = 'rgba(120, 255, 205, 0.9)';
    for (let i = 0; i < 7; i += 1) {
      const rise = ((game.elapsed * 0.55 + i / 7) % 1);
      const sx = x + Math.sin(i * 2.4 + game.elapsed * 2) * t * 0.42;
      const sy = y + t * 0.5 - rise * t * 1.9;
      ctx.beginPath();
      ctx.arc(sx, sy, Math.max(1.6, t * 0.055) * (1 - rise * 0.6), 0, Math.PI * 2);
      ctx.fill();
    }
  }

  /** Small dark label pill centred at (x, y) — landmark names that read when shrunk. */
  function labelPill(str, x, y, size, color) {
    ctx.font = `800 ${size}px ${FONT}`;
    const w = ctx.measureText(str).width + 14;
    roundRect(x - w / 2, y - size * 0.78, w, size * 1.56, 7);
    ctx.fillStyle = 'rgba(8, 26, 32, 0.85)';
    ctx.fill();
    ctx.strokeStyle = color;
    ctx.lineWidth = 1.4;
    ctx.stroke();
    text(str, x, y, size, color, 'center', 800);
  }

  /**
   * Landmarks are marked through fog like the exit — portals, the brass gate, its sun switch
   * and the sun relic — so route choices are visible before they are reached.
   */
  function drawLandmarks(game, geo) {
    const { maze } = game;
    const t = geo.tile;
    const labelSize = Math.max(13.5, t * 0.58);
    (maze.portals ?? []).forEach((portal, i) => {
      const { x, y } = cellCentrePx(geo, portal);
      const color = i === 0 ? PALETTE.portalA : PALETTE.portalB;
      const halo = ctx.createRadialGradient(x, y, 1, x, y, t * 1.25);
      halo.addColorStop(0, i === 0 ? 'rgba(63, 224, 255, 0.55)' : 'rgba(192, 123, 255, 0.55)');
      halo.addColorStop(1, 'rgba(63, 224, 255, 0)');
      ctx.fillStyle = halo;
      ctx.beginPath();
      ctx.arc(x, y, t * 1.25, 0, Math.PI * 2);
      ctx.fill();
      for (let ring = 0; ring < 3; ring += 1) {
        ctx.strokeStyle = color;
        ctx.globalAlpha = 0.95 - ring * 0.28;
        ctx.lineWidth = Math.max(2.4, t * 0.11);
        ctx.beginPath();
        const start = game.elapsed * (1.6 + ring * 0.7) * (i === 0 ? 1 : -1) + ring;
        ctx.arc(x, y, t * (0.58 - ring * 0.16), start, start + Math.PI * 1.45);
        ctx.stroke();
      }
      ctx.globalAlpha = 1;
      labelPill('PORTAL', x, y - t * 0.95, labelSize, color);
    });
    if (maze.switchCell) {
      const { x, y } = cellCentrePx(geo, maze.switchCell);
      const open = maze.gate?.open;
      ctx.fillStyle = open ? '#8a7a4a' : PALETTE.amber;
      ctx.beginPath();
      ctx.arc(x, y, t * 0.34, 0, Math.PI * 2);
      ctx.fill();
      ctx.strokeStyle = open ? '#5e512e' : PALETTE.amberDeep;
      ctx.lineWidth = Math.max(2, t * 0.09);
      for (let i = 0; i < 8; i += 1) {
        const a = (i * Math.PI) / 4 + game.elapsed * 0.4;
        ctx.beginPath();
        ctx.moveTo(x + Math.cos(a) * t * 0.42, y + Math.sin(a) * t * 0.42);
        ctx.lineTo(x + Math.cos(a) * t * 0.58, y + Math.sin(a) * t * 0.58);
        ctx.stroke();
      }
      labelPill(open ? 'SWITCH ✓' : 'SUN SWITCH', x, y - t * 0.95, labelSize, PALETTE.amber);
    }
    if (maze.gate) {
      const x = geo.x + (maze.gate.tx + 0.5) * t;
      const y = geo.y + (maze.gate.ty + 0.5) * t;
      if (maze.gate.open) {
        ctx.strokeStyle = 'rgba(217, 154, 43, 0.75)';
        ctx.lineWidth = Math.max(2.4, t * 0.1);
        ctx.strokeRect(x - t * 0.46, y - t * 0.46, t * 0.92, t * 0.92);
        labelPill('GATE OPEN', x, y - t * 0.85, labelSize, PALETTE.gate);
      } else {
        ctx.fillStyle = '#6e4d14';
        ctx.fillRect(x - t * 0.5, y - t * 0.5, t, t);
        ctx.fillStyle = PALETTE.gate;
        for (let i = -1; i <= 1; i += 1) {
          ctx.fillRect(x + i * t * 0.3 - t * 0.07, y - t * 0.5, t * 0.14, t);
        }
        ctx.fillRect(x - t * 0.5, y - t * 0.1, t, t * 0.18);
        ctx.fillStyle = '#3a2a08';
        ctx.beginPath();
        ctx.arc(x, y, t * 0.17, 0, Math.PI * 2);
        ctx.fill();
        labelPill('BRASS GATE', x, y - t * 0.85, labelSize, PALETTE.gate);
      }
    }
    if (maze.relic && !maze.relic.taken) {
      const { x, y } = cellCentrePx(geo, maze.relic);
      const bob = Math.sin(game.elapsed * 2.6) * t * 0.08;
      const halo = ctx.createRadialGradient(x, y + bob, 1, x, y + bob, t * 1.15);
      halo.addColorStop(0, 'rgba(255, 224, 102, 0.8)');
      halo.addColorStop(1, 'rgba(255, 224, 102, 0)');
      ctx.fillStyle = halo;
      ctx.beginPath();
      ctx.arc(x, y + bob, t * 1.15, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = PALETTE.relic;
      ctx.strokeStyle = PALETTE.amberDeep;
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.moveTo(x, y + bob - t * 0.52);
      ctx.lineTo(x + t * 0.36, y + bob);
      ctx.lineTo(x, y + bob + t * 0.52);
      ctx.lineTo(x - t * 0.36, y + bob);
      ctx.closePath();
      ctx.fill();
      ctx.stroke();
      labelPill('SUN RELIC +300', x, y - t * 1.0 + bob, labelSize, PALETTE.relic);
    }
  }

  function drawParticles(game, geo) {
    for (const p of game.particles) {
      const alpha = 1 - p.life / p.maxLife;
      ctx.globalAlpha = Math.max(0, alpha);
      ctx.fillStyle = p.color;
      ctx.beginPath();
      ctx.arc(geo.x + p.x * geo.tile, geo.y + p.y * geo.tile, Math.max(1.6, p.size * geo.tile), 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.globalAlpha = 1;
  }

  function drawFloaters(game, geo) {
    for (const f of game.floaters) {
      const rise = f.t * geo.tile * 1.1;
      ctx.globalAlpha = Math.max(0, 1 - f.t / 1.15);
      text(f.text, geo.x + f.x * geo.tile, geo.y + f.y * geo.tile - rise,
        Math.max(16, geo.tile * 0.62), f.color, 'center', 800);
    }
    ctx.globalAlpha = 1;
  }

  function drawStartMarker(game, geo) {
    const { x, y } = cellCentrePx(geo, game.maze.start);
    text('START', x, y + geo.tile * 0.85, Math.max(11, geo.tile * 0.42), PALETTE.ink, 'center', 800);
  }

  function drawStar(geo, star, elapsed) {
    const { x, y } = cellCentrePx(geo, star);
    const halo = ctx.createRadialGradient(x, y, 1, x, y, geo.tile * 0.8);
    halo.addColorStop(0, 'rgba(255, 217, 77, 0.55)');
    halo.addColorStop(1, 'rgba(255, 217, 77, 0)');
    ctx.fillStyle = halo;
    ctx.beginPath();
    ctx.arc(x, y, geo.tile * 0.8, 0, Math.PI * 2);
    ctx.fill();
    const r = geo.tile * (0.52 + Math.sin(elapsed * 4 + star.cx) * 0.05);
    ctx.beginPath();
    for (let i = 0; i < 10; i += 1) {
      const radius = i % 2 === 0 ? r : r * 0.45;
      const angle = -Math.PI / 2 + (i * Math.PI) / 5;
      const px = x + Math.cos(angle) * radius;
      const py = y + Math.sin(angle) * radius;
      if (i === 0) ctx.moveTo(px, py); else ctx.lineTo(px, py);
    }
    ctx.closePath();
    ctx.fillStyle = PALETTE.star;
    ctx.fill();
    ctx.strokeStyle = PALETTE.amberDeep;
    ctx.lineWidth = 1.6;
    ctx.stroke();
  }

  function drawKey(geo, key, elapsed) {
    const { x, y } = cellCentrePx(geo, key);
    const bob = Math.sin(elapsed * 3) * geo.tile * 0.07;
    const s = geo.tile;
    const halo = ctx.createRadialGradient(x, y + bob, 1, x, y + bob, s * 1.05);
    halo.addColorStop(0, 'rgba(255, 207, 63, 0.7)');
    halo.addColorStop(1, 'rgba(255, 207, 63, 0)');
    ctx.fillStyle = halo;
    ctx.beginPath();
    ctx.arc(x, y + bob, s * 1.05, 0, Math.PI * 2);
    ctx.fill();
    ctx.strokeStyle = PALETTE.key;
    ctx.lineWidth = Math.max(3.5, s * 0.17);
    ctx.beginPath();
    ctx.arc(x - s * 0.18, y + bob, s * 0.2, 0, Math.PI * 2);
    ctx.stroke();
    ctx.beginPath();
    ctx.moveTo(x - s * 0.02, y + bob);
    ctx.lineTo(x + s * 0.42, y + bob);
    ctx.moveTo(x + s * 0.28, y + bob);
    ctx.lineTo(x + s * 0.28, y + bob + s * 0.22);
    ctx.moveTo(x + s * 0.42, y + bob);
    ctx.lineTo(x + s * 0.42, y + bob + s * 0.3);
    ctx.stroke();
    labelPill('BRASS KEY', x, y - s * 0.78 + bob, Math.max(13, s * 0.52), PALETTE.key);
  }

  function drawOil(geo, oil) {
    const { x, y } = cellCentrePx(geo, oil);
    const s = geo.tile;
    roundRect(x - s * 0.2, y - s * 0.3, s * 0.4, s * 0.62, s * 0.12);
    ctx.fillStyle = PALETTE.oil;
    ctx.fill();
    ctx.strokeStyle = '#1b7f8f';
    ctx.lineWidth = 1.6;
    ctx.stroke();
    ctx.fillStyle = '#1b7f8f';
    ctx.fillRect(x - s * 0.09, y - s * 0.46, s * 0.18, s * 0.18);
    text('OIL', x, y + s * 0.62, Math.max(10, s * 0.38), '#1b7f8f', 'center', 800);
  }

  function drawTrap(geo, trap) {
    const { x, y } = cellCentrePx(geo, trap);
    const s = geo.tile;
    ctx.fillStyle = PALETTE.trap;
    for (let i = -1; i <= 1; i += 1) {
      ctx.beginPath();
      ctx.moveTo(x + i * s * 0.3 - s * 0.14, y + s * 0.34);
      ctx.lineTo(x + i * s * 0.3, y - s * 0.36);
      ctx.lineTo(x + i * s * 0.3 + s * 0.14, y + s * 0.34);
      ctx.closePath();
      ctx.fill();
    }
  }

  function drawRoute(path, geo, color, width, dash) {
    ctx.save();
    ctx.strokeStyle = color;
    ctx.lineWidth = width;
    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';
    ctx.setLineDash(dash);
    ctx.beginPath();
    path.forEach((point, i) => {
      const px = geo.x + point.x * geo.tile;
      const py = geo.y + point.y * geo.tile;
      if (i === 0) ctx.moveTo(px, py); else ctx.lineTo(px, py);
    });
    ctx.stroke();
    ctx.restore();
  }

  function drawWisp(geo, wisp, elapsed, hunting = false) {
    const x = geo.x + wisp.x * geo.tile;
    const y = geo.y + wisp.y * geo.tile + Math.sin(elapsed * 5 + wisp.phase) * geo.tile * 0.08;
    const r = geo.tile * 0.62;
    // Ghost trail: fading echoes behind the wisp so its hunt reads in a still frame.
    for (let i = 1; i <= 3; i += 1) {
      ctx.globalAlpha = 0.16 / i;
      ctx.fillStyle = PALETTE.wisp;
      ctx.beginPath();
      ctx.arc(x - Math.sin(elapsed * 3 + wisp.phase) * geo.tile * 0.22 * i,
        y + geo.tile * 0.16 * i, r * (1 - i * 0.16), 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.globalAlpha = 1;
    const halo = ctx.createRadialGradient(x, y, 1, x, y, r * 1.9);
    halo.addColorStop(0, 'rgba(155, 123, 255, 0.55)');
    halo.addColorStop(1, 'rgba(155, 123, 255, 0)');
    ctx.fillStyle = halo;
    ctx.beginPath();
    ctx.arc(x, y, r * 1.9, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = PALETTE.wisp;
    ctx.beginPath();
    ctx.arc(x, y - r * 0.15, r, Math.PI, 0);
    for (let i = 0; i <= 4; i += 1) {
      const px = x + r - (i * r * 2) / 4;
      const py = y + r * 0.85 + (i % 2 === 0 ? 0 : -r * 0.3);
      ctx.lineTo(px, py);
    }
    ctx.closePath();
    ctx.fill();
    ctx.strokeStyle = 'rgba(255,255,255,0.65)';
    ctx.lineWidth = 2;
    ctx.stroke();
    // Eyes: round when wandering, angry slits when it has your scent.
    ctx.fillStyle = hunting ? '#ff5e4d' : '#241243';
    ctx.beginPath();
    ctx.arc(x - r * 0.34, y - r * 0.25, r * (hunting ? 0.17 : 0.14), 0, Math.PI * 2);
    ctx.arc(x + r * 0.34, y - r * 0.25, r * (hunting ? 0.17 : 0.14), 0, Math.PI * 2);
    ctx.fill();
    if (hunting) {
      ctx.strokeStyle = '#241243';
      ctx.lineWidth = Math.max(2, r * 0.12);
      ctx.beginPath();
      ctx.moveTo(x - r * 0.55, y - r * 0.55);
      ctx.lineTo(x - r * 0.15, y - r * 0.38);
      ctx.moveTo(x + r * 0.55, y - r * 0.55);
      ctx.lineTo(x + r * 0.15, y - r * 0.38);
      ctx.stroke();
    }
  }

  function drawPlayer(game, geo) {
    const player = game.player;
    if (player.invulnerable > 0 && Math.floor(game.elapsed * 12) % 2 === 0 && game.screen === SCREEN.PLAY) return;
    const x = geo.x + player.x * geo.tile;
    const bob = player.moving ? Math.abs(Math.sin(player.walkPhase)) * geo.tile * 0.07 : 0;
    const y = geo.y + player.y * geo.tile - bob;
    const r = geo.tile * 0.8;
    // Shadow, white locator ring, cloak, hood, face: the hero must pop at thumbnail size.
    ctx.fillStyle = 'rgba(23, 48, 58, 0.3)';
    ctx.beginPath();
    ctx.ellipse(x, y + r * 1.05, r * 0.85, r * 0.3, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.strokeStyle = 'rgba(255,255,255,0.95)';
    ctx.lineWidth = Math.max(3, geo.tile * 0.11);
    ctx.beginPath();
    ctx.ellipse(x, y + r * 0.95, r * 1.05, r * 0.44, 0, 0, Math.PI * 2);
    ctx.stroke();
    const ringPulse = 1 + Math.sin(game.elapsed * 4.2) * 0.12;
    ctx.strokeStyle = 'rgba(255, 196, 84, 0.75)';
    ctx.lineWidth = Math.max(2.4, geo.tile * 0.09);
    ctx.beginPath();
    ctx.ellipse(x, y + r * 0.95, r * 1.3 * ringPulse, r * 0.56 * ringPulse, 0, 0, Math.PI * 2);
    ctx.stroke();
    ctx.fillStyle = '#e05a2e';
    ctx.beginPath();
    ctx.moveTo(x, y - r * 1.15);
    ctx.quadraticCurveTo(x + r * 1.05, y - r * 0.2, x + r * 0.8, y + r * 1.05);
    ctx.lineTo(x - r * 0.8, y + r * 1.05);
    ctx.quadraticCurveTo(x - r * 1.05, y - r * 0.2, x, y - r * 1.15);
    ctx.fill();
    ctx.fillStyle = '#f6cf9f';
    ctx.beginPath();
    ctx.arc(x, y - r * 0.42, r * 0.52, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = '#17303a';
    const lookX = player.facing.dx * r * 0.14;
    const lookY = player.facing.dy * r * 0.1;
    ctx.beginPath();
    ctx.arc(x - r * 0.18 + lookX, y - r * 0.46 + lookY, r * 0.09, 0, Math.PI * 2);
    ctx.arc(x + r * 0.18 + lookX, y - r * 0.46 + lookY, r * 0.09, 0, Math.PI * 2);
    ctx.fill();
    // The lantern itself, held toward the facing direction.
    const lx = x + player.facing.dx * r * 1.05;
    const ly = y + r * 0.25 + player.facing.dy * r * 0.5;
    const flame = ctx.createRadialGradient(lx, ly, 1, lx, ly, r * 1.15);
    flame.addColorStop(0, 'rgba(255, 220, 140, 0.95)');
    flame.addColorStop(1, 'rgba(255, 170, 60, 0)');
    ctx.fillStyle = flame;
    ctx.beginPath();
    ctx.arc(lx, ly, r * 1.15, 0, Math.PI * 2);
    ctx.fill();
    roundRect(lx - r * 0.24, ly - r * 0.34, r * 0.48, r * 0.68, r * 0.1);
    ctx.fillStyle = PALETTE.amber;
    ctx.fill();
    ctx.strokeStyle = '#7a4a12';
    ctx.lineWidth = 2;
    ctx.stroke();
  }

  // ---- sidebar: the map that fills ------------------------------------------

  function drawSidebar(game, muted) {
    const { sidebar, minimap } = LAYOUT;
    panel(sidebar.x, sidebar.y, sidebar.w, sidebar.h);
    text('🗺 MAP THAT FILLS', sidebar.x + 24, sidebar.y + 30, 18, PALETTE.amber, 'left', 800);
    text(`${Math.round(exploredFraction(game) * 100)}% explored`,
      sidebar.x + sidebar.w - 24, sidebar.y + 30, 17, PALETTE.muted, 'right', 700);
    roundRect(minimap.x - 6, minimap.y - 6, minimap.w + 12, minimap.h + 12, 12);
    ctx.fillStyle = '#081e26';
    ctx.fill();
    ctx.strokeStyle = PALETTE.panelEdge;
    ctx.lineWidth = 2;
    ctx.stroke();
    drawMinimap(game);

    const objY = minimap.y + minimap.h + 30;
    text('OBJECTIVE', sidebar.x + 24, objY, 13, PALETTE.muted, 'left', 700);
    wrapText(objectiveText(game), sidebar.x + 24, objY + 22, sidebar.w - 48, 19, PALETTE.text, 700);
    const subObjective = game.maze.gate && !game.maze.gate.open
      ? '☀ Switch opens gate · 🌀 portals fold maze'
      : '🌀 Portals fold maze · ☀ relic +300 if brave';
    text(subObjective, sidebar.x + 24, objY + 66, 13.5, game.level.theme.trim, 'left', 600);

    drawButtons(game);
    drawJourneyPips(game);
    const legend = [
      [PALETTE.exit, 'exit'], [PALETTE.key, 'key'], [PALETTE.star, 'star'],
      [PALETTE.wisp, 'wisp'], [PALETTE.portalA, 'portal'], [PALETTE.relic, 'relic'],
    ];
    let lx = sidebar.x + 24;
    for (const [color, label] of legend) {
      ctx.font = `600 13.5px ${FONT}`;
      const itemWidth = 15 + ctx.measureText(label).width + 9;
      if (lx + itemWidth > sidebar.x + sidebar.w - 16) break;
      ctx.fillStyle = color;
      ctx.beginPath();
      ctx.arc(lx + 5, 664, 5.5, 0, Math.PI * 2);
      ctx.fill();
      text(label, lx + 14, 664, 13.5, PALETTE.muted, 'left', 600);
      lx += itemWidth;
    }
    text(`WASD/click walk · Space dash · par ${formatTime(game.level.parSeconds)} · total ${formatTime(game.totalTime)}`,
      sidebar.x + 24, 688, 14, PALETTE.muted, 'left', 600);
  }

  /** Five-labyrinth journey strip: cleared mazes ticked, the current one ringed — the
   *  whole run's progress readable in every screenshot. */
  function drawJourneyPips(game) {
    const { sidebar } = LAYOUT;
    text('THE FIVE LABYRINTHS', sidebar.x + 24, 618, 12, PALETTE.muted, 'left', 700);
    LEVELS.forEach((level, i) => {
      const cx = sidebar.x + 44 + i * 66;
      const cy = 640;
      ctx.beginPath();
      ctx.arc(cx, cy, 14, 0, Math.PI * 2);
      ctx.fillStyle = level.theme.wallTop;
      ctx.fill();
      if (i < game.levelIndex) {
        text('✓', cx, cy + 0.5, 15, '#ffffff', 'center', 800);
      } else {
        text(String(i + 1), cx, cy + 0.5, 14, '#ffffff', 'center', 800);
      }
      if (i === game.levelIndex) {
        ctx.strokeStyle = PALETTE.amber;
        ctx.lineWidth = 3;
        ctx.beginPath();
        ctx.arc(cx, cy, 17.5, 0, Math.PI * 2);
        ctx.stroke();
      }
      if (i < LEVELS.length - 1) {
        text('›', cx + 33, cy, 16, PALETTE.muted, 'center', 800);
      }
    });
  }

  function drawMinimap(game) {
    const geo = minimapGeometry(game.maze);
    const { maze, player } = game;
    for (let ty = 0; ty < maze.tileH; ty += 1) {
      for (let tx = 0; tx < maze.tileW; tx += 1) {
        if (!game.explored.has(ty * maze.tileW + tx)) continue;
        ctx.fillStyle = maze.walls[ty * maze.tileW + tx] === 1 ? game.level.theme.wallTop : game.level.theme.floorA;
        ctx.fillRect(geo.x + tx * geo.tile, geo.y + ty * geo.tile, geo.tile + 0.5, geo.tile + 0.5);
      }
    }
    const dot = (cell, color, radius) => {
      const { x, y } = cellCentrePx(geo, cell);
      ctx.fillStyle = color;
      ctx.beginPath();
      ctx.arc(x, y, radius, 0, Math.PI * 2);
      ctx.fill();
    };
    dot(maze.exit, PALETTE.exit, Math.max(7, geo.tile * 0.75));
    if (!game.hasKey && isSeen(game, maze.key)) dot(maze.key, PALETTE.key, Math.max(4.5, geo.tile * 0.5));
    for (const star of maze.stars) if (!star.taken && isSeen(game, star)) dot(star, PALETTE.star, 3);
    // Landmarks are marked on the map from the start: route choices, not surprises.
    (maze.portals ?? []).forEach((portal, i) => dot(portal, i === 0 ? PALETTE.portalA : PALETTE.portalB, 4.5));
    if (maze.switchCell) dot(maze.switchCell, PALETTE.amber, 4);
    if (maze.relic && !maze.relic.taken) dot(maze.relic, PALETTE.relic, 4.5);
    if (maze.gate && !maze.gate.open) {
      ctx.fillStyle = PALETTE.gate;
      ctx.fillRect(geo.x + maze.gate.tx * geo.tile - 1, geo.y + maze.gate.ty * geo.tile - 1,
        geo.tile + 2, geo.tile + 2);
    }
    // Player marker pulses so the eye finds it instantly.
    const px = geo.x + player.x * geo.tile;
    const py = geo.y + player.y * geo.tile;
    ctx.fillStyle = 'rgba(255, 179, 64, 0.45)';
    ctx.beginPath();
    ctx.arc(px, py, 13 + Math.sin(game.elapsed * 4) * 2.5, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = PALETTE.amber;
    ctx.beginPath();
    ctx.arc(px, py, 7.5, 0, Math.PI * 2);
    ctx.fill();
    ctx.strokeStyle = '#7a4a12';
    ctx.lineWidth = 2;
    ctx.stroke();
  }

  function drawButtons(game) {
    for (const button of BUTTONS) {
      if (button.id === 'start' || button.id === 'next' || button.id === 'again') continue;
      const charges = button.id === 'hint' ? `  ×${game.hintsLeft}`
        : button.id === 'break' ? `  ×${game.breaksLeft}` : '';
      const spent = (button.id === 'hint' && game.hintsLeft <= 0)
        || (button.id === 'break' && game.breaksLeft <= 0);
      roundRect(button.x, button.y, button.w, button.h, 12);
      ctx.fillStyle = spent ? '#1a3944' : '#1e4a57';
      ctx.fill();
      ctx.strokeStyle = spent ? PALETTE.panelEdge : PALETTE.amber;
      ctx.lineWidth = 1.6;
      ctx.stroke();
      text(button.label + charges, button.x + button.w / 2, button.y + button.h / 2,
        16, spent ? PALETTE.muted : PALETTE.text, 'center', 700);
    }
  }

  function wrapText(str, x, y, maxWidth, size, color, weight) {
    ctx.font = `${weight} ${size}px ${FONT}`;
    const words = str.split(' ');
    let line = '';
    let lineY = y;
    for (const word of words) {
      const trial = line ? `${line} ${word}` : word;
      if (ctx.measureText(trial).width > maxWidth && line) {
        text(line, x, lineY, size, color, 'left', weight);
        line = word;
        lineY += size + 5;
      } else {
        line = trial;
      }
    }
    if (line) text(line, x, lineY, size, color, 'left', weight);
  }

  // ---- overlays ---------------------------------------------------------------

  function bigButton(id, label) {
    const button = BUTTONS.find((b) => b.id === id);
    roundRect(button.x, button.y, button.w, button.h, 16);
    ctx.fillStyle = PALETTE.amber;
    ctx.fill();
    ctx.strokeStyle = PALETTE.amberDeep;
    ctx.lineWidth = 3;
    ctx.stroke();
    text(label, button.x + button.w / 2, button.y + button.h / 2, 23, '#3a2405', 'center', 800);
  }

  function drawTitle(game, best) {
    ctx.fillStyle = 'rgba(6, 20, 26, 0.42)';
    ctx.fillRect(LAYOUT.board.x - 8, LAYOUT.board.y - 8, LAYOUT.board.w + 16, LAYOUT.board.h + 16);
    panel(56, 118, 576, 532, 'rgba(13, 42, 51, 0.96)');
    text('🏮 Lantern', 92, 172, 54, PALETTE.amber, 'left', 800);
    text('Labyrinth', 92, 230, 54, PALETTE.text, 'left', 800);
    text(best > 0 ? `Best score: ${best}` : 'Timed · step-counted · scored',
      600, 150, 17, PALETTE.exit, 'right', 700);
    text('Five mazes. One lantern. The map fills as you walk —', 92, 278, 20, PALETTE.muted, 'left', 600);
    text('but every wrong turn drinks the oil.', 92, 306, 20, PALETTE.muted, 'left', 600);
    // The five labyrinths, in their theme colours: progression you can see.
    const journey = [
      ['#35a06f', 'Ember\nGarden'], ['#2f7ab5', 'Tidewater\nVault'], ['#7443a3', 'Thornwood\nDeep'],
      ['#4759b8', 'Sunken\nLibrary'], ['#b0473a', 'Heart of the\nLabyrinth'],
    ];
    journey.forEach(([color, name], i) => {
      const cx = 122 + i * 108;
      ctx.fillStyle = color;
      ctx.beginPath();
      ctx.arc(cx, 344, 17, 0, Math.PI * 2);
      ctx.fill();
      ctx.strokeStyle = 'rgba(255,255,255,0.75)';
      ctx.lineWidth = 2;
      ctx.stroke();
      text(String(i + 1), cx, 345, 17, '#ffffff', 'center', 800);
      name.split('\n').forEach((line, j) => text(line, cx, 376 + j * 17, 13.5, PALETTE.muted, 'center', 600));
      if (i < 4) text('›', cx + 54, 344, 24, PALETTE.muted, 'center', 800);
    });
    const rules = [
      '🔑  Find the brass key, then reach the glowing EXIT',
      '🌀  Moon portals fold the maze · sun switch opens the gate',
      '⭐  Chain stars for ×2–×5 combo · sun relic +300 for the brave',
      '👻  Dead ends, thorns & hunting wisps cost oil and time',
      '🧭  Compass [H] true route (−50) · 🧱 break wall [B] · 💨 dash [Space]',
      '🖱  WASD / arrows, or click a corridor (or the map) to walk there',
    ];
    rules.forEach((line, i) => text(line, 92, 414 + i * 25, 18, PALETTE.text, 'left', 600));
    bigButton('start', 'Light the lantern  ▶');
  }

  function centrePanel(title, titleColor, titleSize = 42) {
    ctx.fillStyle = 'rgba(6, 20, 26, 0.55)';
    ctx.fillRect(0, 0, STAGE.width, STAGE.height);
    panel(390, 150, 500, 420, 'rgba(13, 42, 51, 0.97)');
    text(title, 640, 212, titleSize, titleColor, 'center', 800);
  }

  function statRows(rows, startY, valueX = 820) {
    rows.forEach(([label, value], i) => {
      text(label, 460, startY + i * 40, 20, PALETTE.muted, 'left', 600);
      text(value, valueX, startY + i * 40, 22, PALETTE.text, 'right', 800);
    });
  }

  /** Big letter-grade medallion for the clear/win panels. */
  function gradeBadge(grade, x, y) {
    const colors = { S: '#ffd94d', A: '#2ee6a8', B: '#53d8e8', C: '#ffb59d' };
    ctx.fillStyle = 'rgba(8, 26, 32, 0.9)';
    ctx.beginPath();
    ctx.arc(x, y, 40, 0, Math.PI * 2);
    ctx.fill();
    ctx.strokeStyle = colors[grade] ?? PALETTE.amber;
    ctx.lineWidth = 4;
    ctx.stroke();
    text(grade, x, y + 2, 46, colors[grade] ?? PALETTE.amber, 'center', 800);
    text('GRADE', x, y + 56, 13, PALETTE.muted, 'center', 700);
  }

  function drawClear(game) {
    centrePanel(`✦ ${game.level.name} cleared!`, PALETTE.exit);
    gradeBadge(gradeFor(game.score, game.levelIndex), 812, 300);
    statRows([
      ['Time', `${formatTime(game.time)}  (par ${formatTime(game.level.parSeconds)})`],
      ['Steps', String(game.steps)],
      ['Stars', `${game.starsTaken} / ${game.maze.stars.length}`],
      ['Map explored', `${Math.round(exploredFraction(game) * 100)}%`],
      ['Clear bonus', `+${game.clearBonus}`],
      ['Score', String(game.score)],
    ], 272, 738);
    bigButton('next', game.levelIndex >= 4 ? 'See your triumph  ▶' : 'Next labyrinth  ▶');
  }

  function drawOver(game) {
    centrePanel('🕯  The lantern went out', PALETTE.danger, 38);
    text(`Darkness took you in ${game.level.name}.`, 640, 268, 20, PALETTE.muted, 'center', 600);
    statRows([
      ['Time survived', formatTime(game.time)],
      ['Steps', String(game.steps)],
      ['Stars', `${game.starsTaken} / ${game.maze.stars.length}`],
      ['Map explored', `${Math.round(exploredFraction(game) * 100)}%`],
      ['Score', String(game.score)],
    ], 322);
    bigButton('again', 'Relight & retry  ▶');
  }

  function drawWin(game, best) {
    centrePanel('🏆 Master of the Labyrinth!', PALETTE.amber, 35);
    text('All five mazes escaped, lantern still burning.', 640, 262, 20, PALETTE.muted, 'center', 600);
    gradeBadge(gradeFor(game.score, 4), 812, 340);
    statRows([
      ['Total time', formatTime(game.totalTime)],
      ['Total steps', String(game.totalSteps)],
      ['Stars gathered', String(game.totalStars)],
      ['Sun relics', `${game.relicsTaken} / 5`],
      ['Final score', String(game.score)],
      ['Best score', String(Math.max(best, game.score))],
    ], 282, 738);
    bigButton('again', 'Play again  ▶');
  }

  function drawPause() {
    ctx.fillStyle = 'rgba(6, 20, 26, 0.55)';
    ctx.fillRect(0, 0, STAGE.width, STAGE.height);
    panel(440, 250, 400, 200, 'rgba(13, 42, 51, 0.97)');
    text('⏸  Paused', 640, 312, 40, PALETTE.text, 'center', 800);
    text('Press P or click Pause to keep walking.', 640, 368, 19, PALETTE.muted, 'center', 600);
  }
}
