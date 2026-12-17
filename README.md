# Block Out! — Color Sort Puzzle

> **Bài về nhà · Launchpad Apprentice (Builder)**  
> **Thực hiện**: Lê Trung Bình · **Công nghệ**: TypeScript, HTML5 Canvas 2D, Web Audio API, Vite, Vitest

| Hạng mục | Liên kết |
|---|---|
| **Bản chơi trực tiếp (Web)** | https://letrungbinh.github.io/block-out-puzzle/ |
| **Mã nguồn (Public Repo)** | https://github.com/Letrungbinh/block-out-puzzle |
| **Nhật ký sử dụng AI** | [AI_LOG.md](./AI_LOG.md) |

Bản dựng lại cơ chế cốt lõi của **Block Out! – Color Sort Puzzle** (Grand Games), gồm **5 màn chơi có độ khó tăng dần tách hoàn toàn ra file JSON**, công cụ **A\* Solver** tự kiểm chứng tính giải được & số bước tối thiểu, cùng **Studio tạo Màn 6 trực quan** ngay trong game.

### Hình ảnh thực tế

| Màn hình Menu · Chủ đề Sân khấu Disco 3D | Giao diện trong màn chơi · Khối vát kim cương 4 mặt |
| :---: | :---: |
| ![Màn hình Menu Block Out!](./docs/screenshots/menu-disco.jpg) | ![Màn chơi Block Out!](./docs/screenshots/gameplay-disco.jpg) |

---

## Trả lời 4 câu hỏi đánh giá

### 1. Bạn chọn game nào, và vì sao?
Sau khi đã tải về và trải nghiệm hết 3 game mà nhà tuyển dụng giao thì **Block Out! – Color Sort Puzzle** là game em chơi cuốn nhất. Game được thiết kế rất đẹp, chỉn chu, cách chơi đơn giản dễ tiếp cận nhưng có chiều sâu và không gây nhàm chán.

Bên cạnh cảm hứng trải nghiệm đó, em chọn dựng lại **Block Out!** vì hai lý do chính:
- **Luật cốt lõi đơn giản nhưng giàu chiều sâu thiết kế màn**: Kéo khối màu theo ô lưới vào cổng cùng màu ở viền bảng giúp người chơi mới nắm luật trong vài giây đầu, nhưng khi xếp chồng thêm khối chữ `L`, tường cố định, khóa trục `↔`/`↕`, khối đóng băng `❄N` và khối 2 lớp màu, không gian giải đố mở rộng đủ sâu để tạo thử thách thật sự ở Màn 5.
- **Bài toán kỹ thuật sát thực tế sản xuất game puzzle**: Điều khiển kéo thả mượt có bo góc (`corner-assist`), kiểm tra quét đường thoát cho khối lõm chữ `L`, tách dữ liệu JSON kèm Schema Validator và xây dựng **A\* Solver** tự kiểm màn đều là các hạng mục trọng tâm có thể làm tới nơi tới chốn trong 72 giờ.

### 2. Bạn làm được gì, chưa làm được gì?

**Đã hoàn thành:**
- **Cơ chế chơi cốt lõi mượt, đúng luật**: Hỗ trợ cả chuột & cảm ứng (`Pointer Events`), chống xuyên khối theo từng bước nhỏ (`sub-stepping`), bo góc (`corner-assist`), chống lẹm chéo, kiểm tra quét đường thoát cho khối lõm chữ `L`; đồng hồ chỉ bắt đầu đếm khi người chơi chạm nước đầu tiên; có đầy đủ Thắng/Thua, Hoàn tác (`Z`), Chơi lại (`R`), Gợi ý (`H`), Thoát về Menu (`Esc`).
- **5 màn chơi tách dữ liệu hoàn toàn khỏi code**: Lưu tại `public/levels/level-01.json` → `level-05.json`, nạp động qua `public/levels/index.json` kèm **Schema Validator** bắt lỗi (đè ô, ra ngoài biên, khối không liên thông, cổng không khớp kích thước/trục). Thêm Màn 6 chỉ cần thêm file dữ liệu, không sửa code.
- **Công cụ kiểm màn & tìm bước tối thiểu (A\* Solver)**:
  - CLI `npm run verify-levels` kiểm chứng toàn bộ màn chơi trước khi phát hành.
  - Tối ưu **A\* Bucket Queue + tỉa nhánh loại bỏ hoàn toàn** giúp giảm không gian duyệt Màn 5 từ ~92.400 trạng thái (~2,5 giây với BFS thường) xuống **52 trạng thái (~12ms)** mà vẫn bảo toàn 100% số bước tối thiểu (đã đối chứng bằng unit test).
  - Tích hợp sẵn trong game (nút **`🛠 Hiện Solver`**, ẩn mặc định để sân chơi gọn): xem số bước tối ưu, vẽ mũi tên **Gợi ý (`H`)**, **Tự động giải**, và **Studio JSON Màn 6** cho phép thêm nhanh khối/cổng/tường, nạp mẫu **Màn 6 — Bữa tiệc Disco (6×6, 8 khối, 12 bước tối ưu)**, lưu thẳng vào danh sách màn hoặc xuất file `.json`.
