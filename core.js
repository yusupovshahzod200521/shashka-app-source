/*
 * Shashka o'yini yadrosi — Rus shashkasi (8x8).
 * Brauzerda: window.ShashkaCore
 * Node/Bun testlarida: module.exports
 *
 * Donolar:  1 = oq oddiy,  2 = oq damka,  -1 = qora oddiy,  -2 = qora damka
 * Yurishlar: { from, to, path: [from, ...oraliq, to], captures: [...], isCapture, promote }
 * Yon tomon: WHITE = 1, BLACK = -1
 */
(function (root, factory) {
  'use strict';
  var api = factory();
  if (typeof module === 'object' && module.exports) module.exports = api;
  if (root) root.ShashkaCore = api;
})(typeof globalThis !== 'undefined' ? globalThis : this, function () {
  'use strict';

  var WHITE = 1;
  var BLACK = -1;
  var MAN = 1;
  var KING = 2;
  var DIRS = [[-1, -1], [-1, 1], [1, -1], [1, 1]];
  var FILES = 'abcdefgh';

  var QUIET_KING_PLIES = 30;      // har ikki tomon 15 tadan faqat damka yursa — durang
  var THREE_VS_ONE_MOVES = 15;   // 3+ damka bitta damkaga qarshi: kuchli tomon 15-yurishida olmasa — durang

  var MATE = 100000;
  var INF = 1000000000;

  function rowOf(i) { return i >> 3; }
  function colOf(i) { return i & 7; }
  function idx(r, c) { return (r << 3) + c; }
  function inBounds(r, c) { return r >= 0 && r < 8 && c >= 0 && c < 8; }
  function isPlayable(i) { return ((rowOf(i) + colOf(i)) & 1) === 1; }
  function sideOf(piece) { return piece > 0 ? WHITE : BLACK; }
  function isPromotionRow(r, side) { return side === WHITE ? r === 0 : r === 7; }

  function createEmptyBoard() {
    return new Int8Array(64);
  }

  function createInitialBoard() {
    var b = new Int8Array(64);
    var r, c;
    for (r = 0; r < 3; r++) {
      for (c = 0; c < 8; c++) {
        if (((r + c) & 1) === 1) b[idx(r, c)] = -MAN;
      }
    }
    for (r = 5; r < 8; r++) {
      for (c = 0; c < 8; c++) {
        if (((r + c) & 1) === 1) b[idx(r, c)] = MAN;
      }
    }
    return b;
  }

  function countPieces(board) {
    var out = { whiteMen: 0, whiteKings: 0, blackMen: 0, blackKings: 0 };
    for (var i = 0; i < 64; i++) {
      var p = board[i];
      if (p === 1) out.whiteMen++;
      else if (p === 2) out.whiteKings++;
      else if (p === -1) out.blackMen++;
      else if (p === -2) out.blackKings++;
    }
    return out;
  }

  /* Uch yoki undan ortiq damka bitta yolg'iz damkaga qarshi (oddiy donolar yo'q). */
  function threeVsOneInfo(board) {
    var c = countPieces(board);
    if (c.whiteMen || c.blackMen) return null;
    if (c.whiteKings >= 3 && c.blackKings === 1) return { strongSide: WHITE, strongKings: c.whiteKings, loneSide: BLACK };
    if (c.blackKings >= 3 && c.whiteKings === 1) return { strongSide: BLACK, strongKings: c.blackKings, loneSide: WHITE };
    return null;
  }

  function isOneVsOneKings(board) {
    var c = countPieces(board);
    return c.whiteMen === 0 && c.blackMen === 0 && c.whiteKings === 1 && c.blackKings === 1;
  }

  /*
   * Berilgan pozitsiya uchun barcha qonuniy yurishlarni qaytaradi.
   * Agar urish imkoni bo'lsa, faqat to'liq (oxirigacha davom etgan) urishlar qaytadi.
   * Rus shashkasi: oddiy dona ham orqaga uradi; damka istalgan masofaga uradi va
   * urilgan donadan keyingi istalgan bo'sh katakka qo'nadi; zanjirda davom etadi.
   */
  function generateMoves(board, side) {
    var captures = [];
    var i, from, piece;

    for (from = 0; from < 64; from++) {
      piece = board[from];
      if (piece === 0 || sideOf(piece) !== side) continue;
      var work = new Int8Array(board);
      work[from] = 0;
      var captured = new Uint8Array(64);
      exploreCaptures(work, from, piece, captured, [from], [], captures, false);
    }

    if (captures.length > 0) return captures;

    var quiet = [];
    for (from = 0; from < 64; from++) {
      piece = board[from];
      if (piece === 0 || sideOf(piece) !== side) continue;
      var r = rowOf(from), c = colOf(from), d;
      if (Math.abs(piece) === KING) {
        for (d = 0; d < 4; d++) {
          var dr = DIRS[d][0], dc = DIRS[d][1];
          var nr = r + dr, nc = c + dc;
          while (inBounds(nr, nc) && board[idx(nr, nc)] === 0) {
            var to = idx(nr, nc);
            quiet.push({ from: from, to: to, path: [from, to], captures: [], isCapture: false, promote: false });
            nr += dr; nc += dc;
          }
        }
      } else {
        var fr = r - side; // oq (-1) yuqoriga, qora (+1) pastga
        for (var k = -1; k <= 1; k += 2) {
          var fc = c + k;
          if (!inBounds(fr, fc)) continue;
          var ft = idx(fr, fc);
          if (board[ft] !== 0) continue;
          quiet.push({
            from: from, to: ft, path: [from, ft], captures: [], isCapture: false,
            promote: isPromotionRow(fr, side)
          });
        }
      }
    }
    return quiet;
  }

  function exploreCaptures(work, cur, piece, capturedSet, path, caps, out, promotedEver) {
    var color = sideOf(piece);
    var isKing = Math.abs(piece) === KING;
    var r = rowOf(cur), c = colOf(cur);
    var extended = false;
    var d;

    for (d = 0; d < 4; d++) {
      var dr = DIRS[d][0], dc = DIRS[d][1];

      if (!isKing) {
        var mr = r + dr, mc = c + dc;
        var lr = r + 2 * dr, lc = c + 2 * dc;
        if (!inBounds(lr, lc)) continue;
        var mid = idx(mr, mc), land = idx(lr, lc);
        if (work[land] !== 0) continue;
        var victim = work[mid];
        if (victim === 0 || sideOf(victim) === color || capturedSet[mid]) continue;

        extended = true;
        capturedSet[mid] = 1;
        path.push(land); caps.push(mid);
        var becameKing = promotedEver || isPromotionRow(lr, color);
        var nextPiece = becameKing ? color * KING : piece;
        var deeper = exploreCaptures(work, land, nextPiece, capturedSet, path, caps, out, becameKing);
        if (!deeper) {
          out.push({
            from: path[0], to: land, path: path.slice(), captures: caps.slice(),
            isCapture: true, promote: becameKing
          });
        }
        path.pop(); caps.pop(); capturedSet[mid] = 0;

      } else {
        // Damka: bo'sh kataklar bo'ylab birinchi donagacha uchadi.
        var sr = r + dr, sc = c + dc;
        while (inBounds(sr, sc) && work[idx(sr, sc)] === 0) { sr += dr; sc += dc; }
        if (!inBounds(sr, sc)) continue;
        var cap = idx(sr, sc);
        var target = work[cap];
        if (target === 0 || sideOf(target) === color || capturedSet[cap]) continue;

        // Urilgan donadan keyingi istalgan bo'sh katakka qo'nish mumkin.
        var tr = sr + dr, tc = sc + dc;
        while (inBounds(tr, tc) && work[idx(tr, tc)] === 0) {
          extended = true;
          var landK = idx(tr, tc);
          capturedSet[cap] = 1;
          path.push(landK); caps.push(cap);
          var deeperK = exploreCaptures(work, landK, piece, capturedSet, path, caps, out, promotedEver);
          if (!deeperK) {
            out.push({
              from: path[0], to: landK, path: path.slice(), captures: caps.slice(),
              isCapture: true, promote: promotedEver
            });
          }
          path.pop(); caps.pop(); capturedSet[cap] = 0;
          tr += dr; tc += dc;
        }
      }
    }
    return extended;
  }

  function applyMove(board, move) {
    var next = new Int8Array(board);
    var piece = next[move.from];
    if (piece === 0) throw new Error('Yurish manbasi bo\'sh: ' + move.from);
    next[move.from] = 0;
    for (var i = 0; i < move.captures.length; i++) next[move.captures[i]] = 0;
    var placed = piece;
    if (move.promote && Math.abs(piece) === MAN) placed = sideOf(piece) * KING;
    next[move.to] = placed;
    return next;
  }

  function squareName(i) {
    return FILES[colOf(i)] + (8 - rowOf(i));
  }

  function parseSquare(name) {
    var s = String(name).toLowerCase();
    var c = FILES.indexOf(s[0]);
    var rank = parseInt(s[1], 10);
    if (c < 0 || !(rank >= 1 && rank <= 8)) throw new Error('Noto\'g\'ri katak: ' + name);
    return idx(8 - rank, c);
  }

  function moveToNotation(move) {
    return move.path.map(squareName).join(move.isCapture ? ':' : '-');
  }

  /*
   * Hisoblagichlarni yangilash:
   *  quietPlies        — ketma-ket faqat damka yurishlari (urishsiz, oddiy dona yurmasdan)
   *  threeVsOneMoves   — 3+ damka bitta damkaga qarshi holatda kuchli tomonning yurishlari
   */
  function advanceCounters(counters, board, move, side, nextBoard) {
    var after = nextBoard || applyMove(board, move);
    var piece = board[move.from];
    var quiet = (move.isCapture || Math.abs(piece) === MAN) ? 0 : ((counters && counters.quietPlies) || 0) + 1;
    var info = threeVsOneInfo(after);
    var three = 0;
    if (info) {
      three = (info.strongSide === side)
        ? ((counters && counters.threeVsOneMoves) || 0) + 1
        : ((counters && counters.threeVsOneMoves) || 0);
    }
    return { quietPlies: quiet, threeVsOneMoves: three };
  }

  function positionKey(board, side) {
    return Array.prototype.join.call(board, ',') + '|' + side;
  }

  function detectDraw(board, counters, repetitions, key) {
    var c = counters || { quietPlies: 0, threeVsOneMoves: 0 };
    if (c.quietPlies >= QUIET_KING_PLIES) return { reason: 'quiet_king_moves' };
    if (isOneVsOneKings(board)) return { reason: 'one_vs_one' };
    var info = threeVsOneInfo(board);
    if (info && c.threeVsOneMoves >= THREE_VS_ONE_MOVES) return { reason: 'three_vs_one' };
    if (repetitions && key && (repetitions[key] || 0) >= 3) return { reason: 'repetition' };
    return null;
  }

  /*
   * O'yin natijasi. Avval yurish yo'qligi (mag'lubiyat), keyin duranglar tekshiriladi.
   * options: { counters, repetitions: { [key]: count }, key }
   */
  function getGameResult(board, sideToMove, options) {
    var opts = options || {};
    var moves = generateMoves(board, sideToMove);
    if (moves.length === 0) {
      var own = 0;
      for (var i = 0; i < 64; i++) if (board[i] !== 0 && sideOf(board[i]) === sideToMove) { own++; break; }
      return { over: true, winner: -sideToMove, draw: false, reason: own ? 'no_moves' : 'no_pieces' };
    }
    var draw = detectDraw(board, opts.counters, opts.repetitions, opts.key);
    if (draw) return { over: true, winner: 0, draw: true, reason: draw.reason };
    return { over: false, winner: 0, draw: false, reason: null };
  }

  /* ----------------------------- Baholash ----------------------------- */

  var MAN_VALUE = 100;
  var KING_VALUE = 330;

  function centerBonus(r, c) {
    return Math.round((3.5 - Math.abs(r - 3.5)) + (3.5 - Math.abs(c - 3.5)));
  }

  // Oq nuqtai nazaridan statik baho (musbat — oq ustun).
  function evaluate(board) {
    var score = 0;
    for (var i = 0; i < 64; i++) {
      var p = board[i];
      if (p === 0) continue;
      var r = i >> 3, c = i & 7;
      var edge = (c === 0 || c === 7) ? 1 : 0;
      if (p === 1) {
        score += MAN_VALUE + (7 - r) * 7 + centerBonus(r, c) - (edge ? 5 : 0) + (r === 1 ? 22 : 0) + (r === 7 ? 8 : 0);
      } else if (p === 2) {
        score += KING_VALUE + centerBonus(r, c) * 2 + (r === 7 ? 4 : 0);
      } else if (p === -1) {
        score -= MAN_VALUE + r * 7 + centerBonus(r, c) - (edge ? 5 : 0) + (r === 6 ? 22 : 0) + (r === 0 ? 8 : 0);
      } else if (p === -2) {
        score -= KING_VALUE + centerBonus(r, c) * 2 + (r === 0 ? 4 : 0);
      }
    }
    return score;
  }

  /* --------------------------- AI: umumiy qism --------------------------- */

  function shuffleInPlace(arr, rng) {
    for (var i = arr.length - 1; i > 0; i--) {
      var j = Math.floor(rng() * (i + 1));
      var t = arr[i]; arr[i] = arr[j]; arr[j] = t;
    }
    return arr;
  }

  function orderMoves(moves, rng) {
    if (rng) shuffleInPlace(moves, rng);
    return moves.sort(function (a, b) {
      var sa = (a.isCapture ? 1000 + a.captures.length * 100 : 0) + (a.promote ? 60 : 0);
      var sb = (b.isCapture ? 1000 + b.captures.length * 100 : 0) + (b.promote ? 60 : 0);
      return sb - sa;
    });
  }

  function nowMs() {
    if (typeof performance !== 'undefined' && performance.now) return performance.now();
    return Date.now();
  }

  function searchDraw(board, counters) {
    if (counters.quietPlies >= QUIET_KING_PLIES) return true;
    if (isOneVsOneKings(board)) return true;
    var info = threeVsOneInfo(board);
    return !!(info && counters.threeVsOneMoves >= THREE_VS_ONE_MOVES);
  }

  function isAborted(ctx) {
    if (ctx.aborted) return true;
    if ((ctx.nodes & 127) === 0 && nowMs() >= ctx.deadline) {
      ctx.aborted = true;
      return true;
    }
    return false;
  }

  /* Oddiy Minimax (Alpha-Beta'siz) — Normal daraja uchun. */
  function minimax(board, side, depth, ply, counters, ctx) {
    ctx.nodes++;
    if (isAborted(ctx)) return 0;
    var moves = generateMoves(board, side);
    if (moves.length === 0) return -(MATE - ply);
    if (searchDraw(board, counters)) return 0;
    if (depth <= 0) return evaluate(board) * side;

    orderMoves(moves, ctx.rng);
    var best = -INF;
    for (var i = 0; i < moves.length; i++) {
      var m = moves[i];
      var nb = applyMove(board, m);
      var nc = advanceCounters(counters, board, m, side, nb);
      var val = -minimax(nb, -side, depth - 1, ply + 1, nc, ctx);
      if (ctx.aborted) return 0;
      if (val > best) best = val;
    }
    return best;
  }

  /* Negamax + Alpha-Beta pruning — Qiyin daraja uchun. */
  function negamaxAB(board, side, depth, alpha, beta, ply, counters, ctx) {
    ctx.nodes++;
    if (isAborted(ctx)) return 0;
    var moves = generateMoves(board, side);
    if (moves.length === 0) return -(MATE - ply);
    if (searchDraw(board, counters)) return 0;
    if (depth <= 0) return evaluate(board) * side;

    orderMoves(moves, ctx.rng);
    var best = -INF;
    for (var i = 0; i < moves.length; i++) {
      var m = moves[i];
      var nb = applyMove(board, m);
      var nc = advanceCounters(counters, board, m, side, nb);
      var val = -negamaxAB(nb, -side, depth - 1, -beta, -alpha, ply + 1, nc, ctx);
      if (ctx.aborted) return 0;
      if (val > best) best = val;
      if (best > alpha) alpha = best;
      if (alpha >= beta) break;
    }
    return best;
  }

  /* ----------------------------- AI: Oddiy ----------------------------- */

  function chooseEasy(board, side, counters, rng) {
    var moves = orderMoves(generateMoves(board, side), rng);
    if (moves.length === 0) return null;
    if (moves.length === 1) return moves[0];

    var best = moves[0], bestScore = -INF;
    for (var i = 0; i < moves.length; i++) {
      var m = moves[i];
      var nb = applyMove(board, m);
      var score = rng() * 110;
      if (m.promote) score += 45;
      if (m.to >= 27 && m.to <= 36) score += 6; // markazga intilish
      var oppMoves = generateMoves(nb, -side);
      if (oppMoves.length === 0) score += 10000;
      else {
        var oppCanCapture = false;
        for (var k = 0; k < oppMoves.length; k++) if (oppMoves[k].isCapture) { oppCanCapture = true; break; }
        if (oppCanCapture) score -= 28;
      }
      if (score > bestScore) { bestScore = score; best = m; }
    }
    return best;
  }

  /* -------------------------- AI: umumiy ildiz -------------------------- */

  function rootSearch(board, side, opts) {
    var cfg = opts || {};
    var rng = typeof cfg.rng === 'function' ? cfg.rng : Math.random;
    var mode = cfg.mode || 'normal';
    var start = nowMs();
    var timeLimit = Math.max(30, cfg.timeLimitMs || (mode === 'hard' ? 1200 : 1600));
    var maxDepth = mode === 'normal' ? (cfg.depth || 4) : (cfg.maxDepth || 12);
    var useAB = mode === 'hard';
    var initial = generateMoves(board, side);
    if (initial.length === 0) return null;
    if (initial.length === 1) {
      return { move: initial[0], score: 0, depth: 0, nodes: 1, timeMs: 0, mode: mode };
    }

    orderMoves(initial, rng);
    var rootMoves = initial;
    var counters0 = cfg.counters || { quietPlies: 0, threeVsOneMoves: 0 };
    var completed = null;
    var totalNodes = 0;

    for (var depth = 1; depth <= maxDepth; depth++) {
      var ctx = {
        rng: rng, nodes: 0, aborted: false,
        deadline: start + timeLimit
      };
      var bestMove = null, bestScore = -INF;
      var alpha = -INF, beta = INF;
      var i;

      for (i = 0; i < rootMoves.length; i++) {
        if (bestMove !== null && nowMs() >= ctx.deadline) { ctx.aborted = true; break; }
        var m = rootMoves[i];
        var nb = applyMove(board, m);
        var nc = advanceCounters(counters0, board, m, side, nb);
        var val;
        if (useAB) {
          val = -negamaxAB(nb, -side, depth - 1, -beta, -alpha, 1, nc, ctx);
        } else {
          val = -minimax(nb, -side, depth - 1, 1, nc, ctx);
        }
        if (ctx.aborted) break;
        if (val > bestScore) { bestScore = val; bestMove = m; }
        if (useAB && bestScore > alpha) alpha = bestScore;
      }
      totalNodes += ctx.nodes;

      if (ctx.aborted || bestMove === null) break;
      completed = {
        move: bestMove, score: bestScore, depth: depth,
        nodes: totalNodes, timeMs: Math.round(nowMs() - start), mode: mode
      };
      // Eng yaxshi yurishni birinchi qo'yish keyingi iteratsiyada Alpha-Beta ni tezlashtiradi.
      rootMoves = [bestMove].concat(rootMoves.filter(function (x) { return x !== bestMove; }));
      if (Math.abs(bestScore) > MATE - 1000) break;
    }

    if (!completed) {
      // Vaqt juda qisqa bo'lsa ham qonuniy yurish qaytaramiz.
      var fallback = initial[0];
      return { move: fallback, score: 0, depth: 0, nodes: totalNodes, timeMs: Math.round(nowMs() - start), mode: mode };
    }
    return completed;
  }

  /*
   * Eng yaxshi yurishni tanlash.
   * options: { mode: 'easy'|'normal'|'hard', depth, maxDepth, timeLimitMs, counters, rng }
   * Qaytaradi: { move, score, depth, nodes, timeMs, mode } yoki yurish bo'lmasa null.
   */
  function findBestMove(board, side, options) {
    var cfg = options || {};
    var mode = cfg.mode || 'normal';
    var rng = typeof cfg.rng === 'function' ? cfg.rng : Math.random;
    var counters = cfg.counters || { quietPlies: 0, threeVsOneMoves: 0 };

    if (mode === 'easy') {
      var started = nowMs();
      var moves = generateMoves(board, side);
      if (moves.length === 0) return null;
      var easyMove = chooseEasy(board, side, counters, rng);
      return { move: easyMove, score: 0, depth: 0, nodes: 1, timeMs: Math.round(nowMs() - started), mode: 'easy' };
    }
    return rootSearch(board, side, {
      mode: mode === 'hard' ? 'hard' : 'normal',
      depth: cfg.depth, maxDepth: cfg.maxDepth,
      timeLimitMs: cfg.timeLimitMs, counters: counters, rng: rng
    });
  }

  return {
    WHITE: WHITE, BLACK: BLACK, MAN: MAN, KING: KING,
    QUIET_KING_PLIES: QUIET_KING_PLIES,
    THREE_VS_ONE_MOVES: THREE_VS_ONE_MOVES,
    MATE: MATE,
    createInitialBoard: createInitialBoard,
    createEmptyBoard: createEmptyBoard,
    countPieces: countPieces,
    isPlayable: isPlayable,
    squareName: squareName,
    parseSquare: parseSquare,
    generateMoves: generateMoves,
    applyMove: applyMove,
    moveToNotation: moveToNotation,
    advanceCounters: advanceCounters,
    positionKey: positionKey,
    threeVsOneInfo: threeVsOneInfo,
    isOneVsOneKings: isOneVsOneKings,
    detectDraw: detectDraw,
    getGameResult: getGameResult,
    evaluate: evaluate,
    findBestMove: findBestMove
  };
});
