import { canPlaceBlock } from './collision.ts';
import {
  applyBlockExit,
  canMoveOnAxis,
  cloneBoard,
  findMatchingExitGate,
  getBlockBounds,
  isBoardWon,
} from './rules.ts';
import { Block, BoardState, CellOffset, Gate, SolveResult, SolverMove } from './types.ts';

/**
 * CÔNG CỤ TỰ KIỂM MÀN & TÌM SỐ BƯỚC TỐI THIỂU (Exact A* Solver - Chặng 5):
 * Hoàn toàn tách khỏi DOM/Canvas nên chạy chung được cho cả:
 *  (1) CLI kiểm duyệt toàn bộ file JSON màn chơi (`npm run verify-levels`)
 *  (2) Bảng Kiểm màn, nút Gợi ý (Hint) và Tự động giải (Auto-Solve) ngay trong game.
 *
 * Cách định nghĩa 1 nước đi (1 macro-move):
 *  Nhấc 1 khối không đóng băng lên, kéo nó theo đường trống hợp lệ sang một ô nghỉ mới
 *  HOẶC kéo chạm cổng cùng màu để thoát/tách lớp.
 */

export interface SolverOptions {
  /** Giới hạn tối đa số trạng thái duyệt trước khi dừng (tránh treo máy với màn quá lớn) */
  maxStates?: number;
  /** Bật tỉa nhánh thoát toàn phần (chứng minh bảo toàn số bước tối thiểu 100%) */
  useDominancePruning?: boolean;
}

interface ReachablePositions {
  /** Các vị trí ô nghỉ hợp lệ (không kích hoạt thoát cổng) */
  restPositions: Array<{ x: number; y: number; dist: number }>;
  /** Các vị trí chạm cổng thoát ngay lập tức */
  exitPositions: Array<{ x: number; y: number; dist: number; gate: Gate }>;
  /** Dựng lại đường đi ngắn nhất từng ô từ vị trí ban đầu tới (tx, ty) */
  reconstructPath: (tx: number, ty: number) => CellOffset[];
}

const DIRS_ANY: ReadonlyArray<readonly [number, number]> = [
  [1, 0],
  [-1, 0],
  [0, 1],
  [0, -1],
];
const DIRS_H: ReadonlyArray<readonly [number, number]> = [
  [1, 0],
  [-1, 0],
];
const DIRS_V: ReadonlyArray<readonly [number, number]> = [
  [0, 1],
  [0, -1],
];

/**
 * Dùng BFS (tìm kiếm theo chiều rộng) trên mặt lưới để tìm TẤT CẢ các ô (x, y)
 * mà một khối `block` có thể kéo tới trong 1 nước đi mà không bị chặn.
 * Lưu ý: Khi khối chạm vào 1 ô đủ điều kiện thoát cổng, ta dừng mở rộng qua ô đó
 * (vì trong gameplay thật, vừa chạm cổng cùng màu là khối thoát ngay!).
 */