- **Trải nghiệm hoàn thiện & 7 Unit Tests tự động (`npm test`)**: Màn hình Splash Intro, Menu (`Chơi ngay` / `Âm thanh` / `Hướng dẫn` / `Thành tích` lưu qua `localStorage`), chủ đề Sân khấu Disco 3D, pháo hoa thắng màn, nhạc nền 124 BPM + hiệu ứng âm thanh tổng hợp 100% bằng Web Audio API; pipeline GitHub Actions tự động chạy test, `verify-levels` và deploy GitHub Pages.

**Chưa làm được (điểm còn yếu):**
- Chưa có các cơ chế động nâng cao ở giai đoạn sau của game gốc như **thang máy di chuyển**, **ô sinh khối mới**, **cổng đóng/mở theo lượt** hay hệ thống **booster**.
- Hiển thị ở mức 2.5D bằng Canvas 2D thuần (chưa dùng shader 3D hay hiệu ứng nghiền khối khi thoát cổng như bản mobile thương mại).
- Studio tạo màn hiện thao tác qua bảng chọn nhanh + mã JSON (chưa hỗ trợ kéo-thả đặt khối trực tiếp bằng chuột lên lưới Canvas).
- Trên trình duyệt chưa cấp quyền *Media autoplay*, quy định bảo mật **Autoplay Policy** của Chrome/Edge/Safari sẽ tạm giữ âm thanh cho tới cú chạm đầu tiên của người chơi.
- Chưa playtest rộng trên nhiều thiết bị di động thật (iOS Safari / Android Chrome) để tinh chỉnh độ nhạy chạm ngón tay và cân chỉnh `timeLimit` theo dữ liệu thực tế.

### 3. Màn 5 khó hơn màn 1 ở chỗ nào? Bạn tăng độ khó bằng cách nào?
Em áp dụng nguyên tắc **mỗi màn giới thiệu thêm đúng 1 cơ chế mới**, được kiểm chứng liên tục bằng A\* Solver để đảm bảo độ khó tăng đều và công bằng:

| Màn | Tên màn | Lưới | Điều mới duy nhất được học | Số bước tối ưu (A\*) | Thời gian |
|---|---|---:|---|---:|---:|
| 1 | Khởi động | `4×4` | Kéo khối vào cổng cùng màu & dọn khối chắn đường | **4 bước** | 45s |
| 2 | Góc khuất | `5×5` | Khối chữ `L`, tường cố định & kích thước cổng (cần đỗ tạm) | **7 bước** | 65s |
| 3 | Đường ray | `5×5` | Khối khóa trục (`↔` chỉ ngang, `↕` chỉ dọc) giao cắt nhau | **9 bước** | 75s |
| 4 | Phá băng | `5×6` | Khối đóng băng (`❄N`) chia đôi bảng — phải giải hai nửa để phá băng | **10 bước** | 90s |
| 5 | Tổng lực | `6×6` | Khối **2 lớp màu** (thoát vỏ ngoài → lộ lõi trong) tổng hợp mọi cơ chế | **14 bước** | 120s |

**Khác biệt cốt lõi ở Màn 5**: Màn 1 chỉ cần kéo 4 khối theo chuỗi tuyến tính (0 bước đỗ tạm). Sang Màn 5, người chơi phải **suy nghĩ ngược nhiều bước**: dời khối chữ `L` xanh lá `G1` sang phải → chủ động kéo khối dọc `C1` **lùi xuống xa cổng của chính nó** để mở đường cho khối 2 lớp `D1` chui khỏi góc tường → đưa `C1` lên thoát nhằm phá băng `❄2` → giải phóng khóa trục `H1`/`V1` → tách vỏ 2 lớp đúng thứ tự. Khó thực sự nhưng không có bước đoán mò và đã được Solver chứng minh tối ưu 14 bước.

