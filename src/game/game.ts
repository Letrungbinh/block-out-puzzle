import { canPlaceBlock, hitTestBlock, isWallCell } from '../core/collision.ts';
import {
  applyBlockExit,
  canExitThroughEdge,
  canMoveOnAxis,
  cloneBoard,
  createBoardFromLevel,
  edgeOutwardVector,
  findMatchingExitGate,
  getBlockBounds,
  isBoardWon,
} from '../core/rules.ts';
import { solveBoard } from '../core/solver.ts';
import {
  Block,
  BlockColor,
  BoardState,
  COLOR_MAP,
  GameStatus,
  Gate,
  LevelData,
  SolveResult,
  SolverMove,
} from '../core/types.ts';
import { SoundEngine } from './audio.ts';

const FRAME_SIZE = 30;   // Độ dày khung viền gỗ chứa các cổng màu xung quanh bảng
const OUTER_MARGIN = 12; // Khoảng đệm ngoài khung để đổ bóng & quầng sáng không bị cắt

/**
 * Thông tin gửi ra giao diện HTML (HUD) mỗi khi màn chơi, đồng hồ, số bước hoặc thắng/thua thay đổi.
 */
export interface HudState {
  levelId: string;
  levelName: string;
  lesson: string;
  status: GameStatus;
  timeLeft: number;
  timeLimit: number;
  moves: number;
  remainingBlocks: number;
  totalBlocks: number;
  canUndo: boolean;
  autoSolving: boolean;
  muted: boolean;
  bgmMuted: boolean;
  initialOptimalMoves: number | null;
  message: string;
}

/**
 * Dữ liệu hoạt ảnh cho một khối vừa thoát qua cổng (trượt dần ra ngoài trong 0.24 giây).
 */
interface ExitingAnim {
  block: Block;
  gate: Gate;
  progress: number; // chạy từ 0 -> 1
  duration: number;
}

/**
 * Hiệu ứng lóe sáng (flash) tại cổng ngay khoảnh khắc khối trượt vào cổng.
 */
interface GateFlashAnim {
  gate: Gate;
  progress: number; // chạy từ 0 -> 1
  duration: number;
}

/**
 * Hạt tia sáng bắn ra từ miệng cổng hoặc mảnh băng vỡ khi tan băng.
 */
interface GateParticle {
  x: number;
  y: number;
  vx: number;
  vy: number;
  size: number;
  color: string;
  life: number;
  maxLife: number;
  shape: 'circle' | 'shard';
}

/** Hoạt ảnh phản hồi tức thì trên từng khối (rung khi chạm khối băng, bật nảy khi tan băng/tách lớp) */
interface BlockMicroAnim {
  shakeTimer: number;
  popTimer: number;
}

/**
 * Bộ điều khiển Chặng 2:
 * Mở rộng từ Chặng 1 bằng việc bổ sung:
 *  - Khung viền & cổng màu ở 4 cạnh bảng
 *  - Phát hiện thoát cổng ngay khi kéo khối chạm đúng cổng cùng màu
 *  - Vòng lặp requestAnimationFrame cho đồng hồ đếm ngược + hoạt ảnh thoát khối
 *  - Thắng (dọn hết khối) / Thua (hết giờ) / Hoàn tác (Undo) / Chơi lại (Restart)
 */
export class BlockOutGame {
  private canvas: HTMLCanvasElement;
  private ctx: CanvasRenderingContext2D;
  private sound = new SoundEngine();
  private onHudChange: (hud: HudState) => void;
  private onLevelWon?: (levelId: string) => void;

  private cellSize = 80; // Kích thước 1 ô tự động co giãn theo số hàng/cột (4×4, 5×5, 6×6...)
  private initialBoard: BoardState; // Bản gốc để nút "Chơi lại" khôi phục nguyên trạng
  private board: BoardState;        // Trạng thái bàn cờ hiện tại
  private undoStack: BoardState[] = []; // Ngăn xếp lưu lịch sử các bước đi cho nút "Hoàn tác"

  private status: GameStatus = 'ready';
  private paused = false; // Tạm dừng đồng hồ & thao tác khi người chơi bấm Thoát về màn hình chờ
  private timeLeft = 0;
  private message = 'Kéo khối màu ra đúng cổng cùng màu để bắt đầu!';

  // Trạng thái kéo khối hiện tại
  private draggingBlock: Block | null = null;
  private preDragSnapshot: BoardState | null = null; // Lưu bàn cờ TRƯỚC khi kéo để đẩy vào undoStack
  private dragStartX = 0;
  private dragStartY = 0;
  private pointerId: number | null = null;
  private grabOffsetX = 0;
  private grabOffsetY = 0;
  private visualOffsetX = 0;
  private visualOffsetY = 0;
  // Ghi nhận mức độ người chơi đang cố kéo lệch khỏi trục cấm (0..1) để làm sáng nhắc mũi tên khóa trục
  private axisBlockedStrength = 0;

  // Danh sách hoạt ảnh: khối đang trượt thoát, lóe cổng, hạt tia sáng/mảnh băng và rung/nảy từng khối
  private exitingAnims: ExitingAnim[] = [];
  private gateFlashes: GateFlashAnim[] = [];
  private particles: GateParticle[] = [];
  private blockAnims = new Map<string, BlockMicroAnim>();

  // MỚI Ở CHẶNG 5: Gợi ý 1 nước (Hint), Tự động giải (Auto-Solve) & số bước tối ưu từ Solver
  private hintMove: SolverMove | null = null;
  private autoSolving = false;
  private autoQueue: SolverMove[] = [];
  private autoStepTimer = 0;
  private initialOptimalMoves: number | null = null;

  // Quản lý vòng lặp 60fps
  private rafId = 0;
  private lastFrameMs = 0;

  constructor(
    canvas: HTMLCanvasElement,
    initialLevel: LevelData,
    onHudChange: (hud: HudState) => void,
    onLevelWon?: (levelId: string) => void
  ) {
    this.canvas = canvas;
    const ctx = canvas.getContext('2d');
    if (!ctx) throw new Error('Không khởi tạo được Canvas 2D');
    this.ctx = ctx;
    this.onHudChange = onHudChange;
    this.onLevelWon = onLevelWon;

    const initialBoard = createBoardFromLevel(initialLevel);
    this.initialBoard = cloneBoard(initialBoard);
    this.board = cloneBoard(initialBoard);
    this.timeLeft = initialBoard.timeLimit;
    const initSolve = solveBoard(cloneBoard(initialBoard), { maxStates: 60_000 });
    this.initialOptimalMoves = initSolve.solvable ? initSolve.optimalMoves : null;

    this.setupCanvasSize();
    this.bindEvents();
    this.emitHud();

    // Khởi chạy vòng lặp animation (60fps)
    this.lastFrameMs = performance.now();
    this.rafId = requestAnimationFrame(this.loop);
  }

  /**
   * Nạp một màn chơi mới từ dữ liệu JSON (`LevelData`) mà không cần tạo lại Canvas hay listener.
   */
  public loadLevel(level: LevelData): void {
    this.stopAutoSolve();
    this.releaseDrag();
    const freshBoard = createBoardFromLevel(level);
    this.initialBoard = cloneBoard(freshBoard);
    this.board = cloneBoard(freshBoard);
    this.undoStack = [];
    this.exitingAnims = [];
    this.gateFlashes = [];
    this.particles = [];
    this.blockAnims.clear();
    this.hintMove = null;
    this.status = 'ready';
    this.timeLeft = freshBoard.timeLimit;
    const initSolve = solveBoard(cloneBoard(freshBoard), { maxStates: 60_000 });
    this.initialOptimalMoves = initSolve.solvable ? initSolve.optimalMoves : null;
    this.message = 'Chạm và kéo một khối bất kỳ để bắt đầu tính giờ!';
    this.setupCanvasSize();
    this.emitHud();
  }

  public destroy(): void {
    cancelAnimationFrame(this.rafId);
    this.sound.destroy();
    this.canvas.removeEventListener('pointerdown', this.handlePointerDown);
    this.canvas.removeEventListener('pointermove', this.handlePointerMove);
    this.canvas.removeEventListener('pointerup', this.handlePointerUp);
    this.canvas.removeEventListener('pointercancel', this.handlePointerUp);
  }

  /**
   * Chơi lại từ đầu: khôi phục bản sao initialBoard, đặt lại đồng hồ và trạng thái về 'ready'.
   */
  public restart(): void {
    this.stopAutoSolve();
    this.releaseDrag();
    this.board = cloneBoard(this.initialBoard);
    this.undoStack = [];
    this.exitingAnims = [];
    this.gateFlashes = [];
    this.particles = [];
    this.blockAnims.clear();
    this.hintMove = null;
    this.status = 'ready';
    this.timeLeft = this.initialBoard.timeLimit;
    this.message = 'Đã đặt lại màn chơi — chạm khối để bắt đầu!';
    this.emitHud();
  }

  /**
   * Hoàn tác 1 nước đi gần nhất (lấy lại trạng thái bàn cờ ở đỉnh undoStack).
   */
  public undo(): void {
    if (this.undoStack.length === 0) return;
    if (this.status === 'won' || this.status === 'lost') return;

    this.stopAutoSolve();
    this.releaseDrag();
    this.board = this.undoStack.pop()!;
    this.hintMove = null;
    this.sound.playStep();
    this.message = `Đã hoàn tác về bước ${this.board.moves}.`;
    this.emitHud();
  }

  /** Bật / tắt hiệu ứng âm thanh (SFX) */
  public toggleMute(): void {
    this.sound.toggleMute();
    this.emitHud();
  }

  /** Bật / tắt nhạc nền (BGM) độc lập với hiệu ứng */
  public toggleBgm(): void {
    this.sound.toggleBgm();
    this.emitHud();
  }

  /** Tạm dừng hoặc tiếp tục ván chơi (dùng khi bấm Thoát ra màn hình chờ) */
  public setPaused(paused: boolean): void {
    this.paused = paused;
    if (paused) {
      this.stopAutoSolve();
      this.releaseDrag();
    }
  }

  /** Đánh thức nhạc nền khi người chơi bấm bất kỳ nút/khối nào lần đầu */
  public unlockAudio(): void {
    this.sound.unlockAndStartBgm();
  }

  /** Thử phát nhạc nền ngay lúc mới mở trang (trả về true nếu trình duyệt cho phát luôn) */
  public tryAutoStartMusic(): boolean {
    return this.sound.tryStartBgmNow();
  }

  public isAudioUnlocked(): boolean {
    return this.sound.isAudioRunning() || this.sound.isBgmMuted();
  }

