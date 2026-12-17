# Block Out! — Color Sort Puzzle (Bài về nhà · Builder)

- **Chơi trực tiếp trên web**: https://letrungbinh.github.io/block-out-puzzle/
- **Mã nguồn (GitHub)**: https://github.com/Letrungbinh/block-out-puzzle
- **Nhật ký dùng AI**: [AI_LOG.md](./AI_LOG.md)

Bản dựng lại cơ chế chính của **Block Out! – Color Sort Puzzle** (Grand Games) trên nền web (**HTML5 Canvas 2D + TypeScript + Vite**), tách rời hoàn toàn dữ liệu 5 màn chơi sang JSON và tích hợp công cụ **A\* Solver + Studio tạo màn JSON trực quan**.

- **Âm thanh & Đồ họa**: 100% tự vẽ thủ công bằng Canvas 2D & CSS (chủ đề **Sân khấu Disco Lăng kính 3D**, gạch vát cạnh kim cương 4 mặt, khung bàn cờ tím ánh kim, hiệu ứng phát sáng cổng, mũi tên khóa trục 3D động) và tổng hợp âm thanh trực tiếp bằng **Web Audio API** (nhạc nền sôi động 124 BPM + hiệu ứng Splash, bấm nút, kéo/thoát khối, tách lớp, vỡ băng, thắng/thua) — **không sao chép code hay tài nguyên từ game gốc**.
- **Font miễn phí**: `Fredoka` (Google Fonts, SIL Open Font License) dùng cho tiêu đề, nút bấm, HUD và con số trên khối băng.

---

## Trả lời 4 câu hỏi đề bài

### 1. Bạn chọn game nào, và vì sao?
Mình chọn **Block Out! – Color Sort Puzzle** vì:
- **Luật chơi cốt lõi rõ ràng nhưng có chiều sâu**: Kéo khối màu tự do theo ô lưới vào cổng cùng màu ở viền bảng giúp người mới hiểu ngay trong vài giây, nhưng khi kết hợp thêm khối chữ `L`, tường cố định, khóa trục `↔`/`↕`, khối đóng băng `❄N` và khối 2 lớp màu thì có thể tạo ra các màn đòi hỏi tư duy ngược nhiều bước.
- **Thử thách kỹ thuật sát thực tế**: Kéo thả mượt theo lưới có bo góc (`corner-assist`), kiểm tra quét đường thoát cho khối lõm chữ `L`, và xây dựng công cụ **A\* Solver** tìm số bước tối thiểu đều là những bài toán thực tế có thể hoàn thiện chắc chắn trong 72 giờ.

### 2. Bạn làm được gì, chưa làm được gì?
**Đã làm được:**
- **Cơ chế chơi mượt, đúng luật**: Hỗ trợ cả chuột & cảm ứng (`Pointer Events` + sub-stepping chống xuyên khối + bo góc + chống lẹm chéo), kiểm tra quét trượt đường thoát cho khối chữ `L`, đồng hồ đếm ngược chỉ chạy từ nước đi đầu tiên, Thắng/Thua rõ ràng, Hoàn tác (`Z`), Chơi lại (`R`), Gợi ý (`H`), Thoát về Menu (`Esc`).
- **Trải nghiệm hoàn chỉnh chủ đề Disco**: Màn hình **Splash Intro** (logo 4 khối lắp ghép + âm thanh nhận diện), **Menu chính** (`Chơi ngay` → chọn màn, `Âm thanh`, `Hướng dẫn`, `Thành tích` lưu kỷ lục sao/bước/thời gian qua `localStorage`), nền sân khấu Disco chuyển mượt sang chế độ dịu sâu khi vào chơi, pháo hoa và bảng tổng kết Thắng/Thua 3D.
- **5 màn chơi tăng độ khó tách khỏi code**: Tách thành 5 file trong `public/levels/level-01.json` → `level-05.json` nạp qua danh mục `public/levels/index.json` kèm **Schema Validator**. Thêm màn thứ 6 không cần sửa code.
- **Điểm cộng — A\* Solver & Studio tạo màn trực quan**:
  - CLI `npm run verify-levels` kiểm chứng schema, khả năng giải và số bước tối thiểu của toàn bộ màn chơi.
  - Bảng **`🛠 Hiện Solver`** tích hợp ngay trong game (mặc định ẩn để sân chơi gọn): kiểm tra giải được / vô nghiệm, **Gợi ý (`H`)** vẽ đường mũi tên tối ưu, **Tự động giải**, và tab **JSON Màn chơi** có **Studio thêm nhanh khối / cổng / tường / khóa trục / băng / 2 lớp**, nạp mẫu **Màn 6 — Bữa tiệc Disco (6×6, 8 khối, 12 bước tối ưu)**, lưu thẳng vào danh sách chơi hoặc tải file `.json`.
- **7 Unit Test tự động (`npm test`)** khóa chặt các trường hợp biên (góc lõm chữ `L`, khóa trục, 2 lớp + băng, validator, màn vô nghiệm, đối chứng A\* tỉa nhánh = không tỉa nhánh).

**Chưa làm được (còn yếu):**
- Chưa có các cơ chế động nâng cao ở các màn sau trong game gốc như **thang máy di chuyển**, **ô sinh khối mới**, **cổng đóng/mở theo lượt** hay hệ thống **booster**.
- Đồ họa 2.5D vẽ bằng Canvas 2D (chưa có shader 3D hay hoạt ảnh nghiền khối như bản mobile thương mại).
- Studio tạo màn hiện thêm/chỉnh nhanh qua bảng chọn + JSON (chưa hỗ trợ kéo-thả đặt khối trực tiếp bằng chuột lên lưới để vẽ màn).
- Trên trình duyệt mặc định (Chrome/Edge/Safari), chính sách **Autoplay Policy** có thể tạm khóa âm thanh cho tới cú chạm đầu tiên nếu người dùng chưa cấp quyền *Media autoplay* cho trang web.
- Chưa playtest rộng trên nhiều điện thoại thật (iOS Safari / Android Chrome) để tinh chỉnh độ nhạy chạm ngón tay và cân lại `timeLimit` theo dữ liệu người chơi thật.

