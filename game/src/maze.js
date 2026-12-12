// Maze generation and pathfinding. A labyrinth is a grid of cells carved by a recursive
// backtracker, then "braided" (some dead-end walls knocked through) so there is more than
// one route and a wrong turn is a detour rather than a dead stop. The cell graph is expanded
// to a tile grid (walls on odd coordinates) for movement, collision and drawing.
//
// Coordinates: cells are (cx, cy); the cell's floor tile is (2*cx+1, 2*cy+1).

export const DIRS = [
  { dx: 0, dy: -1, name: 'north' },
  { dx: 1, dy: 0, name: 'east' },
  { dx: 0, dy: 1, name: 'south' },
  { dx: -1, dy: 0, name: 'west' },
];

export function cellKey(cx, cy) {
  return `${cx},${cy}`;
}

export function cellCenterTile(cx, cy) {
  return { x: 2 * cx + 1.5, y: 2 * cy + 1.5 };
}

/** Generate one labyrinth for a level spec. Returns tiles plus placed start/exit/key/items. */
export function generateMaze(level, random) {
  const { cols, rows } = level;
  const visited = new Set();
  const open = new Set(); // "cx,cy>nx,ny" passages between neighbouring cells
  const stack = [{ cx: 0, cy: rows - 1 }];
  visited.add(cellKey(0, rows - 1));
  while (stack.length > 0) {
    const current = stack[stack.length - 1];
    const neighbours = DIRS
      .map((d) => ({ cx: current.cx + d.dx, cy: current.cy + d.dy }))
      .filter((n) => n.cx >= 0 && n.cy >= 0 && n.cx < cols && n.cy < rows && !visited.has(cellKey(n.cx, n.cy)));
    if (neighbours.length === 0) {
      stack.pop();
      continue;
    }
    const next = random.pick(neighbours);
    open.add(`${current.cx},${current.cy}>${next.cx},${next.cy}`);
    open.add(`${next.cx},${next.cy}>${current.cx},${current.cy}`);
    visited.add(cellKey(next.cx, next.cy));
    stack.push(next);
  }

  const degree = (cx, cy) => DIRS.filter((d) => open.has(`${cx},${cy}>${cx + d.dx},${cy + d.dy}`)).length;

  // Braid: knock through a wall at about half the dead ends so loops exist to plan around.
  for (let cy = 0; cy < rows; cy += 1) {
    for (let cx = 0; cx < cols; cx += 1) {
      if (degree(cx, cy) !== 1 || random.next() > 0.55) continue;
      const closed = DIRS
        .map((d) => ({ cx: cx + d.dx, cy: cy + d.dy }))
        .filter((n) => n.cx >= 0 && n.cy >= 0 && n.cx < cols && n.cy < rows
          && !open.has(`${cx},${cy}>${n.cx},${n.cy}`));
      if (closed.length === 0) continue;
      const next = random.pick(closed);
      open.add(`${cx},${cy}>${next.cx},${next.cy}`);
      open.add(`${next.cx},${next.cy}>${cx},${cy}`);
    }
  }

  // Expand to tiles: everything is wall except cell floors and carved passages.
  const tileW = 2 * cols + 1;
  const tileH = 2 * rows + 1;
  const walls = new Uint8Array(tileW * tileH).fill(1);
  for (let cy = 0; cy < rows; cy += 1) {
    for (let cx = 0; cx < cols; cx += 1) {
      walls[(2 * cy + 1) * tileW + (2 * cx + 1)] = 0;
      for (const d of DIRS) {
        if (open.has(`${cx},${cy}>${cx + d.dx},${cy + d.dy}`)) {
          walls[(2 * cy + 1 + d.dy) * tileW + (2 * cx + 1 + d.dx)] = 0;
        }
      }
    }
  }

  const start = { cx: 0, cy: rows - 1 };
  const fromStart = cellDistances(cols, rows, open, start);
  // The exit is the cell farthest (by corridor) from the start: always worth finding.
  let exit = start;
  for (const [key, dist] of fromStart) {
    const [cx, cy] = key.split(',').map(Number);
    if (dist > fromStart.get(cellKey(exit.cx, exit.cy))) exit = { cx, cy };
  }
  const fromExit = cellDistances(cols, rows, open, exit);

  // The brass key sits far from both start and exit, so the run is a real two-leg route.
  const deadEnds = [];
  const allCells = [];
  for (let cy = 0; cy < rows; cy += 1) {
    for (let cx = 0; cx < cols; cx += 1) {
      const cell = { cx, cy };
      allCells.push(cell);
      if (degree(cx, cy) === 1) deadEnds.push(cell);
    }
  }
  const isSpecial = (c) => (c.cx === start.cx && c.cy === start.cy) || (c.cx === exit.cx && c.cy === exit.cy);
  const keyCandidates = allCells
    .filter((c) => !isSpecial(c))
    .sort((a, b) => (fromStart.get(cellKey(b.cx, b.cy)) + fromExit.get(cellKey(b.cx, b.cy)))
      - (fromStart.get(cellKey(a.cx, a.cy)) + fromExit.get(cellKey(a.cx, a.cy))));
  const key = keyCandidates[Math.min(2, keyCandidates.length - 1)];

  // Scatter pickups and hazards, preferring dead ends for stars (a reason to detour) and
  // keeping everything a fair walk from the start. One item per cell.
  const used = new Set([cellKey(start.cx, start.cy), cellKey(exit.cx, exit.cy), cellKey(key.cx, key.cy)]);
  function place(count, pool, minDist) {
    const placed = [];
    const candidates = random.shuffled(pool.filter((c) => !used.has(cellKey(c.cx, c.cy))
      && fromStart.get(cellKey(c.cx, c.cy)) >= minDist));
    for (const cell of candidates) {
      if (placed.length >= count) break;
      if (used.has(cellKey(cell.cx, cell.cy))) continue;
      used.add(cellKey(cell.cx, cell.cy));
      placed.push({ cx: cell.cx, cy: cell.cy, taken: false });
    }
    return placed;
  }
  const stars = place(level.stars, [...deadEnds, ...allCells], 3);
  const oils = place(level.oils, allCells, 5);
  const traps = place(level.traps, allCells, 4);
  const wispSpawns = place(level.wisps, allCells, Math.floor(cols * 0.7));

  return {
    cols, rows, tileW, tileH, walls, open, start, exit, key,
    stars, oils, traps, wispSpawns, deadEnds: new Set(deadEnds.map((c) => cellKey(c.cx, c.cy))),
  };
}