  /** Phát hiệu ứng âm thanh mở đầu lúc hiện Logo Splash (chỉ phát nếu trình duyệt cho phép autoplay) */
  public playSplashIntro(): void {
    this.sound.tryPlaySplashIntro();
  }

  /** Phát âm thanh chuyển cảnh mượt từ Splash vào Menu chính */
  public playSplashExit(onlyIfRunning = false): void {
    this.sound.playSplashExit(onlyIfRunning);
  }

  /** Phát âm thanh bấm nút giao diện (SFX) */
  public playButtonClick(kind: 'click' | 'start' = 'click'): void {
    if (kind === 'start') this.sound.playStart();
    else this.sound.playClick();
  }

  // ======================== CÔNG CỤ SOLVER (CHẶNG 5) ========================

  /** Chạy A* Solver phân tích trạng thái bàn cờ HIỆN TẠI */
  public solveCurrentBoard(): SolveResult {
    return solveBoard(cloneBoard(this.board), { maxStates: 100_000 });
  }

  /** Xin gợi ý 1 bước tối ưu tiếp theo -> vẽ mũi tên vàng nét đứt dẫn đường trên bàn cờ */
  public requestHint(): SolveResult {
    this.stopAutoSolve();
    const res = this.solveCurrentBoard();
    if (res.solvable && res.solution.length > 0) {
      this.hintMove = res.solution[0];
      this.triggerBlockAnim(this.hintMove.blockId, 'pop');
      this.message = `Gợi ý: Di chuyển khối [${this.hintMove.blockId}] (còn ${res.optimalMoves} bước tối ưu).`;
    } else {
      this.hintMove = null;
      this.message = 'Không tìm thấy lời giải từ trạng thái hiện tại!';
    }
    this.emitHud();
    return res;
  }

  /** Chạy tự động từng bước theo lời giải tối ưu của A* Solver để kiểm chứng trực quan */
  public startAutoSolve(): SolveResult {
    if (this.status === 'won' || this.status === 'lost') {
      this.restart();
    }
    const res = this.solveCurrentBoard();
    if (!res.solvable || res.solution.length === 0) {
      this.message = 'Màn hiện tại không giải được!';
      this.emitHud();
      return res;
    }
    this.releaseDrag();
    this.hintMove = null;
    this.autoQueue = [...res.solution];
    this.autoSolving = true;
    this.autoStepTimer = 0.25;
    if (this.status === 'ready') this.status = 'playing';
    this.message = `Đang tự động chạy lời giải tối ưu (${res.optimalMoves} bước)...`;
    this.emitHud();
    return res;
  }

  public stopAutoSolve(): void {
    if (!this.autoSolving) return;
    this.autoSolving = false;
    this.autoQueue = [];
    this.emitHud();
  }

  // Vị trí gốc (góc trên-trái) của phần lưới ô vuông bên trong Canvas
  private get boardOriginX(): number {
    return OUTER_MARGIN + FRAME_SIZE;
  }

  private get boardOriginY(): number {
    return OUTER_MARGIN + FRAME_SIZE;
  }

  private setupCanvasSize(): void {
    // Tự tính kích thước ô sao cho bảng 4×4, 5×5 hay 6×6 đều nằm gọn đẹp trên màn hình
    const maxDim = Math.max(this.board.cols, this.board.rows);
    this.cellSize = Math.max(54, Math.min(82, Math.floor(370 / maxDim)));

    const cssW = this.board.cols * this.cellSize + (FRAME_SIZE + OUTER_MARGIN) * 2;
    const cssH = this.board.rows * this.cellSize + (FRAME_SIZE + OUTER_MARGIN) * 2;
    const dpr = Math.min(window.devicePixelRatio || 1, 2);

    this.canvas.width = cssW * dpr;
    this.canvas.height = cssH * dpr;
    this.canvas.style.width = `${cssW}px`;
    this.canvas.style.height = `${cssH}px`;
    this.ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  }

  private bindEvents(): void {
    this.canvas.addEventListener('pointerdown', this.handlePointerDown);
    this.canvas.addEventListener('pointermove', this.handlePointerMove);
    this.canvas.addEventListener('pointerup', this.handlePointerUp);
    this.canvas.addEventListener('pointercancel', this.handlePointerUp);
  }

  private clientToGrid(clientX: number, clientY: number): { gx: number; gy: number } {
    const rect = this.canvas.getBoundingClientRect();
    return {
      gx: (clientX - rect.left - this.boardOriginX) / this.cellSize,
      gy: (clientY - rect.top - this.boardOriginY) / this.cellSize,
    };
  }

  private releaseDrag(): void {
    if (this.pointerId !== null) {
      try {
        this.canvas.releasePointerCapture(this.pointerId);
      } catch {
        // bỏ qua nếu pointer đã tự nhả
      }
    }
    this.draggingBlock = null;
    this.preDragSnapshot = null;
    this.pointerId = null;
    this.visualOffsetX = 0;
    this.visualOffsetY = 0;
    this.axisBlockedStrength = 0;
  }

  // ======================== XỬ LÝ KÉO THẢ (INPUT) ========================

  private handlePointerDown = (e: PointerEvent): void => {
    // Khóa thao tác nếu ván đã thắng, thua, đang tạm dừng hoặc đang chạy Auto-Solve
    if (this.paused || this.status === 'won' || this.status === 'lost' || this.autoSolving) return;
    if (this.draggingBlock) return;

    const { gx, gy } = this.clientToGrid(e.clientX, e.clientY);
    const hit = hitTestBlock(this.board, Math.floor(gx), Math.floor(gy));
    if (!hit) return;

    e.preventDefault();
    this.sound.unlockAndStartBgm();

    // Chỉ bắt đầu đếm ngược đồng hồ khi người chơi chạm nước đầu tiên!
    if (this.status === 'ready') {
      this.status = 'playing';
    }

    // MỚI Ở CHẶNG 4 (Màn 4): Nếu khối đang đóng băng (ice > 0) -> rung nhẹ & báo rõ cần thoát thêm mấy khối
    if (hit.ice > 0) {
      this.triggerBlockAnim(hit.id, 'shake');
      this.sound.playBlocked();
      this.message = `Khối băng! Cần thoát thêm ${hit.ice} khối khác để tan băng.`;
      this.emitHud();
      return;
    }

    // Chụp lại trạng thái bàn cờ TRƯỚC khi kéo (để phục vụ Hoàn tác)
    this.preDragSnapshot = cloneBoard(this.board);
    this.draggingBlock = hit;
    this.dragStartX = hit.x;
    this.dragStartY = hit.y;
    this.pointerId = e.pointerId;
    this.grabOffsetX = gx - hit.x;
    this.grabOffsetY = gy - hit.y;
    this.visualOffsetX = 0;
    this.visualOffsetY = 0;

    this.canvas.setPointerCapture(e.pointerId);
    this.sound.playPickup();
    const axisNote =
      hit.axis === 'horizontal'
        ? ' (chỉ trượt ngang ↔)'
        : hit.axis === 'vertical'
          ? ' (chỉ trượt dọc ↕)'
          : '';
    this.message = `Đang kéo khối [${hit.id}]${axisNote}...`;
    this.emitHud();
  };

  private handlePointerMove = (e: PointerEvent): void => {
    if (!this.draggingBlock || e.pointerId !== this.pointerId) return;
    if (this.status !== 'playing') {
      this.releaseDrag();
      return;
    }

    e.preventDefault();
    const block = this.draggingBlock;
    const { gx, gy } = this.clientToGrid(e.clientX, e.clientY);
    let desiredX = gx - this.grabOffsetX;
    let desiredY = gy - this.grabOffsetY;

    // MỚI Ở CHẶNG 4 (Màn 3): Khóa cứng trục cấm đối với khối khóa trục (↔ chỉ ngang, ↕ chỉ dọc)
    this.axisBlockedStrength = 0;
    if (block.axis === 'horizontal') {
      const wrongPull = Math.abs(desiredY - block.y);
      if (wrongPull > 0.25) this.axisBlockedStrength = clamp((wrongPull - 0.25) / 0.6, 0, 1);
      desiredY = block.y;
    }
    if (block.axis === 'vertical') {
      const wrongPull = Math.abs(desiredX - block.x);
      if (wrongPull > 0.25) this.axisBlockedStrength = clamp((wrongPull - 0.25) / 0.6, 0, 1);
      desiredX = block.x;
    }

    // Tình huống đặc biệt: khối đã đứng sẵn ngay miệng cổng khớp màu (vd: vừa tan băng hoặc vừa tách lớp)
    // -> chỉ cần kéo nhẹ ra phía ngoài cổng (> 0.16 ô) là cho thoát ngay!
    const standingGate = findMatchingExitGate(this.board, block);
    if (standingGate) {
      const [oxDir, oyDir] = edgeOutwardVector(standingGate.edge);
      const pullOut = (desiredX - block.x) * oxDir + (desiredY - block.y) * oyDir;
      if (pullOut > 0.16) {
        this.triggerBlockExit(block, standingGate);
        return;
      }
    }

    // Sub-stepping: dịch từng ô 1 để chống xuyên tường và kiểm tra thoát cổng ở mỗi ô
    for (let step = 0; step < 8; step++) {
      const dx = desiredX - block.x;
      const dy = desiredY - block.y;
      if (Math.abs(dx) < 0.5 && Math.abs(dy) < 0.5) break;

      let moved = false;
      const tryAxes: Array<[number, number]> =
        Math.abs(dx) >= Math.abs(dy)
          ? [
              [Math.sign(dx), 0],
              [0, Math.sign(dy)],
            ]
          : [
              [0, Math.sign(dy)],
              [Math.sign(dx), 0],
            ];

      for (const [sx, sy] of tryAxes) {
        if (sx === 0 && sy === 0) continue;
        if (!canMoveOnAxis(block.axis, sx, sy)) continue; // Tôn trọng khóa trục
        if (sx !== 0 && Math.abs(dx) < 0.35) continue;
        if (sy !== 0 && Math.abs(dy) < 0.35) continue;

        if (canPlaceBlock(this.board, block, block.x + sx, block.y + sy)) {
          block.x += sx;
          block.y += sy;
          moved = true;
          this.sound.playStep();

          const exitGate = findMatchingExitGate(this.board, block);
          if (exitGate) {
            this.triggerBlockExit(block, exitGate);
            return;
          }
          break;
        }
      }
      if (!moved) break;
    }

    // Tính trượt mềm hiển thị trong ô (chỉ trượt trên trục được phép)
    const remX = desiredX - block.x;
    const remY = desiredY - block.y;
    const allowX = canMoveOnAxis(block.axis, Math.sign(remX), 0);
    const allowY = canMoveOnAxis(block.axis, 0, Math.sign(remY));

    const canSlideX =
      allowX && remX !== 0 && canPlaceBlock(this.board, block, block.x + Math.sign(remX), block.y);
    const canSlideY =
      allowY && remY !== 0 && canPlaceBlock(this.board, block, block.x, block.y + Math.sign(remY));

    let vx = !allowX
      ? 0
      : canSlideX
        ? clamp(remX, -0.45, 0.45)
        : clamp(remX * 0.12, -0.06, 0.06);
    let vy = !allowY
      ? 0
      : canSlideY
        ? clamp(remY, -0.45, 0.45)
        : clamp(remY * 0.12, -0.06, 0.06);

    if (Math.abs(vx) > 0.1 && Math.abs(vy) > 0.1) {
      if (Math.abs(vx) >= Math.abs(vy)) vy = 0;
      else vx = 0;
    }

    this.visualOffsetX = vx;
    this.visualOffsetY = vy;
  };

