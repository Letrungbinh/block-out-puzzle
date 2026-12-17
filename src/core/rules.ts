import { isWallCell } from './collision.ts';
import {
  AxisConstraint,
  Block,
  BoardState,
  Gate,
  GateEdge,
  LevelData,
} from './types.ts';

/**
 * FILE LUẬT CHƠI (Pure Logic - Chặng 4):
 * Hoàn thiện toàn bộ luật cho cả 5 màn:
 *  - Khóa trục (Màn 3): `canMoveOnAxis`, `canExitThroughEdge`
 *  - Đóng băng (Màn 4): chặn kéo/thoát khi `ice > 0`; giảm 1 điểm băng trên mọi khối khi có khối thoát
 *  - Khối 2 lớp (Màn 5): `applyBlockExit` tách lớp vỏ ngoài giữ lại lõi `innerColor`
 */

export function createBoardFromLevel(level: LevelData): BoardState {
  return {
    levelId: level.id,
    levelName: level.name,
    lesson: level.lesson ?? '',
    cols: level.cols,
    rows: level.rows,
    timeLimit: level.timeLimit,
    walls: level.walls.map(([wx, wy]) => [wx, wy]),
    gates: level.gates.map((g) => ({ ...g })),
    blocks: level.blocks.map((b) => ({
      id: b.id,
      color: b.color,
      x: b.x,
      y: b.y,
      cells: b.cells.map(([dx, dy]) => [dx, dy]),
      axis: b.axis ?? 'any',
      ice: b.ice ?? 0,
      innerColor: b.innerColor ?? null,
      peeled: false,
      removed: false,
    })),
    moves: 0,
    exits: 0,
  };
}

/** Kiểm tra hướng bước (dx, dy) có phù hợp với khóa trục của khối hay không */
export function canMoveOnAxis(axis: AxisConstraint, dx: number, dy: number): boolean {
  if (axis === 'horizontal') return dy === 0;
  if (axis === 'vertical') return dx === 0;
  return true;
}

/**
 * Khối khóa trục ngang (↔) chỉ thoát được qua cổng trái/phải.
 * Khối khóa trục dọc (↕) chỉ thoát được qua cổng trên/dưới.
 */
export function canExitThroughEdge(axis: AxisConstraint, edge: GateEdge): boolean {
  if (axis === 'horizontal') return edge === 'left' || edge === 'right';
  if (axis === 'vertical') return edge === 'top' || edge === 'bottom';
  return true;
}

export function getBlockBounds(
  block: Pick<Block, 'cells'>,
  x = 0,
  y = 0
): { minX: number; maxX: number; minY: number; maxY: number; width: number; height: number } {
  let minX = Infinity;
  let maxX = -Infinity;
  let minY = Infinity;
  let maxY = -Infinity;

  for (const [dx, dy] of block.cells) {
    const ax = x + dx;
    const ay = y + dy;
    if (ax < minX) minX = ax;
    if (ax > maxX) maxX = ax;
    if (ay < minY) minY = ay;
    if (ay > maxY) maxY = ay;
  }

  return {
    minX,
    maxX,
    minY,
    maxY,
    width: maxX - minX + 1,
    height: maxY - minY + 1,
  };
}

export function edgeOutwardVector(edge: GateEdge): [number, number] {
  switch (edge) {
    case 'top':
      return [0, -1];
    case 'bottom':
      return [0, 1];
    case 'left':
      return [-1, 0];
    case 'right':
      return [1, 0];
  }
}

/**
 * Kiểm tra đầy đủ 6 điều kiện để 1 khối đứng tại (x, y) thoát qua cổng `gate`:
 *  1. Khối chưa thoát và KHÔNG bị đóng băng (`ice === 0`).
 *  2. Màu hiện tại khớp `gate.color`.
 *  3. Khóa trục cho phép đi ra cạnh `gate.edge`.
 *  4. Chạm sát mép cạnh cổng.
 *  5. Toàn bộ bề ngang/dọc nằm gọn trong `gate.length`.
 *  6. Quét trượt thẳng ra ngoài cổng không đụng tường hoặc khối khác.
 */
