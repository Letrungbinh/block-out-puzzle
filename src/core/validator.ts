import {
  canExitThroughEdge,
  createBoardFromLevel,
  findMatchingExitGate,
  getBlockBounds,
} from './rules.ts';
import {
  BlockColor,
  LevelData,
  VALID_AXES,
  VALID_COLORS,
  VALID_EDGES,
  ValidationIssue,
  ValidationResult,
} from './types.ts';

/**
 * FILE KIỂM TRA HỢP LỆ DỮ LIỆU MÀN CHƠI (Schema Validator - Chặng 4):
 * Cập nhật kiểm tra thêm 3 trường mới của Màn 3–5: `axis`, `ice`, `innerColor`.
 */

function isInt(v: unknown): v is number {
  return typeof v === 'number' && Number.isInteger(v);
}

function isCellsConnected(cells: ReadonlyArray<readonly [number, number]>): boolean {
  if (cells.length <= 1) return true;
  const set = new Set(cells.map(([x, y]) => `${x},${y}`));
  const visited = new Set<string>();
  const queue: Array<readonly [number, number]> = [cells[0]];
  visited.add(`${cells[0][0]},${cells[0][1]}`);

  while (queue.length > 0) {
    const [x, y] = queue.shift()!;
    for (const [dx, dy] of [
      [1, 0],
      [-1, 0],
      [0, 1],
      [0, -1],
    ]) {
      const key = `${x + dx},${y + dy}`;
      if (set.has(key) && !visited.has(key)) {
        visited.add(key);
        queue.push([x + dx, y + dy]);
      }
    }
  }
  return visited.size === cells.length;
}