  private handlePointerUp = (e: PointerEvent): void => {
    if (!this.draggingBlock || e.pointerId !== this.pointerId) return;
    const block = this.draggingBlock;
    const moved = block.x !== this.dragStartX || block.y !== this.dragStartY;

    // Nếu người chơi chỉ bấm nhẹ vào 1 khối đã đứng sẵn ngay miệng cổng hợp lệ -> cho thoát luôn!
    if (!moved) {
      const standingGate = findMatchingExitGate(this.board, block);
      if (standingGate) {
        this.triggerBlockExit(block, standingGate);
        return;
      }
    }

    if (moved) {
      if (this.preDragSnapshot) {
        this.undoStack.push(this.preDragSnapshot);
      }
      this.board.moves += 1;
      this.hintMove = null; // Xóa mũi tên gợi ý cũ sau khi người chơi đi nước mới
      this.message = `Đã chuyển khối [${block.id}] tới (${block.x}, ${block.y}).`;
    } else {
      this.message = `Giữ nguyên vị trí khối [${block.id}].`;
    }

    this.releaseDrag();
    this.emitHud();
  };

  /**
   * Thực thi thoát cổng (hỗ trợ cả khối thường, khối 2 lớp tách vỏ & giảm băng cho toàn bảng):
   *  1. Lưu trạng thái trước kéo vào undoStack.
   *  2. Tạo hoạt ảnh lớp màu vừa thoát trượt bay vào cổng + lóe sáng cổng + hạt năng lượng.
   *  3. Gọi `applyBlockExit` từ `rules.ts` để xử lý tách lớp (`peeled`) và giảm băng (`crackedIds`).
   *  4. Kiểm tra điều kiện THẮNG (`isBoardWon`).
   */
  private triggerBlockExit(block: Block, gate: Gate): void {
    if (this.preDragSnapshot) {
      this.undoStack.push(this.preDragSnapshot);
    }

    const exitedColor: BlockColor = block.color;
    // Bản sao hiển thị lớp vỏ vừa thoát (không mang innerColor/ice để trượt bay sạch đẹp qua cổng)
    this.exitingAnims.push({
      block: {
        ...block,
        color: exitedColor,
        innerColor: null,
        ice: 0,
        cells: block.cells.map(([dx, dy]) => [dx, dy]),
      },
      gate,
      progress: 0,
      duration: 0.24,
    });

    this.gateFlashes.push({
      gate,
      progress: 0,
      duration: 0.38,
    });
    this.spawnGateParticles(gate);

    const outcome = applyBlockExit(this.board, block.id, block.x, block.y);
    this.board = outcome.nextBoard;
    this.hintMove = null;
    this.releaseDrag();

    // Hiệu ứng bật nảy & âm thanh cho khối 2 lớp tách vỏ hoặc khối thoát hẳn
    if (outcome.peeled) {
      this.triggerBlockAnim(block.id, 'pop');
      this.sound.playPeel();
    } else {
      this.sound.playExit(this.board.exits);
    }

    // Hiệu ứng mảnh băng văng ra & âm thanh băng nứt / tan băng
    if (outcome.crackedIds.length > 0) {
      this.sound.playIceCrack(outcome.thawedIds.length > 0);
    }
    for (const cid of outcome.crackedIds) {
      const target = this.board.blocks.find((b) => b.id === cid);
      if (!target) continue;
      const isThawed = outcome.thawedIds.includes(cid);
      this.triggerBlockAnim(cid, 'pop');
      this.spawnIceShards(target, isThawed ? 18 : 8);
    }

    if (isBoardWon(this.board)) {
      this.status = 'won';
      this.autoSolving = false;
      this.autoQueue = [];
      this.sound.playWin();
      this.spawnWinConfetti();
      this.message = `Chiến thắng sau ${this.board.moves} bước!`;
      this.onLevelWon?.(this.board.levelId);
    } else if (outcome.peeled) {
      const after = this.board.blocks.find((b) => b.id === block.id);
      const innerLabel = after ? COLOR_MAP[after.color].label : '';
      this.message = `Đã tách vỏ ${COLOR_MAP[exitedColor].label}! Lộ lõi màu ${innerLabel}.`;
    } else if (outcome.thawedIds.length > 0) {
      this.message = `Băng đã tan! Khối [${outcome.thawedIds.join(', ')}] đã mở khóa.`;
    } else {
      this.message = `Khối [${block.id}] đã thoát qua cổng ${gate.edge}!`;
    }

    this.emitHud();
  }

  private triggerBlockAnim(blockId: string, kind: 'shake' | 'pop'): void {
    const cur = this.blockAnims.get(blockId) ?? { shakeTimer: 0, popTimer: 0 };
    if (kind === 'shake') cur.shakeTimer = 0.28;
    else cur.popTimer = 0.26;
    this.blockAnims.set(blockId, cur);
  }

  // ======================== VÒNG LẶP 60FPS & ĐỒNG HỒ ========================

  private loop = (nowMs: number): void => {
    // dt = số giây trôi qua từ khung hình trước (kẹp tối đa 0.05s để tránh nhảy cóc khi đổi tab)
    const dt = Math.min(0.05, Math.max(0.001, (nowMs - this.lastFrameMs) / 1000));
    this.lastFrameMs = nowMs;

    this.update(dt);
    this.render(nowMs);

    this.rafId = requestAnimationFrame(this.loop);
  };

  private update(dt: number): void {
    // 1. Cập nhật đồng hồ đếm ngược khi đang chơi (tạm dừng trừ giờ khi ở màn hình chờ hoặc xem Auto-Solve)
    if (this.status === 'playing' && !this.autoSolving && !this.paused) {
      const prevSec = Math.ceil(this.timeLeft);
      this.timeLeft = Math.max(0, this.timeLeft - dt);
      const nextSec = Math.ceil(this.timeLeft);

      if (this.timeLeft <= 0) {
        this.status = 'lost';
        this.releaseDrag();
        this.sound.playLose();
        this.message = 'Hết giờ! Bấm "Chơi lại" để thử lại.';
        this.emitHud();
      } else if (nextSec !== prevSec) {
        // Chỉ cập nhật DOM HUD mỗi khi giây tròn thay đổi (tiết kiệm hiệu năng)
        this.emitHud();
      }
    }

    // 2. Cập nhật tiến độ hoạt ảnh các khối đang trượt ra khỏi cổng
    for (let i = this.exitingAnims.length - 1; i >= 0; i--) {
      const anim = this.exitingAnims[i];
      anim.progress += dt / anim.duration;
      if (anim.progress >= 1) {
        this.exitingAnims.splice(i, 1);
      }
    }

    // 3. Cập nhật hiệu ứng lóe sáng của cổng khi khối vừa thoát vào
    for (let i = this.gateFlashes.length - 1; i >= 0; i--) {
      const flash = this.gateFlashes[i];
      flash.progress += dt / flash.duration;
      if (flash.progress >= 1) {
        this.gateFlashes.splice(i, 1);
      }
    }

    // 4. Cập nhật chuyển động và độ mờ của các hạt tia sáng phát ra từ cổng
    for (let i = this.particles.length - 1; i >= 0; i--) {
      const p = this.particles[i];
      p.life += dt;
      if (p.life >= p.maxLife) {
        this.particles.splice(i, 1);
        continue;
      }
      p.x += p.vx * dt;
      p.y += p.vy * dt;
      // Giảm tốc nhẹ (ma sát không khí) để hạt tỏa ra mượt mắt
      p.vx *= 0.94;
      p.vy *= 0.94;
    }

    // 5. Cập nhật đồng hồ rung/bật nảy của các khối
    for (const [id, anim] of this.blockAnims) {
      if (anim.shakeTimer > 0) anim.shakeTimer = Math.max(0, anim.shakeTimer - dt);
      if (anim.popTimer > 0) anim.popTimer = Math.max(0, anim.popTimer - dt);
      if (anim.shakeTimer === 0 && anim.popTimer === 0) {
        this.blockAnims.delete(id);
      }
    }

    // 6. Thực thi hàng đợi Tự động giải (Auto-Solve) từng bước một cách trực quan
    if (this.autoSolving && this.autoQueue.length > 0) {
      this.autoStepTimer -= dt;
      if (this.autoStepTimer <= 0) {
        const step = this.autoQueue.shift()!;
        const block = this.board.blocks.find((b) => b.id === step.blockId && !b.removed);
        if (block) {
          this.preDragSnapshot = cloneBoard(this.board);
          block.x = step.toX;
          block.y = step.toY;
          if (step.exitGate) {
            this.triggerBlockExit(block, step.exitGate);
          } else {
            this.undoStack.push(this.preDragSnapshot);
            this.preDragSnapshot = null;
            this.board.moves += 1;
            this.triggerBlockAnim(block.id, 'pop');
            this.message = `Auto-Solve: Dời khối [${block.id}] → (${step.toX}, ${step.toY})`;
            this.emitHud();
          }
        }
        this.autoStepTimer = 0.42;
        if (this.autoQueue.length === 0) {
          this.autoSolving = false;
          this.emitHud();
        }
      }
    }
  }

