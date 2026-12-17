import { Block, BoardState } from './types.ts';

/**
 * FILE LOGIC VA CHẠM (Pure Logic - Chặng 3):
 * Cập nhật từ Chặng 2: bổ sung kiểm tra va chạm với các ô tường cố định (`board.walls`).
 */

/** Kiểm tra ô (x, y) có phải là tường cố định hay không */
export function isWallCell(board: BoardState, x: number, y: number): boolean {
  for (const [wx, wy] of board.walls) {
    if (wx === x && wy === y) return true;
  }
  return false;
}

/**
 * Kiểm tra xem khối `block` có thể đặt tại (targetX, targetY) mà không:
 *  1. Vượt ra ngoài 4 cạnh biên của bảng
 *  2. Đè lên ô tường cố định (`board.walls`)
 *  3. Đè lên bất kỳ khối nào khác đang còn trên bảng
 */
export function canPlaceBlock(
  board: BoardState,
  block: Block,
  targetX: number,
  targetY: number
): boolean {
  for (const [dx, dy] of block.cells) {
    const nx = targetX + dx;
    const ny = targetY + dy;

    // 1. Biên bảng
    if (nx < 0 || nx >= board.cols || ny < 0 || ny >= board.rows) {
      return false;
    }

    // 2. Ô tường cố định
    if (isWallCell(board, nx, ny)) {
      return false;
    }

    // 3. Khối khác còn trên bảng
    for (const other of board.blocks) {
      if (other.removed || other.id === block.id) continue;
      for (const [odx, ody] of other.cells) {
        if (other.x + odx === nx && other.y + ody === ny) {
          return false;
        }
      }
    }
  }
  return true;
}

/**
 * Tìm khối đang còn trên bảng nằm tại ô lưới (cellX, cellY).
 */
export function hitTestBlock(board: BoardState, cellX: number, cellY: number): Block | null {
  for (const block of board.blocks) {
    if (block.removed) continue;
    for (const [dx, dy] of block.cells) {
      if (block.x + dx === cellX && block.y + dy === cellY) {
        return block;
      }
    }
  }
  return null;
}
