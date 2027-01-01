/*
 * Shashka yadrosi testlari.
 * Ishga tushirish:  node tests/game.test.js   yoki   bun tests/game.test.js
 * Hech qanday tashqi paket talab qilmaydi (node:assert).
 */
'use strict';

const assert = require('node:assert/strict');
const C = require('../core.js');

let passed = 0;
function test(name, fn) {
  try {
    fn();
    passed++;
    console.log('  ✓ ' + name);
  } catch (err) {
    console.error('  ✗ ' + name);
    console.error(err && err.stack ? err.stack : err);
    process.exitCode = 1;
  }
}

function boardWith(pieces) {
  const b = C.createEmptyBoard();
  for (const [sq, piece] of pieces) b[C.parseSquare(sq)] = piece;
  return b;
}
const W = C.MAN, WK = C.KING, B = -C.MAN, BK = -C.KING;
const s = C.parseSquare;
function notations(moves) { return moves.map(C.moveToNotation).sort(); }
function zeroCounters() { return { quietPlies: 0, threeVsOneMoves: 0 }; }

console.log('\nShashka yadrosi testlari');

test('Boshlang\'ich taxta: 24 dona, har ikki tomonga 7 ta yurish', () => {
  const b = C.createInitialBoard();
  const c = C.countPieces(b);
  assert.deepEqual(c, { whiteMen: 12, whiteKings: 0, blackMen: 12, blackKings: 0 });
  const wm = C.generateMoves(b, C.WHITE);
  const bm = C.generateMoves(b, C.BLACK);
  assert.equal(wm.length, 7);
  assert.equal(bm.length, 7);
  assert.ok(wm.every(m => !m.isCapture && m.path.length === 2));
  assert.ok(bm.every(m => !m.isCapture && m.path.length === 2));
  assert.equal(C.evaluate(b), 0);
});

test('Majburiy urish: urish bor bo\'lsa, tinch yurishlar berilmaydi', () => {
  const b = boardWith([['c3', W], ['d4', B], ['a1', W]]);
  const moves = C.generateMoves(b, C.WHITE);
  assert.ok(moves.length > 0);
  assert.ok(moves.every(m => m.isCapture), 'Barcha yurishlar urish bo\'lishi kerak');
  assert.deepEqual(notations(moves), ['c3:e5']);
  // Qora uchun ham xuddi shu qoida: d4:c3 mavjud, boshqa tinch yurish yo'q.
  const blackMoves = C.generateMoves(b, C.BLACK);
  assert.ok(blackMoves.length > 0 && blackMoves.every(m => m.isCapture));
});

test('Zanjirli urish: urishni yarim yo\'lda to\'xtatib bo\'lmaydi', () => {
  const b = boardWith([['c3', W], ['d4', B], ['f6', B]]);
  const moves = C.generateMoves(b, C.WHITE);
  assert.deepEqual(notations(moves), ['c3:e5:g7']);
  assert.deepEqual(moves[0].captures.map(C.squareName), ['d4', 'f6']);
  assert.deepEqual(moves[0].path.map(C.squareName), ['c3', 'e5', 'g7']);
  const after = C.applyMove(b, moves[0]);
  assert.equal(after[s('c3')], 0);
  assert.equal(after[s('d4')], 0);
  assert.equal(after[s('f6')], 0);
  assert.equal(after[s('e5')], 0);
  assert.equal(after[s('g7')], W);
});

test('Orqaga urish (rus shashkasi): oddiy dona orqaga ham uradi', () => {
  const b = boardWith([['e5', W], ['d4', B], ['h2', W]]);
  const moves = C.generateMoves(b, C.WHITE);
  assert.ok(moves.every(m => m.isCapture));
  assert.deepEqual(notations(moves), ['e5:c3']);
  const after = C.applyMove(b, moves[0]);
  assert.equal(after[s('e5')], 0);
  assert.equal(after[s('d4')], 0);
  assert.equal(after[s('c3')], W);
});

test('Damka: diagonal bo\'ylab istalgan masofaga yuradi', () => {
  const b = boardWith([['a1', WK], ['h8', BK]]);
  const moves = C.generateMoves(b, C.WHITE);
  assert.deepEqual(notations(moves), [
    'a1-b2', 'a1-c3', 'a1-d4', 'a1-e5', 'a1-f6', 'a1-g7', 'a1-h8'
  ].filter(n => n !== 'a1-h8').sort()); // h8 band
  assert.ok(moves.every(m => !m.isCapture && !m.promote));
});

