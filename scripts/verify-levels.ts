import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { createBoardFromLevel } from '../src/core/rules.ts';
import { formatSolverMove, solveBoard } from '../src/core/solver.ts';
import { LevelData } from '../src/core/types.ts';
import { validateLevelData } from '../src/core/validator.ts';

/**
 * CÔNG CỤ CLI KIỂM DUYỆT MÀN CHƠI (`npm run verify-levels` hoặc `npm run verify-levels -- -v`):
 * Tự động quét toàn bộ file JSON được khai báo trong `public/levels/index.json`:
 *  1. Kiểm tra cấu trúc & luật tĩnh bằng `validateLevelData`
 *  2. Chạy A* Solver chứng minh màn có giải được không & tìm số bước tối thiểu
 *  3. Thoát với mã lỗi 1 nếu có bất kỳ màn nào lỗi schema hoặc vô nghiệm.
 */

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const levelsDir = path.resolve(__dirname, '../public/levels');
const indexPath = path.join(levelsDir, 'index.json');

function main() {
  if (!fs.existsSync(indexPath)) {
    console.error(`Không tìm thấy file danh mục: ${indexPath}`);
    process.exit(1);
  }

  const manifest = JSON.parse(fs.readFileSync(indexPath, 'utf-8')) as { levels: string[] };
  if (!Array.isArray(manifest.levels) || manifest.levels.length === 0) {
    console.error('index.json phải chứa mảng "levels" không rỗng.');
    process.exit(1);
  }

  const verbose = process.argv.includes('--verbose') || process.argv.includes('-v');
  let allPassed = true;

  console.log('\n=== BLOCK OUT! LEVEL VERIFIER & A* SOLVER ===\n');
  console.log(
    `${'File'.padEnd(16)} ${'Tên màn'.padEnd(16)} ${'Lưới'.padEnd(6)} ${'Khối'.padEnd(6)} ${'Schema'.padEnd(8)} ${'Giải được'.padEnd(11)} ${'Tối ưu'.padEnd(9)} ${'Trạng thái'.padEnd(12)} ${'Thời gian'}`
  );
  console.log('-'.repeat(98));

  for (const filename of manifest.levels) {
    const filePath = path.join(levelsDir, filename);
    if (!fs.existsSync(filePath)) {
      console.error(`❌ Thiếu file: ${filename}`);
      allPassed = false;
      continue;
    }

    let raw: unknown;
    try {
      raw = JSON.parse(fs.readFileSync(filePath, 'utf-8'));
    } catch (err) {
      console.error(`❌ Lỗi cú pháp JSON ở ${filename}: ${(err as Error).message}`);
      allPassed = false;
      continue;
    }

    const validation = validateLevelData(raw);
    if (!validation.valid) {
      console.log(`${filename.padEnd(16)} LỖI SCHEMA`);
      for (const issue of validation.issues) {
        console.error(`   [${issue.severity.toUpperCase()}] ${issue.message}`);
      }
      allPassed = false;
      continue;
    }

    const level = raw as LevelData;
    const res = solveBoard(createBoardFromLevel(level));
    const statusText = res.solvable ? 'CÓ' : res.aborted ? 'QUÁ GIỚI HẠN' : 'VÔ NGHIỆM';

    console.log(
      `${filename.padEnd(16)} ${level.name.padEnd(16)} ${`${level.cols}×${level.rows}`.padEnd(6)} ${String(level.blocks.length).padEnd(6)} ${'OK'.padEnd(8)} ${statusText.padEnd(11)} ${String(res.optimalMoves ?? '-').padEnd(9)} ${String(res.statesExplored).padEnd(12)} ${res.elapsedMs}ms`
    );

    if (!res.solvable) {
      allPassed = false;
    } else if (verbose) {
      for (let i = 0; i < res.solution.length; i++) {
        console.log(`   ${formatSolverMove(res.solution[i], i + 1)}`);
      }
      console.log('');
    }
  }

  console.log('-'.repeat(98));
  if (!allPassed) {
    console.error('\n❌ Có ít nhất một màn không hợp lệ hoặc vô nghiệm!\n');
    process.exit(1);
  }
  console.log(`\n✅ Toàn bộ ${manifest.levels.length} màn đều hợp lệ và đã chứng minh giải được!\n`);
}

main();