export function canBlockExitGate(
  board: BoardState,
  block: Block,
  gate: Gate,
  x = block.x,
  y = block.y
): boolean {
  if (block.removed || block.ice > 0) return false;
  if (block.color !== gate.color) return false;
  if (!canExitThroughEdge(block.axis, gate.edge)) return false;

  const bounds = getBlockBounds(block, x, y);
  const gateEnd = gate.start + gate.length - 1;
  let sweepSteps = 0;

  switch (gate.edge) {
    case 'top':
      if (bounds.minY !== 0) return false;
      if (bounds.minX < gate.start || bounds.maxX > gateEnd) return false;
      sweepSteps = bounds.height;
      break;
    case 'bottom':
      if (bounds.maxY !== board.rows - 1) return false;
      if (bounds.minX < gate.start || bounds.maxX > gateEnd) return false;
      sweepSteps = bounds.height;
      break;
    case 'left':
      if (bounds.minX !== 0) return false;
      if (bounds.minY < gate.start || bounds.maxY > gateEnd) return false;
      sweepSteps = bounds.width;
      break;
    case 'right':
      if (bounds.maxX !== board.cols - 1) return false;
      if (bounds.minY < gate.start || bounds.maxY > gateEnd) return false;
      sweepSteps = bounds.width;
      break;
  }

  const [ox, oy] = edgeOutwardVector(gate.edge);
  for (let step = 1; step <= sweepSteps; step++) {
    for (const [dx, dy] of block.cells) {
      const sx = x + dx + ox * step;
      const sy = y + dy + oy * step;

      if (sx < 0 || sx >= board.cols || sy < 0 || sy >= board.rows) continue;
      if (isWallCell(board, sx, sy)) return false;

      for (const other of board.blocks) {
        if (other.removed || other.id === block.id) continue;
        for (const [odx, ody] of other.cells) {
          if (other.x + odx === sx && other.y + ody === sy) {
            return false;
          }
        }
      }
    }
  }

  return true;
}

export function findMatchingExitGate(
  board: BoardState,
  block: Block,
  x = block.x,
  y = block.y
): Gate | null {
  for (const gate of board.gates) {
    if (canBlockExitGate(board, block, gate, x, y)) {
      return gate;
    }
  }
  return null;
}

export interface ExitOutcome {
  nextBoard: BoardState;
  peeled: boolean;       // true nếu đây là khối 2 lớp vừa tách vỏ ngoài (lõi vẫn ở lại bảng)
  crackedIds: string[];  // ID các khối băng vừa giảm 1 điểm băng
  thawedIds: string[];   // ID các khối băng vừa tan hoàn toàn (ice: 1 -> 0)
}

/**
 * Áp dụng kết quả khi 1 khối thoát qua cổng (hoặc tách vỏ ngoài ở khối 2 lớp) trên bản sao mới:
 *  - Nếu có `innerColor`: chuyển `color = innerColor`, xóa `innerColor`, giữ khối lại trên bảng.
 *  - Nếu không: đánh dấu `removed = true`.
 *  - Giảm 1 điểm băng (`ice -= 1`) trên tất cả các khối băng đang còn hoạt động.
 */
export function applyBlockExit(
  board: BoardState,
  blockId: string,
  atX: number,
  atY: number
): ExitOutcome {
  const next = cloneBoard(board);
  const block = next.blocks.find((b) => b.id === blockId);
  if (!block || block.removed) {
    return { nextBoard: next, peeled: false, crackedIds: [], thawedIds: [] };
  }

  block.x = atX;
  block.y = atY;

  let peeled = false;
  if (block.innerColor !== null) {
    block.color = block.innerColor;
    block.innerColor = null;
    block.peeled = true;
    peeled = true;
  } else {
    block.removed = true;
  }

  next.moves += 1;
  next.exits += 1;

  // Mọi khối đang đóng băng giảm 1 nấc băng sau mỗi lần thoát/tách lớp
  const crackedIds: string[] = [];
  const thawedIds: string[] = [];
  for (const other of next.blocks) {
    if (other.removed || other.ice <= 0) continue;
    other.ice -= 1;
    crackedIds.push(other.id);
    if (other.ice === 0) {
      thawedIds.push(other.id);
    }
  }

  return { nextBoard: next, peeled, crackedIds, thawedIds };
}

export function isBoardWon(board: BoardState): boolean {
  return board.blocks.every((b) => b.removed);
}

export function cloneBoard(board: BoardState): BoardState {
  return {
    levelId: board.levelId,
    levelName: board.levelName,
    lesson: board.lesson,
    cols: board.cols,
    rows: board.rows,
    timeLimit: board.timeLimit,
    walls: board.walls.map(([wx, wy]) => [wx, wy]),
    gates: board.gates.map((g) => ({ ...g })),
    blocks: board.blocks.map((b) => ({
      ...b,
      cells: b.cells.map(([dx, dy]) => [dx, dy]),
    })),
    moves: board.moves,
    exits: board.exits,
  };
}
