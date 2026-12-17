import './style.css';
import { createBoardFromLevel } from './core/rules.ts';
import { formatSolverMove, solveBoard } from './core/solver.ts';
import { AxisConstraint, BlockColor, GateEdge, LevelData, SolveResult } from './core/types.ts';
import { validateLevelData } from './core/validator.ts';
import { DiscoBackground } from './game/discoBg.ts';
import { BlockOutGame, HudState } from './game/game.ts';

/**
 * ĐIỂM VÀO CHẶNG 5:
 * Nối toàn bộ game với công cụ A* Solver (Kiểm màn, Gợi ý 1 nước, Tự động giải)
 * và bảng sửa/dán JSON trực tiếp (kèm nút tải mẫu Màn 6 để demo ngay tại buổi phỏng vấn!).
 */

interface LevelManifest {
  levels: string[];
}

/** Kỷ lục cá nhân cho từng màn (lưu trong localStorage để hiển thị ở mục Thành tích) */
interface LevelRecord {
  stars: number;
  bestMoves: number;
  bestTimeSec: number;
}

const SAMPLE_LEVEL_6: LevelData = {
  id: 'level-06-disco',
  name: 'Bữa tiệc Disco',
  lesson: 'Màn 6 mở rộng 6×6: 8 khối 7 sắc cầu vồng kết hợp tường chéo, khóa trục, đóng băng & 2 khối 2 lớp màu!',
  cols: 6,
  rows: 6,
  timeLimit: 130,
  walls: [[2, 1], [3, 4]],
  gates: [
    { edge: 'top', start: 0, length: 1, color: 'green' },
    { edge: 'top', start: 3, length: 2, color: 'red' },
    { edge: 'right', start: 0, length: 2, color: 'cyan' },
    { edge: 'right', start: 2, length: 1, color: 'purple' },
    { edge: 'right', start: 3, length: 1, color: 'yellow' },
    { edge: 'right', start: 5, length: 1, color: 'red' },
    { edge: 'bottom', start: 1, length: 2, color: 'blue' },
    { edge: 'bottom', start: 4, length: 1, color: 'orange' },
    { edge: 'left', start: 0, length: 2, color: 'cyan' },
    { edge: 'left', start: 2, length: 1, color: 'yellow' },
  ],
  blocks: [
    { id: 'R1', color: 'red', innerColor: 'yellow', x: 0, y: 0, cells: [[0, 0], [1, 0]], axis: 'any', ice: 0 },
    { id: 'O1', color: 'orange', innerColor: null, x: 4, y: 0, cells: [[0, 0], [0, 1]], axis: 'vertical', ice: 0 },
    { id: 'C1', color: 'cyan', innerColor: null, x: 4, y: 2, cells: [[0, 0], [1, 0], [1, 1]], axis: 'any', ice: 0 },
    { id: 'G1', color: 'green', innerColor: null, x: 0, y: 2, cells: [[0, 0], [0, 1]], axis: 'vertical', ice: 0 },
    { id: 'Y1', color: 'yellow', innerColor: null, x: 1, y: 3, cells: [[0, 0], [1, 0]], axis: 'horizontal', ice: 1 },
    { id: 'P1', color: 'purple', innerColor: 'cyan', x: 2, y: 2, cells: [[0, 0], [1, 0]], axis: 'any', ice: 2 },
    { id: 'B1', color: 'blue', innerColor: null, x: 0, y: 4, cells: [[0, 0], [0, 1], [1, 1]], axis: 'any', ice: 3 },
    { id: 'R2', color: 'red', innerColor: null, x: 2, y: 5, cells: [[0, 0], [1, 0]], axis: 'horizontal', ice: 0 },
  ],
};

const BLANK_STARTER_LEVEL: LevelData = {
  id: 'level-06-tu-tao',
  name: 'Màn tự tạo',
  lesson: 'Tự thiết kế màn chơi của riêng bạn bằng công cụ bên phải rồi kiểm chứng bằng A* Solver!',
  cols: 5,
  rows: 5,
  timeLimit: 75,
  walls: [],
  gates: [
    { edge: 'right', start: 1, length: 2, color: 'red' },
    { edge: 'bottom', start: 1, length: 2, color: 'blue' },
  ],
  blocks: [
    { id: 'R1', color: 'red', innerColor: null, x: 0, y: 1, cells: [[0, 0], [1, 0]], axis: 'any', ice: 0 },
    { id: 'B1', color: 'blue', innerColor: null, x: 2, y: 0, cells: [[0, 0], [0, 1]], axis: 'any', ice: 0 },
  ],
};

const BLOCK_SHAPES: Record<string, Array<[number, number]>> = {
  '1x1': [[0, 0]],
  '2x1': [[0, 0], [1, 0]],
  '1x2': [[0, 0], [0, 1]],
  L: [[0, 0], [0, 1], [1, 1]],
  '2x2': [[0, 0], [1, 0], [0, 1], [1, 1]],
};

function formatTime(sec: number): string {
  const s = Math.max(0, Math.ceil(sec));
  const m = Math.floor(s / 60);
  const r = s % 60;
  return `${String(m).padStart(2, '0')}:${String(r).padStart(2, '0')}`;
}

