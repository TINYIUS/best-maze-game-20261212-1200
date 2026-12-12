// Canvas renderer: the maze board with lantern fog, the sidebar map that fills as you
// explore, the timed/counted HUD, tool buttons and the title/clear/win overlays.
// Everything is drawn with paths and gradients — no images, no fonts to load.

import { BUTTONS, FONT, LAYOUT, PALETTE, PLAYER, STAGE } from './config.js';
import { SCREEN, exploredFraction, formatTime, objectiveText } from './world.js';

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
    drawBackdrop();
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

  function drawBackdrop() {
    const gradient = ctx.createLinearGradient(0, 0, 0, STAGE.height);
    gradient.addColorStop(0, '#0e2c35');
    gradient.addColorStop(1, '#081a20');
    ctx.fillStyle = gradient;
    ctx.fillRect(0, 0, STAGE.width, STAGE.height);
    // Fireflies: deterministic specks so screenshots are stable.
    ctx.fillStyle = 'rgba(255, 205, 110, 0.5)';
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
    text('🏮 Lantern Labyrinth', 36, 44, 25, PALETTE.amber, 'left', 800);
    const stats = [
      ['LEVEL', `${game.levelIndex + 1} / 5`],
      ['TIME', formatTime(game.time)],
      ['STEPS', String(game.steps)],
      ['SCORE', String(game.score)],
      ['STARS', `${game.starsTaken} / ${game.maze.stars.length}`],
      ['KEY', game.hasKey ? '✓ held' : 'not yet'],
    ];
    let x = 372;
    for (const [label, value] of stats) {
      text(label, x, 30, 13, PALETTE.muted, 'left', 700);
      text(value, x, 55, 23, label === 'KEY' && game.hasKey ? PALETTE.exit : PALETTE.text, 'left', 800);
      x += label === 'LEVEL' ? 104 : 118;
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
  }

  // ---- maze board -----------------------------------------------------------

  function drawBoard(game) {
    const { board } = LAYOUT;
    panel(board.x - 8, board.y - 8, board.w + 16, board.h + 16, '#0d2a33');
    const geo = boardGeometry(game.maze);
    const { maze, player } = game;
    const t = geo.tile;

    for (let ty = 0; ty < maze.tileH; ty += 1) {
      for (let tx = 0; tx < maze.tileW; tx += 1) {
        const px = geo.x + tx * t;
        const py = geo.y + ty * t;
        if (maze.walls[ty * maze.tileW + tx] === 1) {
          ctx.fillStyle = PALETTE.wall;
          ctx.fillRect(px, py, t + 0.5, t + 0.5);
          ctx.fillStyle = PALETTE.wallTop;
          ctx.fillRect(px, py, t + 0.5, Math.max(2, t * 0.22));
          ctx.fillStyle = 'rgba(0,0,0,0.18)';
          ctx.fillRect(px, py + t * 0.78, t + 0.5, t * 0.22);
        } else {
          ctx.fillStyle = (tx + ty) % 2 === 0 ? PALETTE.floorA : PALETTE.floorB;
          ctx.fillRect(px, py, t + 0.5, t + 0.5);
        }
      }
    }

    for (const trap of maze.traps) if (!trap.taken && isSeen(game, trap)) drawTrap(geo, trap);
    for (const oil of maze.oils) if (!oil.taken && isSeen(game, oil)) drawOil(geo, oil);
    for (const star of maze.stars) if (!star.taken && isSeen(game, star)) drawStar(geo, star, game.elapsed);
    if (!game.hasKey && isSeen(game, maze.key)) drawKey(geo, maze.key, game.elapsed);
    drawStartMarker(game, geo);

    // Fog: unexplored ground is dark (walls still read faintly); explored ground beyond the
    // lantern stays dim. The lantern itself cuts a warm hole in the dark.
    for (let ty = 0; ty < maze.tileH; ty += 1) {
      for (let tx = 0; tx < maze.tileW; tx += 1) {
        const dist = Math.hypot(tx + 0.5 - player.x, ty + 0.5 - player.y);
        const seen = game.explored.has(ty * maze.tileW + tx);
        let alpha = 0;
        if (!seen) alpha = dist < PLAYER.lanternRadius ? 0 : 0.56;
        else if (dist > PLAYER.lanternRadius + 0.6) alpha = 0.2;
        if (alpha > 0) {
          ctx.fillStyle = `rgba(7, 24, 30, ${alpha})`;
          ctx.fillRect(geo.x + tx * t, geo.y + ty * t, t + 0.5, t + 0.5);
        }
      }
    }
    const glowX = geo.x + player.x * t;
    const glowY = geo.y + player.y * t;
    const glow = ctx.createRadialGradient(glowX, glowY, t * 0.4, glowX, glowY, t * PLAYER.lanternRadius);
    glow.addColorStop(0, 'rgba(255, 190, 80, 0.34)');
    glow.addColorStop(1, 'rgba(255, 190, 80, 0)');
    ctx.fillStyle = glow;
    ctx.fillRect(geo.x, geo.y, maze.tileW * t, maze.tileH * t);

    drawExit(game, geo);
    if (game.hintPath) drawRoute(game.hintPath, geo, PALETTE.path, 5, [10, 8]);
    if (game.walkPath && game.walkPath.length > 0) {
      drawRoute([{ x: player.x, y: player.y }, ...game.walkPath], geo, 'rgba(23,48,58,0.55)', 3, [2, 7]);
    }
    for (const wisp of game.wisps) {
      const dist = Math.hypot(wisp.x - player.x, wisp.y - player.y);
      if (dist < PLAYER.lanternRadius + 1.5) drawWisp(geo, wisp, game.elapsed);
    }
    drawPlayer(game, geo);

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
    ctx.lineWidth = Math.max(3, t * 0.16);
    ctx.beginPath();
    ctx.arc(x, y + t * 0.28, t * 0.52 * pulse, Math.PI, 0);
    ctx.stroke();
    ctx.beginPath();
    ctx.moveTo(x - t * 0.52 * pulse, y + t * 0.28);
    ctx.lineTo(x - t * 0.52 * pulse, y + t * 0.62);
    ctx.moveTo(x + t * 0.52 * pulse, y + t * 0.28);
    ctx.lineTo(x + t * 0.52 * pulse, y + t * 0.62);
    ctx.stroke();
    const exitLabel = game.hasKey ? 'EXIT ➜' : 'EXIT 🔒';
    const labelSize = Math.max(15, t * 0.66);
    ctx.font = `800 ${labelSize}px ${FONT}`;
    const labelW = ctx.measureText(exitLabel).width + 16;
    roundRect(x - labelW / 2, y - t * 0.95 - labelSize * 0.72, labelW, labelSize * 1.44, 8);
    ctx.fillStyle = 'rgba(6, 40, 32, 0.88)';
    ctx.fill();
    ctx.strokeStyle = PALETTE.exit;
    ctx.lineWidth = 1.6;
    ctx.stroke();
    text(exitLabel, x, y - t * 0.95, labelSize, PALETTE.exit, 'center', 800);
  }

  function drawStartMarker(game, geo) {
    const { x, y } = cellCentrePx(geo, game.maze.start);
    text('START', x, y + geo.tile * 0.85, Math.max(11, geo.tile * 0.42), PALETTE.ink, 'center', 800);
  }

  function drawStar(geo, star, elapsed) {
    const { x, y } = cellCentrePx(geo, star);
    const r = geo.tile * (0.34 + Math.sin(elapsed * 4 + star.cx) * 0.04);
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
    ctx.strokeStyle = PALETTE.key;
    ctx.lineWidth = Math.max(3, s * 0.14);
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
    text('KEY', x, y - s * 0.62 + bob, Math.max(12, s * 0.46), PALETTE.amberDeep, 'center', 800);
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

  function drawWisp(geo, wisp, elapsed) {
    const x = geo.x + wisp.x * geo.tile;
    const y = geo.y + wisp.y * geo.tile + Math.sin(elapsed * 5 + wisp.phase) * geo.tile * 0.08;
    const r = geo.tile * 0.42;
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
    ctx.fillStyle = '#241243';
    ctx.beginPath();
    ctx.arc(x - r * 0.34, y - r * 0.25, r * 0.14, 0, Math.PI * 2);
    ctx.arc(x + r * 0.34, y - r * 0.25, r * 0.14, 0, Math.PI * 2);
    ctx.fill();
  }

  function drawPlayer(game, geo) {
    const player = game.player;
    if (player.invulnerable > 0 && Math.floor(game.elapsed * 12) % 2 === 0 && game.screen === SCREEN.PLAY) return;
    const x = geo.x + player.x * geo.tile;
    const bob = player.moving ? Math.abs(Math.sin(player.walkPhase)) * geo.tile * 0.07 : 0;
    const y = geo.y + player.y * geo.tile - bob;
    const r = geo.tile * 0.54;
    // Shadow, cloak, hood, face.
    ctx.fillStyle = 'rgba(23, 48, 58, 0.3)';
    ctx.beginPath();
    ctx.ellipse(x, y + r * 1.05, r * 0.85, r * 0.3, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = '#c94f30';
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

    const objY = minimap.y + minimap.h + 34;
    text('OBJECTIVE', sidebar.x + 24, objY, 13, PALETTE.muted, 'left', 700);
    wrapText(objectiveText(game), sidebar.x + 24, objY + 24, sidebar.w - 48, 20, PALETTE.text, 700);

    drawButtons(game);
    const legendY = 620;
    const legend = [
      [PALETTE.exit, 'exit'], [PALETTE.key, 'key'], [PALETTE.star, 'star +100'],
      [PALETTE.oil, 'oil'], [PALETTE.trap, 'thorns'], [PALETTE.wisp, 'wisp'],
    ];
    let lx = sidebar.x + 24;
    let ly = legendY;
    for (const [color, label] of legend) {
      ctx.font = `600 15px ${FONT}`;
      const itemWidth = 17 + ctx.measureText(label).width + 14;
      if (lx + itemWidth > sidebar.x + sidebar.w - 16) {
        lx = sidebar.x + 24;
        ly += 24;
      }
      ctx.fillStyle = color;
      ctx.beginPath();
      ctx.arc(lx + 6, ly, 6, 0, Math.PI * 2);
      ctx.fill();
      text(label, lx + 17, ly, 15, PALETTE.muted, 'left', 600);
      lx += itemWidth;
    }
    text(`WASD/arrows or click to walk · M ${muted ? 'unmute' : 'mute'}`,
      sidebar.x + 24, legendY + 46, 15, PALETTE.muted, 'left', 600);
    text(`${game.level.name} · par ${formatTime(game.level.parSeconds)} · total ${formatTime(game.totalTime)}`,
      sidebar.x + 24, legendY + 68, 15, PALETTE.muted, 'left', 600);
  }

  function drawMinimap(game) {
    const geo = minimapGeometry(game.maze);
    const { maze, player } = game;
    for (let ty = 0; ty < maze.tileH; ty += 1) {
      for (let tx = 0; tx < maze.tileW; tx += 1) {
        if (!game.explored.has(ty * maze.tileW + tx)) continue;
        ctx.fillStyle = maze.walls[ty * maze.tileW + tx] === 1 ? PALETTE.wallTop : PALETTE.floorA;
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
    if (isSeen(game, maze.exit)) dot(maze.exit, PALETTE.exit, Math.max(5, geo.tile * 0.55));
    if (!game.hasKey && isSeen(game, maze.key)) dot(maze.key, PALETTE.key, Math.max(4, geo.tile * 0.45));
    for (const star of maze.stars) if (!star.taken && isSeen(game, star)) dot(star, PALETTE.star, 3);
    // Player marker pulses so the eye finds it instantly.
    const px = geo.x + player.x * geo.tile;
    const py = geo.y + player.y * geo.tile;
    ctx.fillStyle = 'rgba(255, 179, 64, 0.45)';
    ctx.beginPath();
    ctx.arc(px, py, 11 + Math.sin(game.elapsed * 4) * 2, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = PALETTE.amber;
    ctx.beginPath();
    ctx.arc(px, py, 6, 0, Math.PI * 2);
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
    panel(56, 128, 560, 512, 'rgba(13, 42, 51, 0.96)');
    text('🏮 Lantern', 92, 188, 54, PALETTE.amber, 'left', 800);
    text('Labyrinth', 92, 246, 54, PALETTE.text, 'left', 800);
    text('Five mazes. One lantern. The map fills as you walk —', 92, 296, 20, PALETTE.muted, 'left', 600);
    text('but every wrong turn drinks the oil.', 92, 324, 20, PALETTE.muted, 'left', 600);
    const rules = [
      '🔑  Find the brass key, then reach the glowing EXIT',
      '⭐  Stars +100 · dead ends, thorns & wisps cost oil',
      '🧭  Compass hint [H] shows the true route (−50)',
      '🧱  Break a wall [B] to cut your own shortcut',
      '🖱  WASD / arrows, or click a corridor to walk there',
    ];
    rules.forEach((line, i) => text(line, 92, 368 + i * 34, 19, PALETTE.text, 'left', 600));
    text(best > 0 ? `Best score so far: ${best}` : 'Timed, step-counted, scored — good luck!',
      92, 368 + rules.length * 34 + 6, 18, PALETTE.exit, 'left', 700);
    bigButton('start', 'Light the lantern  ▶');
  }

  function centrePanel(title, titleColor, titleSize = 42) {
    ctx.fillStyle = 'rgba(6, 20, 26, 0.55)';
    ctx.fillRect(0, 0, STAGE.width, STAGE.height);
    panel(390, 150, 500, 420, 'rgba(13, 42, 51, 0.97)');
    text(title, 640, 212, titleSize, titleColor, 'center', 800);
  }

  function statRows(rows, startY) {
    rows.forEach(([label, value], i) => {
      text(label, 460, startY + i * 40, 20, PALETTE.muted, 'left', 600);
      text(value, 820, startY + i * 40, 22, PALETTE.text, 'right', 800);
    });
  }

  function drawClear(game) {
    centrePanel(`✦ ${game.level.name} cleared!`, PALETTE.exit);
    statRows([
      ['Time', `${formatTime(game.time)}  (par ${formatTime(game.level.parSeconds)})`],
      ['Steps', String(game.steps)],
      ['Stars', `${game.starsTaken} / ${game.maze.stars.length}`],
      ['Map explored', `${Math.round(exploredFraction(game) * 100)}%`],
      ['Clear bonus', `+${game.clearBonus}`],
      ['Score', String(game.score)],
    ], 272);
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
    statRows([
      ['Total time', formatTime(game.totalTime)],
      ['Total steps', String(game.totalSteps)],
      ['Stars gathered', String(game.totalStars)],
      ['Final score', String(game.score)],
      ['Best score', String(Math.max(best, game.score))],
    ], 316);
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
