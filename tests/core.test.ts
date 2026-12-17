import fs from 'node:fs';
import path from 'node:path';
import { describe, expect, it } from 'vitest';
import { canPlaceBlock } from '../src/core/collision.ts';
import {
  applyBlockExit,
  createBoardFromLevel,
  findMatchingExitGate,
} from '../src/core/rules.ts';
import { solveBoard } from '../src/core/solver.ts';
import { LevelData } from '../src/core/types.ts';
import { validateLevelData } from '../src/core/validator.ts';

describe('Luật cốt lõi Block Out!', () => {
  it('chặn khối chữ L thoát qua cổng nếu có khối khác hoặc tường nằm trong góc lõm', () => {
    const level: LevelData = {
      id: 'concave-check',
      name: 'Kiểm tra góc lõm',
      cols: 4,
      rows: 4,
      timeLimit: 30,
      walls: [],
      gates: [
        { edge: 'right', start: 0, length: 2, color: 'red' },
        { edge: 'bottom', start: 0, length: 2, color: 'blue' },
      ],
      blocks: [
        // Khối chữ L chiếm (2,0), (3,0), (2,1) -> góc lõm ở (3,1)
        { id: 'L1', color: 'red', x: 2, y: 0, cells: [[0, 0], [1, 0], [0, 1]] },
        // Khối B1 nằm gọn trong góc lõm (3,1), chắn không cho ô (2,1) trượt sang phải!
        { id: 'B1', color: 'blue', x: 3, y: 1, cells: [[0, 0]] },
      ],
    };

    const board = createBoardFromLevel(level);
    expect(findMatchingExitGate(board, board.blocks[0])).toBeNull();

    // Kéo B1 ra khỏi góc lõm -> L1 lập tức thoát qua cổng phải được
    board.blocks[1].y = 2;
    expect(findMatchingExitGate(board, board.blocks[0])?.edge).toBe('right');
  });

  it('khóa trục ngang không cho thoát qua cổng trên dù đứng sát mép trên', () => {
    const level: LevelData = {
      id: 'axis-check',
      name: 'Kiểm tra khóa trục',
      cols: 4,
      rows: 4,
      timeLimit: 30,
      walls: [],
      gates: [
        { edge: 'top', start: 0, length: 2, color: 'red' },
        { edge: 'right', start: 0, length: 1, color: 'red' },
      ],
      blocks: [
        { id: 'H1', color: 'red', x: 0, y: 0, cells: [[0, 0], [1, 0]], axis: 'horizontal' },
      ],
    };

    const board = createBoardFromLevel(level);
    expect(findMatchingExitGate(board, board.blocks[0])).toBeNull();
    expect(canPlaceBlock(board, board.blocks[0], 2, 0)).toBe(true);
    expect(findMatchingExitGate(board, board.blocks[0], 2, 0)?.edge).toBe('right');
  });

  it('tách lớp vỏ khối 2 màu giữ lại lõi bên trong và làm tan băng các khối khác', () => {
    const level: LevelData = {
      id: 'layer-ice',
      name: '2 lớp + Băng',
      cols: 4,
      rows: 4,
      timeLimit: 40,
      walls: [],
      gates: [
        { edge: 'top', start: 0, length: 2, color: 'red' },
        { edge: 'bottom', start: 0, length: 2, color: 'blue' },
        { edge: 'right', start: 2, length: 1, color: 'green' },
      ],
      blocks: [
        { id: 'D1', color: 'red', innerColor: 'blue', x: 0, y: 0, cells: [[0, 0], [1, 0]] },
        { id: 'G1', color: 'green', x: 2, y: 2, cells: [[0, 0], [1, 0]], ice: 1 },
      ],
    };

    const board = createBoardFromLevel(level);
    expect(findMatchingExitGate(board, board.blocks[1])).toBeNull();

    const { nextBoard, peeled, thawedIds } = applyBlockExit(board, 'D1', 0, 0);
    expect(peeled).toBe(true);
    expect(thawedIds).toEqual(['G1']);
    expect(nextBoard.blocks[0].removed).toBe(false);
    expect(nextBoard.blocks[0].color).toBe('blue');
    expect(nextBoard.blocks[0].innerColor).toBeNull();
    expect(findMatchingExitGate(nextBoard, nextBoard.blocks[1])?.edge).toBe('right');
  });
});