/** Breadth-first distances over the cell graph from one cell. */
export function cellDistances(cols, rows, open, from) {
  const dist = new Map([[cellKey(from.cx, from.cy), 0]]);
  const queue = [from];
  while (queue.length > 0) {
    const current = queue.shift();
    for (const d of DIRS) {
      const nx = current.cx + d.dx;
      const ny = current.cy + d.dy;
      if (nx < 0 || ny < 0 || nx >= cols || ny >= rows) continue;
      if (!open.has(`${current.cx},${current.cy}>${nx},${ny}`)) continue;
      if (dist.has(cellKey(nx, ny))) continue;
      dist.set(cellKey(nx, ny), dist.get(cellKey(current.cx, current.cy)) + 1);
      queue.push({ cx: nx, cy: ny });
    }
  }
  return dist;
}

/**
 * Shortest corridor path between two tiles over the tile grid (walls block), as a list of
 * tile-centre waypoints. Used by click-to-move, the compass hint and wisp hunting.
 * extraBlocked optionally treats one tile (the locked exit) as impassable.
 */
export function findTilePath(maze, fromTile, toTile, extraBlocked = null) {
  const { tileW, tileH, walls } = maze;
  const startIdx = fromTile.y * tileW + fromTile.x;
  const goalIdx = toTile.y * tileW + toTile.x;
  if (walls[goalIdx] === 1) return null;
  const cameFrom = new Int32Array(tileW * tileH).fill(-2);
  cameFrom[startIdx] = -1;
  const queue = [startIdx];
  while (queue.length > 0) {
    const current = queue.shift();
    if (current === goalIdx) break;
    const cx = current % tileW;
    const cy = Math.floor(current / tileW);
    for (const d of DIRS) {
      const nx = cx + d.dx;
      const ny = cy + d.dy;
      if (nx < 0 || ny < 0 || nx >= tileW || ny >= tileH) continue;
      const idx = ny * tileW + nx;
      if (walls[idx] === 1 || cameFrom[idx] !== -2) continue;
      if (extraBlocked && nx === extraBlocked.x && ny === extraBlocked.y) continue;
      cameFrom[idx] = current;
      queue.push(idx);
    }
  }
  if (cameFrom[goalIdx] === -2) return null;
  const path = [];
  let cursor = goalIdx;
  while (cursor !== -1) {
    path.push({ x: (cursor % tileW) + 0.5, y: Math.floor(cursor / tileW) + 0.5 });
    cursor = cameFrom[cursor];
  }
  path.reverse();
  return path;
}

/** True when tile (tx, ty) is a wall or outside the maze. */
export function isWallTile(maze, tx, ty) {
  if (tx < 0 || ty < 0 || tx >= maze.tileW || ty >= maze.tileH) return true;
  return maze.walls[ty * maze.tileW + tx] === 1;
}