  /** Tạo pháo hoa nhiều màu bùng nổ trên bàn cờ khi chiến thắng */
  private spawnWinConfetti(): void {
    const colors = Object.values(COLOR_MAP).map((c) => c.fill);
    const cx = this.boardOriginX + (this.board.cols * this.cellSize) / 2;
    const cy = this.boardOriginY + (this.board.rows * this.cellSize) / 2;
    for (let i = 0; i < 60; i++) {
      const angle = Math.random() * Math.PI * 2;
      const speed = 90 + Math.random() * 220;
      this.particles.push({
        x: cx + (Math.random() - 0.5) * 60,
        y: cy + (Math.random() - 0.5) * 40,
        vx: Math.cos(angle) * speed,
        vy: Math.sin(angle) * speed - 60,
        size: 4 + Math.random() * 4.5,
        color: colors[i % colors.length],
        life: 0,
        maxLife: 0.75 + Math.random() * 0.45,
        shape: i % 2 === 0 ? 'shard' : 'circle',
      });
    }
  }

  /** Tạo chùm mảnh băng xanh trắng bắn ra khi khối băng nứt hoặc tan băng */
  private spawnIceShards(block: Block, count: number): void {
    const ox = this.boardOriginX;
    const oy = this.boardOriginY;
    for (let i = 0; i < count; i++) {
      const cell = block.cells[Math.floor(Math.random() * block.cells.length)];
      const px = ox + (block.x + cell[0] + 0.2 + Math.random() * 0.6) * this.cellSize;
      const py = oy + (block.y + cell[1] + 0.2 + Math.random() * 0.6) * this.cellSize;
      const angle = Math.random() * Math.PI * 2;
      const speed = 55 + Math.random() * 130;
      this.particles.push({
        x: px,
        y: py,
        vx: Math.cos(angle) * speed,
        vy: Math.sin(angle) * speed - 25,
        size: 4 + Math.random() * 4.5,
        color: i % 2 === 0 ? '#e0f2fe' : '#38bdf8',
        life: 0,
        maxLife: 0.38 + Math.random() * 0.24,
        shape: 'shard',
      });
    }
  }

  /**
   * Tạo chùm hạt sáng bắn tỏa ra từ miệng cổng theo đúng màu của cổng đó.
   */
  private spawnGateParticles(gate: Gate): void {
    const theme = COLOR_MAP[gate.color];
    const [vxDir, vyDir] = edgeOutwardVector(gate.edge);
    const ox = this.boardOriginX;
    const oy = this.boardOriginY;
    const boardW = this.board.cols * this.cellSize;
    const boardH = this.board.rows * this.cellSize;

    for (let i = 0; i < 22; i++) {
      // Chọn 1 điểm ngẫu nhiên dọc theo chiều rộng miệng cổng
      const along = (gate.start + Math.random() * gate.length) * this.cellSize;
      let px = ox;
      let py = oy;
      if (gate.edge === 'top') {
        px = ox + along;
        py = oy;
      } else if (gate.edge === 'bottom') {
        px = ox + along;
        py = oy + boardH;
      } else if (gate.edge === 'left') {
        px = ox;
        py = oy + along;
      } else {
        px = ox + boardW;
        py = oy + along;
      }

      // Hạt bay ngược nhẹ vào trong bảng & tỏa ngang như tia năng lượng nổ ra khi nuốt khối
      const speedOut = (Math.random() - 0.65) * 160;
      const spread = (Math.random() - 0.5) * 180;
      this.particles.push({
        x: px,
        y: py,
        vx: vxDir * speedOut + (vyDir !== 0 ? spread : 0),
        vy: vyDir * speedOut + (vxDir !== 0 ? spread : 0),
        size: 3 + Math.random() * 4.5,
        color: i % 3 === 0 ? '#ffffff' : i % 2 === 0 ? theme.light : theme.fill,
        life: 0,
        maxLife: 0.32 + Math.random() * 0.24,
        shape: 'circle',
      });
    }
  }

  /**
   * Tính mức độ "đến gần cổng" (0 -> 1) khi đang kéo 1 khối cùng màu về phía cổng `gate`.
   * Càng kéo sát cổng, giá trị càng gần 1 -> luồng sáng hút từ miệng cổng càng rực rỡ!
   */
  private computeGateProximity(gate: Gate): number {
    const b = this.draggingBlock;
    if (!b || b.removed || b.ice > 0 || b.color !== gate.color) return 0;
    if (!canExitThroughEdge(b.axis, gate.edge)) return 0;

    const bounds = getBlockBounds(b, b.x + this.visualOffsetX, b.y + this.visualOffsetY);
    const gateEnd = gate.start + gate.length - 1;
    let dist = Infinity;
    let aligned = false;

    if (gate.edge === 'top') {
      dist = bounds.minY;
      aligned = bounds.minX >= gate.start - 0.45 && bounds.maxX <= gateEnd + 0.45;
    } else if (gate.edge === 'bottom') {
      dist = this.board.rows - 1 - bounds.maxY;
      aligned = bounds.minX >= gate.start - 0.45 && bounds.maxX <= gateEnd + 0.45;
    } else if (gate.edge === 'left') {
      dist = bounds.minX;
      aligned = bounds.minY >= gate.start - 0.45 && bounds.maxY <= gateEnd + 0.45;
    } else {
      dist = this.board.cols - 1 - bounds.maxX;
      aligned = bounds.minY >= gate.start - 0.45 && bounds.maxY <= gateEnd + 0.45;
    }

    // Luôn sáng nhẹ (0.25) khi cầm đúng khối cùng màu; tăng mạnh lên 1.0 khi kéo thẳng hướng vào gần cổng
    const base = 0.25;
    if (!aligned) return base;
    const nearFactor = clamp(1 - dist / 2.2, 0, 1);
    return clamp(base + nearFactor * 0.75, 0, 1);
  }

  private emitHud(): void {
    const remaining = this.board.blocks.filter((b) => !b.removed).length;
    this.onHudChange({
      levelId: this.board.levelId,
      levelName: this.board.levelName,
      lesson: this.board.lesson,
      status: this.status,
      timeLeft: this.timeLeft,
      timeLimit: this.board.timeLimit,
      moves: this.board.moves,
      remainingBlocks: remaining,
      totalBlocks: this.board.blocks.length,
      canUndo:
        this.undoStack.length > 0 &&
        (this.status === 'playing' || this.status === 'ready') &&
        !this.autoSolving,
      autoSolving: this.autoSolving,
      muted: this.sound.isMuted(),
      bgmMuted: this.sound.isBgmMuted(),
      initialOptimalMoves: this.initialOptimalMoves,
      message: this.message,
    });
  }

  // ======================== VẼ CANVAS (RENDER) ========================

  private render(nowMs: number): void {
    const { ctx, board } = this;
    const totalW = board.cols * this.cellSize + (FRAME_SIZE + OUTER_MARGIN) * 2;
    const totalH = board.rows * this.cellSize + (FRAME_SIZE + OUTER_MARGIN) * 2;
    const boardW = board.cols * this.cellSize;
    const boardH = board.rows * this.cellSize;
    const ox = this.boardOriginX;
    const oy = this.boardOriginY;

    ctx.clearRect(0, 0, totalW, totalH);

    // 1. Vẽ khung viền sân khấu Disco tím ánh kim nổi 3D (hòa nhập nền Disco & làm bật khối màu!)
    const fx = OUTER_MARGIN;
    const fy = OUTER_MARGIN;
    const fw = boardW + FRAME_SIZE * 2;
    const fh = boardH + FRAME_SIZE * 2;
    ctx.save();
    ctx.shadowColor = 'rgba(168, 85, 247, 0.35)';
    ctx.shadowBlur = 28;
    ctx.shadowOffsetY = 10;
    const frameGrad = ctx.createLinearGradient(fx, fy, fx, fy + fh);
    frameGrad.addColorStop(0, '#442277');
    frameGrad.addColorStop(0.18, '#2b1452');
    frameGrad.addColorStop(0.82, '#1b0c38');
    frameGrad.addColorStop(1, '#100624');
    ctx.fillStyle = frameGrad;
    ctx.beginPath();
    ctx.roundRect(fx, fy, fw, fh, 18);
    ctx.fill();
    ctx.restore();

    // Viền neon tím-hồng mảnh dọc mép ngoài khung bàn cờ
    ctx.strokeStyle = 'rgba(232, 121, 249, 0.42)';
    ctx.lineWidth = 1.6;
    ctx.beginPath();
    ctx.roundRect(fx + 1, fy + 1, fw - 2, fh - 2, 17);
    ctx.stroke();

    // 2. Vẽ nền vùng lưới tối sâu bên trong (giữ độ tương phản cao nhất cho các khối vát cạnh)
    ctx.fillStyle = '#090614';
    ctx.beginPath();
    ctx.roundRect(ox, oy, boardW, boardH, 7);
    ctx.fill();

    for (let r = 0; r < board.rows; r++) {
      for (let c = 0; c < board.cols; c++) {
        const x = ox + c * this.cellSize + 2.5;
        const y = oy + r * this.cellSize + 2.5;
        const s = this.cellSize - 5;

        if (isWallCell(board, c, r)) {
          // Vẽ ô tường cố định bằng thép tối có rãnh chéo & đinh tán 4 góc
          this.drawWallCell(x, y, s);
        } else {
          ctx.fillStyle = (r + c) % 2 === 0 ? '#140d26' : '#191130';
          ctx.beginPath();
          ctx.roundRect(x, y, s, s, 6);
          ctx.fill();
        }
      }
    }

    // 3. Vẽ các Cổng màu trên 4 cạnh khung viền + luồng sáng hút khi kéo khối lại gần hoặc vừa thoát
    for (const gate of board.gates) {
      const proximity = this.computeGateProximity(gate);
      // Tìm cường độ lóe sáng mạnh nhất nếu cổng này vừa nuốt một khối
      let flashStrength = 0;
      for (const f of this.gateFlashes) {
        if (f.gate === gate) {
          // Bùng sáng cực đại lúc progress=0 rồi dịu dần mượt mà về 0
          flashStrength = Math.max(flashStrength, Math.pow(1 - f.progress, 1.7));
        }
      }
      this.drawGate(gate, proximity, flashStrength, nowMs);
    }

    // 4. Vẽ các khối đang chạy hoạt ảnh trượt ra cổng (cắt gọn trong phạm vi khung)
    if (this.exitingAnims.length > 0) {
      ctx.save();
      ctx.beginPath();
      ctx.roundRect(
        ox - FRAME_SIZE * 0.4,
        oy - FRAME_SIZE * 0.4,
        boardW + FRAME_SIZE * 0.8,
        boardH + FRAME_SIZE * 0.8,
        8
      );
      ctx.clip();

      for (const anim of this.exitingAnims) {
        const [vx, vy] = edgeOutwardVector(anim.gate.edge);
        const bounds = getBlockBounds(anim.block);
        const travel =
          (anim.gate.edge === 'left' || anim.gate.edge === 'right'
            ? bounds.width
            : bounds.height) + 0.5;
        // Ease-out: lúc đầu trượt nhanh rồi êm dần
        const ease = 1 - Math.pow(1 - anim.progress, 2);
        const drawX = anim.block.x + vx * travel * ease;
        const drawY = anim.block.y + vy * travel * ease;

        ctx.save();
        ctx.globalAlpha = Math.max(0, 1 - anim.progress * 0.85);
        this.drawBlock(anim.block, drawX, drawY, false, 0, nowMs);
        ctx.restore();
      }
      ctx.restore();
    }

    // 5. Vẽ các khối còn trên bảng (khối đang kéo vẽ sau cùng để nổi lên trên)
    for (const block of board.blocks) {
      if (block.removed || block === this.draggingBlock) continue;
      const anim = this.blockAnims.get(block.id);
      const shakeX =
        anim && anim.shakeTimer > 0
          ? Math.sin(anim.shakeTimer * 48) * 0.085 * (anim.shakeTimer / 0.28)
          : 0;
      const popScale =
        anim && anim.popTimer > 0 ? Math.sin((anim.popTimer / 0.26) * Math.PI) * 0.09 : 0;
      this.drawBlock(block, block.x + shakeX, block.y, false, popScale, nowMs);
    }
    if (this.draggingBlock && !this.draggingBlock.removed) {
      this.drawBlock(
        this.draggingBlock,
        this.draggingBlock.x + this.visualOffsetX,
        this.draggingBlock.y + this.visualOffsetY,
        true,
        0,
        nowMs
      );
    }

    // 6. Vẽ mũi tên vàng nét đứt dẫn đường Gợi ý (Hint) từ A* Solver
    if (this.hintMove) {
      this.drawHintOverlay(this.hintMove, nowMs);
    }

    // 7. Vẽ các hạt tia sáng nổ ra ở miệng cổng (vẽ lớp trên cùng để rực rõ nhất)
    this.drawParticles();
  }