test('Damka uzoqdan uradi va urilgan donadan keyingi istalgan bo\'sh katakka qo\'nadi', () => {
  const b = boardWith([['a1', WK], ['c3', B]]);
  const moves = C.generateMoves(b, C.WHITE);
  assert.deepEqual(notations(moves), ['a1:d4', 'a1:e5', 'a1:f6', 'a1:g7', 'a1:h8'].sort());
  assert.ok(moves.every(m => m.isCapture && m.captures.length === 1 && m.captures[0] === s('c3')));
  const after = C.applyMove(b, moves.find(m => m.to === s('e5')));
  assert.equal(after[s('a1')], 0);
  assert.equal(after[s('c3')], 0);
  assert.equal(after[s('e5')], WK);
});

test('Damka zanjiri: yo\'nalishni o\'zgartirib ketma-ket uradi, urilgan dona qayta urilmaydi', () => {
  const b = boardWith([['a1', WK], ['c3', B], ['f6', B]]);
  const moves = C.generateMoves(b, C.WHITE);
  assert.deepEqual(notations(moves), ['a1:d4:g7', 'a1:d4:h8', 'a1:e5:g7', 'a1:e5:h8'].sort());
  for (const m of moves) {
    assert.equal(m.captures.length, 2);
    assert.equal(new Set(m.captures).size, 2);
  }
  const after = C.applyMove(b, moves.find(m => C.moveToNotation(m) === 'a1:e5:h8'));
  assert.equal(after[s('h8')], WK);
  assert.equal(after[s('c3')], 0);
  assert.equal(after[s('f6')], 0);
});

test('Damka ikkita donani bir urishda sakrab o\'ta olmaydi', () => {
  const b = boardWith([['a1', WK], ['c3', B], ['d4', B]]);
  const moves = C.generateMoves(b, C.WHITE);
  assert.deepEqual(notations(moves), ['a1-b2']); // urish yo'q, chunki orqada joy yo'q
  assert.ok(moves.every(m => !m.isCapture));
});

test('Promotsiya: oddiy dona oxirgi qatorga yetganda damkaga aylanadi', () => {
  const b = boardWith([['b6', W], ['h2', B]]);
  // b6 -> c7 (qora uyasi emas, bo'sh katak), keyin keyingi yurishda c7->d8 yoki b8.
  const b2 = boardWith([['c7', W], ['h2', B]]);
  const moves = C.generateMoves(b2, C.WHITE);
  const promo = moves.find(m => m.to === s('b8'));
  assert.ok(promo && promo.promote);
  const after = C.applyMove(b2, promo);
  assert.equal(after[s('b8')], WK);
  const noPromo = moves.find(m => m.to === s('d8'));
  assert.ok(noPromo && noPromo.promote);
});

test('Promotsiya urish paytida: dona damkaga aylanib, zanjirni davom ettiradi', () => {
  const b = boardWith([['b6', W], ['c7', B], ['e7', B]]);
  const moves = C.generateMoves(b, C.WHITE);
  assert.deepEqual(notations(moves), ['b6:d8:f6', 'b6:d8:g5', 'b6:d8:h4'].sort());
  for (const m of moves) {
    assert.equal(m.promote, true);
    const after = C.applyMove(b, m);
    assert.equal(after[m.to], WK, 'Yakuniy katakda damka turishi kerak');
    assert.equal(after[s('c7')], 0);
    assert.equal(after[s('e7')], 0);
  }
});

test('Mag\'lubiyat: donasi qolmagan yoki yurishi bo\'lmagan tomon yutqazadi', () => {
  const emptyBlack = boardWith([['c3', W]]);
  let r = C.getGameResult(emptyBlack, C.BLACK, {});
  assert.equal(r.over, true);
  assert.equal(r.winner, C.WHITE);
  assert.equal(r.reason, 'no_pieces');

  const blocked = boardWith([['a1', B], ['c3', W]]);
  // Qora oddiy dona a1 da: oldinga (pastga) yura olmaydi, urish ham yo'q.
  r = C.getGameResult(blocked, C.BLACK, {});
  assert.equal(r.over, true);
  assert.equal(r.winner, C.WHITE);
  assert.equal(r.reason, 'no_moves');

  r = C.getGameResult(C.createInitialBoard(), C.WHITE, {});
  assert.equal(r.over, false);
});