### 4. Nếu có thêm 1 tuần, bạn làm gì trước tiên?
1. **Ngày 1–2 — Playtest thực tế & cân chỉnh cảm giác tay**: Cho 5–10 người chơi thử đủ 5 màn trên cả máy tính và điện thoại thật; đo thời gian qua màn, tần suất dùng Hoàn tác/Gợi ý để cân lại `timeLimit` và độ nhạy kéo cảm ứng.
2. **Ngày 3–4 — Visual Level Editor trực tiếp & chấm điểm độ khó**: Cho phép bấm/kéo trực tiếp trên lưới Canvas để vẽ màn xuất JSON; mở rộng Solver đo thêm số bước đỗ tạm bắt buộc và độ phân nhánh nhằm định lượng độ khó tự động.
3. **Ngày 5–6 — Mở rộng nội dung & cơ chế**: Bổ sung 1 cơ chế động mới (cổng đóng/mở theo lượt hoặc khóa–chìa) và thiết kế thêm 10 màn mới qua kiểm duyệt Solver.
4. **Ngày 7 — Trợ năng & tối ưu di động**: Thêm ký hiệu hình học hỗ trợ người mù màu và hoàn thiện cấu hình PWA toàn màn hình cho di động.

---

## Điểm nhấn Thiết kế (UI/UX & Game Feel)
Bên cạnh phần lập trình cốt lõi, em trực tiếp định hướng và tinh chỉnh toàn bộ trải nghiệm thị giác – tương tác cho game thay vì giữ giao diện mặc định:
- **Nhận diện thị giác thống nhất (Sân khấu Disco 3D & Gạch vát kim cương)**: Tự chọn chủ đề **Disco Lăng kính** xuyên suốt từ Splash, Menu, Chọn màn đến Bảng tổng kết Thắng/Thua; khi vào màn chơi, nền sân khấu tự động hạ dịu sang tông tím sâu kết hợp lòng bàn cờ tối để 7 màu khối gạch vát 4 mặt luôn đạt độ tương phản cao nhất, không gây rối mắt khi giải đố.
- **Tín hiệu trực quan dễ hiểu không cần đọc nhiều chữ (Visual Feedback)**: Bỏ toàn bộ nhãn ID kỹ thuật trên khối; thay bằng luồng sáng hút khi kéo khối tới sát cổng, mũi tên khóa trục 3D có hiệu ứng nhịp thở & cảnh báo vàng khi kéo sai hướng, biểu tượng bông tuyết vector sắc nét và âm thanh phản hồi từng thao tác (Web Audio API 124 BPM).
- **Bố cục & luồng người dùng gọn gàng**: Tối giản màn hình Splash (chỉ giữ Logo lắp ghép + tên `BLOCK OUT!`), tách rõ luồng Menu (`Chơi ngay` → ô chọn màn đa sắc, `Âm thanh`, `Hướng dẫn`, `Thành tích`), căn giữa cụm HUD trực diện phía trên bàn cờ, mặc định ẩn bảng Solver khi mới vào màn và phân màu 3D rõ ràng cho từng nút điều khiển.

---

## Kiến trúc mã nguồn & hướng dẫn kiểm tra

```text
public/levels/   # Dữ liệu tách riêng: index.json + level-01.json .. level-05.json
src/core/        # Logic thuần (không phụ thuộc DOM/Canvas): types, collision, rules, validator, solver
src/game/        # Renderer Canvas 2D, điều khiển kéo thả, nền Disco 3D, Web Audio API
scripts/         # CLI verify-levels kiểm tra schema & chứng minh giải được bằng A* Solver
tests/           # 7 Unit Tests (Vitest) bảo vệ luật biên, validator và tính tối ưu của Solver
```

```bash
npm install
npm run dev                  # Chạy cục bộ tại http://localhost:5173
npm test                     # Chạy 7 Unit Tests (Vitest)
npm run verify-levels -- -v  # Kiểm tra schema + chứng minh giải được & in lời giải từng màn
npm run build                # Kiểm tra TypeScript (tsc --noEmit) & build bản tĩnh vào dist/
```

*(Trên Windows PowerShell, nếu gặp chính sách chặn `npm.ps1`, dùng `npm.cmd` thay cho `npm`.)*

### Kiểm thử thêm Màn 6 không cần sửa code
- **Trực tiếp trên web**: Bấm **`🛠 Hiện Solver`** → tab **`JSON Màn chơi`** → chọn **`🔥 Mẫu Màn 6 Disco`** (hoặc tự lắp ghép bằng `+ Thêm khối`, `+ Cổng`, `+ Tường`) → **`✓ Kiểm Solver`** → **`▶ Chơi thử ngay`** hoặc **`⭐ Lưu vào danh sách màn chơi`**.
- **Thêm thành file dữ liệu**: Bấm **`📥 Tải .json`**, lưu vào `public/levels/level-06.json`, thêm `"level-06.json"` vào `public/levels/index.json` rồi chạy `npm run verify-levels`.

### Nguồn tài nguyên (Credits)
- **Đồ họa & Âm thanh**: 100% tự lập trình bằng HTML5 Canvas 2D, CSS và Web Audio API (không sao chép mã nguồn hay tài nguyên từ game gốc).
- **Font chữ miễn phí**: `Fredoka` từ Google Fonts (giấy phép SIL Open Font License).