describe('Schema Validator', () => {
  it('bắt lỗi khối đè lên nhau và khối rộng hơn cổng', () => {
    const bad: LevelData = {
      id: 'bad',
      name: 'Màn lỗi',
      cols: 4,
      rows: 4,
      timeLimit: 30,
      walls: [],
      gates: [{ edge: 'top', start: 0, length: 1, color: 'red' }],
      blocks: [
        { id: 'R1', color: 'red', x: 0, y: 1, cells: [[0, 0], [1, 0]] },
        { id: 'R2', color: 'red', x: 1, y: 1, cells: [[0, 0]] },
      ],
    };

    const res = validateLevelData(bad);
    expect(res.valid).toBe(false);
    expect(res.issues.some((i) => i.message.includes('đè lên'))).toBe(true);
    expect(res.issues.some((i) => i.message.includes('không có cổng phù hợp'))).toBe(true);
  });
});

describe('A* Solver kiểm màn & tìm bước tối thiểu', () => {
  it('phát hiện chính xác màn vô nghiệm (bị tường ngăn kín)', () => {
    const trapped: LevelData = {
      id: 'trapped',
      name: 'Vô nghiệm',
      cols: 4,
      rows: 4,
      timeLimit: 30,
      walls: [[2, 0], [2, 1], [2, 2], [2, 3]],
      gates: [{ edge: 'right', start: 0, length: 2, color: 'red' }],
      blocks: [{ id: 'R1', color: 'red', x: 0, y: 0, cells: [[0, 0], [0, 1]] }],
    };

    const res = solveBoard(createBoardFromLevel(trapped));
    expect(res.solvable).toBe(false);
    expect(res.aborted).toBe(false);
    expect(res.optimalMoves).toBeNull();
  });

  it('đối chứng A* có tỉa nhánh và không tỉa nhánh cho ra cùng số bước tối thiểu 100%', () => {
    const levelsDir = path.resolve(process.cwd(), 'public/levels');
    for (const file of ['level-01.json', 'level-02.json', 'level-03.json', 'level-04.json']) {
      const level = JSON.parse(fs.readFileSync(path.join(levelsDir, file), 'utf-8')) as LevelData;
      const pruned = solveBoard(createBoardFromLevel(level), { useDominancePruning: true });
      const exactUnpruned = solveBoard(createBoardFromLevel(level), {
        useDominancePruning: false,
        maxStates: 80_000,
      });
      expect(pruned.solvable).toBe(true);
      expect(exactUnpruned.solvable).toBe(true);
      expect(pruned.optimalMoves).toBe(exactUnpruned.optimalMoves);
    }
  });

  it('cả 5 file JSON trong public/levels/ đều hợp lệ, giải được và tăng độ khó liên tục', () => {
    const levelsDir = path.resolve(process.cwd(), 'public/levels');
    const manifest = JSON.parse(
      fs.readFileSync(path.join(levelsDir, 'index.json'), 'utf-8')
    ) as { levels: string[] };

    expect(manifest.levels.length).toBeGreaterThanOrEqual(5);
    const optimalMoves: number[] = [];

    for (const file of manifest.levels) {
      const raw = JSON.parse(fs.readFileSync(path.join(levelsDir, file), 'utf-8'));
      expect(validateLevelData(raw).valid, `${file} phải hợp lệ`).toBe(true);

      const solved = solveBoard(createBoardFromLevel(raw as LevelData));
      expect(solved.solvable, `${file} phải giải được`).toBe(true);
      optimalMoves.push(solved.optimalMoves!);
    }

    // Số bước tối thiểu phải tăng dần chặt qua 5 màn cốt lõi (Màn 1 -> Màn 5)
    for (let i = 1; i < 5; i++) {
      expect(optimalMoves[i]).toBeGreaterThan(optimalMoves[i - 1]);
    }
  });
});