export function computeReachableForBlock(board: BoardState, block: Block): ReachablePositions {
  const empty: ReachablePositions = {
    restPositions: [],
    exitPositions: [],
    reconstructPath: () => [[block.x, block.y]],
  };
  if (block.removed || block.ice > 0) return empty;

  const dirs =
    block.axis === 'horizontal' ? DIRS_H : block.axis === 'vertical' ? DIRS_V : DIRS_ANY;

  const bounds0 = getBlockBounds(block, 0, 0);
  const minAX = -bounds0.minX;
  const maxAX = board.cols - 1 - bounds0.maxX;
  const minAY = -bounds0.minY;
  const maxAY = board.rows - 1 - bounds0.maxY;
  const spanX = maxAX - minAX + 1;
  const spanY = maxAY - minAY + 1;
  if (spanX <= 0 || spanY <= 0) return empty;

  const total = spanX * spanY;
  const visited = new Uint8Array(total);
  const parent = new Int32Array(total).fill(-1);
  const distArr = new Int32Array(total).fill(0);

  const encode = (ax: number, ay: number) => (ay - minAY) * spanX + (ax - minAX);
  const decodeX = (idx: number) => (idx % spanX) + minAX;
  const decodeY = (idx: number) => Math.floor(idx / spanX) + minAY;

  const startIdx = encode(block.x, block.y);
  visited[startIdx] = 1;

  const restPositions: Array<{ x: number; y: number; dist: number }> = [];
  const exitPositions: Array<{ x: number; y: number; dist: number; gate: Gate }> = [];

  // Kiểm tra trường hợp khối đã đứng sẵn ngay miệng cổng (vd: vừa tan băng hoặc vừa tách lớp)
  const startGate = findMatchingExitGate(board, block, block.x, block.y);
  if (startGate) {
    exitPositions.push({ x: block.x, y: block.y, dist: 0, gate: startGate });
  }

  const queue: number[] = [startIdx];
  let head = 0;

  while (head < queue.length) {
    const curIdx = queue[head++];
    const cx = decodeX(curIdx);
    const cy = decodeY(curIdx);
    const cd = distArr[curIdx];

    for (const [dx, dy] of dirs) {
      if (!canMoveOnAxis(block.axis, dx, dy)) continue;
      const nx = cx + dx;
      const ny = cy + dy;
      if (nx < minAX || nx > maxAX || ny < minAY || ny > maxAY) continue;

      const nIdx = encode(nx, ny);
      if (visited[nIdx]) continue;
      if (!canPlaceBlock(board, block, nx, ny)) continue;

      visited[nIdx] = 1;
      parent[nIdx] = curIdx;
      distArr[nIdx] = cd + 1;

      const gate = findMatchingExitGate(board, block, nx, ny);
      if (gate) {
        exitPositions.push({ x: nx, y: ny, dist: cd + 1, gate });
      } else {
        restPositions.push({ x: nx, y: ny, dist: cd + 1 });
        queue.push(nIdx);
      }
    }
  }

  const reconstructPath = (tx: number, ty: number): CellOffset[] => {
    const path: CellOffset[] = [];
    let cur = encode(tx, ty);
    while (cur !== -1) {
      path.push([decodeX(cur), decodeY(cur)]);
      cur = parent[cur];
    }
    path.reverse();
    return path;
  };

  return { restPositions, exitPositions, reconstructPath };
}

/** Mã hóa toàn bộ trạng thái bàn cờ thành chuỗi gọn để tránh duyệt lặp trạng thái cũ */
function encodeStateKey(board: BoardState): string {
  const parts: string[] = new Array(board.blocks.length);
  for (let i = 0; i < board.blocks.length; i++) {
    const b = board.blocks[i];
    parts[i] = b.removed ? '_' : `${b.x},${b.y},${b.ice},${b.peeled ? 1 : 0}`;
  }
  return parts.join('|');
}

/**
 * Hàm ước lượng (Heuristic) h(S) cho thuật toán A*:
 * - Mỗi khối 1 lớp còn trên bảng cần ÍT NHẤT 1 nước để thoát.
 * - Mỗi khối 2 lớp chưa tách vỏ cần ÍT NHẤT 2 nước (1 nước tách vỏ + 1 nước thoát lõi).
 * Vì h(S) không bao giờ ước lượng quá sự thật (admissible) và luôn nhất quán (consistent: Δf >= 0),
 * nên A* ĐẢM BẢO 100% tìm ra SỐ BƯỚC TỐI THIỂU CHÍNH XÁC!
 */
function remainingExitsHeuristic(board: BoardState): number {
  let h = 0;
  for (const b of board.blocks) {
    if (b.removed) continue;
    h += b.innerColor !== null ? 2 : 1;
  }
  return h;
}

interface SearchNode {
  board: BoardState;
  parentIndex: number;
  move: SolverMove | null;
  g: number; // Số bước thực tế đã đi từ trạng thái gốc
}

