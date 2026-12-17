/**
 * Nền sân khấu Disco Lăng kính 3D sống động vẽ bằng Canvas 2D (60fps):
 *  - Tia sáng lăng kính cầu vồng (additive blending 'lighter') xoay tỏa ra từ quả cầu Disco
 *  - Hàng chục đốm ánh sáng phản chiếu từ gương cầu trượt lướt vòng quanh căn phòng
 *  - Quả cầu Disco 3D xoay với lóe sáng lăng kính (lens flare) & sao lấp lánh chạy trên mặt gương
 *  - Đèn spotlight rọi chéo đa sắc quét nhịp nhàng
 *  - Sàn nhảy Disco phối cảnh 3D có sóng cầu vồng cuộn lướt + vòng sóng nhịp beat 124 BPM
 *    + ánh phản chiếu bóng gương từ quả cầu hắt xuống mặt sàn + hạt bokeh lơ lửng!
 */

const DISCO_COLORS = [
  '#ff2e97', // hồng neon
  '#00e5ff', // xanh ngọc điện
  '#ffe600', // vàng rực
  '#22ff66', // xanh lá neon
  '#b44cff', // tím neon
  '#ff6b00', // cam sáng
  '#38a1ff', // xanh dương sáng
];

interface Star {
  x: number;
  y: number;
  r: number;
  phase: number;
  speed: number;
  tint: string;
}

interface MirrorSpot {
  baseLon: number;   // Góc kinh độ ban đầu (0..2π)
  bandY: number;     // Độ cao trên tường/bầu trời (0.04..0.64)
  size: number;
  color: string;
  speedMult: number;
}

interface BokehMote {
  x: number;
  y: number;
  r: number;
  vy: number;
  driftPhase: number;
  color: string;
}

export type DiscoMode = 'splash' | 'gameplay';

export class DiscoBackground {
  private canvas: HTMLCanvasElement;
  private ctx: CanvasRenderingContext2D;
  private stars: Star[] = [];
  private mirrorSpots: MirrorSpot[] = [];
  private motes: BokehMote[] = [];
  private rafId = 0;
  private active = true;
  private mode: DiscoMode = 'splash';
  private gameplayBlend = 0; // 0 = sáng rực ở màn hình chờ, 1 = dịu sâu tập trung khi đang chơi
  private lastFrameMs = 0;
  private width = 1280;
  private height = 720;

  constructor(canvas: HTMLCanvasElement) {
    this.canvas = canvas;
    const ctx = canvas.getContext('2d');
    if (!ctx) throw new Error('Không khởi tạo được Canvas 2D cho nền Disco');
    this.ctx = ctx;

    // 1. 120 đốm sao lấp lánh trên nền trời đêm tím
    for (let i = 0; i < 120; i++) {
      this.stars.push({
        x: Math.random(),
        y: Math.random() * 0.65,
        r: 0.8 + Math.random() * 2,
        phase: Math.random() * Math.PI * 2,
        speed: 0.0025 + Math.random() * 0.005,
        tint: i % 3 === 0 ? DISCO_COLORS[i % DISCO_COLORS.length] : '#ffffff',
      });
    }

    // 2. 52 đốm ánh sáng phản chiếu từ các mảnh gương quả cầu quét trượt ngang khắp phòng
    for (let i = 0; i < 52; i++) {
      this.mirrorSpots.push({
        baseLon: Math.random() * Math.PI * 2,
        bandY: 0.05 + Math.random() * 0.59,
        size: 3.5 + Math.random() * 6.5,
        color: i % 4 === 0 ? '#ffffff' : DISCO_COLORS[i % DISCO_COLORS.length],
        speedMult: 0.75 + Math.random() * 0.55,
      });
    }

    // 3. 26 hạt bokeh neon bay bồng bềnh từ mặt sàn lên
    for (let i = 0; i < 26; i++) {
      this.motes.push({
        x: Math.random(),
        y: Math.random(),
        r: 3 + Math.random() * 8,
        vy: 0.014 + Math.random() * 0.025,
        driftPhase: Math.random() * Math.PI * 2,
        color: DISCO_COLORS[i % DISCO_COLORS.length],
      });
    }

    this.resize();
    window.addEventListener('resize', this.resize);
    this.lastFrameMs = performance.now();
    this.rafId = requestAnimationFrame(this.loop);
  }