  /** Vẽ đường nét đứt phát sáng màu vàng + mũi tên động cho bước Gợi ý tối ưu từ Solver */
  private drawHintOverlay(hint: SolverMove, nowMs: number): void {
    const block = this.board.blocks.find((b) => b.id === hint.blockId && !b.removed);
    if (!block) return;

    const { ctx } = this;
    let avgCx = 0;
    let avgCy = 0;
    for (const [dx, dy] of block.cells) {
      avgCx += dx;
      avgCy += dy;
    }
    const offCx = avgCx / block.cells.length + 0.5;
    const offCy = avgCy / block.cells.length + 0.5;

    const pts: Array<[number, number]> = hint.path.map(([px, py]) => [
      this.boardOriginX + (px + offCx) * this.cellSize,
      this.boardOriginY + (py + offCy) * this.cellSize,
    ]);

    if (hint.exitGate) {
      const [vx, vy] = edgeOutwardVector(hint.exitGate.edge);
      const last = pts[pts.length - 1];
      pts.push([last[0] + vx * this.cellSize * 0.68, last[1] + vy * this.cellSize * 0.68]);
    }
    if (pts.length < 2) return;

    const pulse = 0.72 + 0.28 * Math.sin(nowMs * 0.008);
    ctx.save();
    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';

    // Viền tối bên ngoài để đường gợi ý nổi bật trên mọi màu khối
    ctx.strokeStyle = 'rgba(15, 23, 42, 0.85)';
    ctx.lineWidth = Math.max(8, this.cellSize * 0.14);
    ctx.beginPath();
    pts.forEach(([x, y], i) => (i === 0 ? ctx.moveTo(x, y) : ctx.lineTo(x, y)));
    ctx.stroke();

    // Nét đứt vàng sáng trôi liên tục theo hướng di chuyển
    ctx.strokeStyle = `rgba(250, 204, 21, ${pulse})`;
    ctx.lineWidth = Math.max(4, this.cellSize * 0.075);
    ctx.setLineDash([this.cellSize * 0.18, this.cellSize * 0.14]);
    ctx.lineDashOffset = -(nowMs * 0.055);
    ctx.beginPath();
    pts.forEach(([x, y], i) => (i === 0 ? ctx.moveTo(x, y) : ctx.lineTo(x, y)));
    ctx.stroke();
    ctx.setLineDash([]);

    // Đầu mũi tên ở cuối đường gợi ý
    const [x1, y1] = pts[pts.length - 2];
    const [x2, y2] = pts[pts.length - 1];
    const angle = Math.atan2(y2 - y1, x2 - x1);
    const arrowLen = Math.max(12, this.cellSize * 0.22);

    ctx.translate(x2, y2);
    ctx.rotate(angle);
    ctx.fillStyle = '#fde047';
    ctx.strokeStyle = '#0f172a';
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.moveTo(5, 0);
    ctx.lineTo(-arrowLen, -arrowLen * 0.65);
    ctx.lineTo(-arrowLen * 0.62, 0);
    ctx.lineTo(-arrowLen, arrowLen * 0.65);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();
    ctx.restore();
  }

  /**
   * Vẽ 1 ô tường cố định (`walls`) bên trong bàn cờ (vật cản không thể di chuyển).
   */
  private drawWallCell(x: number, y: number, s: number): void {
    const { ctx } = this;
    ctx.save();

    // Khối thép tối vát nổi
    const grad = ctx.createLinearGradient(x, y, x, y + s);
    grad.addColorStop(0, '#526075');
    grad.addColorStop(1, '#263040');
    ctx.fillStyle = grad;
    ctx.beginPath();
    ctx.roundRect(x, y, s, s, 8);
    ctx.fill();

    ctx.strokeStyle = '#718096';
    ctx.lineWidth = 1.4;
    ctx.stroke();

    // Kẻ sọc chéo bên trong để nhận diện ngay là vật cản chết
    ctx.save();
    ctx.beginPath();
    ctx.roundRect(x + 3, y + 3, s - 6, s - 6, 5);
    ctx.clip();
    ctx.strokeStyle = 'rgba(15, 23, 42, 0.45)';
    ctx.lineWidth = 4;
    for (let d = -s; d < s * 2; d += 13) {
      ctx.beginPath();
      ctx.moveTo(x + d, y);
      ctx.lineTo(x + d - s, y + s);
      ctx.stroke();
    }
    ctx.restore();

    // 4 đinh tán ở 4 góc ô tường
    ctx.fillStyle = 'rgba(203, 213, 225, 0.55)';
    const off = Math.max(6, s * 0.16);
    for (const [rx, ry] of [
      [x + off, y + off],
      [x + s - off, y + off],
      [x + off, y + s - off],
      [x + s - off, y + s - off],
    ]) {
      ctx.beginPath();
      ctx.arc(rx, ry, 2.2, 0, Math.PI * 2);
      ctx.fill();
    }

    ctx.restore();
  }

  private drawParticles(): void {
    const { ctx } = this;
    for (const p of this.particles) {
      const alpha = Math.max(0, 1 - p.life / p.maxLife);
      ctx.save();
      ctx.globalAlpha = alpha;
      ctx.shadowColor = p.color;
      ctx.shadowBlur = 10;
      ctx.fillStyle = p.color;
      if (p.shape === 'shard') {
        const r = p.size * (0.55 + 0.45 * alpha);
        ctx.beginPath();
        ctx.moveTo(p.x, p.y - r);
        ctx.lineTo(p.x + r * 0.65, p.y);
        ctx.lineTo(p.x, p.y + r);
        ctx.lineTo(p.x - r * 0.65, p.y);
        ctx.closePath();
        ctx.fill();
      } else {
        ctx.beginPath();
        ctx.arc(p.x, p.y, p.size * (0.5 + 0.5 * alpha), 0, Math.PI * 2);
        ctx.fill();
      }
      ctx.restore();
    }
  }