test('Durang: uch marta takrorlanish', () => {
  const b = boardWith([['c3', W], ['f6', B]]);
  const key = C.positionKey(b, C.WHITE);
  assert.equal(C.getGameResult(b, C.WHITE, { counters: zeroCounters(), repetitions: { [key]: 2 }, key }).over, false);
  const r = C.getGameResult(b, C.WHITE, { counters: zeroCounters(), repetitions: { [key]: 3 }, key });
  assert.equal(r.over, true);
  assert.equal(r.draw, true);
  assert.equal(r.reason, 'repetition');
});

test('Durang: 15 yurish har ikki tomon faqat damka urolmasa (30 ply)', () => {
  const b = boardWith([['a1', WK], ['c1', WK], ['h8', BK]]);
  let r = C.getGameResult(b, C.WHITE, { counters: { quietPlies: 29, threeVsOneMoves: 0 } });
  assert.equal(r.over, false);
  r = C.getGameResult(b, C.WHITE, { counters: { quietPlies: 30, threeVsOneMoves: 0 } });
  assert.equal(r.over, true);
  assert.equal(r.draw, true);
  assert.equal(r.reason, 'quiet_king_moves');
});

test('Durang: bitta damka qarshi bitta damka', () => {
  const b = boardWith([['a1', WK], ['h8', BK]]);
  const r = C.getGameResult(b, C.WHITE, { counters: zeroCounters() });
  assert.equal(r.over, true);
  assert.equal(r.draw, true);
  assert.equal(r.reason, 'one_vs_one');
});

test('Durang: 3+ damka bitta damkaga qarshi 15-yurishda urilmasa', () => {
  const b = boardWith([['a1', WK], ['c1', WK], ['e1', WK], ['h8', BK]]);
  let r = C.getGameResult(b, C.WHITE, { counters: { quietPlies: 0, threeVsOneMoves: 14 } });
  assert.equal(r.over, false);
  r = C.getGameResult(b, C.WHITE, { counters: { quietPlies: 0, threeVsOneMoves: 15 } });
  assert.equal(r.over, true);
  assert.equal(r.draw, true);
  assert.equal(r.reason, 'three_vs_one');

  // Kuchli tomonning 15-yurishi hisoblagichni 15 ga yetkazadi va durang bo'ladi.
  const moves = C.generateMoves(b, C.WHITE).filter(m => !m.isCapture);
  assert.ok(moves.length > 0);
  const after = C.applyMove(b, moves[0]);
  const counters = C.advanceCounters({ quietPlies: 0, threeVsOneMoves: 14 }, b, moves[0], C.WHITE, after);
  assert.equal(counters.threeVsOneMoves, 15);
  assert.equal(C.getGameResult(after, C.BLACK, { counters }).reason, 'three_vs_one');
});

test('Hisoblagichlar: oddiy dona yurishi yoki urish "faqat damka" siklini nolga tushiradi', () => {
  const b = boardWith([['a1', WK], ['c1', WK], ['h8', BK], ['b6', B]]);
  const kingMove = C.generateMoves(b, C.WHITE).find(m => !m.isCapture);
  const c1 = C.advanceCounters({ quietPlies: 10, threeVsOneMoves: 0 }, b, kingMove, C.WHITE);
  assert.equal(c1.quietPlies, 11);
  const bMan = boardWith([['c3', W], ['d4', B], ['a1', W]]);
  const cap = C.generateMoves(bMan, C.WHITE)[0];
  const c2 = C.advanceCounters({ quietPlies: 10, threeVsOneMoves: 4 }, bMan, cap, C.WHITE);
  assert.equal(c2.quietPlies, 0);
  assert.equal(c2.threeVsOneMoves, 0);
});

