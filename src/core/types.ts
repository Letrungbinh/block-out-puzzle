/**
 * Định nghĩa các kiểu dữ liệu cốt lõi cho bàn cờ (Chặng 4).
 * Mở rộng từ Chặng 3: bổ sung 3 cơ chế puzzle nâng cao của Màn 3–5:
 *  - Khóa trục di chuyển (`axis`: 'any' | 'horizontal' | 'vertical') — Màn 3
 *  - Khối đóng băng (`ice`: số lần thoát cần thiết để tan băng) — Màn 4
 *  - Khối 2 lớp màu (`innerColor`: màu lõi lộ ra sau khi thoát vỏ ngoài) — Màn 5
 */

export type BlockColor = 'red' | 'blue' | 'green' | 'yellow' | 'purple' | 'orange' | 'cyan';

export const VALID_COLORS: ReadonlyArray<BlockColor> = [
  'red',
  'blue',
  'green',
  'yellow',
  'purple',
  'orange',
  'cyan',
];

export type GateEdge = 'top' | 'bottom' | 'left' | 'right';

export const VALID_EDGES: ReadonlyArray<GateEdge> = ['top', 'bottom', 'left', 'right'];

export type AxisConstraint = 'any' | 'horizontal' | 'vertical';

export const VALID_AXES: ReadonlyArray<AxisConstraint> = ['any', 'horizontal', 'vertical'];

export type GameStatus = 'ready' | 'playing' | 'won' | 'lost';

/** Tọa độ ô [x, y] (cột, hàng) hoặc độ lệch tương đối [dx, dy] */
export type CellOffset = [number, number];

export interface Gate {
  edge: GateEdge;
  start: number;
  length: number;
  color: BlockColor;
}

/** Dữ liệu thô của 1 khối lưu trong file JSON màn chơi */
export interface BlockData {
  id: string;
  color: BlockColor;
  x: number;
  y: number;
  cells: CellOffset[];
  axis?: AxisConstraint;          // Mặc định 'any' (di chuyển 4 hướng tự do)
  ice?: number;                   // Mặc định 0 (không đóng băng)
  innerColor?: BlockColor | null; // Mặc định null (khối 1 lớp thường)
}

/** Cấu trúc 1 file JSON màn chơi trong `public/levels/*.json` */
export interface LevelData {
  id: string;
  name: string;
  lesson?: string;
  cols: number;
  rows: number;
  timeLimit: number;
  walls: CellOffset[];
  gates: Gate[];
  blocks: BlockData[];
}

/** Trạng thái runtime của 1 khối đang chơi trên bảng */
export interface Block {
  id: string;
  color: BlockColor;
  x: number;
  y: number;
  cells: CellOffset[];
  axis: AxisConstraint;
  ice: number;
  innerColor: BlockColor | null;
  peeled: boolean;  // true nếu lớp vỏ ngoài đã được tách ra
  removed: boolean; // true nếu khối đã thoát hoàn toàn khỏi bảng
}

/** Trạng thái runtime của toàn bộ bàn cờ */
export interface BoardState {
  levelId: string;
  levelName: string;
  lesson: string;
  cols: number;
  rows: number;
  timeLimit: number;
  walls: CellOffset[];
  gates: Gate[];
  blocks: Block[];
  moves: number;
  exits: number; // Tổng số lần thoát cổng / tách lớp đã thực hiện
}

export interface ValidationIssue {
  severity: 'error' | 'warning';
  message: string;
}

export interface ValidationResult {
  valid: boolean;
  issues: ValidationIssue[];
}

/** Một nước đi tối ưu trong chuỗi lời giải của A* Solver */
export interface SolverMove {
  blockId: string;
  fromX: number;
  fromY: number;
  toX: number;
  toY: number;
  path: CellOffset[];   // Đường đi chi tiết từng ô để vẽ mũi tên Gợi ý (Hint)
  exitGate: Gate | null; // Khác null nếu kết thúc nước đi này là thoát/tách lớp qua cổng
  peeledShell: boolean; // true nếu là cú tách lớp vỏ ngoài của khối 2 lớp
}

/** Kết quả trả về của công cụ kiểm màn (A* Solver) */
export interface SolveResult {
  solvable: boolean;
  aborted: boolean;
  optimalMoves: number | null;
  solution: SolverMove[];
  statesExplored: number;
  elapsedMs: number;
}

// Bảng màu cắt vát kim cương 4 cạnh (Jewel-Bevel) cho từng màu khối
export interface BlockColorTheme {
  fill: string;
  faceLight: string;
  bevelTop: string;
  bevelLeft: string;
  bevelRight: string;
  bevelBottom: string;
  light: string;
  label: string;
}

export const COLOR_MAP: Record<BlockColor, BlockColorTheme> = {
  red: {
    fill: '#e62222',
    faceLight: '#ff4747',
    bevelTop: '#ff7a7a',
    bevelLeft: '#f53b3b',
    bevelRight: '#b81414',
    bevelBottom: '#7f0d0d',
    light: '#ff9ca3',
    label: 'Đỏ',
  },
  blue: {
    fill: '#2563eb',
    faceLight: '#4b86ff',
    bevelTop: '#8ab8ff',
    bevelLeft: '#3f7bff',
    bevelRight: '#1a47b8',
    bevelBottom: '#112e7a',
    light: '#93c5fd',
    label: 'Xanh dương',
  },
  green: {
    fill: '#16b82e',
    faceLight: '#33d64b',
    bevelTop: '#7ef28d',
    bevelLeft: '#26cc3e',
    bevelRight: '#0f8a21',
    bevelBottom: '#0a5e16',
    light: '#86efac',
    label: 'Xanh lá',
  },
  yellow: {
    fill: '#f5cb20',
    faceLight: '#ffe14d',
    bevelTop: '#fff394',
    bevelLeft: '#ffd83d',
    bevelRight: '#d49d0d',
    bevelBottom: '#9e6c06',
    light: '#fef08a',
    label: 'Vàng',
  },
  purple: {
    fill: '#9333ea',
    faceLight: '#b15eff',
    bevelTop: '#d8a6ff',
    bevelLeft: '#a64dff',
    bevelRight: '#6d1eb8',
    bevelBottom: '#4a1280',
    light: '#e9d5ff',
    label: 'Tím',
  },
  orange: {
    fill: '#f97316',
    faceLight: '#ff9647',
    bevelTop: '#ffc38c',
    bevelLeft: '#ff852e',
    bevelRight: '#c94f08',
    bevelBottom: '#8f3304',
    light: '#fed7aa',
    label: 'Cam',
  },
  cyan: {
    fill: '#06b6d4',
    faceLight: '#2ad4f0',
    bevelTop: '#87ecfc',
    bevelLeft: '#18c6e3',
    bevelRight: '#08879e',
    bevelBottom: '#065c6e',
    light: '#a5f3fc',
    label: 'Xanh ngọc',
  },
};