  /**
   * Vẽ 1 cổng thoát màu gắn vào cạnh khung viền kèm:
   *  - Hiệu ứng luồng sáng tràn vào mặt lưới khi kéo khối cùng màu lại gần (`proximity`: 0..1)
   *  - Hiệu ứng lóe sáng trắng rực rỡ khi khối vừa trượt vào cổng (`flashStrength`: 0..1)
   */
  private drawGate(
    gate: Gate,
    proximity: number,
    flashStrength: number,
    nowMs: number
  ): void {
    const { ctx, board } = this;
    const theme = COLOR_MAP[gate.color];
    const ox = this.boardOriginX;
    const oy = this.boardOriginY;
    const boardW = board.cols * this.cellSize;
    const boardH = board.rows * this.cellSize;
    const inset = 5;
    const depth = FRAME_SIZE - 5;

    let gx = 0;
    let gy = 0;
    let gw = 0;
    let gh = 0;

    switch (gate.edge) {
      case 'top':
        gx = ox + gate.start * this.cellSize + inset;
        gy = oy - depth;
        gw = gate.length * this.cellSize - inset * 2;
        gh = depth;
        break;
      case 'bottom':
        gx = ox + gate.start * this.cellSize + inset;
        gy = oy + boardH;
        gw = gate.length * this.cellSize - inset * 2;
        gh = depth;
        break;
      case 'left':
        gx = ox - depth;
        gy = oy + gate.start * this.cellSize + inset;
        gw = depth;
        gh = gate.length * this.cellSize - inset * 2;
        break;
      case 'right':
        gx = ox + boardW;
        gy = oy + gate.start * this.cellSize + inset;
        gw = depth;
        gh = gate.length * this.cellSize - inset * 2;
        break;
    }

    // Tổng cường độ phát sáng = kết hợp giữa độ gần lúc kéo và cú lóe khi vừa thoát
    const glowPower = Math.max(proximity, flashStrength);

    // 1. Vẽ luồng ánh sáng (Portal Beam) hắt nhẹ vào trong mặt lưới trước miệng cổng
    if (glowPower > 0.05) {
      const beamDepth = this.cellSize * (0.45 + glowPower * 0.55);
      let bx = 0;
      let by = 0;
      let bw = 0;
      let bh = 0;
      let grad: CanvasGradient;

      if (gate.edge === 'top') {
        bx = gx;
        by = oy;
        bw = gw;
        bh = beamDepth;
        grad = ctx.createLinearGradient(0, by, 0, by + bh);
      } else if (gate.edge === 'bottom') {
        bx = gx;
        by = oy + boardH - beamDepth;
        bw = gw;
        bh = beamDepth;
        grad = ctx.createLinearGradient(0, by + bh, 0, by);
      } else if (gate.edge === 'left') {
        bx = ox;
        by = gy;
        bw = beamDepth;
        bh = gh;
        grad = ctx.createLinearGradient(bx, 0, bx + bw, 0);
      } else {
        bx = ox + boardW - beamDepth;
        by = gy;
        bw = beamDepth;
        bh = gh;
        grad = ctx.createLinearGradient(bx + bw, 0, bx, 0);
      }

      ctx.save();
      ctx.globalAlpha = Math.min(0.75, 0.18 + glowPower * 0.55);
      grad.addColorStop(0, flashStrength > 0.25 ? '#ffffff' : theme.light);
      grad.addColorStop(0.35, theme.fill);
      grad.addColorStop(1, 'rgba(0, 0, 0, 0)');
      ctx.fillStyle = grad;
      ctx.fillRect(bx, by, bw, bh);
      ctx.restore();
    }

    // 2. Vẽ thân cổng 3D có đế vát đậm + quầng sáng tăng dần theo proximity / flashStrength
    ctx.save();
    if (glowPower > 0.01) {
      const pulse = 0.5 + 0.5 * Math.sin(nowMs * 0.012);
      ctx.shadowColor = flashStrength > 0.2 ? '#ffffff' : theme.fill;
      ctx.shadowBlur = 12 + glowPower * 22 + pulse * 6;
    }

    // Đế tối 3D của cổng
    ctx.fillStyle = theme.bevelBottom;
    ctx.beginPath();
    ctx.roundRect(gx, gy + 2, gw, gh, 7);
    ctx.fill();

    // Thân trên rực rỡ của cổng
    const gateGrad = ctx.createLinearGradient(gx, gy, gx, gy + gh);
    gateGrad.addColorStop(0, theme.bevelTop);
    gateGrad.addColorStop(0.25, theme.fill);
    gateGrad.addColorStop(1, theme.bevelRight);
    ctx.fillStyle = gateGrad;
    ctx.beginPath();
    ctx.roundRect(gx, gy - 1, gw, gh - 2, 7);
    ctx.fill();

    // Lớp phủ trắng chớp lóe trên mặt cổng đúng lúc khối trượt vào
    if (flashStrength > 0.01) {
      ctx.fillStyle = `rgba(255, 255, 255, ${flashStrength * 0.82})`;
      ctx.beginPath();
      ctx.roundRect(gx, gy - 1, gw, gh - 2, 7);
      ctx.fill();
    }

    ctx.strokeStyle = glowPower > 0.2 ? '#ffffff' : theme.bevelTop;
    ctx.lineWidth = glowPower > 0.2 ? 2.4 : 1.4;
    ctx.stroke();
    ctx.restore();

    // 3. Vẽ mũi tên nổi 3D có hiệu ứng nhịp đẩy ra ngoài + bóng mũi tên trượt nối đuôi khi hút khối
    ctx.save();
    const s = 7.2;
    // Chu kỳ chuyển động liên tục: bình thường nhịp êm nhẹ ±1.6px, khi kéo khối lại gần nhanh & mạnh hơn!
    const speed = 0.0055 + glowPower * 0.009;
    const wave = Math.sin(nowMs * speed);
    const bounce = wave * (1.6 + glowPower * 2.8);
    // Chu kỳ 0..1 dùng cho mũi tên bóng mờ (echo) trôi ra phía ngoài cổng khi đang hút khối
    const echoPhase = ((nowMs * (0.0014 + glowPower * 0.0016)) % 1 + 1) % 1;

    for (let i = 0; i < gate.length; i++) {
      let cx = 0;
      let cy = 0;
      let angle = 0;

      if (gate.edge === 'top') {
        cx = ox + (gate.start + i + 0.5) * this.cellSize;
        cy = gy + gh / 2 - 1;
        angle = -Math.PI / 2;
      } else if (gate.edge === 'bottom') {
        cx = ox + (gate.start + i + 0.5) * this.cellSize;
        cy = gy + gh / 2 - 1;
        angle = Math.PI / 2;
      } else if (gate.edge === 'left') {
        cx = gx + gw / 2;
        cy = oy + (gate.start + i + 0.5) * this.cellSize - 1;
        angle = Math.PI;
      } else {
        cx = gx + gw / 2;
        cy = oy + (gate.start + i + 0.5) * this.cellSize - 1;
        angle = 0;
      }

      ctx.save();
      ctx.translate(cx, cy);
      ctx.rotate(angle);

      // Tạo dáng mũi tên bo lõm đuôi gọn sắc nét
      const traceGateArrow = (scale = 1) => {
        const ss = s * scale;
        ctx.beginPath();
        ctx.moveTo(ss * 1.05, 0);
        ctx.lineTo(-ss * 0.72, -ss * 0.92);
        ctx.quadraticCurveTo(-ss * 0.35, 0, -ss * 0.72, ss * 0.92);
        ctx.closePath();
      };

      // (a) Mũi tên bóng mờ (echo wave) trôi lướt ra phía ngoài khi cổng đang sáng hút khối
      if (glowPower > 0.12) {
        const echoX = -3 + echoPhase * 11;
        const echoAlpha = Math.sin(echoPhase * Math.PI) * (0.45 + glowPower * 0.45);
        ctx.save();
        ctx.translate(echoX, 0);
        ctx.globalAlpha = echoAlpha;
        traceGateArrow(0.88 + echoPhase * 0.28);
        ctx.fillStyle = '#ffffff';
        ctx.fill();
        ctx.restore();
      }

      // (b) Mũi tên chính nhấp nhô hướng ra ngoài (trục +X sau khi rotate(angle))
      ctx.translate(bounce, 0);

      // Đổ bóng nhẹ bên dưới mũi tên để tạo cảm giác khắc nổi trên cổng
      ctx.save();
      ctx.translate(0, 1.4);
      traceGateArrow(1);
      ctx.fillStyle = 'rgba(15, 23, 42, 0.45)';
      ctx.fill();
      ctx.restore();

      // Quầng sáng nhẹ quanh mũi tên khi cổng đang hút khối
      if (glowPower > 0.2) {
        ctx.shadowColor = '#ffffff';
        ctx.shadowBlur = 8 + glowPower * 8;
      }

      traceGateArrow(1 + glowPower * 0.08);
      const arrowGrad = ctx.createLinearGradient(-s, -s, s, s);
      arrowGrad.addColorStop(0, '#ffffff');
      arrowGrad.addColorStop(1, glowPower > 0.25 ? '#fef9c3' : '#dbeafe');
      ctx.fillStyle = arrowGrad;
      ctx.fill();
      ctx.strokeStyle = 'rgba(15, 23, 42, 0.38)';
      ctx.lineWidth = 1.4;
      ctx.lineJoin = 'round';
      ctx.stroke();

      ctx.restore();
    }
    ctx.restore();
  }