  /** Chuyển mượt giữa chế độ màn hình chờ ('splash') và nền dịu tập trung trong màn chơi ('gameplay') */
  public setMode(mode: DiscoMode): void {
    this.mode = mode;
    this.setActive(true);
  }

  public setActive(active: boolean): void {
    this.active = active;
    if (active && this.rafId === 0) {
      this.resize();
      this.lastFrameMs = performance.now();
      this.rafId = requestAnimationFrame(this.loop);
    }
  }

  public destroy(): void {
    this.active = false;
    cancelAnimationFrame(this.rafId);
    this.rafId = 0;
    window.removeEventListener('resize', this.resize);
  }

  private resize = (): void => {
    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    this.width = window.innerWidth;
    this.height = window.innerHeight;
    this.canvas.width = Math.round(this.width * dpr);
    this.canvas.height = Math.round(this.height * dpr);
    this.canvas.style.width = `${this.width}px`;
    this.canvas.style.height = `${this.height}px`;
    this.ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  };

  private loop = (nowMs: number): void => {
    if (!this.active) {
      this.rafId = 0;
      return;
    }
    const dt = Math.min(0.05, Math.max(0.001, (nowMs - this.lastFrameMs) / 1000));
    this.lastFrameMs = nowMs;

    // Nội suy mượt giữa nền màn hình chờ (0) và nền màn chơi (1) trong ~0.4 giây
    const target = this.mode === 'gameplay' ? 1 : 0;
    this.gameplayBlend += (target - this.gameplayBlend) * Math.min(1, dt * 6);
    if (Math.abs(target - this.gameplayBlend) < 0.005) this.gameplayBlend = target;

    this.draw(nowMs);
    this.rafId = requestAnimationFrame(this.loop);
  };