### 3. Màn 5 khó hơn màn 1 ở chỗ nào? Bạn tăng độ khó bằng cách nào?
Mình áp dụng nguyên tắc **mỗi màn dạy thêm đúng 1 cơ chế mới**, được kiểm chứng bằng A\* Solver:

| Màn | Tên màn | Lưới | Điều MỚI duy nhất được học | Bước tối ưu (Solver) | Thời gian |
|---|---|---:|---|---:|---:|
| 1 | Khởi động | `4×4` | Luật kéo khối màu ra đúng cổng & dọn khối chắn đường | **4 bước** | 45s |
| 2 | Góc khuất | `5×5` | Khối chữ `L`, ô tường cố định & kích thước cổng (cần đỗ tạm) | **7 bước** | 65s |
| 3 | Đường ray | `5×5` | Khối khóa trục (`↔` chỉ ngang, `↕` chỉ dọc) giao cắt nhau | **9 bước** | 75s |
| 4 | Phá băng | `5×6` | Khối đóng băng (`❄N`) chia đôi bảng — phải giải 2 nửa để phá băng | **10 bước** | 90s |
| 5 | Tổng lực | `6×6` | Khối **2 lớp màu** (thoát vỏ ngoài → lộ lõi trong) tổng hợp mọi cơ chế cũ | **14 bước** | 120s |

**Khác biệt cốt lõi ở Màn 5**: Màn 1 chỉ cần kéo 4 khối theo chuỗi tuyến tính (0 bước đỗ tạm). Ở Màn 5, người chơi phải **suy nghĩ ngược nhiều bước**: dời khối chữ `L` xanh lá `G1` sang phải → cố tình kéo khối dọc `C1` **lùi xuống xa cổng của chính nó** để mở lối cho khối 2 lớp `D1` chui khỏi góc tường → bắn `C1` thoát để phá băng `❄2` → tháo khóa trục `H1`/`V1` → tách vỏ 2 lớp đúng thứ tự. Khó thật sự nhưng công bằng và đã được Solver chứng minh tối ưu 14 bước.

### 4. Nếu có thêm 1 tuần, bạn làm gì trước tiên?
1. **Ngày 1–2 (Playtest & tinh chỉnh cảm giác tay)**: Cho 5–10 người chơi thử cả 5 màn trên cả máy tính lẫn điện thoại thật; ghi nhận tỷ lệ thắng, số lần dùng Hoàn tác/Gợi ý để cân lại `timeLimit` và độ nhạy kéo cảm ứng.
2. **Ngày 3–4 (Kéo-thả thiết kế màn trực tiếp & chấm độ khó tự động)**: Nâng cấp Studio tạo màn cho phép bấm/kéo trực tiếp trên lưới Canvas; mở rộng Solver tính thêm số bước đỗ tạm bắt buộc và độ phân nhánh để ước lượng điểm độ khó tự động.
3. **Ngày 5–6 (Mở rộng nội dung & cơ chế)**: Thêm 1 cơ chế động mới (như cổng đóng/mở theo lượt hoặc khóa–chìa) và xây dựng thêm 10 màn mới đã qua kiểm chứng Solver.
4. **Ngày 7 (Trợ năng & đóng gói)**: Bổ sung ký hiệu hình học hỗ trợ người mù màu và đóng gói PWA toàn màn hình mượt cho thiết bị di động.

---

## Hướng dẫn chạy, kiểm màn & thêm Màn 6

```bash
npm install
npm run dev                  # Chạy bản chơi được tại http://localhost:5173
npm test                     # Chạy 7 unit test (Vitest)
npm run verify-levels -- -v  # Kiểm tra schema + chứng minh giải được & in lời giải
npm run build                # Kiểm tra TypeScript & build bản tĩnh vào dist/
```

*(Trên Windows PowerShell nếu bị chặn `npm.ps1`, thay `npm` bằng `npm.cmd`.)*

### Thêm Màn 6 mà KHÔNG cần sửa code
1. **Ngay trên web**: Bấm **`🛠 Hiện Solver`** → tab **`JSON Màn chơi`** → bấm **`🔥 Mẫu Màn 6 Disco`** (hoặc tự lắp ghép bằng các nút `+ Thêm khối`, `+ Cổng`, `+ Tường`) → **`✓ Kiểm Solver`** → **`▶ Chơi thử ngay`** hoặc **`⭐ Lưu vào danh sách màn chơi`**.
2. **Lưu vĩnh viễn thành file dữ liệu**: Bấm **`📥 Tải .json`**, chép file `level-06.json` vào `public/levels/` và thêm `"level-06.json"` vào mảng `"levels"` trong `public/levels/index.json` → chạy `npm run verify-levels` để xác minh.

### Triển khai bản chơi được (Deploy)
- **GitHub Pages**: Push repo công khai lên nhánh `main` → vào **Settings → Pages → Source: GitHub Actions** (workflow `.github/workflows/deploy.yml` có sẵn sẽ tự chạy test, kiểm màn, build và xuất bản link).
- **itch.io**: Chạy `npm run build`, nén toàn bộ file bên trong thư mục `dist/` thành file `.zip` (`index.html` ở gốc) rồi tải lên dạng HTML5 game.