  /**
   * Vẽ 1 khối polyomino theo phong cách gạch vát cạnh 4 mặt (Jewel / Gem-Bevel):
   *  - Đường bao ngoài liền khối với góc bo mềm mại + quầng sáng tỏa quanh khối khi đang kéo
   *  - Bên trong mỗi ô con vẽ đủ 4 hình thang vát cạnh (trên sáng, trái sáng vừa, phải tối vừa,
   *    dưới tối đậm) và mặt vuông phẳng ánh sáng ở tâm — giúp nhìn rõ từng ô lưới & nổi khối 3D cực sắc nét!
   */
  private drawBlock(
    block: Block,
    drawX: number,
    drawY: number,
    isDragged: boolean,
    popScale = 0,
    nowMs = 0
  ): void {
    const { ctx } = this;
    const ox = this.boardOriginX;
    const oy = this.boardOriginY;
    const theme = COLOR_MAP[block.color];
    const outerPad = 2.5;
    const outerR = 11;

    const cellSet = new Set(block.cells.map(([dx, dy]) => `${dx},${dy}`));
    const has = (dx: number, dy: number) => cellSet.has(`${dx},${dy}`);

    let sumX = 0;
    let sumY = 0;
    for (const [dx, dy] of block.cells) {
      sumX += ox + (drawX + dx + 0.5) * this.cellSize;
      sumY += oy + (drawY + dy + 0.5) * this.cellSize;
    }
    const centerX = sumX / block.cells.length;
    const centerY = sumY / block.cells.length;

    ctx.save();
    if (isDragged || popScale > 0) {
      const s = (isDragged ? 1.035 : 1) + popScale;
      ctx.translate(centerX, centerY - (isDragged ? 3 : 0));
      ctx.scale(s, s);
      ctx.translate(-centerX, -centerY);
    }

    // Hàm tạo vùng hình bao ngoài của toàn bộ khối (bo góc ngoài, nối kín cạnh bên trong)
    const traceSilhouette = () => {
      ctx.beginPath();
      for (const [dx, dy] of block.cells) {
        const up = has(dx, dy - 1);
        const dn = has(dx, dy + 1);
        const lf = has(dx - 1, dy);
        const rt = has(dx + 1, dy);

        const x0 = ox + (drawX + dx) * this.cellSize + (lf ? 0 : outerPad);
        const y0 = oy + (drawY + dy) * this.cellSize + (up ? 0 : outerPad);
        const x1 = ox + (drawX + dx + 1) * this.cellSize - (rt ? 0 : outerPad);
        const y1 = oy + (drawY + dy + 1) * this.cellSize - (dn ? 0 : outerPad);

        const radii: [number, number, number, number] = [
          !up && !lf ? outerR : 0,
          !up && !rt ? outerR : 0,
          !dn && !rt ? outerR : 0,
          !dn && !lf ? outerR : 0,
        ];
        ctx.roundRect(x0, y0, x1 - x0, y1 - y0, radii);
      }
    };

    // 1. Đổ bóng dưới khối + quầng sáng tỏa màu khi đang kéo (giống hình mẫu khối vàng phát sáng!)
    ctx.save();
    traceSilhouette();
    if (isDragged) {
      ctx.shadowColor = theme.light;
      ctx.shadowBlur = 22;
      ctx.shadowOffsetY = 2;
    } else {
      ctx.shadowColor = 'rgba(0, 0, 0, 0.52)';
      ctx.shadowBlur = 8;
      ctx.shadowOffsetY = 4;
    }
    ctx.fillStyle = theme.bevelBottom;
    ctx.fill();
    ctx.restore();

    // 2. Cắt khung (clip) theo đường bao ngoài để góc ngoài cùng bo tròn mượt mà,
    //    còn bên trong từng ô vẽ đủ 4 mặt vát hình thang sắc nét!
    ctx.save();
    traceSilhouette();
    ctx.clip();

    for (const [dx, dy] of block.cells) {
      const up = has(dx, dy - 1);
      const dn = has(dx, dy + 1);
      const lf = has(dx - 1, dy);
      const rt = has(dx + 1, dy);

      const x0 = ox + (drawX + dx) * this.cellSize + (lf ? 0 : outerPad);
      const y0 = oy + (drawY + dy) * this.cellSize + (up ? 0 : outerPad);
      const x1 = ox + (drawX + dx + 1) * this.cellSize - (rt ? 0 : outerPad);
      const y1 = oy + (drawY + dy + 1) * this.cellSize - (dn ? 0 : outerPad);
      const w = x1 - x0;
      const h = y1 - y0;

      // Độ dày dải vát cạnh (~17% kích thước ô — giống tỉ lệ khối vát kim cương trong ảnh mẫu)
      const b = Math.round(Math.min(w, h) * 0.17);
      const ix0 = x0 + b;
      const iy0 = y0 + b;
      const ix1 = x1 - b;
      const iy1 = y1 - b;

      // Mặt vát TRÊN (sáng nhất)
      ctx.fillStyle = theme.bevelTop;
      ctx.beginPath();
      ctx.moveTo(x0, y0);
      ctx.lineTo(x1, y0);
      ctx.lineTo(ix1, iy0);
      ctx.lineTo(ix0, iy0);
      ctx.closePath();
      ctx.fill();

      // Mặt vát TRÁI (sáng vừa)
      ctx.fillStyle = theme.bevelLeft;
      ctx.beginPath();
      ctx.moveTo(x0, y0);
      ctx.lineTo(ix0, iy0);
      ctx.lineTo(ix0, iy1);
      ctx.lineTo(x0, y1);
      ctx.closePath();
      ctx.fill();

      // Mặt vát PHẢI (tối vừa)
      ctx.fillStyle = theme.bevelRight;
      ctx.beginPath();
      ctx.moveTo(x1, y0);
      ctx.lineTo(x1, y1);
      ctx.lineTo(ix1, iy1);
      ctx.lineTo(ix1, iy0);
      ctx.closePath();
      ctx.fill();

      // Mặt vát DƯỚI (tối nhất)
      ctx.fillStyle = theme.bevelBottom;
      ctx.beginPath();
      ctx.moveTo(x0, y1);
      ctx.lineTo(ix0, iy1);
      ctx.lineTo(ix1, iy1);
      ctx.lineTo(x1, y1);
      ctx.closePath();
      ctx.fill();

      // Mặt vuông trung tâm tô gradient chéo nhẹ từ trên-trái xuống dưới-phải
      const faceGrad = ctx.createLinearGradient(ix0, iy0, ix1, iy1);
      faceGrad.addColorStop(0, theme.faceLight);
      faceGrad.addColorStop(1, theme.fill);
      ctx.fillStyle = faceGrad;
      ctx.fillRect(ix0, iy0, ix1 - ix0, iy1 - iy0);

      // Viền sáng mảnh dọc mép trong trên & trái của mặt phẳng giữa (tạo độ sắc cạnh kim cương)
      ctx.strokeStyle = 'rgba(255, 255, 255, 0.36)';
      ctx.lineWidth = 1.2;
      ctx.beginPath();
      ctx.moveTo(ix0, iy1);
      ctx.lineTo(ix0, iy0);
      ctx.lineTo(ix1, iy0);
      ctx.stroke();

      // Viền tối mảnh dọc mép trong dưới & phải
      ctx.strokeStyle = 'rgba(0, 0, 0, 0.16)';
      ctx.lineWidth = 1.2;
      ctx.beginPath();
      ctx.moveTo(ix1, iy0);
      ctx.lineTo(ix1, iy1);
      ctx.lineTo(ix0, iy1);
      ctx.stroke();

      // Khe nối mảnh giữa 2 ô kề nhau trong cùng một khối (nhìn gọn mà vẫn biết rõ khối dính liền)
      ctx.strokeStyle = 'rgba(0, 0, 0, 0.22)';
      ctx.lineWidth = 1;
      if (rt) {
        ctx.beginPath();
        ctx.moveTo(x1, y0);
        ctx.lineTo(x1, y1);
        ctx.stroke();
      }
      if (dn) {
        ctx.beginPath();
        ctx.moveTo(x0, y1);
        ctx.lineTo(x1, y1);
        ctx.stroke();
      }
    }

    // --- MỚI Ở CHẶNG 4 (Màn 5): Vẽ lõi màu bên trong cho Khối 2 lớp (`innerColor`) ---
    if (block.innerColor) {
      const innerTheme = COLOR_MAP[block.innerColor];
      const coreInset = Math.max(9, Math.round(this.cellSize * 0.2));
      const coreRad = 6;

      // Viền trắng mảnh tách biệt rõ lớp vỏ ngoài với lõi màu bên trong
      ctx.fillStyle = 'rgba(255, 255, 255, 0.92)';
      for (const [dx, dy] of block.cells) {
        const up = has(dx, dy - 1);
        const dn = has(dx, dy + 1);
        const lf = has(dx - 1, dy);
        const rt = has(dx + 1, dy);
        const x0 = ox + (drawX + dx) * this.cellSize + (lf ? -0.5 : coreInset - 2);
        const y0 = oy + (drawY + dy) * this.cellSize + (up ? -0.5 : coreInset - 2);
        const x1 = ox + (drawX + dx + 1) * this.cellSize - (rt ? -0.5 : coreInset - 2);
        const y1 = oy + (drawY + dy + 1) * this.cellSize - (dn ? -0.5 : coreInset - 2);
        ctx.beginPath();
        ctx.roundRect(x0, y0, x1 - x0, y1 - y0, [
          !up && !lf ? coreRad + 1 : 0,
          !up && !rt ? coreRad + 1 : 0,
          !dn && !rt ? coreRad + 1 : 0,
          !dn && !lf ? coreRad + 1 : 0,
        ]);
        ctx.fill();
      }

      // Lõi bên trong cũng cắt vát nhẹ đồng bộ phong cách kim cương
      for (const [dx, dy] of block.cells) {
        const up = has(dx, dy - 1);
        const dn = has(dx, dy + 1);
        const lf = has(dx - 1, dy);
        const rt = has(dx + 1, dy);
        const x0 = ox + (drawX + dx) * this.cellSize + (lf ? -0.5 : coreInset);
        const y0 = oy + (drawY + dy) * this.cellSize + (up ? -0.5 : coreInset);
        const x1 = ox + (drawX + dx + 1) * this.cellSize - (rt ? -0.5 : coreInset);
        const y1 = oy + (drawY + dy + 1) * this.cellSize - (dn ? -0.5 : coreInset);
        const cg = ctx.createLinearGradient(x0, y0, x1, y1);
        cg.addColorStop(0, innerTheme.faceLight);
        cg.addColorStop(1, innerTheme.fill);
        ctx.fillStyle = cg;
        ctx.beginPath();
        ctx.roundRect(x0, y0, x1 - x0, y1 - y0, [
          !up && !lf ? coreRad : 0,
          !up && !rt ? coreRad : 0,
          !dn && !rt ? coreRad : 0,
          !dn && !lf ? coreRad : 0,
        ]);
        ctx.fill();
      }
    }

    // --- MỚI Ở CHẶNG 4 (Màn 4): Lớp kính băng giá phủ lên khối đóng băng (`ice > 0`) ---
    if (block.ice > 0) {
      ctx.fillStyle = 'rgba(186, 230, 253, 0.54)';
      ctx.fillRect(
        ox + (drawX - 1) * this.cellSize,
        oy + (drawY - 1) * this.cellSize,
        (this.board.cols + 2) * this.cellSize,
        (this.board.rows + 2) * this.cellSize
      );

      // Các vệt ánh tinh thể chéo màu trắng trên từng ô băng
      ctx.strokeStyle = 'rgba(255, 255, 255, 0.78)';
      ctx.lineWidth = 2;
      ctx.lineCap = 'round';
      for (const [dx, dy] of block.cells) {
        const bx = ox + (drawX + dx) * this.cellSize;
        const by = oy + (drawY + dy) * this.cellSize;
        const s = this.cellSize;
        ctx.beginPath();
        ctx.moveTo(bx + s * 0.18, by + s * 0.36);
        ctx.lineTo(bx + s * 0.36, by + s * 0.18);
        ctx.moveTo(bx + s * 0.64, by + s * 0.82);
        ctx.lineTo(bx + s * 0.82, by + s * 0.64);
        ctx.stroke();
      }
    }

    ctx.restore(); // Kết thúc clip

    // --- MỚI Ở CHẶNG 4 (Màn 3): Vẽ mũi tên khóa trục nổi 3D có hiệu ứng nhịp thở & ánh sáng lướt ---
    if (block.axis !== 'any') {
      const pos = this.getBestOverlayCenter(block, drawX, drawY);
      const bounds = getBlockBounds(block, 0, 0);
      const spanCells = block.axis === 'horizontal' ? bounds.width : bounds.height;
      const blockedWarn = isDragged ? this.axisBlockedStrength : 0;
      this.drawAxisBadge(pos.x, pos.y, block.axis, spanCells, nowMs, isDragged, blockedWarn);
    }

    // --- MỚI Ở CHẶNG 4 (Màn 4): Huy hiệu băng tinh thể + số đếm nổi 3D ---
    if (block.ice > 0) {
      const pos = this.getBestOverlayCenter(block, drawX, drawY);
      this.drawIceBadge(pos.x, pos.y, block.ice);
    }

    // 3. Viền phát sáng nhẹ quanh chu vi ngoài của khối khi đang được cầm kéo
    if (isDragged) {
      ctx.save();
      ctx.strokeStyle = theme.bevelTop;
      ctx.lineWidth = 2.4;
      for (const [dx, dy] of block.cells) {
        const up = has(dx, dy - 1);
        const dn = has(dx, dy + 1);
        const lf = has(dx - 1, dy);
        const rt = has(dx + 1, dy);
        const x0 = ox + (drawX + dx) * this.cellSize + (lf ? 0 : outerPad);
        const y0 = oy + (drawY + dy) * this.cellSize + (up ? 0 : outerPad);
        const x1 = ox + (drawX + dx + 1) * this.cellSize - (rt ? 0 : outerPad);
        const y1 = oy + (drawY + dy + 1) * this.cellSize - (dn ? 0 : outerPad);
        ctx.beginPath();
        if (!up) {
          ctx.moveTo(x0, y0);
          ctx.lineTo(x1, y0);
        }
        if (!dn) {
          ctx.moveTo(x0, y1);
          ctx.lineTo(x1, y1);
        }
        if (!lf) {
          ctx.moveTo(x0, y0);
          ctx.lineTo(x0, y1);
        }
        if (!rt) {
          ctx.moveTo(x1, y0);
          ctx.lineTo(x1, y1);
        }
        ctx.stroke();
      }
      ctx.restore();
    }

    ctx.restore();
  }