test('AI: barcha rejimlar qonuniy yurish qaytaradi va majburiy urishga bo\'ysunadi', () => {
  const b = boardWith([['c3', W], ['d4', B], ['f6', B], ['a1', W]]);
  for (const mode of ['easy', 'normal', 'hard']) {
    const res = C.findBestMove(b, C.WHITE, { mode, timeLimitMs: 300 });
    assert.ok(res && res.move, mode + ' yurish qaytarishi kerak');
    assert.equal(res.move.isCapture, true);
    assert.deepEqual(C.moveToNotation(res.move), 'c3:e5:g7');
  }
});

test('AI Oddiy: har doim qonuniy yurish, yakuniy holatda null', () => {
  const b = C.createInitialBoard();
  let seed = 123456789;
  const rng = () => { seed = (seed * 1664525 + 1013904223) >>> 0; return seed / 4294967296; };
  const legal = C.generateMoves(b, C.WHITE).map(C.moveToNotation).sort();
  for (let i = 0; i < 30; i++) {
    const res = C.findBestMove(b, C.WHITE, { mode: 'easy', rng });
    assert.ok(legal.includes(C.moveToNotation(res.move)));
  }
  assert.equal(C.findBestMove(boardWith([['a1', B]]), C.BLACK, { mode: 'easy' }), null);
});

test('AI Normal: Minimax (Alpha-Beta\'siz) 4 chuqurlikkacha hisoblaydi', () => {
  const b = C.createInitialBoard();
  const res = C.findBestMove(b, C.WHITE, { mode: 'normal', timeLimitMs: 5000 });
  assert.ok(res && res.move);
  assert.equal(C.generateMoves(b, C.WHITE).some(m => C.moveToNotation(m) === C.moveToNotation(res.move)), true);
  assert.ok(res.depth >= 3, 'Normal kamida 3 chuqurlik: ' + res.depth);
  assert.ok(res.depth <= 4, 'Normal 4 dan oshmasligi kerak: ' + res.depth);
});

test('AI Qiyin: Alpha-Beta + iterativ chuqurlashuv, vaqt chegarasida kuchli yurish', () => {
  const b = C.createInitialBoard();
  const t0 = Date.now();
  const res = C.findBestMove(b, C.WHITE, { mode: 'hard', timeLimitMs: 1200 });
  const elapsed = Date.now() - t0;
  assert.ok(res && res.move);
  assert.equal(C.generateMoves(b, C.WHITE).some(m => C.moveToNotation(m) === C.moveToNotation(res.move)), true);
  assert.ok(res.depth >= 5, 'Qiyin kamida 5 chuqurlik: ' + res.depth + ' (vaqt ' + elapsed + 'ms)');
  assert.ok(elapsed < 2500, 'Vaqt chegarasi oshib ketdi: ' + elapsed + 'ms');
  console.log('      → Qiyin: chuqurlik=' + res.depth + ', tugunlar=' + res.nodes + ', vaqt=' + elapsed + 'ms');
});

test('Integratsiya: tasodifiy o\'yin qonuniy yakun topadi (duranglar bilan)', () => {
  let seed = 987654321;
  const rng = () => { seed = (seed * 1664525 + 1013904223) >>> 0; return seed / 4294967296; };
  for (let game = 0; game < 12; game++) {
    let board = C.createInitialBoard();
    let side = C.WHITE;
    let counters = zeroCounters();
    const reps = {};
    const key = C.positionKey(board, side);
    reps[key] = 1;
    let result = null;
    for (let ply = 0; ply < 600; ply++) {
      const options = { counters, repetitions: reps, key: C.positionKey(board, side) };
      result = C.getGameResult(board, side, options);
      if (result.over) break;
      const moves = C.generateMoves(board, side);
      const move = moves[Math.floor(rng() * moves.length)];
      const nb = C.applyMove(board, move);
      counters = C.advanceCounters(counters, board, move, side, nb);
      board = nb;
      side = -side;
      const nk = C.positionKey(board, side);
      reps[nk] = (reps[nk] || 0) + 1;
    }
    assert.ok(result && result.over, 'O\'yin 600 ply ichida tugashi kerak');
    assert.ok(result.draw ? result.winner === 0 : (result.winner === C.WHITE || result.winner === C.BLACK));
  }
});

console.log('\n' + passed + ' ta test o\'tdi' + (process.exitCode ? ' (xatolar bor)' : ''));