  private draw(nowMs: number): void {
    const { ctx, width: w, height: h } = this;
    const gBlend = this.gameplayBlend;
    // Ở chế độ màn chơi: hạ đường chân trời sàn nhảy xuống thấp hơn (79%) để bàn cờ nổi bật tuyệt đối!
    const horizonY = Math.round(h * (0.67 + gBlend * 0.12));
    const ballX = w * 0.5;
    const ballR = Math.max(40, Math.min(68, Math.min(w, h) * 0.085));
    const ballY = ballR + Math.max(12, h * 0.024) - gBlend * (ballR * 2.2);

    // Nhịp beat khớp 124 BPM (~484ms mỗi phách)
    const beatRaw = nowMs / 484;
    const beat = Math.floor(beatRaw);
    const beatFrac = beatRaw - beat;
    const beatPulse = Math.pow(1 - beatFrac, 2.2) * (1 - gBlend * 0.55);

    // 1. Bầu trời tím Disco (phủ thêm lớp tối sâu mượt mà theo gBlend khi vào màn chơi)
    const skyGrad = ctx.createLinearGradient(0, 0, 0, horizonY);
    skyGrad.addColorStop(0, '#05010d');
    skyGrad.addColorStop(0.45, '#170733');
    skyGrad.addColorStop(0.84, '#321166');
    skyGrad.addColorStop(1, '#6824a8');
    ctx.fillStyle = skyGrad;
    ctx.fillRect(0, 0, w, horizonY + 2);

    if (gBlend > 0.01) {
      // Phủ màn tím đậm mượt mà ở chế độ màn chơi để các khối màu trên bàn cờ nổi bật rõ nét nhất
      ctx.fillStyle = `rgba(7, 2, 18, ${gBlend * 0.44})`;
      ctx.fillRect(0, 0, w, horizonY + 2);

      // Vầng sáng sân khấu tím-hồng dịu tỏa phía sau trung tâm bàn cờ
      const stageGlow = ctx.createRadialGradient(
        w * 0.44,
        h * 0.46,
        24,
        w * 0.44,
        h * 0.46,
        Math.max(w, h) * 0.48
      );
      stageGlow.addColorStop(0, `rgba(168, 85, 247, ${gBlend * 0.22})`);
      stageGlow.addColorStop(0.55, `rgba(236, 72, 153, ${gBlend * 0.09})`);
      stageGlow.addColorStop(1, 'rgba(0, 0, 0, 0)');
      ctx.fillStyle = stageGlow;
      ctx.fillRect(0, 0, w, horizonY + 2);
    }

    // 2. Các đốm sao lấp lánh nền
    for (const s of this.stars) {
      const alpha = (0.22 + 0.78 * (0.5 + 0.5 * Math.sin(nowMs * s.speed + s.phase))) * (1 - gBlend * 0.35);
      ctx.save();
      ctx.globalAlpha = alpha;
      ctx.fillStyle = s.tint;
      ctx.beginPath();
      ctx.arc(s.x * w, s.y * h, s.r, 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();
    }

    // 3. Các đốm ánh sáng phản chiếu từ gương cầu trượt quét khắp bầu trời (dịu nhẹ hơn trong lúc chơi)
    this.drawSweepingMirrorDots(nowMs, w, h, horizonY, beatPulse, 1 - gBlend * 0.58);

    // 4. Luồng tia sáng lăng kính & spotlight góc sân khấu
    this.drawPrismaticBeams(nowMs, w, h, horizonY, ballX, Math.max(20, ballY), beatPulse, 1 - gBlend * 0.52);

    // 5. Quả cầu gương Disco 3D (chỉ vẽ khi còn hiển thị ở màn hình chờ / đang chuyển cảnh)
    if (gBlend < 0.98) {
      this.drawDiscoBall(nowMs, ballX, ballY, ballR, beatPulse, 1 - gBlend);
    }

    // 6. Dải ánh sáng lăng kính dọc đường chân trời
    const glowH = Math.max(26, h * 0.068);
    const horizonGlow = ctx.createLinearGradient(0, horizonY - glowH, 0, horizonY + 10);
    horizonGlow.addColorStop(0, 'rgba(232, 121, 249, 0)');
    horizonGlow.addColorStop(0.65, `rgba(192, 132, 252, ${(0.32 + beatPulse * 0.24) * (1 - gBlend * 0.42)})`);
    horizonGlow.addColorStop(0.92, `rgba(56, 189, 248, ${(0.42 + beatPulse * 0.25) * (1 - gBlend * 0.42)})`);
    horizonGlow.addColorStop(1, `rgba(255, 255, 255, ${0.72 * (1 - gBlend * 0.48)})`);
    ctx.fillStyle = horizonGlow;
    ctx.fillRect(0, horizonY - glowH, w, glowH + 10);

    // 7. Sàn nhảy Disco phối cảnh 3D
    this.drawDiscoFloor(nowMs, w, h, horizonY, beat, beatFrac, beatPulse);

    // Phủ màn tím đậm mờ lên vùng sàn khi đang chơi để giữ không khí Disco nhưng không làm chói mắt người giải đố
    if (gBlend > 0.01) {
      ctx.fillStyle = `rgba(9, 4, 22, ${gBlend * 0.48})`;
      ctx.fillRect(0, horizonY, w, h - horizonY);
    }

    // 8. Hạt ánh sáng bokeh lăng kính bay nhẹ
    this.drawBokehMotes(nowMs, w, h, beatPulse, 1 - gBlend * 0.48);
  }

  /** Các đốm phản chiếu cầu vồng xoay quét theo vòng cung trên tường phòng như quả cầu gương thật */
  private drawSweepingMirrorDots(
    nowMs: number,
    w: number,
    h: number,
    horizonY: number,
    beatPulse: number,
    intensity: number
  ): void {
    const { ctx } = this;
    ctx.save();
    ctx.globalCompositeOperation = 'lighter';
    const baseSpin = nowMs * 0.00052;

    for (const sp of this.mirrorSpots) {
      const lon = sp.baseLon + baseSpin * sp.speedMult;
      const facing = Math.cos(lon);
      if (facing <= 0) continue; // Đốm ở phía sau phòng

      // Chiếu sang tọa độ ngang X và độ cong nhẹ theo chiều cao Y
      const px = w * 0.5 + Math.sin(lon) * (w * 0.56);
      const curveY = Math.sin(lon * 2) * 14;
      const py = sp.bandY * h + curveY;
      if (py > horizonY - 4) continue;

      const alpha = Math.pow(facing, 0.7) * (0.35 + beatPulse * 0.28) * intensity;
      const r = sp.size * (0.75 + facing * 0.55);

      ctx.save();
      ctx.globalAlpha = alpha;
      // Vẽ chấm phản chiếu hơi dẹt (elip) + tâm trắng cho hiệu ứng lăng kính lấp lánh
      const g = ctx.createRadialGradient(px, py, 0, px, py, r * 1.9);
      g.addColorStop(0, '#ffffff');
      g.addColorStop(0.35, sp.color);
      g.addColorStop(1, 'rgba(0, 0, 0, 0)');
      ctx.fillStyle = g;
      ctx.beginPath();
      ctx.ellipse(px, py, r * 1.9, r * 1.2, 0.2, 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();
    }
    ctx.restore();
  }

  /** Tia lăng kính cầu vồng tỏa ra từ quả cầu Disco + 4 đèn spotlight góc sân khấu (additive) */
  private drawPrismaticBeams(
    nowMs: number,
    w: number,
    h: number,
    horizonY: number,
    ballX: number,
    ballY: number,
    beatPulse: number,
    intensity: number
  ): void {
    const { ctx } = this;
    const t = nowMs * 0.00075;
    const maxLen = Math.hypot(w, h) * 0.92;

    ctx.save();
    ctx.beginPath();
    ctx.rect(0, 0, w, horizonY + 14);
    ctx.clip();
    ctx.globalCompositeOperation = 'lighter';

    // (A) 14 tia sáng lăng kính đa sắc xoay đều từ tâm quả cầu Disco
    const rayCount = 14;
    for (let i = 0; i < rayCount; i++) {
      const baseAngle = (i / rayCount) * Math.PI * 2 + t * (i % 2 === 0 ? 0.55 : -0.35);
      const spread = 0.032 + (i % 3) * 0.012;
      const color = DISCO_COLORS[i % DISCO_COLORS.length];
      const shimmer = 0.5 + 0.5 * Math.sin(nowMs * 0.003 + i * 1.7);
      const rayAlpha = (0.07 + shimmer * 0.1 + beatPulse * 0.07) * intensity;

      const x1 = ballX + Math.cos(baseAngle - spread) * maxLen;
      const y1 = ballY + Math.sin(baseAngle - spread) * maxLen;
      const x2 = ballX + Math.cos(baseAngle + spread) * maxLen;
      const y2 = ballY + Math.sin(baseAngle + spread) * maxLen;

      const grad = ctx.createLinearGradient(
        ballX,
        ballY,
        ballX + Math.cos(baseAngle) * maxLen * 0.78,
        ballY + Math.sin(baseAngle) * maxLen * 0.78
      );
      grad.addColorStop(0, color);
      grad.addColorStop(1, 'rgba(0, 0, 0, 0)');

      ctx.globalAlpha = rayAlpha;
      ctx.fillStyle = grad;
      ctx.beginPath();
      ctx.moveTo(ballX, ballY);
      ctx.lineTo(x1, y1);
      ctx.lineTo(x2, y2);
      ctx.closePath();
      ctx.fill();
    }

    // (B) 4 luồng spotlight lớn quét từ góc trên sân khấu xuống sàn
    const spots = [
      { ox: w * 0.08, angle: 0.45 + Math.sin(t * 1.1) * 0.22, color: '#ffbe3b', spread: 0.11 },
      { ox: w * 0.92, angle: -0.45 - Math.cos(t * 1.0) * 0.22, color: '#00e5ff', spread: 0.11 },
      { ox: w * 0.28, angle: 0.22 + Math.cos(t * 1.35) * 0.25, color: '#ff2e97', spread: 0.08 },
      { ox: w * 0.72, angle: -0.22 - Math.sin(t * 1.25) * 0.25, color: '#b44cff', spread: 0.08 },
    ];

    for (const b of spots) {
      const a1 = Math.PI / 2 + b.angle - b.spread;
      const a2 = Math.PI / 2 + b.angle + b.spread;
      const x1 = b.ox + Math.cos(a1) * maxLen;
      const y1 = -24 + Math.sin(a1) * maxLen;
      const x2 = b.ox + Math.cos(a2) * maxLen;
      const y2 = -24 + Math.sin(a2) * maxLen;

      const grad = ctx.createLinearGradient(b.ox, -24, (x1 + x2) * 0.5, horizonY);
      grad.addColorStop(0, b.color);
      grad.addColorStop(1, 'rgba(0, 0, 0, 0)');

      ctx.globalAlpha = (0.14 + beatPulse * 0.08) * intensity;
      ctx.fillStyle = grad;
      ctx.beginPath();
      ctx.moveTo(b.ox, -24);
      ctx.lineTo(x1, y1);
      ctx.lineTo(x2, y2);
      ctx.closePath();
      ctx.fill();
    }

    ctx.restore();
  }

  /** Quả cầu gương Disco 3D với tán sắc lăng kính cầu vồng & các tia lóe sao động */
  private drawDiscoBall(
    nowMs: number,
    cx: number,
    cy: number,
    r: number,
    beatPulse: number,
    intensity: number
  ): void {
    const { ctx } = this;
    ctx.save();
    ctx.globalAlpha = intensity;

    // Dây treo ánh kim
    ctx.strokeStyle = 'rgba(241, 245, 249, 0.78)';
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.moveTo(cx, 0);
    ctx.lineTo(cx, cy - r);
    ctx.stroke();

    // Vòng hào quang lăng kính đa tầng (Lens Flare + Beat Glow)
    ctx.save();
    ctx.globalCompositeOperation = 'lighter';
    const outerR = r * (2.05 + beatPulse * 0.28);
    const halo = ctx.createRadialGradient(cx, cy, r * 0.7, cx, cy, outerR);
    halo.addColorStop(0, 'rgba(255, 250, 205, 0.72)');
    halo.addColorStop(0.35, 'rgba(255, 46, 151, 0.34)');
    halo.addColorStop(0.65, 'rgba(0, 229, 255, 0.22)');
    halo.addColorStop(1, 'rgba(0, 0, 0, 0)');
    ctx.fillStyle = halo;
    ctx.beginPath();
    ctx.arc(cx, cy, outerR, 0, Math.PI * 2);
    ctx.fill();

    // Vòng khúc xạ lăng kính mảnh (prismatic ring) rung nhẹ theo nhịp beat
    ctx.strokeStyle = `rgba(125, 211, 252, ${0.28 + beatPulse * 0.28})`;
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.arc(cx, cy, r * (1.26 + beatPulse * 0.14), 0, Math.PI * 2);
    ctx.stroke();
    ctx.restore();

    // Thân cầu gương 3D xoay mượt
    ctx.save();
    ctx.beginPath();
    ctx.arc(cx, cy, r, 0, Math.PI * 2);
    ctx.fillStyle = '#12082a';
    ctx.fill();
    ctx.clip();

    const rows = 12;
    const cols = 20;
    const spin = nowMs * 0.00085; // Xoay nhanh hơn một chút cho cảm giác sống động

    for (let row = 0; row < rows; row++) {
      const lat0 = -Math.PI / 2 + (row / rows) * Math.PI;
      const lat1 = -Math.PI / 2 + ((row + 1) / rows) * Math.PI;
      const latMid = (lat0 + lat1) * 0.5;
      const ringR = Math.cos(latMid) * r;
      const y0 = cy + Math.sin(lat0) * r;
      const y1 = cy + Math.sin(lat1) * r;

      for (let col = 0; col < cols; col++) {
        const lon0 = (col / cols) * Math.PI * 2 + spin;
        const lon1 = ((col + 1) / cols) * Math.PI * 2 + spin;
        const lonMid = (lon0 + lon1) * 0.5;
        const facing = Math.cos(lonMid);
        if (facing <= -0.06) continue;

        const x0 = cx + Math.sin(lon0) * ringR;
        const x1 = cx + Math.sin(lon1) * ringR;
        const left = Math.min(x0, x1);
        const tileW = Math.abs(x1 - x0);
        if (tileW < 0.7) continue;

        // Hiệu ứng lăng kính cầu vồng đổi sắc liên tục theo góc xoay của từng ô gương!
        const hue = ((col * 24 + row * 31 + nowMs * 0.045) % 360 + 360) % 360;
        const lightDot = Math.max(0, facing * Math.cos(latMid));
        const glint = Math.pow(
          Math.max(0, Math.sin(lonMid * 2.4 + row * 1.1) * lightDot),
          4
        );

        const lightness = Math.min(96, 46 + lightDot * 26 + glint * 45 + beatPulse * 10);
        ctx.fillStyle = glint > 0.42 ? '#ffffff' : `hsl(${hue}, 96%, ${lightness}%)`;
        ctx.fillRect(left + 0.5, y0 + 0.5, Math.max(1, tileW - 1), Math.max(1, y1 - y0 - 1));
      }
    }

    // Điểm phản chiếu gương cầu trắng sáng mạnh tạo độ bóng thủy tinh
    const spec = ctx.createRadialGradient(
      cx - r * 0.34,
      cy - r * 0.34,
      r * 0.04,
      cx,
      cy,
      r
    );
    spec.addColorStop(0, 'rgba(255, 255, 255, 0.55)');
    spec.addColorStop(0.55, 'rgba(255, 255, 255, 0)');
    spec.addColorStop(1, 'rgba(8, 3, 24, 0.52)');
    ctx.fillStyle = spec;
    ctx.fillRect(cx - r, cy - r, r * 2, r * 2);
    ctx.restore();

    // 4 tia sao lăng kính lóe xoay trên mặt & vành quả cầu
    const sparkScale = 1 + beatPulse * 0.35;
    this.drawPrismaticStar(cx - r * 0.64, cy - r * 0.5, r * 0.42 * sparkScale, nowMs * 0.0022, '#fff9c4', intensity);
    this.drawPrismaticStar(cx + r * 0.6, cy + r * 0.46, r * 0.36 * sparkScale, -nowMs * 0.002, '#7dd3fc', intensity);
    this.drawPrismaticStar(cx + r * 0.52, cy - r * 0.56, r * 0.28 * sparkScale, nowMs * 0.003, '#f472b6', intensity);
    this.drawPrismaticStar(cx - r * 0.22, cy + r * 0.66, r * 0.25 * sparkScale, -nowMs * 0.0026, '#ffffff', intensity);
    ctx.restore();
  }

  private drawPrismaticStar(
    x: number,
    y: number,
    size: number,
    rot: number,
    tint: string,
    intensity: number
  ): void {
    const { ctx } = this;
    ctx.save();
    ctx.globalCompositeOperation = 'lighter';
    ctx.globalAlpha = intensity;
    ctx.translate(x, y);
    ctx.rotate(rot);

    // Chữ thập ánh sáng sắc nét + tâm trắng rực
    ctx.fillStyle = tint;
    for (let i = 0; i < 2; i++) {
      ctx.rotate(Math.PI / 2);
      ctx.beginPath();
      ctx.ellipse(0, 0, size, size * 0.13, 0, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.rotate(Math.PI / 4);
    ctx.globalAlpha = 0.65 * intensity;
    for (let i = 0; i < 2; i++) {
      ctx.rotate(Math.PI / 2);
      ctx.beginPath();
      ctx.ellipse(0, 0, size * 0.65, size * 0.09, 0, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.fillStyle = '#ffffff';
    ctx.globalAlpha = 0.95 * intensity;
    ctx.beginPath();
    ctx.arc(0, 0, size * 0.18, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();
  }

  /**
   * Sàn nhảy Disco phối cảnh 3D có sóng lăng kính cầu vồng cuộn lướt + vòng sóng beat
   * + vệt phản chiếu gương rực rỡ từ quả cầu Disco!
   */
  private drawDiscoFloor(
    nowMs: number,
    w: number,
    h: number,
    horizonY: number,
    beat: number,
    beatFrac: number,
    beatPulse: number
  ): void {
    const { ctx } = this;
    const floorH = h - horizonY;
    if (floorH <= 0) return;

    const rows = 9;
    const halfCols = 9;
    const vanishX = w * 0.5;

    ctx.fillStyle = '#070312';
    ctx.fillRect(0, horizonY, w, floorH);

    const rowY = (r: number) => horizonY + Math.pow(r / rows, 1.72) * floorH;
    const colWidthAt = (t: number) => {
      const nearW = Math.max(88, w / 9.2);
      const farW = nearW * 0.34;
      return farW + (nearW - farW) * t;
    };

    // Bán kính vòng sóng lan tỏa từ tâm sàn theo mỗi phách nhạc 124 BPM
    const rippleRadius = beatFrac * 9.5;

    for (let r = 0; r < rows; r++) {
      const t0 = r / rows;
      const t1 = (r + 1) / rows;
      const y0 = rowY(r);
      const y1 = rowY(r + 1);
      const cw0 = colWidthAt(Math.pow(t0, 1.72));
      const cw1 = colWidthAt(Math.pow(t1, 1.72));

      for (let c = -halfCols; c < halfCols; c++) {
        const x00 = vanishX + c * cw0;
        const x10 = vanishX + (c + 1) * cw0;
        const x11 = vanishX + (c + 1) * cw1;
        const x01 = vanishX + c * cw1;

        if (Math.max(x00, x10, x11, x01) < -20 || Math.min(x00, x10, x11, x01) > w + 20) {
          continue;
        }

        // Màu lăng kính dịch chuyển liên tục theo sóng chéo mượt mà trên toàn bộ sàn!
        const hash = Math.abs(r * 13 + (c + 20) * 7);
        const isDarkTile = hash % 13 === 0;
        const waveHue =
          ((c * 28 + r * 36 + nowMs * 0.055 + (hash % 5) * 45) % 360 + 360) % 360;

        // Vòng sóng nhịp beat tỏa ra từ tâm sàn (r=4, c=0)
        const distFromCenter = Math.hypot(c + 0.5, (r - 3.5) * 1.15);
        const rippleGlow = Math.max(0, 1 - Math.abs(distFromCenter - rippleRadius) * 0.75);
        const beatFlash = (hash + beat) % 6 === 0 ? beatPulse : 0;
        const boost = Math.min(1, rippleGlow * 0.55 + beatFlash * 0.75);

        ctx.beginPath();
        ctx.moveTo(x00, y0);
        ctx.lineTo(x10, y0);
        ctx.lineTo(x11, y1);
        ctx.lineTo(x01, y1);
        ctx.closePath();

        if (isDarkTile && boost < 0.35) {
          ctx.fillStyle = '#1b1a2e';
          ctx.fill();
        } else {
          // Chuyển sắc lăng kính hai tông chéo ngay bên trong từng ô gạch!
          const grad = ctx.createLinearGradient(x00, y0, x11, y1);
          const lTop = Math.min(92, 56 + boost * 32);
          const lBot = Math.min(82, 44 + boost * 28);
          grad.addColorStop(0, `hsl(${waveHue}, 98%, ${lTop}%)`);
          grad.addColorStop(1, `hsl(${(waveHue + 34) % 360}, 95%, ${lBot}%)`);
          ctx.fillStyle = grad;
          ctx.fill();

          // Chớp lóe trắng kính ở tâm ô khi vòng sóng nhịp chạy qua
          if (boost > 0.15) {
            ctx.fillStyle = `rgba(255, 255, 255, ${boost * 0.42})`;
            ctx.fill();
          }
        }

        // Đường ron đen bóng giữa các ô gạch
        ctx.strokeStyle = 'rgba(10, 5, 24, 0.88)';
        ctx.lineWidth = Math.max(1, 1 + t1 * 1.4);
        ctx.stroke();
      }
    }

    // Vệt ánh sáng lăng kính bóng gương phản chiếu từ quả cầu xuống giữa mặt sàn
    ctx.save();
    ctx.globalCompositeOperation = 'lighter';
    const refl = ctx.createRadialGradient(
      vanishX,
      horizonY + floorH * 0.15,
      10,
      vanishX,
      horizonY + floorH * 0.45,
      w * 0.42
    );
    refl.addColorStop(0, `rgba(255, 255, 255, ${0.26 + beatPulse * 0.16})`);
    refl.addColorStop(0.4, `rgba(232, 121, 249, ${0.18 + beatPulse * 0.12})`);
    refl.addColorStop(0.75, 'rgba(0, 229, 255, 0.1)');
    refl.addColorStop(1, 'rgba(0, 0, 0, 0)');
    ctx.fillStyle = refl;
    ctx.fillRect(0, horizonY, w, floorH);
    ctx.restore();

    // Sương tím mềm ở sát chân trời
    const fog = ctx.createLinearGradient(0, horizonY, 0, horizonY + floorH * 0.32);
    fog.addColorStop(0, 'rgba(36, 12, 74, 0.48)');
    fog.addColorStop(1, 'rgba(36, 12, 74, 0)');
    ctx.fillStyle = fog;
    ctx.fillRect(0, horizonY, w, floorH * 0.32);
  }

  /** Các hạt bokeh sáng lung linh trôi nhẹ lên từ mặt sàn Disco */
  private drawBokehMotes(
    nowMs: number,
    w: number,
    h: number,
    beatPulse: number,
    intensity: number
  ): void {
    const { ctx } = this;
    const tSec = nowMs * 0.001;
    ctx.save();
    ctx.globalCompositeOperation = 'lighter';

    for (const m of this.motes) {
      // Vị trí Y chạy lặp từ đáy lên đỉnh màn hình mượt mà
      const yNorm = 1 - ((m.y + tSec * m.vy) % 1);
      const xNorm = m.x + Math.sin(tSec * 0.9 + m.driftPhase) * 0.025;
      const px = xNorm * w;
      const py = yNorm * h;
      const alpha = Math.sin(yNorm * Math.PI) * (0.28 + beatPulse * 0.25) * intensity;
      const r = m.r * (0.9 + beatPulse * 0.25);

      ctx.globalAlpha = alpha;
      const grad = ctx.createRadialGradient(px, py, 0, px, py, r * 2.1);
      grad.addColorStop(0, '#ffffff');
      grad.addColorStop(0.4, m.color);
      grad.addColorStop(1, 'rgba(0, 0, 0, 0)');
      ctx.fillStyle = grad;
      ctx.beginPath();
      ctx.arc(px, py, r * 2.1, 0, Math.PI * 2);
      ctx.fill();
    }

    ctx.restore();
  }
}