function reconstructSolution(nodes: SearchNode[], goalIndex: number): SolverMove[] {
  const moves: SolverMove[] = [];
  let idx = goalIndex;
  while (idx > 0) {
    const node = nodes[idx];
    if (node.move) moves.push(node.move);
    idx = node.parentIndex;
  }
  moves.reverse();
  return moves;
}

/**
 * Chạy thuật toán A* dùng hàng đợi thùng (Bucket Queue theo f = g + h) để:
 *  - Kiểm tra màn có giải được không (`solvable`)
 *  - Trả về số bước tối thiểu (`optimalMoves`) và danh sách từng nước đi (`solution`)
 *
 * Mẹo tối ưu (Full-Removal Dominance Pruning):
 * Vì trong Block Out kéo tự do, khối không bao giờ làm "vật chặn phanh" cho khối khác;
 * việc thoát ngay 1 khối 1 lớp khi có thể LUÔN giải phóng thêm ô trống, giảm băng sớm hơn
 * và thực hiện một nước thoát bắt buộc -> bảo toàn số bước tối thiểu mà giảm bùng nổ nhánh cực mạnh!
 */
export function solveBoard(
  initialBoard: BoardState,
  options: SolverOptions = {}
): SolveResult {
  const maxStates = options.maxStates ?? 150_000;
  const useDominancePruning = options.useDominancePruning ?? true;
  const startMs = typeof performance !== 'undefined' ? performance.now() : Date.now();
  const elapsed = () =>
    Math.round(
      ((typeof performance !== 'undefined' ? performance.now() : Date.now()) - startMs) * 100
    ) / 100;

  if (isBoardWon(initialBoard)) {
    return {
      solvable: true,
      aborted: false,
      optimalMoves: 0,
      solution: [],
      statesExplored: 1,
      elapsedMs: elapsed(),
    };
  }

  const bestG = new Map<string, number>();
  const nodes: SearchNode[] = [
    {
      board: cloneBoard(initialBoard),
      parentIndex: -1,
      move: null,
      g: 0,
    },
  ];
  bestG.set(encodeStateKey(initialBoard), 0);

  // Hàng đợi thùng theo giá trị nguyên f = g + h: thêm/lấy phần tử trong O(1)
  const buckets: number[][] = [];
  const pushBucket = (f: number, nodeIdx: number) => {
    while (buckets.length <= f) buckets.push([]);
    buckets[f].push(nodeIdx);
  };

  let minF = remainingExitsHeuristic(initialBoard);
  pushBucket(minF, 0);
  let openCount = 1;
  let expandedCount = 0;

  while (openCount > 0) {
    while (minF < buckets.length && buckets[minF].length === 0) minF++;
    if (minF >= buckets.length) break;

    const curIndex = buckets[minF].pop()!;
    openCount--;
    const curNode = nodes[curIndex];
    const curBoard = curNode.board;

    const curKey = encodeStateKey(curBoard);
    if ((bestG.get(curKey) ?? Infinity) < curNode.g) continue;

    expandedCount++;
    if (expandedCount > maxStates) {
      return {
        solvable: false,
        aborted: true,
        optimalMoves: null,
        solution: [],
        statesExplored: expandedCount,
        elapsedMs: elapsed(),
      };
    }

    if (isBoardWon(curBoard)) {
      return {
        solvable: true,
        aborted: false,
        optimalMoves: curNode.g,
        solution: reconstructSolution(nodes, curIndex),
        statesExplored: expandedCount,
        elapsedMs: elapsed(),
      };
    }

    let forcedFullExit: { nextBoard: BoardState; move: SolverMove } | null = null;
    const candidates: Array<{ nextBoard: BoardState; move: SolverMove }> = [];

    for (const block of curBoard.blocks) {
      if (block.removed || block.ice > 0) continue;

      const reach = computeReachableForBlock(curBoard, block);

      // 1. Xét các nước THOÁT CỔNG trước
      if (reach.exitPositions.length > 0) {
        if (block.innerColor === null) {
          // Thoát hoàn toàn khối 1 lớp -> chọn đường kéo ngắn nhất ra cổng
          let best = reach.exitPositions[0];
          for (let i = 1; i < reach.exitPositions.length; i++) {
            if (reach.exitPositions[i].dist < best.dist) best = reach.exitPositions[i];
          }
          const { nextBoard } = applyBlockExit(curBoard, block.id, best.x, best.y);
          const move: SolverMove = {
            blockId: block.id,
            fromX: block.x,
            fromY: block.y,
            toX: best.x,
            toY: best.y,
            path: reach.reconstructPath(best.x, best.y),
            exitGate: best.gate,
            peeledShell: false,
          };

          if (useDominancePruning) {
            forcedFullExit = { nextBoard, move };
            break;
          } else {
            candidates.push({ nextBoard, move });
          }
        } else {
          // Tách lớp vỏ ngoài khối 2 lớp -> lõi vẫn ở lại vị trí (ex.x, ex.y) nên xét đủ các vị trí tách khác nhau
          const seenPeel = new Set<string>();
          for (const ex of reach.exitPositions) {
            const pk = `${ex.x},${ex.y}`;
            if (seenPeel.has(pk)) continue;
            seenPeel.add(pk);
            const { nextBoard } = applyBlockExit(curBoard, block.id, ex.x, ex.y);
            const move: SolverMove = {
              blockId: block.id,
              fromX: block.x,
              fromY: block.y,
              toX: ex.x,
              toY: ex.y,
              path: reach.reconstructPath(ex.x, ex.y),
              exitGate: ex.gate,
              peeledShell: true,
            };
            candidates.push({ nextBoard, move });
          }
        }
      }

      // 2. Xét các nước DI CHUYỂN sang ô nghỉ khác (đỗ tạm / nhường đường)
      for (const pos of reach.restPositions) {
        const nextBoard = cloneBoard(curBoard);
        const nb = nextBoard.blocks.find((b) => b.id === block.id)!;
        nb.x = pos.x;
        nb.y = pos.y;
        nextBoard.moves += 1;

        candidates.push({
          nextBoard,
          move: {
            blockId: block.id,
            fromX: block.x,
            fromY: block.y,
            toX: pos.x,
            toY: pos.y,
            path: reach.reconstructPath(pos.x, pos.y),
            exitGate: null,
            peeledShell: false,
          },
        });
      }
    }

    const toExpand = forcedFullExit ? [forcedFullExit] : candidates;
    const nextG = curNode.g + 1;

    for (const item of toExpand) {
      const key = encodeStateKey(item.nextBoard);
      const prevG = bestG.get(key);
      if (prevG !== undefined && prevG <= nextG) continue;

      bestG.set(key, nextG);
      const nextIdx = nodes.length;
      nodes.push({
        board: item.nextBoard,
        parentIndex: curIndex,
        move: item.move,
        g: nextG,
      });

      const f = nextG + remainingExitsHeuristic(item.nextBoard);
      if (f < minF) minF = f;
      pushBucket(f, nextIdx);
      openCount++;
    }
  }

  return {
    solvable: false,
    aborted: false,
    optimalMoves: null,
    solution: [],
    statesExplored: expandedCount,
    elapsedMs: elapsed(),
  };
}

/** Định dạng 1 nước đi của Solver sang tiếng Việt dễ đọc cho CLI và giao diện game */
export function formatSolverMove(move: SolverMove, stepNumber: number): string {
  const edgeLabel: Record<Gate['edge'], string> = {
    top: 'trên',
    bottom: 'dưới',
    left: 'trái',
    right: 'phải',
  };
  if (move.exitGate) {
    const verb = move.peeledShell ? 'tách vỏ ngoài qua' : 'thoát qua';
    return `${stepNumber}. Khối [${move.blockId}] (${move.fromX},${move.fromY}) → (${move.toX},${move.toY}) rồi ${verb} cổng ${edgeLabel[move.exitGate.edge]} (${move.exitGate.color})`;
  }
  return `${stepNumber}. Dời khối [${move.blockId}] (${move.fromX},${move.fromY}) → (${move.toX},${move.toY})`;
}