async function bootstrap(): Promise<void> {
  const app = document.getElementById('app')!;
  app.classList.add('in-splash', 'in-intro');
  app.innerHTML = `
    <!-- NỀN SÂN KHẤU DISCO CHUNG CHO CẢ MÀN HÌNH SPLASH, MENU & TRONG MÀN CHƠI -->
    <canvas class="disco-bg-canvas" id="disco-canvas" aria-hidden="true"></canvas>

    <!-- 0. MÀN HÌNH SPLASH INTRO LÚC MỚI MỞ GAME (CHỈ LOGO GAME + TÊN BLOCK OUT!) -->
    <section class="intro-splash" id="intro-splash" aria-label="Màn hình khởi động">
      <div class="intro-rays" aria-hidden="true"></div>
      <div class="intro-sparkles" aria-hidden="true">
        <span class="isp i1">✦</span>
        <span class="isp i2">★</span>
        <span class="isp i3">✦</span>
        <span class="isp i4">★</span>
        <span class="isp i5">✦</span>
        <span class="isp i6">★</span>
      </div>

      <div class="intro-stage">
        <div class="intro-logo-wrap">
          <div class="intro-ring ring-1" aria-hidden="true"></div>
          <div class="intro-ring ring-2" aria-hidden="true"></div>
          <div class="intro-emblem" aria-hidden="true">
            <span class="jewel red ij-1"></span>
            <span class="jewel yellow ij-2"></span>
            <span class="jewel green ij-3"></span>
            <span class="jewel blue ij-4"></span>
          </div>
        </div>

        <h1 class="intro-title" aria-label="Block Out!"><span class="t-red">B</span><span class="t-orange">L</span><span class="t-yellow">O</span><span class="t-green">C</span><span class="t-cyan">K</span><span class="t-space"></span><span class="t-blue">O</span><span class="t-purple">U</span><span class="t-red">T</span><span class="t-yellow">!</span></h1>
      </div>
    </section>

    <!-- MÀN HÌNH CHỜ / TITLE SCREEN -->
    <section class="splash-screen" id="splash-screen" aria-label="Màn hình chờ">
      <div class="splash-card">
        <div class="splash-emblem" aria-hidden="true">
          <span class="jewel red"></span>
          <span class="jewel yellow"></span>
          <span class="jewel green"></span>
          <span class="jewel blue"></span>
        </div>

        <h1 class="splash-title"><span class="t-red">B</span><span class="t-orange">L</span><span class="t-yellow">O</span><span class="t-green">C</span><span class="t-cyan">K</span><span class="t-space"></span><span class="t-blue">O</span><span class="t-purple">U</span><span class="t-red">T</span><span class="t-yellow">!</span></h1>
        <div class="splash-subtitle">COLOR SORT PUZZLE</div>

        <!-- Khối menu màn hình chờ (chuyển đổi mượt giữa 5 chế độ: Menu chính / Chọn màn / Âm thanh / Hướng dẫn / Thành tích) -->
        <div class="splash-ready" id="splash-ready">
          <!-- 1. Menu chính: Chơi ngay + Âm thanh + Hướng dẫn + Thành tích -->
          <div class="splash-view" id="splash-view-home">
            <button class="btn-play-hero" id="btn-splash-play">▶ CHƠI NGAY</button>
            <div class="splash-menu-row">
              <button class="btn-menu-tile" id="btn-splash-audio">
                <span class="tile-icon">🔊</span>
                <strong>Âm thanh</strong>
                <small id="splash-audio-summary">Nhạc &amp; Hiệu ứng</small>
              </button>
              <button class="btn-menu-tile" id="btn-splash-guide">
                <span class="tile-icon">📖</span>
                <strong>Hướng dẫn</strong>
                <small>Luật chơi &amp; Mẹo</small>
              </button>
              <button class="btn-menu-tile" id="btn-splash-records">
                <span class="tile-icon">🏆</span>
                <strong>Thành tích</strong>
                <small id="splash-records-summary">0/5 màn · 0 ★</small>
              </button>
            </div>
            <div class="autoplay-hint hidden" id="autoplay-hint">
              🎵 Nhấn bất kỳ đâu trên màn hình để bật nhạc nền
            </div>
          </div>

          <!-- 2. Chọn màn chơi (CHỈ hiện ra sau khi bấm CHƠI NGAY) -->
          <div class="splash-view hidden" id="splash-view-levels">
            <div class="subview-header">
              <h3>Chọn màn chơi</h3>
              <button class="btn btn-sm" id="btn-levels-back">← Quay lại</button>
            </div>
            <p class="splash-levels-label" id="splash-progress">Chọn một màn để bắt đầu:</p>
            <div class="splash-levels-grid" id="splash-levels"></div>
          </div>

          <!-- 3. Cài đặt âm thanh -->
          <div class="splash-view hidden" id="splash-view-audio">
            <div class="subview-header">
              <h3>🔊 Cài đặt âm thanh</h3>
              <button class="btn btn-sm" id="btn-audio-back">← Quay lại</button>
            </div>
            <div class="audio-settings-list">
              <div class="audio-row">
                <div>
                  <strong>🎵 Nhạc nền (BGM)</strong>
                  <small>Giai điệu puzzle vui nhộn 124 BPM</small>
                </div>
                <button class="btn btn-sm" id="btn-splash-bgm">Đang bật</button>
              </div>
              <div class="audio-row">
                <div>
                  <strong>🔊 Hiệu ứng (SFX)</strong>
                  <small>Tiếng bấm nút, kéo khối, thoát cổng, vỡ băng</small>
                </div>
                <button class="btn btn-sm" id="btn-splash-sfx">Đang bật</button>
              </div>
            </div>
          </div>

          <!-- 4. Bảng thành tích cá nhân -->
          <div class="splash-view hidden" id="splash-view-records">
            <div class="subview-header">
              <h3>🏆 Thành tích của bạn</h3>
              <button class="btn btn-sm" id="btn-records-back">← Quay lại</button>
            </div>
            <div class="records-summary-grid" id="records-summary"></div>
            <div class="records-list" id="records-list"></div>
            <button class="btn btn-sm btn-exit" id="btn-reset-records" style="margin-top:10px;width:100%">
              🗑 Đặt lại thành tích
            </button>
          </div>

          <!-- 5. Hướng dẫn cách chơi & cơ chế 5 màn -->
          <div class="splash-view hidden" id="splash-view-guide">
            <div class="subview-header">
              <h3>📖 Hướng dẫn chơi</h3>
              <button class="btn btn-sm" id="btn-guide-back">← Quay lại</button>
            </div>
            <div class="guide-list">
              <div class="guide-item">
                <span class="guide-badge">🎯</span>
                <div>
                  <strong>Mục tiêu (Màn 1–5)</strong>
                  <p>Kéo từng khối màu trượt theo ô lưới vào <strong>đúng cổng cùng màu</strong> ở viền bảng trước khi hết giờ. Đồng hồ chỉ bắt đầu đếm khi bạn chạm khối đầu tiên.</p>
                </div>
              </div>
              <div class="guide-item">
                <span class="guide-badge">🧱</span>
                <div>
                  <strong>Tường cố định &amp; Khối chữ L (Màn 2)</strong>
                  <p>Khối phải vừa độ rộng cổng mới thoát được; hãy tạm dời các khối chắn đường sang góc trống để mở lối qua khe tường.</p>
                </div>
              </div>
              <div class="guide-item">
                <span class="guide-badge">↔</span>
                <div>
                  <strong>Khối khóa trục (Màn 3)</strong>
                  <p>Khối có mũi tên <strong>↔</strong> chỉ trượt ngang (thoát cổng trái/phải); <strong>↕</strong> chỉ trượt dọc (thoát cổng trên/dưới).</p>
                </div>
              </div>
              <div class="guide-item">
                <span class="guide-badge">❄</span>
                <div>
                  <strong>Khối đóng băng ❄N (Màn 4)</strong>
                  <p>Không thể kéo cho tới khi bạn giải thoát đủ <strong>N</strong> khối khác — mỗi lần thoát khối sẽ làm tan 1 nấc băng.</p>
                </div>
              </div>
              <div class="guide-item">
                <span class="guide-badge">▣</span>
                <div>
                  <strong>Khối 2 lớp màu (Màn 5)</strong>
                  <p>Đưa khối ra cổng khớp màu vỏ ngoài để tách vỏ (vẫn tính 1 lượt phá băng!), sau đó đưa lõi màu bên trong ra cổng tương ứng.</p>
                </div>
              </div>
              <div class="guide-shortcuts">
                <span><kbd>Z</kbd> Hoàn tác</span>
                <span><kbd>R</kbd> Chơi lại</span>
                <span><kbd>H</kbd> Gợi ý Solver</span>
                <span><kbd>Esc</kbd> Về Menu</span>
              </div>
            </div>
          </div>
        </div>
      </div>
    </section>

    <header class="topbar">
      <div class="brand">
        <button class="brand-home-btn" id="btn-home" title="Về màn hình chờ">
          <div class="brand-logo">B</div>
          <div style="text-align:left">
            <div class="brand-title">Block Out!</div>
            <div class="brand-sub">Color Sort Puzzle · Menu chính</div>
          </div>
        </button>
      </div>

      <div class="hud-bar">
        <div class="stat-pill stat-cyan" id="timer-pill">
          <span class="stat-label">Thời gian</span>
          <strong class="stat-value" id="hud-timer">00:00</strong>
        </div>
        <div class="stat-pill stat-pink">
          <span class="stat-label">Số bước</span>
          <strong class="stat-value" id="hud-moves">0</strong>
        </div>
        <div class="stat-pill stat-gold">
          <span class="stat-label">Còn lại</span>
          <strong class="stat-value" id="hud-remaining">0/0</strong>
        </div>
      </div>
    </header>

    <main class="workspace panel-collapsed" id="workspace">
      <section class="stage-column">
        <div class="lesson-banner lvl-theme-1" id="lesson-banner">
          <div class="lesson-badge">
            <span class="lesson-badge-icon" id="lesson-icon">✨</span>
            <span class="lesson-badge-num" id="lesson-num">MÀN 1</span>
          </div>
          <div class="lesson-info">
            <strong class="lesson-name" id="lesson-title">Đang tải...</strong>
            <span class="lesson-desc" id="lesson-text"></span>
          </div>
        </div>

        <div class="board-stage">
          <canvas id="game-canvas"></canvas>

          <div class="overlay hidden" id="end-overlay" role="dialog" aria-modal="true">
            <div class="overlay-sunburst" aria-hidden="true"></div>
            <div class="overlay-sparkles" aria-hidden="true">
              <span class="sp s1">✦</span>
              <span class="sp s2">★</span>
              <span class="sp s3">✦</span>
              <span class="sp s4">★</span>
              <span class="sp s5">✦</span>
              <span class="sp s6">★</span>
            </div>

            <div class="overlay-card" id="overlay-card">
              <div class="overlay-jewel-strip" aria-hidden="true">
                <span class="jewel red"></span>
                <span class="jewel yellow"></span>
                <span class="jewel green"></span>
                <span class="jewel blue"></span>
              </div>

              <div class="overlay-emblem" id="overlay-emblem" aria-hidden="true">🏆</div>

              <h2 class="overlay-headline" id="overlay-badge">CHIẾN THẮNG!</h2>
              <div class="overlay-level-pill" id="overlay-title">Màn 1 · Khởi động</div>

              <div class="overlay-stars" id="overlay-stars" aria-label="Đánh giá sao"></div>

              <div class="overlay-stats" id="overlay-stats"></div>
              <div class="overlay-callout" id="overlay-desc"></div>

              <div class="overlay-actions" id="overlay-actions">
                <button class="btn-overlay-hero" id="btn-overlay-next">▶ MÀN TIẾP THEO</button>
                <div class="overlay-sub-actions">
                  <button class="btn-overlay-sub btn-sub-retry" id="btn-overlay-restart">↻ Chơi lại</button>
                  <button class="btn-overlay-sub btn-sub-exit" id="btn-overlay-exit">← Chọn màn</button>
                </div>
              </div>
            </div>
          </div>
        </div>

        <div class="controls">
          <button class="ctrl-btn ctrl-exit" id="btn-exit" title="Thoát về màn hình chờ (Esc)">← Thoát</button>
          <button class="ctrl-btn ctrl-undo" id="btn-undo" title="Phím Z">↶ Hoàn tác</button>
          <button class="ctrl-btn ctrl-restart" id="btn-restart" title="Phím R">↻ Chơi lại</button>
          <button class="ctrl-btn ctrl-hint" id="btn-hint" title="Phím H">💡 Gợi ý</button>
          <button class="ctrl-btn ctrl-bgm" id="btn-bgm">🎵 Nhạc nền</button>
          <button class="ctrl-btn ctrl-sfx" id="btn-mute">🔊 Hiệu ứng</button>
          <button class="ctrl-btn ctrl-solver" id="btn-toggle-panel">🛠 Hiện Solver</button>
        </div>

        <div class="legend-bar">
          <span>↔ / ↕ Khóa trục</span>
          <span>❄N Băng (thoát N khối để tan)</span>
          <span>▣ Khối 2 lớp màu (thoát vỏ ngoài trước)</span>
        </div>

        <div class="status-bar" id="status-bar">Đang tải dữ liệu màn chơi...</div>
      </section>

      <aside class="inspector-panel" id="inspector-panel">
        <div class="panel-tabs">
          <button class="panel-tab active" data-tab="solver">A* Solver (Kiểm màn)</button>
          <button class="panel-tab" data-tab="json">JSON Màn chơi</button>
        </div>

        <div class="panel-body">
          <div class="panel-section" id="tab-solver">
            <p class="panel-note">
              Tự kiểm tra màn có giải được không và tìm <strong>số bước tối thiểu</strong> bằng thuật toán A* kết hợp tỉa nhánh tối ưu.
            </p>

            <div class="solver-grid">
              <div class="solver-kv">
                <span>Khả năng giải</span>
                <strong id="solver-status">-</strong>
              </div>
              <div class="solver-kv">
                <span>Bước tối thiểu</span>
                <strong id="solver-optimal">-</strong>
              </div>
              <div class="solver-kv">
                <span>Trạng thái duyệt</span>
                <strong id="solver-states">-</strong>
              </div>
              <div class="solver-kv">
                <span>Thời gian chạy</span>
                <strong id="solver-ms">-</strong>
              </div>
            </div>

            <div class="solver-actions">
              <button class="btn btn-primary btn-sm" id="btn-run-solver">🔍 Kiểm tra ngay</button>
              <button class="btn btn-warn btn-sm" id="btn-autosolve">▶ Tự động giải</button>
            </div>

            <div class="solver-steps" id="solver-steps">
              Bấm <strong>Kiểm tra ngay</strong> để phân tích bàn cờ hiện tại.
            </div>
          </div>

          <div class="panel-section hidden" id="tab-json">
            <div class="studio-presets">
              <button class="studio-chip chip-disco" id="btn-json-sample6">🔥 Mẫu Màn 6 Disco</button>
              <button class="studio-chip chip-blank" id="btn-json-blank">🧩 Lưới trống 5×5</button>
              <button class="studio-chip chip-export" id="btn-json-export">📥 Tải .json</button>
            </div>

            <!-- Tinh chỉnh nhanh thông số màn chơi (tự đồng bộ 2 chiều với JSON) -->
            <div class="studio-card">
              <div class="studio-card-title">⚙ Thông số màn chơi</div>
              <div class="studio-row">
                <label class="studio-field studio-grow">
                  <span>Tên màn</span>
                  <input type="text" id="ed-name" placeholder="Tên màn..." />
                </label>
              </div>
              <div class="studio-grid-3">
                <label class="studio-field">
                  <span>Số cột</span>
                  <input type="number" id="ed-cols" min="4" max="7" value="6" />
                </label>
                <label class="studio-field">
                  <span>Số hàng</span>
                  <input type="number" id="ed-rows" min="4" max="7" value="6" />
                </label>
                <label class="studio-field">
                  <span>Giây</span>
                  <input type="number" id="ed-time" min="20" max="300" step="5" value="120" />
                </label>
              </div>
            </div>

            <!-- Thêm nhanh Khối / Cổng / Tường không cần gõ tay JSON -->
            <div class="studio-card">
              <div class="studio-card-title">🧱 Thêm nhanh khối màu</div>
              <div class="studio-grid-2">
                <label class="studio-field">
                  <span>Hình dáng</span>
                  <select id="ed-shape">
                    <option value="2x1">▬ Thanh ngang 2×1</option>
                    <option value="1x2">▮ Thanh dọc 1×2</option>
                    <option value="L">┗ Khối chữ L</option>
                    <option value="1x1">▪ Ô đơn 1×1</option>
                    <option value="2x2">◼ Khối vuông 2×2</option>
                  </select>
                </label>
                <label class="studio-field">
                  <span>Màu vỏ</span>
                  <select id="ed-color">
                    <option value="red">🔴 Đỏ</option>
                    <option value="blue">🔵 Xanh dương</option>
                    <option value="green">🟢 Xanh lá</option>
                    <option value="yellow">🟡 Vàng</option>
                    <option value="purple">🟣 Tím</option>
                    <option value="orange">🟠 Cam</option>
                    <option value="cyan">🩵 Xanh ngọc</option>
                  </select>
                </label>
                <label class="studio-field">
                  <span>Khóa trục</span>
                  <select id="ed-axis">
                    <option value="any">Tự do</option>
                    <option value="horizontal">↔ Chỉ ngang</option>
                    <option value="vertical">↕ Chỉ dọc</option>
                  </select>
                </label>
                <label class="studio-field">
                  <span>Lõi 2 lớp</span>
                  <select id="ed-inner">
                    <option value="">Không (1 lớp)</option>
                    <option value="red">🔴 Đỏ</option>
                    <option value="blue">🔵 Xanh dương</option>
                    <option value="green">🟢 Xanh lá</option>
                    <option value="yellow">🟡 Vàng</option>
                    <option value="purple">🟣 Tím</option>
                    <option value="orange">🟠 Cam</option>
                    <option value="cyan">🩵 Xanh ngọc</option>
                  </select>
                </label>
              </div>
              <div class="studio-row-bottom">
                <label class="studio-field" style="width:76px">
                  <span>❄ Băng</span>
                  <input type="number" id="ed-ice" min="0" max="6" value="0" />
                </label>
                <button class="studio-action-btn act-add-block" id="btn-ed-add-block">+ Thêm khối</button>
                <button class="studio-action-btn act-del" id="btn-ed-pop-block" title="Xóa khối vừa thêm">↩ Xóa khối</button>
              </div>
            </div>

            <div class="studio-card">
              <div class="studio-card-title">🚪 Thêm cổng màu &amp; tường thép</div>
              <div class="studio-grid-3">
                <label class="studio-field">
                  <span>Cạnh</span>
                  <select id="ed-gate-edge">
                    <option value="top">⬆ Trên</option>
                    <option value="bottom">⬇ Dưới</option>
                    <option value="left">⬅ Trái</option>
                    <option value="right">➡ Phải</option>
                  </select>
                </label>
                <label class="studio-field">
                  <span>Vị trí</span>
                  <input type="number" id="ed-gate-start" min="0" max="6" value="0" />
                </label>
                <label class="studio-field">
                  <span>Độ rộng</span>
                  <input type="number" id="ed-gate-len" min="1" max="3" value="2" />
                </label>
              </div>
              <div class="studio-row-bottom">
                <select id="ed-gate-color" class="studio-select-inline">
                  <option value="red">🔴 Đỏ</option>
                  <option value="blue">🔵 Xanh dương</option>
                  <option value="green">🟢 Xanh lá</option>
                  <option value="yellow">🟡 Vàng</option>
                  <option value="purple">🟣 Tím</option>
                  <option value="orange">🟠 Cam</option>
                  <option value="cyan">🩵 Xanh ngọc</option>
                </select>
                <button class="studio-action-btn act-add-gate" id="btn-ed-add-gate">+ Cổng</button>
                <button class="studio-action-btn act-add-wall" id="btn-ed-add-wall">+ Tường</button>
              </div>
            </div>

            <details class="studio-raw-details" open>
              <summary>📝 Mã JSON chi tiết (sửa trực tiếp tọa độ)</summary>
              <textarea class="json-editor" id="json-editor" spellcheck="false"></textarea>
            </details>

            <div class="solver-actions">
              <button class="btn btn-sm" id="btn-json-check">✓ Kiểm Solver</button>
              <button class="btn btn-primary btn-sm" id="btn-json-play">▶ Chơi thử ngay</button>
            </div>
            <button class="studio-save-btn" id="btn-json-add-list">
              ⭐ Lưu vào danh sách màn chơi
            </button>

            <div class="json-feedback" id="json-feedback">
              Sẵn sàng tạo &amp; kiểm chứng màn chơi mới bằng A* Solver.
            </div>
          </div>
        </div>
      </aside>
    </main>
  `;

  const introSplashEl = document.getElementById('intro-splash')!;
  const splashEl = document.getElementById('splash-screen')!;
  const discoCanvas = document.getElementById('disco-canvas') as HTMLCanvasElement;
  const discoBg = new DiscoBackground(discoCanvas);
  const splashReadyEl = document.getElementById('splash-ready')!;
  const splashViewHome = document.getElementById('splash-view-home')!;
  const splashViewLevels = document.getElementById('splash-view-levels')!;
  const splashViewAudio = document.getElementById('splash-view-audio')!;
  const splashViewGuide = document.getElementById('splash-view-guide')!;
  const splashViewRecords = document.getElementById('splash-view-records')!;
  const btnSplashPlay = document.getElementById('btn-splash-play') as HTMLButtonElement;
  const btnSplashAudio = document.getElementById('btn-splash-audio') as HTMLButtonElement;
  const btnSplashGuide = document.getElementById('btn-splash-guide') as HTMLButtonElement;
  const btnSplashRecords = document.getElementById('btn-splash-records') as HTMLButtonElement;
  const btnLevelsBack = document.getElementById('btn-levels-back') as HTMLButtonElement;
  const btnAudioBack = document.getElementById('btn-audio-back') as HTMLButtonElement;
  const btnGuideBack = document.getElementById('btn-guide-back') as HTMLButtonElement;
  const btnRecordsBack = document.getElementById('btn-records-back') as HTMLButtonElement;
  const btnResetRecords = document.getElementById('btn-reset-records') as HTMLButtonElement;
  const splashAudioSummaryEl = document.getElementById('splash-audio-summary')!;
  const splashRecordsSummaryEl = document.getElementById('splash-records-summary')!;
  const autoplayHintEl = document.getElementById('autoplay-hint')!;
  const splashProgressEl = document.getElementById('splash-progress')!;
  const splashLevelsEl = document.getElementById('splash-levels')!;
  const recordsSummaryEl = document.getElementById('records-summary')!;
  const recordsListEl = document.getElementById('records-list')!;
  const btnSplashBgm = document.getElementById('btn-splash-bgm') as HTMLButtonElement;
  const btnSplashSfx = document.getElementById('btn-splash-sfx') as HTMLButtonElement;
  const btnHome = document.getElementById('btn-home') as HTMLButtonElement;

  const workspaceEl = document.getElementById('workspace')!;
  const lessonBannerEl = document.getElementById('lesson-banner')!;
  const lessonIconEl = document.getElementById('lesson-icon')!;
  const lessonNumEl = document.getElementById('lesson-num')!;
  const lessonTitleEl = document.getElementById('lesson-title')!;
  const lessonTextEl = document.getElementById('lesson-text')!;
  const canvas = document.getElementById('game-canvas') as HTMLCanvasElement;
  const timerPill = document.getElementById('timer-pill')!;
  const hudTimer = document.getElementById('hud-timer')!;
  const hudMoves = document.getElementById('hud-moves')!;
  const hudRemaining = document.getElementById('hud-remaining')!;
  const statusBar = document.getElementById('status-bar')!;

  const btnExit = document.getElementById('btn-exit') as HTMLButtonElement;
  const btnUndo = document.getElementById('btn-undo') as HTMLButtonElement;
  const btnRestart = document.getElementById('btn-restart') as HTMLButtonElement;
  const btnHint = document.getElementById('btn-hint') as HTMLButtonElement;
  const btnBgm = document.getElementById('btn-bgm') as HTMLButtonElement;
  const btnMute = document.getElementById('btn-mute') as HTMLButtonElement;
  const btnTogglePanel = document.getElementById('btn-toggle-panel') as HTMLButtonElement;

  const endOverlay = document.getElementById('end-overlay')!;
  const overlayCard = document.getElementById('overlay-card')!;
  const overlayEmblem = document.getElementById('overlay-emblem')!;
  const overlayBadge = document.getElementById('overlay-badge')!;
  const overlayTitle = document.getElementById('overlay-title')!;
  const overlayStars = document.getElementById('overlay-stars')!;
  const overlayStats = document.getElementById('overlay-stats')!;
  const overlayDesc = document.getElementById('overlay-desc')!;
  const btnOverlayExit = document.getElementById('btn-overlay-exit') as HTMLButtonElement;
  const btnOverlayRestart = document.getElementById('btn-overlay-restart') as HTMLButtonElement;
  const btnOverlayNext = document.getElementById('btn-overlay-next') as HTMLButtonElement;

  const solverStatusEl = document.getElementById('solver-status')!;
  const solverOptimalEl = document.getElementById('solver-optimal')!;
  const solverStatesEl = document.getElementById('solver-states')!;
  const solverMsEl = document.getElementById('solver-ms')!;
  const solverStepsEl = document.getElementById('solver-steps')!;
  const btnRunSolver = document.getElementById('btn-run-solver') as HTMLButtonElement;
  const btnAutoSolve = document.getElementById('btn-autosolve') as HTMLButtonElement;

  const jsonEditor = document.getElementById('json-editor') as HTMLTextAreaElement;
  const btnJsonCheck = document.getElementById('btn-json-check') as HTMLButtonElement;
  const btnJsonPlay = document.getElementById('btn-json-play') as HTMLButtonElement;
  const btnJsonSample6 = document.getElementById('btn-json-sample6') as HTMLButtonElement;
  const btnJsonBlank = document.getElementById('btn-json-blank') as HTMLButtonElement;
  const btnJsonExport = document.getElementById('btn-json-export') as HTMLButtonElement;
  const btnJsonAddList = document.getElementById('btn-json-add-list') as HTMLButtonElement;
  const edName = document.getElementById('ed-name') as HTMLInputElement;
  const edCols = document.getElementById('ed-cols') as HTMLInputElement;
  const edRows = document.getElementById('ed-rows') as HTMLInputElement;
  const edTime = document.getElementById('ed-time') as HTMLInputElement;
  const edShape = document.getElementById('ed-shape') as HTMLSelectElement;
  const edColor = document.getElementById('ed-color') as HTMLSelectElement;
  const edAxis = document.getElementById('ed-axis') as HTMLSelectElement;
  const edInner = document.getElementById('ed-inner') as HTMLSelectElement;
  const edIce = document.getElementById('ed-ice') as HTMLInputElement;
  const btnEdAddBlock = document.getElementById('btn-ed-add-block') as HTMLButtonElement;
  const btnEdPopBlock = document.getElementById('btn-ed-pop-block') as HTMLButtonElement;
  const edGateEdge = document.getElementById('ed-gate-edge') as HTMLSelectElement;
  const edGateStart = document.getElementById('ed-gate-start') as HTMLInputElement;
  const edGateLen = document.getElementById('ed-gate-len') as HTMLInputElement;
  const edGateColor = document.getElementById('ed-gate-color') as HTMLSelectElement;
  const btnEdAddGate = document.getElementById('btn-ed-add-gate') as HTMLButtonElement;
  const btnEdAddWall = document.getElementById('btn-ed-add-wall') as HTMLButtonElement;
  const jsonFeedbackEl = document.getElementById('json-feedback')!;

  // 1. Tải toàn bộ màn chơi từ JSON trong lúc chạy màn hình Splash
  const levels: LevelData[] = [];
  const introStartMs = performance.now();
  try {
    const manifestRes = await fetch('./levels/index.json');
    if (!manifestRes.ok) throw new Error(`HTTP ${manifestRes.status}`);
    const manifest = (await manifestRes.json()) as LevelManifest;

    for (let i = 0; i < manifest.levels.length; i++) {
      const filename = manifest.levels[i];
      const res = await fetch(`./levels/${filename}`);
      if (!res.ok) continue;
      const raw = await res.json();
      const validation = validateLevelData(raw);
      if (!validation.valid) {
        console.error(`[Validator] ${filename}:`, validation.issues);
        continue;
      }
      levels.push(raw as LevelData);
    }
  } catch (err) {
    statusBar.textContent = `Lỗi tải dữ liệu màn: ${(err as Error).message}`;
    return;
  }

  if (levels.length === 0) {
    statusBar.textContent = 'Không tìm thấy màn chơi hợp lệ nào trong public/levels/.';
    return;
  }

  let currentIdx = 0;
  let isCustomLevel = false;
  let lastHud: HudState | null = null;
  let prevStatus: HudState['status'] = 'ready';
  const completedIds = new Set<string>();
  const records: Record<string, LevelRecord> = {};

  try {
    const savedDone = localStorage.getItem('blockout_completed');
    if (savedDone) {
      for (const id of JSON.parse(savedDone) as string[]) completedIds.add(id);
    }
    const savedRecs = localStorage.getItem('blockout_records');
    if (savedRecs) {
      Object.assign(records, JSON.parse(savedRecs) as Record<string, LevelRecord>);
    }
  } catch {
    // bỏ qua lỗi storage
  }

  const saveProgressStorage = () => {
    try {
      localStorage.setItem('blockout_completed', JSON.stringify([...completedIds]));
      localStorage.setItem('blockout_records', JSON.stringify(records));
    } catch {
      // bỏ qua lỗi storage
    }
  };

  const renderSolverResult = (res: SolveResult, heading = '') => {
    if (res.solvable) {
      solverStatusEl.textContent = '✓ Giải được';
      solverStatusEl.className = 'solver-ok';
      solverOptimalEl.textContent = `${res.optimalMoves} bước`;
    } else if (res.aborted) {
      solverStatusEl.textContent = '⚠ Quá giới hạn';
      solverStatusEl.className = 'solver-fail';
      solverOptimalEl.textContent = '-';
    } else {
      solverStatusEl.textContent = '✕ Vô nghiệm';
      solverStatusEl.className = 'solver-fail';
      solverOptimalEl.textContent = '-';
    }
    solverStatesEl.textContent = String(res.statesExplored);
    solverMsEl.textContent = `${res.elapsedMs}ms`;

    if (res.solvable && res.solution.length > 0) {
      const items = res.solution
        .map((m, idx) => `<li>${formatSolverMove(m, idx + 1).replace(/^\d+\.\s*/, '')}</li>`)
        .join('');
      solverStepsEl.innerHTML = `${heading ? `<div class="steps-head">${heading}</div>` : ''}<ol>${items}</ol>`;
    } else if (res.solvable) {
      solverStepsEl.textContent = 'Bàn cờ đã hoàn thành!';
    } else {
      solverStepsEl.textContent = 'Không có lời giải hợp lệ từ trạng thái này.';
    }
  };

  /** Bộ biểu tượng & chủ đề màu đồng bộ giữa Màn hình chọn màn và Tiêu đề màn */
  const LEVEL_VISUALS = [
    { icon: '✨', diff: 'Dễ', theme: 'lvl-theme-1' },
    { icon: '🧱', diff: 'Vừa', theme: 'lvl-theme-2' },
    { icon: '↔', diff: 'Khá', theme: 'lvl-theme-3' },
    { icon: '❄', diff: 'Khó', theme: 'lvl-theme-4' },
    { icon: '🔥', diff: 'Thử thách', theme: 'lvl-theme-5' },
  ];

  const game = new BlockOutGame(
    canvas,
    levels[0],
    (hud) => {
      lastHud = hud;
      const prefix = isCustomLevel ? 'Tùy chỉnh' : `Màn ${currentIdx + 1}`;
      const activeVis = isCustomLevel
        ? { icon: '🧪', theme: 'lvl-theme-custom' }
        : LEVEL_VISUALS[currentIdx % LEVEL_VISUALS.length];
      lessonBannerEl.className = `lesson-banner ${activeVis.theme}`;
      lessonIconEl.textContent = activeVis.icon;
      lessonNumEl.textContent = isCustomLevel ? 'TÙY CHỈNH' : `MÀN ${currentIdx + 1}`;
      lessonTitleEl.textContent = hud.levelName;
      lessonTextEl.textContent = hud.lesson;
      hudTimer.textContent = formatTime(hud.timeLeft);
      hudMoves.textContent = String(hud.moves);
      hudRemaining.textContent = `${hud.remainingBlocks}/${hud.totalBlocks}`;
      statusBar.textContent = hud.message;
      btnUndo.disabled = !hud.canUndo;
      btnBgm.textContent = hud.bgmMuted ? '🔇 Tắt nhạc' : '🎵 Nhạc nền';
      btnMute.textContent = hud.muted ? '🔇 Tắt SFX' : '🔊 Hiệu ứng';
      btnBgm.classList.toggle('is-muted', hud.bgmMuted);
      btnMute.classList.toggle('is-muted', hud.muted);
      btnSplashBgm.textContent = hud.bgmMuted ? '🔇 Đang tắt' : '🎵 Đang bật';
      btnSplashSfx.textContent = hud.muted ? '🔇 Đang tắt' : '🔊 Đang bật';
      btnSplashBgm.classList.toggle('btn-primary', !hud.bgmMuted);
      btnSplashSfx.classList.toggle('btn-primary', !hud.muted);
      splashAudioSummaryEl.textContent =
        hud.bgmMuted && hud.muted
          ? 'Đang tắt tất cả'
          : hud.bgmMuted
            ? 'Chỉ bật Hiệu ứng'
            : hud.muted
              ? 'Chỉ bật Nhạc nền'
              : 'Đang bật tất cả';
      btnAutoSolve.textContent = hud.autoSolving ? '⏹ Dừng giải' : '▶ Tự động giải';

      timerPill.classList.toggle('timer-danger', hud.status === 'playing' && hud.timeLeft <= 10);

      if (hud.status === 'won') {
        if (prevStatus !== 'won') {
          const opt = hud.initialOptimalMoves;
          const starCount =
            opt === null || hud.moves <= opt + 2 ? 3 : hud.moves <= opt + 6 ? 2 : 1;
          const timeUsed = Math.max(1, Math.round(hud.timeLimit - hud.timeLeft));
          const isFinalLevel = !isCustomLevel && currentIdx >= levels.length - 1;

          endOverlay.className = 'overlay win-mode';
          overlayCard.className = 'overlay-card win-mode';
          overlayEmblem.textContent = isFinalLevel ? '👑' : '🏆';
          overlayBadge.textContent = isFinalLevel ? 'PHÁ ĐẢO!' : 'CHIẾN THẮNG!';
          overlayTitle.textContent = `${prefix} · ${hud.levelName}`;

          // Dựng 3 ngôi sao 3D vòm cung bung lần lượt theo thứ tự
          overlayStars.innerHTML = [1, 2, 3]
            .map((n) => {
              const earned = n <= starCount;
              const cls = `star-slot star-${n}${earned ? ' earned' : ' empty'}`;
              return `<span class="${cls}">${earned ? '★' : '☆'}</span>`;
            })
            .join('');

          // 3 thẻ chỉ số neon Disco (Thời gian / Số bước / Tối ưu A*)
          overlayStats.innerHTML = `
            <div class="ov-stat ov-cyan">
              <span>⏱ Thời gian</span>
              <strong>${formatTime(timeUsed)}</strong>
            </div>
            <div class="ov-stat ov-pink">
              <span>👣 Số bước</span>
              <strong>${hud.moves}</strong>
            </div>
            <div class="ov-stat ov-gold">
              <span>⚡ Tối ưu A*</span>
              <strong>${opt !== null ? `${opt} bước` : '—'}</strong>
            </div>
          `;

          if (opt !== null && hud.moves <= opt) {
            overlayDesc.className = 'overlay-callout callout-perfect';
            overlayDesc.textContent = '✨ ĐỈNH CAO! Bạn đạt đúng số bước tối ưu A*!';
          } else if (starCount === 3) {
            overlayDesc.className = 'overlay-callout callout-great';
            overlayDesc.textContent = isFinalLevel
              ? '🎉 Xuất sắc! Bạn đã chinh phục trọn vẹn toàn bộ sàn Disco!'
              : '🎉 Quá mượt! Sẵn sàng khuấy đảo màn tiếp theo nào!';
          } else {
            overlayDesc.className = 'overlay-callout callout-tip';
            overlayDesc.textContent =
              opt !== null
                ? `💡 Mẹo: Có thể dọn sạch bảng chỉ với ${opt} bước để giành trọn 3 ★!`
                : '🎉 Hoàn thành màn chơi tùy chỉnh!';
          }

          btnOverlayRestart.className = 'btn-overlay-sub btn-sub-retry';
          btnOverlayRestart.textContent = '↻ Chơi lại';
          if (isCustomLevel) {
            btnOverlayNext.style.display = 'none';
          } else {
            btnOverlayNext.style.display = 'inline-flex';
            btnOverlayNext.textContent = isFinalLevel ? '🏆 XEM THÀNH TÍCH' : '▶ MÀN TIẾP THEO';
            btnOverlayNext.classList.toggle('is-final', isFinalLevel);
          }

          // Lưu kỷ lục cá nhân mới nhất cho bảng Thành tích
          if (!isCustomLevel) {
            completedIds.add(hud.levelId);
            const prev = records[hud.levelId];
            records[hud.levelId] = {
              stars: Math.max(prev?.stars ?? 0, starCount),
              bestMoves: prev ? Math.min(prev.bestMoves, hud.moves) : hud.moves,
              bestTimeSec: prev ? Math.min(prev.bestTimeSec, timeUsed) : timeUsed,
            };
            saveProgressStorage();
          }
        }
      } else if (hud.status === 'lost') {
        if (prevStatus !== 'lost') {
          endOverlay.className = 'overlay lose-mode';
          overlayCard.className = 'overlay-card lose-mode';
          overlayEmblem.textContent = '⏳';
          overlayBadge.textContent = 'HẾT GIỜ RỒI!';
          overlayTitle.textContent = `${prefix} · ${hud.levelName}`;

          overlayStars.innerHTML = [1, 2, 3]
            .map((n) => `<span class="star-slot star-${n} empty">☆</span>`)
            .join('');

          overlayStats.innerHTML = `
            <div class="ov-stat ov-coral">
              <span>⏱ Giới hạn</span>
              <strong>${formatTime(hud.timeLimit)}</strong>
            </div>
            <div class="ov-stat ov-pink">
              <span>👣 Đã đi</span>
              <strong>${hud.moves} bước</strong>
            </div>
            <div class="ov-stat ov-gold">
              <span>🧩 Còn lại</span>
              <strong>${hud.remainingBlocks}/${hud.totalBlocks}</strong>
            </div>
          `;

          overlayDesc.className = 'overlay-callout callout-lose';
          overlayDesc.textContent = `💪 Chỉ còn ${hud.remainingBlocks} khối nữa thôi — thử lại hoặc bấm Gợi ý (H) nhé!`;

          btnOverlayNext.style.display = 'none';
          btnOverlayRestart.className = 'btn-overlay-sub btn-sub-retry is-hero-retry';
          btnOverlayRestart.textContent = '↻ THỬ LẠI NGAY';
        }
      } else {
        endOverlay.classList.add('hidden');
      }
      prevStatus = hud.status;
    },
    (wonId) => {
      completedIds.add(wonId);
    }
  );

  const syncStudioFieldsFromLevel = (lvl: LevelData) => {
    edName.value = lvl.name;
    edCols.value = String(lvl.cols);
    edRows.value = String(lvl.rows);
    edTime.value = String(lvl.timeLimit);
  };

  const selectLevel = (idx: number) => {
    if (idx < 0 || idx >= levels.length) return;
    currentIdx = idx;
    isCustomLevel = false;
    const lvl = levels[idx];
    game.loadLevel(lvl);
    jsonEditor.value = JSON.stringify(lvl, null, 2);
    syncStudioFieldsFromLevel(lvl);
    renderSolverResult(game.solveCurrentBoard(), 'Phân tích từ trạng thái đầu màn:');
  };

  // Nút điều khiển chính
  btnUndo.addEventListener('click', () => game.undo());
  btnRestart.addEventListener('click', () => {
    game.restart();
    renderSolverResult(game.solveCurrentBoard(), 'Phân tích lại từ đầu màn:');
  });
  btnHint.addEventListener('click', () => {
    const res = game.requestHint();
    renderSolverResult(res, 'Lời giải từ trạng thái hiện tại:');
  });
  btnBgm.addEventListener('click', () => game.toggleBgm());
  btnMute.addEventListener('click', () => game.toggleMute());
  btnSplashBgm.addEventListener('click', () => game.toggleBgm());
  btnSplashSfx.addEventListener('click', () => game.toggleMute());

  // Gắn âm thanh bấm nút cho toàn bộ nút bấm trong ứng dụng (event delegation)
  app.addEventListener('click', (e) => {
    const btn = (e.target as HTMLElement | null)?.closest('button');
    if (!btn || btn.disabled) return;
    const isStartBtn =
      btn.id === 'btn-splash-play' ||
      btn.id === 'btn-overlay-next' ||
      btn.classList.contains('splash-lvl-btn');
    game.playButtonClick(isStartBtn ? 'start' : 'click');
  });

  const setSolverPanelOpen = (open: boolean) => {
    workspaceEl.classList.toggle('panel-collapsed', !open);
    btnTogglePanel.textContent = open ? '🛠 Ẩn Solver' : '🛠 Hiện Solver';
    btnTogglePanel.classList.toggle('is-active', open);
  };

  btnTogglePanel.addEventListener('click', () => {
    setSolverPanelOpen(workspaceEl.classList.contains('panel-collapsed'));
  });

  btnOverlayRestart.addEventListener('click', () => {
    game.restart();
    renderSolverResult(game.solveCurrentBoard(), 'Phân tích lại từ đầu màn:');
  });
  btnOverlayNext.addEventListener('click', () => {
    if (!isCustomLevel && currentIdx < levels.length - 1) {
      selectLevel(currentIdx + 1);
    } else {
      showSplash('records');
    }
  });

  // Chuyển Tab Solver / JSON
  const panelTabs = document.querySelectorAll<HTMLButtonElement>('.panel-tab');
  const tabSolver = document.getElementById('tab-solver')!;
  const tabJson = document.getElementById('tab-json')!;
  panelTabs.forEach((tab) => {
    tab.addEventListener('click', () => {
      panelTabs.forEach((t) => t.classList.remove('active'));
      tab.classList.add('active');
      tabSolver.classList.toggle('hidden', tab.dataset.tab !== 'solver');
      tabJson.classList.toggle('hidden', tab.dataset.tab !== 'json');
    });
  });

  // Nút trong Tab Solver
  btnRunSolver.addEventListener('click', () => {
    renderSolverResult(game.solveCurrentBoard(), 'Phân tích từ trạng thái hiện tại:');
  });
  btnAutoSolve.addEventListener('click', () => {
    if (lastHud?.autoSolving) {
      game.stopAutoSolve();
    } else {
      const res = game.startAutoSolve();
      renderSolverResult(res, 'Đang tự động chạy lời giải:');
    }
  });

  // Nút & Studio chỉnh sửa trực quan trong Tab JSON Màn chơi
  const parseEditorJson = (): LevelData | null => {
    try {
      return JSON.parse(jsonEditor.value) as LevelData;
    } catch (err) {
      jsonFeedbackEl.className = 'json-feedback err';
      jsonFeedbackEl.textContent = `❌ Lỗi cú pháp JSON: ${(err as Error).message}`;
      return null;
    }
  };

  const inspectEditorJson = (): { level: LevelData; solve: SolveResult } | null => {
    const parsed = parseEditorJson();
    if (!parsed) return null;

    const validation = validateLevelData(parsed);
    if (!validation.valid) {
      jsonFeedbackEl.className = 'json-feedback err';
      jsonFeedbackEl.innerHTML =
        '❌ Schema không hợp lệ:<br>' +
        validation.issues.map((i) => `• ${i.message}`).join('<br>');
      return null;
    }

    const level = parsed as LevelData;
    syncStudioFieldsFromLevel(level);
    const solve = solveBoard(createBoardFromLevel(level), { maxStates: 100_000 });
    if (solve.solvable) {
      jsonFeedbackEl.className = 'json-feedback ok';
      jsonFeedbackEl.innerHTML = `✅ Hợp lệ &amp; giải được! Tối ưu: <strong>${solve.optimalMoves} bước</strong> (${solve.statesExplored} trạng thái · ${solve.elapsedMs}ms)`;
    } else {
      jsonFeedbackEl.className = 'json-feedback err';
      jsonFeedbackEl.innerHTML = `❌ Schema hợp lệ nhưng màn <strong>VÔ NGHIỆM</strong> (đã duyệt ${solve.statesExplored} trạng thái trong ${solve.elapsedMs}ms).`;
    }
    return { level, solve };
  };

  const applyStudioMutation = (mutator: (lvl: LevelData) => string | void, autoPlay = true) => {
    const lvl = parseEditorJson();
    if (!lvl) return;
    const note = mutator(lvl);
    jsonEditor.value = JSON.stringify(lvl, null, 2);
    syncStudioFieldsFromLevel(lvl);
    const validation = validateLevelData(lvl);
    if (autoPlay && validation.valid) {
      isCustomLevel = true;
      game.loadLevel(lvl);
      const out = inspectEditorJson();
      if (out) {
        renderSolverResult(out.solve, 'Phân tích màn đang thiết kế:');
      }
      if (note && jsonFeedbackEl.classList.contains('ok')) {
        jsonFeedbackEl.innerHTML = `${note}<br>${jsonFeedbackEl.innerHTML}`;
      }
    } else {
      inspectEditorJson();
      if (note) {
        jsonFeedbackEl.innerHTML = `${note}<br>${jsonFeedbackEl.innerHTML}`;
      }
    }
  };

  const buildOccupiedSet = (lvl: LevelData): Set<string> => {
    const occ = new Set<string>();
    for (const [wx, wy] of lvl.walls ?? []) occ.add(`${wx},${wy}`);
    for (const b of lvl.blocks ?? []) {
      for (const [cx, cy] of b.cells) occ.add(`${b.x + cx},${b.y + cy}`);
    }
    return occ;
  };

  // Đồng bộ 3 ô thông số Tên màn / Cột / Hàng / Giây
  const syncBasicSettings = () => {
    applyStudioMutation((lvl) => {
      lvl.name = edName.value.trim() || 'Màn tùy chỉnh';
      lvl.cols = Math.max(4, Math.min(7, Number(edCols.value) || lvl.cols));
      lvl.rows = Math.max(4, Math.min(7, Number(edRows.value) || lvl.rows));
      lvl.timeLimit = Math.max(20, Math.min(300, Number(edTime.value) || lvl.timeLimit));
      // Giữ các cổng & tường nằm trong phạm vi kích thước lưới mới
      lvl.walls = (lvl.walls ?? []).filter(([x, y]) => x >= 0 && x < lvl.cols && y >= 0 && y < lvl.rows);
      lvl.gates = (lvl.gates ?? []).filter((g) => {
        const edgeMax = g.edge === 'top' || g.edge === 'bottom' ? lvl.cols : lvl.rows;
        return g.start >= 0 && g.start + g.length <= edgeMax;
      });
    });
  };
  edName.addEventListener('change', syncBasicSettings);
  edCols.addEventListener('change', syncBasicSettings);
  edRows.addEventListener('change', syncBasicSettings);
  edTime.addEventListener('change', syncBasicSettings);

  // Nút thêm khối màu tự tìm ô trống phù hợp trên bàn cờ
  btnEdAddBlock.addEventListener('click', () => {
    applyStudioMutation((lvl) => {
      const cells = BLOCK_SHAPES[edShape.value] ?? BLOCK_SHAPES['2x1'];
      const color = edColor.value as BlockColor;
      const axis = edAxis.value as AxisConstraint;
      const innerRaw = edInner.value;
      const innerColor = innerRaw && innerRaw !== color ? (innerRaw as BlockColor) : null;
      const ice = Math.max(0, Math.min(6, Number(edIce.value) || 0));
      const occ = buildOccupiedSet(lvl);

      let placed: { x: number; y: number } | null = null;
      outer: for (let y = 0; y < lvl.rows; y++) {
        for (let x = 0; x < lvl.cols; x++) {
          const fits = cells.every(
            ([cx, cy]) =>
              x + cx >= 0 &&
              x + cx < lvl.cols &&
              y + cy >= 0 &&
              y + cy < lvl.rows &&
              !occ.has(`${x + cx},${y + cy}`)
          );
          if (fits) {
            placed = { x, y };
            break outer;
          }
        }
      }

      if (!placed) return '⚠ Không còn khoảng trống đủ cho hình khối này trên lưới!';
      const prefix = color[0].toUpperCase();
      let num = 1;
      const usedIds = new Set(lvl.blocks.map((b) => b.id));
      while (usedIds.has(`${prefix}${num}`)) num++;
      const id = `${prefix}${num}`;
      lvl.blocks.push({
        id,
        color,
        innerColor,
        x: placed.x,
        y: placed.y,
        cells: cells.map(([cx, cy]) => [cx, cy]),
        axis,
        ice,
      });
      return `🧱 Đã thêm khối [${id}] tại (${placed.x}, ${placed.y}).`;
    });
  });

  // Nút xóa nhanh khối cuối cùng vừa thêm
  btnEdPopBlock.addEventListener('click', () => {
    applyStudioMutation((lvl) => {
      if (lvl.blocks.length <= 1) return '⚠ Cần giữ lại ít nhất 1 khối trên bảng!';
      const removed = lvl.blocks.pop();
      return `↩ Đã xóa khối [${removed?.id}].`;
    });
  });

  // Nút thêm cổng màu mới vào cạnh chỉ định (tự kiểm tra không chồng cổng cũ)
  btnEdAddGate.addEventListener('click', () => {
    applyStudioMutation((lvl) => {
      const edge = edGateEdge.value as GateEdge;
      const edgeLen = edge === 'top' || edge === 'bottom' ? lvl.cols : lvl.rows;
      const length = Math.max(1, Math.min(3, Number(edGateLen.value) || 1));
      const start = Math.max(0, Math.min(edgeLen - length, Number(edGateStart.value) || 0));
      const color = edGateColor.value as BlockColor;

      // Xóa cổng cũ nếu bị đè trên cùng cạnh để người dùng thay cổng cực nhanh
      lvl.gates = lvl.gates.filter(
        (g) => g.edge !== edge || g.start + g.length <= start || start + length <= g.start
      );
      lvl.gates.push({ edge, start, length, color });
      return `🚪 Đã đặt cổng màu ${color} ở cạnh ${edge} (${start}..${start + length - 1}).`;
    });
  });

  // Nút thêm 1 ô tường thép cố định vào ô trống đầu tiên
  btnEdAddWall.addEventListener('click', () => {
    applyStudioMutation((lvl) => {
      const occ = buildOccupiedSet(lvl);
      for (let y = 0; y < lvl.rows; y++) {
        for (let x = 0; x < lvl.cols; x++) {
          if (!occ.has(`${x},${y}`)) {
            lvl.walls = [...(lvl.walls ?? []), [x, y]];
            return `🪨 Đã đặt thêm tường cố định tại (${x}, ${y}).`;
          }
        }
      }
      return '⚠ Bàn cờ đã kín, không còn ô trống để đặt tường!';
    });
  });

  btnJsonCheck.addEventListener('click', () => inspectEditorJson());
  btnJsonPlay.addEventListener('click', () => {
    const out = inspectEditorJson();
    if (!out) return;
    isCustomLevel = true;
    game.loadLevel(out.level);
    renderSolverResult(out.solve, 'Phân tích màn JSON tùy chỉnh:');
  });

  // Nạp mẫu Màn 6 Disco (6×6, 8 khối 7 màu, đã kiểm giải được 12 bước!) và hiện thẳng lên bàn cờ
  btnJsonSample6.addEventListener('click', () => {
    const clone = JSON.parse(JSON.stringify(SAMPLE_LEVEL_6)) as LevelData;
    jsonEditor.value = JSON.stringify(clone, null, 2);
    syncStudioFieldsFromLevel(clone);
    const out = inspectEditorJson();
    if (out) {
      isCustomLevel = true;
      game.loadLevel(out.level);
      renderSolverResult(out.solve, 'Phân tích mẫu Màn 6 — Bữa tiệc Disco:');
    }
  });

  // Nạp mẫu lưới trống 5×5 gọn nhẹ để tự sáng tạo màn mới từ đầu
  btnJsonBlank.addEventListener('click', () => {
    const clone = JSON.parse(JSON.stringify(BLANK_STARTER_LEVEL)) as LevelData;
    jsonEditor.value = JSON.stringify(clone, null, 2);
    syncStudioFieldsFromLevel(clone);
    const out = inspectEditorJson();
    if (out) {
      isCustomLevel = true;
      game.loadLevel(out.level);
      renderSolverResult(out.solve, 'Mẫu lưới trống 5×5 sẵn sàng chỉnh sửa:');
    }
  });

  // Xuất file .json về máy để chép thẳng vào public/levels/level-06.json
  btnJsonExport.addEventListener('click', () => {
    const lvl = parseEditorJson();
    if (!lvl) return;
    const blob = new Blob([JSON.stringify(lvl, null, 2)], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `${(lvl.id || 'level-06').replace(/[^a-z0-9-_]/gi, '_')}.json`;
    a.click();
    URL.revokeObjectURL(url);
    jsonFeedbackEl.className = 'json-feedback ok';
    jsonFeedbackEl.innerHTML = `📥 Đã tải file <strong>${a.download}</strong>! Chỉ cần chép vào <code>public/levels/</code> và thêm tên file vào <code>index.json</code>.`;
  });

  // Lưu màn tự thiết kế thẳng vào danh sách màn chơi hiện tại (hiện cả trên màn hình Chọn màn!)
  btnJsonAddList.addEventListener('click', () => {
    const out = inspectEditorJson();
    if (!out || !out.solve.solvable) return;
    const lvl = JSON.parse(JSON.stringify(out.level)) as LevelData;
    const existingIdx = levels.findIndex((item) => item.id === lvl.id);
    if (existingIdx >= 0) {
      levels[existingIdx] = lvl;
      selectLevel(existingIdx);
      jsonFeedbackEl.className = 'json-feedback ok';
      jsonFeedbackEl.innerHTML = `⭐ Đã cập nhật <strong>Màn ${existingIdx + 1}: ${lvl.name}</strong> (tối ưu ${out.solve.optimalMoves} bước)!`;
    } else {
      levels.push(lvl);
      selectLevel(levels.length - 1);
      jsonFeedbackEl.className = 'json-feedback ok';
      jsonFeedbackEl.innerHTML = `⭐ Đã thêm <strong>Màn ${levels.length}: ${lvl.name}</strong> vào danh sách màn chơi (tối ưu ${out.solve.optimalMoves} bước)!`;
    }
    refreshSplashData();
  });

  // Điều khiển Màn hình chờ (5 chế độ con: home | levels | audio | guide | records)
  type SplashView = 'home' | 'levels' | 'audio' | 'guide' | 'records';
  let splashVisible = true;
  let currentSplashView: SplashView = 'home';

  const setSplashView = (view: SplashView) => {
    currentSplashView = view;
    splashViewHome.classList.toggle('hidden', view !== 'home');
    splashViewLevels.classList.toggle('hidden', view !== 'levels');
    splashViewAudio.classList.toggle('hidden', view !== 'audio');
    splashViewGuide.classList.toggle('hidden', view !== 'guide');
    splashViewRecords.classList.toggle('hidden', view !== 'records');
  };

  const refreshSplashData = () => {
    const doneCount = levels.filter((l) => completedIds.has(l.id)).length;
    const totalStars = levels.reduce((sum, l) => sum + (records[l.id]?.stars ?? (completedIds.has(l.id) ? 3 : 0)), 0);
    const maxStars = levels.length * 3;

    splashRecordsSummaryEl.textContent = `${doneCount}/${levels.length} màn · ${totalStars}/${maxStars} ★`;
    splashProgressEl.textContent =
      doneCount > 0
        ? `Tiến độ: Đã qua ${doneCount}/${levels.length} màn (${totalStars}/${maxStars} ★) — chọn màn muốn chơi:`
        : `Chọn 1 trong ${levels.length} màn chơi (độ khó tăng dần từ Màn 1 → Màn ${levels.length}):`;

    // 1. Dựng danh sách ô chọn màn rực rỡ nhiều màu sắc trong view "Chọn màn chơi"
    splashLevelsEl.innerHTML = '';
    levels.forEach((lvl, idx) => {
      const b = document.createElement('button');
      const done = completedIds.has(lvl.id);
      const rec = records[lvl.id];
      const stars = rec ? rec.stars : done ? 3 : 0;
      const starStr = '★'.repeat(stars) + '☆'.repeat(3 - stars);
      const vis = LEVEL_VISUALS[idx % LEVEL_VISUALS.length];
      b.className = `splash-lvl-btn ${vis.theme}${done ? ' done' : ''}`;
      b.innerHTML = `
        ${done ? '<span class="lvl-done-tag">✓</span>' : ''}
        <div class="lvl-top-row">
          <span class="lvl-icon">${vis.icon}</span>
          <span class="lvl-diff">${vis.diff}</span>
        </div>
        <span class="lvl-num">MÀN ${idx + 1}</span>
        <strong class="lvl-name">${lvl.name}</strong>
        <span class="lvl-stars">${starStr}</span>
        <small class="lvl-meta">${lvl.cols}×${lvl.rows}${rec ? ` · ${rec.bestMoves} bước` : ''}</small>
      `;
      b.addEventListener('click', () => enterGameAtLevel(idx));
      splashLevelsEl.appendChild(b);
    });

    // 2. Dựng bảng kỷ lục chi tiết trong view "Thành tích"
    const perfectCount = levels.filter((l) => (records[l.id]?.stars ?? 0) === 3).length;
    recordsSummaryEl.innerHTML = `
      <div class="rec-stat"><span>Hoàn thành</span><strong>${doneCount}/${levels.length}</strong></div>
      <div class="rec-stat"><span>Tổng sao</span><strong class="rec-star">${totalStars}/${maxStars} ★</strong></div>
      <div class="rec-stat"><span>Đạt 3 sao</span><strong>${perfectCount} màn</strong></div>
    `;

    recordsListEl.innerHTML = '';
    levels.forEach((lvl, idx) => {
      const rec = records[lvl.id];
      const done = completedIds.has(lvl.id);
      const stars = rec ? rec.stars : done ? 3 : 0;
      const row = document.createElement('div');
      row.className = `record-row${done ? ' done' : ''}`;
      row.innerHTML = `
        <div class="rec-left">
          <strong>Màn ${idx + 1}: ${lvl.name}</strong>
          <small>${done ? (rec ? `Ít nhất ${rec.bestMoves} bước · Nhanh nhất ${formatTime(rec.bestTimeSec)}` : 'Đã hoàn thành') : 'Chưa hoàn thành'}</small>
        </div>
        <div class="rec-right">${done ? '★'.repeat(stars) + '☆'.repeat(3 - stars) : '—'}</div>
      `;
      recordsListEl.appendChild(row);
    });
  };

  const enterGameAtLevel = (idx: number) => {
    splashVisible = false;
    app.classList.remove('in-splash');
    setSolverPanelOpen(false); // Mới vào màn mặc định ẩn bảng Solver để sân chơi gọn & tập trung
    game.setPaused(false);
    selectLevel(idx);
    game.unlockAudio();
    discoBg.setMode('gameplay'); // Chuyển mượt nền Disco sang chế độ phòng lounge dịu sâu khi vào chơi!
    splashEl.classList.add('splash-hide');
    window.setTimeout(() => {
      if (!splashVisible) {
        splashEl.classList.add('hidden');
      }
    }, 340);
  };

  const showSplash = (initialView: SplashView = 'home') => {
    splashVisible = true;
    app.classList.add('in-splash');
    endOverlay.classList.add('hidden');
    game.setPaused(true);
    discoBg.setMode('splash'); // Bật lại quả cầu Disco & sàn nhảy rực rỡ khi quay về màn hình chờ!
    refreshSplashData();
    setSplashView(initialView);
    splashEl.classList.remove('hidden');
    requestAnimationFrame(() => splashEl.classList.remove('splash-hide'));
  };

  // Gắn sự kiện điều hướng giữa 4 màn con của Màn hình chờ
  btnSplashPlay.addEventListener('click', () => {
    game.unlockAudio();
    refreshSplashData();
    setSplashView('levels');
  });
  btnSplashAudio.addEventListener('click', () => setSplashView('audio'));
  btnSplashGuide.addEventListener('click', () => setSplashView('guide'));
  btnSplashRecords.addEventListener('click', () => {
    refreshSplashData();
    setSplashView('records');
  });
  btnLevelsBack.addEventListener('click', () => setSplashView('home'));
  btnAudioBack.addEventListener('click', () => setSplashView('home'));
  btnGuideBack.addEventListener('click', () => setSplashView('home'));
  btnRecordsBack.addEventListener('click', () => setSplashView('home'));

  btnResetRecords.addEventListener('click', () => {
    completedIds.clear();
    for (const k of Object.keys(records)) delete records[k];
    saveProgressStorage();
    refreshSplashData();
  });

  btnHome.addEventListener('click', () => showSplash('home'));
  btnExit.addEventListener('click', () => showSplash('home'));
  btnOverlayExit.addEventListener('click', () => showSplash('levels'));

  // Điều khiển Màn hình Splash Intro (lúc mới mở game) + Màn hình Menu chính
  let introVisible = true;
  let introAutoTimer = 0;

  const dismissIntroSplash = (fromUserGesture: boolean) => {
    if (!introVisible) return;
    introVisible = false;
    window.clearTimeout(introAutoTimer);
    if (fromUserGesture) {
      game.unlockAudio();
      game.playSplashExit(false);
      autoplayHintEl.classList.add('hidden');
    } else {
      game.playSplashExit(true);
      const started = game.tryAutoStartMusic();
      autoplayHintEl.classList.toggle('hidden', started || game.isAudioUnlocked());
    }
    introSplashEl.classList.add('intro-exit');
    app.classList.remove('in-intro');
    window.setTimeout(() => {
      introSplashEl.classList.add('hidden');
    }, 520);
  };

  introSplashEl.addEventListener('pointerdown', (e) => {
    e.stopPropagation();
    dismissIntroSplash(true);
  });

  // Phím tắt (tắt khi đang gõ trong khung JSON; Esc quay lại Menu/Màn hình chờ)
  window.addEventListener('keydown', (e) => {
    const tag = document.activeElement?.tagName;
    if (tag === 'TEXTAREA' || tag === 'INPUT' || tag === 'SELECT') return;

    if (introVisible) {
      e.preventDefault();
      dismissIntroSplash(true);
      return;
    }

    if (splashVisible) {
      if (e.key === 'Escape' && currentSplashView !== 'home') {
        setSplashView('home');
      } else if (
        (e.key === 'Enter' || e.key === ' ') &&
        currentSplashView === 'home' &&
        !splashReadyEl.classList.contains('hidden')
      ) {
        e.preventDefault();
        game.unlockAudio();
        refreshSplashData();
        setSplashView('levels');
      }
      return;
    }

    if (e.key === 'Escape') {
      showSplash('home');
      return;
    }

    if (e.key === 'z' || e.key === 'Z') game.undo();
    if (e.key === 'r' || e.key === 'R') game.restart();
    if (e.key === 'h' || e.key === 'H') {
      const res = game.requestHint();
      renderSolverResult(res, 'Lời giải từ trạng thái hiện tại:');
    }
    if (e.key >= '1' && e.key <= '9') {
      const idx = Number(e.key) - 1;
      if (idx < levels.length) selectLevel(idx);
    }
  });

  selectLevel(0);
  game.setPaused(true); // Tạm dừng cho tới khi người chơi chọn màn chơi từ màn hình chờ
  refreshSplashData();
  setSplashView('home');

  // Kích hoạt ngay cả hiệu ứng Splash lẫn nhạc nền 124 BPM ngay từ giây thứ 0 (không chờ nhấn nút)
  game.playSplashIntro();
  const startedImmediately = game.tryAutoStartMusic();
  autoplayHintEl.classList.toggle('hidden', startedImmediately);

  const unlockOnFirstGesture = () => {
    game.unlockAudio();
    autoplayHintEl.classList.add('hidden');
    window.removeEventListener('pointerdown', unlockOnFirstGesture, true);
    window.removeEventListener('keydown', unlockOnFirstGesture, true);
  };
  window.addEventListener('pointerdown', unlockOnFirstGesture, true);
  window.addEventListener('keydown', unlockOnFirstGesture, true);

  // Kiểm tra lại sau 200ms (trường hợp AudioContext.resume() vừa mở thành công tự động ngay lúc tải trang)
  window.setTimeout(() => {
    autoplayHintEl.classList.toggle('hidden', game.isAudioUnlocked());
  }, 200);

  // Giữ màn hình Splash ~2.1 giây cho hoạt ảnh lắp ghép logo + tên BLOCK OUT! rồi tự chuyển mượt vào Menu chính
  const elapsedIntroMs = performance.now() - introStartMs;
  const remainingIntroMs = Math.max(1100, 2150 - elapsedIntroMs);
  introAutoTimer = window.setTimeout(() => {
    dismissIntroSplash(false);
  }, remainingIntroMs);
}

void bootstrap();