  /**
   * Tìm tâm đẹp nhất để đặt huy hiệu (↔, ↕ hoặc ❄N):
   * - Với khối chữ nhật (2×1, 1×2, 3×1): đặt chính giữa hình chữ nhật
   * - Với khối chữ L (tâm hình học nằm ngoài khối): chọn ô gần tâm nhất nằm BÊN TRONG khối!
   */
  private getBestOverlayCenter(
    block: Block,
    drawX: number,
    drawY: number
  ): { x: number; y: number } {
    let avgX = 0;
    let avgY = 0;
    for (const [dx, dy] of block.cells) {
      avgX += dx;
      avgY += dy;
    }
    avgX /= block.cells.length;
    avgY /= block.cells.length;

    const bounds = getBlockBounds(block, 0, 0);
    const isRect = block.cells.length === bounds.width * bounds.height;
    let targetX = avgX;
    let targetY = avgY;

    if (!isRect) {
      let bestDist = Infinity;
      for (const [dx, dy] of block.cells) {
        const d = Math.hypot(dx - avgX, dy - avgY);
        if (d < bestDist) {
          bestDist = d;
          targetX = dx;
          targetY = dy;
        }
      }
    }

    return {
      x: this.boardOriginX + (drawX + targetX + 0.5) * this.cellSize,
      y: this.boardOriginY + (drawY + targetY + 0.5) * this.cellSize,
    };
  }

  /**
   * Vẽ mũi tên 2 chiều đúc nổi 3D có hiệu ứng chuyển động sống động:
   * - Nhịp giãn ra / thu vào êm ái dọc theo trục trượt (nhanh và rộng hơn khi đang cầm kéo)
   * - Dải ánh sáng bóng (sheen) chạy lướt định kỳ dọc thân mũi tên
   * - Phát sáng vàng-trắng cảnh báo nếu người chơi cố kéo lệch khỏi trục cho phép
   */
  private drawAxisBadge(
    cx: number,
    cy: number,
    axis: 'horizontal' | 'vertical',
    spanCells: number,
    nowMs: number,
    isDragged: boolean,
    blockedWarn: number
  ): void {
    const { ctx } = this;

    // Nhịp giãn hai đầu mũi tên theo thời gian để người chơi cảm nhận rõ chiều trượt
    const freq = isDragged ? 0.011 : 0.0042;
    const amp = isDragged ? 4.2 : 2.2;
    const stretch = Math.sin(nowMs * freq) * amp;

    const baseTip = this.cellSize * (spanCells >= 3 ? 0.66 : spanCells >= 2 ? 0.44 : 0.29);
    const tipX = baseTip + stretch;
    const headLen = this.cellSize * 0.19;
    const headHalfW = this.cellSize * 0.16;
    const shaftHalfW = this.cellSize * 0.062;
    const neckX = Math.max(2, tipX - headLen);

    const traceDoubleArrow = () => {
      ctx.beginPath();
      ctx.moveTo(tipX, 0);
      ctx.lineTo(neckX, -headHalfW);
      ctx.lineTo(neckX, -shaftHalfW);
      ctx.lineTo(-neckX, -shaftHalfW);
      ctx.lineTo(-neckX, -headHalfW);
      ctx.lineTo(-tipX, 0);
      ctx.lineTo(-neckX, headHalfW);
      ctx.lineTo(-neckX, shaftHalfW);
      ctx.lineTo(neckX, shaftHalfW);
      ctx.lineTo(neckX, headHalfW);
      ctx.closePath();
    };

    ctx.save();
    ctx.translate(cx, cy);
    if (axis === 'vertical') ctx.rotate(Math.PI / 2);

    // 1. Đế bóng đổ nhẹ tạo cảm giác mũi tên khắc nổi lên mặt khối
    ctx.save();
    ctx.translate(0, 2.2);
    traceDoubleArrow();
    ctx.fillStyle = 'rgba(15, 23, 42, 0.48)';
    ctx.fill();
    ctx.restore();

    // 2. Thân mũi tên đặc màu trắng ngọc trai (rực sáng vàng-trắng nếu kéo sai trục hoặc đang cầm kéo)
    ctx.save();
    if (isDragged || blockedWarn > 0.05) {
      ctx.shadowColor = blockedWarn > 0.1 ? '#fde047' : '#ffffff';
      ctx.shadowBlur = 10 + blockedWarn * 14;
    }
    traceDoubleArrow();
    const grad = ctx.createLinearGradient(0, -headHalfW, 0, headHalfW);
    grad.addColorStop(0, '#ffffff');
    grad.addColorStop(0.6, blockedWarn > 0.15 ? '#fef08a' : '#f1f5f9');
    grad.addColorStop(1, blockedWarn > 0.15 ? '#facc15' : '#cbd5e1');
    ctx.fillStyle = grad;
    ctx.fill();

    // 3. Dải ánh sáng lướt (specular sheen) chạy từ trái sang phải dọc mũi tên mỗi 2 giây
    ctx.save();
    traceDoubleArrow();
    ctx.clip();
    const sweepCycle = ((nowMs * 0.00055) % 1 + 1) % 1; // 0..1
    const sheenX = -tipX * 1.4 + sweepCycle * (tipX * 2.8);
    const sheenGrad = ctx.createLinearGradient(sheenX - 16, -headHalfW, sheenX + 16, headHalfW);
    sheenGrad.addColorStop(0, 'rgba(255, 255, 255, 0)');
    sheenGrad.addColorStop(0.5, 'rgba(255, 255, 255, 0.92)');
    sheenGrad.addColorStop(1, 'rgba(255, 255, 255, 0)');
    ctx.fillStyle = sheenGrad;
    ctx.fillRect(-tipX - 4, -headHalfW - 4, (tipX + 4) * 2, (headHalfW + 4) * 2);
    ctx.restore();

    ctx.strokeStyle = blockedWarn > 0.15 ? 'rgba(161, 98, 7, 0.7)' : 'rgba(15, 23, 42, 0.42)';
    ctx.lineWidth = 2;
    ctx.lineJoin = 'round';
    ctx.stroke();
    ctx.restore();

    ctx.restore();
  }

  /**
   * Vẽ huy hiệu băng tinh thể cao cấp cho khối đóng băng (`ice > 0`):
   * - Viên ngọc băng xanh ngọc bo tròn có ánh sáng phản chiếu phía trên
   * - Bông tuyết vector 6 cánh vẽ thủ công sắc nét (không bị xấu theo font emoji hệ điều hành)
   * - Con số đếm font bo tròn đậm (Fredoka) có viền tối nổi khối cực bắt mắt
   */
  private drawIceBadge(cx: number, cy: number, count: number): void {
    const { ctx } = this;
    const bw = Math.max(46, Math.round(this.cellSize * 0.78));
    const bh = Math.max(28, Math.round(this.cellSize * 0.48));
    const rad = bh / 2;

    ctx.save();
    ctx.translate(cx, cy);

    // 1. Bóng đổ mềm dưới huy hiệu
    ctx.save();
    ctx.shadowColor = 'rgba(2, 6, 23, 0.65)';
    ctx.shadowBlur = 10;
    ctx.shadowOffsetY = 3;
    const bgGrad = ctx.createLinearGradient(0, -bh / 2, 0, bh / 2);
    bgGrad.addColorStop(0, '#0ea5e9');
    bgGrad.addColorStop(0.55, '#0369a1');
    bgGrad.addColorStop(1, '#0c4a6e');
    ctx.fillStyle = bgGrad;
    ctx.beginPath();
    ctx.roundRect(-bw / 2, -bh / 2, bw, bh, rad);
    ctx.fill();
    ctx.restore();

    // 2. Dải phản chiếu bóng kính ở nửa trên huy hiệu
    ctx.save();
    ctx.beginPath();
    ctx.roundRect(-bw / 2 + 2, -bh / 2 + 2, bw - 4, bh * 0.45, rad);
    const gloss = ctx.createLinearGradient(0, -bh / 2, 0, 0);
    gloss.addColorStop(0, 'rgba(255, 255, 255, 0.45)');
    gloss.addColorStop(1, 'rgba(255, 255, 255, 0.04)');
    ctx.fillStyle = gloss;
    ctx.fill();
    ctx.restore();

    // 3. Viền băng xanh trắng phát sáng
    ctx.strokeStyle = '#bae6fd';
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.roundRect(-bw / 2, -bh / 2, bw, bh, rad);
    ctx.stroke();

    // 4. Bông tuyết vector 6 cánh sắc nét bên trái huy hiệu
    const snowX = -bw * 0.21;
    const snowR = bh * 0.31;
    ctx.save();
    ctx.translate(snowX, 0);
    ctx.strokeStyle = '#e0f2fe';
    ctx.lineWidth = 1.8;
    ctx.lineCap = 'round';
    for (let i = 0; i < 6; i++) {
      ctx.save();
      ctx.rotate((i * Math.PI) / 3);
      ctx.beginPath();
      ctx.moveTo(0, 0);
      ctx.lineTo(0, -snowR);
      // 2 nhánh chữ V nhỏ trên mỗi cánh bông tuyết
      ctx.moveTo(-snowR * 0.28, -snowR * 0.62);
      ctx.lineTo(0, -snowR * 0.42);
      ctx.lineTo(snowR * 0.28, -snowR * 0.62);
      ctx.stroke();
      ctx.restore();
    }
    ctx.restore();

    // 5. Con số đếm nổi 3D sắc nét bên phải huy hiệu
    const numX = bw * 0.17;
    const fontSize = Math.max(16, Math.round(bh * 0.72));
    ctx.font = `700 ${fontSize}px 'Fredoka', system-ui, sans-serif`;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';

    // Viền tối bao quanh con số giúp sắc nét và nổi bật tuyệt đối
    ctx.strokeStyle = 'rgba(7, 25, 48, 0.85)';
    ctx.lineWidth = 3.5;
    ctx.lineJoin = 'round';
    ctx.strokeText(String(count), numX, 1);

    // Chữ số trắng tuyết chuyển sắc nhẹ
    const numGrad = ctx.createLinearGradient(0, -fontSize / 2, 0, fontSize / 2);
    numGrad.addColorStop(0, '#ffffff');
    numGrad.addColorStop(1, '#e0f2fe');
    ctx.fillStyle = numGrad;
    ctx.fillText(String(count), numX, 1);

    ctx.restore();
  }
}

function clamp(v: number, min: number, max: number): number {
  return Math.max(min, Math.min(max, v));
}