export function validateLevelData(raw: unknown): ValidationResult {
  const issues: ValidationIssue[] = [];
  const err = (message: string) => issues.push({ severity: 'error', message });
  const warn = (message: string) => issues.push({ severity: 'warning', message });

  if (!raw || typeof raw !== 'object') {
    err('File màn chơi phải là một JSON object.');
    return { valid: false, issues };
  }

  const data = raw as Partial<LevelData>;

  if (typeof data.id !== 'string' || !data.id.trim()) err('Thiếu trường "id".');
  if (typeof data.name !== 'string' || !data.name.trim()) err('Thiếu trường "name".');
  if (!isInt(data.cols) || data.cols < 2 || data.cols > 12) err('"cols" phải là số nguyên 2..12.');
  if (!isInt(data.rows) || data.rows < 2 || data.rows > 12) err('"rows" phải là số nguyên 2..12.');
  if (typeof data.timeLimit !== 'number' || data.timeLimit <= 0) err('"timeLimit" phải > 0 giây.');
  if (!Array.isArray(data.walls)) err('"walls" phải là mảng tọa độ [[x, y], ...].');
  if (!Array.isArray(data.gates) || data.gates.length === 0) err('"gates" không được rỗng.');
  if (!Array.isArray(data.blocks) || data.blocks.length === 0) err('"blocks" không được rỗng.');

  if (issues.some((i) => i.severity === 'error')) {
    return { valid: false, issues };
  }

  const cols = data.cols!;
  const rows = data.rows!;
  const occupied = new Map<string, string>();

  // 1. Tường cố định
  for (let i = 0; i < data.walls!.length; i++) {
    const w = data.walls![i];
    if (!Array.isArray(w) || w.length !== 2 || !isInt(w[0]) || !isInt(w[1])) {
      err(`Tường #${i} không hợp lệ (phải là [x, y] nguyên).`);
      continue;
    }
    const [wx, wy] = w;
    if (wx < 0 || wx >= cols || wy < 0 || wy >= rows) {
      err(`Tường [${wx}, ${wy}] nằm ngoài bảng ${cols}×${rows}.`);
      continue;
    }
    const key = `${wx},${wy}`;
    if (occupied.has(key)) warn(`Tường [${wx}, ${wy}] bị khai báo trùng.`);
    else occupied.set(key, 'tường');
  }

  // 2. Cổng màu
  const gateEdgeUsed = new Map<string, number>();
  for (let i = 0; i < data.gates!.length; i++) {
    const g = data.gates![i];
    if (!VALID_EDGES.includes(g.edge)) {
      err(`Cổng #${i} có cạnh "${String(g.edge)}" không hợp lệ.`);
      continue;
    }
    if (!VALID_COLORS.includes(g.color)) {
      err(`Cổng #${i} có màu "${String(g.color)}" không hợp lệ.`);
    }
    const maxSpan = g.edge === 'top' || g.edge === 'bottom' ? cols : rows;
    if (
      !isInt(g.start) ||
      !isInt(g.length) ||
      g.length < 1 ||
      g.start < 0 ||
      g.start + g.length > maxSpan
    ) {
      err(`Cổng #${i} (${g.edge}) vượt ngoài cạnh dài ${maxSpan}.`);
      continue;
    }
    for (let pos = g.start; pos < g.start + g.length; pos++) {
      const ek = `${g.edge}:${pos}`;
      if (gateEdgeUsed.has(ek)) {
        err(`Cổng #${i} chồng lấn cổng #${gateEdgeUsed.get(ek)} tại cạnh ${g.edge} ô ${pos}.`);
      } else {
        gateEdgeUsed.set(ek, i);
      }
    }
  }

  // 3. Khối màu (gồm cả axis, ice, innerColor)
  const blockIds = new Set<string>();
  let maxIce = 0;
  let totalPotentialExits = 0;

  for (let i = 0; i < data.blocks!.length; i++) {
    const b = data.blocks![i];
    if (!b.id || typeof b.id !== 'string') {
      err(`Khối #${i} thiếu "id".`);
      continue;
    }
    if (blockIds.has(b.id)) err(`Trùng ID khối "${b.id}".`);
    blockIds.add(b.id);

    if (!VALID_COLORS.includes(b.color)) err(`Khối "${b.id}" có màu không hợp lệ.`);

    // Kiểm tra lớp lõi bên trong (nếu là khối 2 lớp)
    if (b.innerColor !== undefined && b.innerColor !== null) {
      if (!VALID_COLORS.includes(b.innerColor)) {
        err(`Khối "${b.id}" có innerColor "${String(b.innerColor)}" không hợp lệ.`);
      } else if (b.innerColor === b.color) {
        err(`Khối "${b.id}" có màu lõi trùng với màu vỏ ngoài "${b.color}".`);
      }
    }

    // Kiểm tra khóa trục
    const axis = b.axis ?? 'any';
    if (!VALID_AXES.includes(axis)) {
      err(`Khối "${b.id}" có axis "${String(b.axis)}" không hợp lệ.`);
    }

    // Kiểm tra chỉ số băng
    const ice = b.ice ?? 0;
    if (!isInt(ice) || ice < 0) {
      err(`Khối "${b.id}" có giá trị ice "${String(b.ice)}" không hợp lệ.`);
    } else if (ice > maxIce) {
      maxIce = ice;
    }

    if (!isInt(b.x) || !isInt(b.y)) {
      err(`Khối "${b.id}" có tọa độ (x, y) không nguyên.`);
      continue;
    }
    if (!Array.isArray(b.cells) || b.cells.length === 0) {
      err(`Khối "${b.id}" phải có ít nhất 1 ô trong "cells".`);
      continue;
    }

    for (const c of b.cells) {
      if (!Array.isArray(c) || c.length !== 2 || !isInt(c[0]) || !isInt(c[1])) {
        err(`Khối "${b.id}" có ô không hợp lệ.`);
        continue;
      }
      const ax = b.x + c[0];
      const ay = b.y + c[1];
      if (ax < 0 || ax >= cols || ay < 0 || ay >= rows) {
        err(`Khối "${b.id}" có ô [${ax}, ${ay}] vượt ngoài bảng ${cols}×${rows}.`);
        continue;
      }
      const ak = `${ax},${ay}`;
      if (occupied.has(ak)) {
        err(`Khối "${b.id}" đè lên ${occupied.get(ak)} tại ô [${ax}, ${ay}].`);
      } else {
        occupied.set(ak, `khối ${b.id}`);
      }
    }

    if (!isCellsConnected(b.cells)) {
      err(`Khối "${b.id}" có các ô bị tách rời, không liền mạch 4 hướng.`);
    }

    totalPotentialExits += b.innerColor ? 2 : 1;

    // Kiểm tra có cổng phù hợp (khớp màu + khớp trục + đủ rộng) cho cả vỏ ngoài và lõi trong
    const bounds = getBlockBounds(b, b.x, b.y);
    const colorsNeeded: BlockColor[] = [b.color];
    if (b.innerColor) colorsNeeded.push(b.innerColor);

    for (const col of colorsNeeded) {
      const hasFitGate = data.gates!.some((g) => {
        if (g.color !== col) return false;
        if (!canExitThroughEdge(axis, g.edge)) return false;
        const neededWidth = g.edge === 'top' || g.edge === 'bottom' ? bounds.width : bounds.height;
        return g.length >= neededWidth;
      });
      if (!hasFitGate) {
        err(
          `Khối "${b.id}" (màu ${col}, trục ${axis}, cỡ ${bounds.width}×${bounds.height}) không có cổng phù hợp nào trên bảng.`
        );
      }
    }
  }

  // Không thể làm tan khối băng nếu số lượt băng >= tổng lượt thoát tối đa trên cả bàn cờ
  if (maxIce > 0 && maxIce >= totalPotentialExits) {
    err(`Khối băng yêu cầu ${maxIce} lần thoát nhưng tổng số lượt thoát tối đa chỉ là ${totalPotentialExits}.`);
  }

  if (!issues.some((i) => i.severity === 'error')) {
    const board = createBoardFromLevel(data as LevelData);
    for (const b of board.blocks) {
      if (b.ice === 0) {
        const startGate = findMatchingExitGate(board, b);
        if (startGate) {
          warn(`Khối "${b.id}" đứng sẵn sát cổng thoát (${startGate.edge}) ngay khi mới vào màn.`);
        }
      }
    }
  }

  return {
    valid: !issues.some((i) => i.severity === 'error'),
    issues,
  };
}
