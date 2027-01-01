/* Shashka — interfeys: bosh ekran, bot, 2 kishi, PeerJS onlayn, taymer, undo/hint, mavzular, statistika. */
(function () {
  'use strict';

  var C = window.ShashkaCore;
  if (!C) {
    console.error('ShashkaCore yuklanmadi.');
    return;
  }

  var tg = (window.Telegram && window.Telegram.WebApp) ? window.Telegram.WebApp : null;
  var $ = function (id) { return document.getElementById(id); };

  var boardEl = $('board');
  var fxLayer = $('fxLayer');
  var setupModal = $('setupModal');
  var onlineModal = $('onlineModal');
  var rulesModal = $('rulesModal');
  var choiceModal = $('choiceModal');
  var resultModal = $('resultModal');
  var toastEl = $('toast');
  var homeView = $('homeView');
  var gameView = $('gameView');
  var homeBackBtn = $('homeBackBtn');

  var LEVEL_INFO = {
    easy: {
      label: 'Oson', chip: 'Oson', timeLimitMs: 0,
      note: 'Oson: bot tasodifiy va sodda yurishlar qiladi, ba’zida xato qiladi. Uni tezda yengish mumkin.'
    },
    normal: {
      label: 'O‘rta', chip: 'O‘rta', timeLimitMs: 1500,
      note: 'O‘rta: bot Minimax bilan 3–4 yurishni oldindan hisoblaydi. Telefonda qotib qolmasligi uchun vaqt chegarasi bor.'
    },
    hard: {
      label: 'Qiyin', chip: 'Qiyin', timeLimitMs: 1200,
      note: 'Qiyin: bot Alpha-Beta pruning va iterativ chuqurlashuv bilan 6+ yurishni ko‘radi. Vaqt chegarasi hisobni xavfsiz to‘xtatadi.'
    }
  };

  var TIMER_INFO = {
    unlimited: { label: 'Cheksiz', seconds: 0 },
    '3': { label: '3 daqiqa', seconds: 180 },
    '5': { label: '5 daqiqa (Blits)', seconds: 300 }
  };

  var STORAGE_PREFS = 'shashka_prefs_v1';
  var STORAGE_SCORE = 'shashka_score_v1';
  var CROWN_PATH = '<path fill="currentColor" d="M2.8 8.1a1 1 0 0 1 1.55-.44L7.6 10.2l3.56-5.34a1 1 0 0 1 1.68 0l3.56 5.34 3.25-2.54a1 1 0 0 1 1.6 1.02l-1.9 9.32H4.65L2.72 9.1a1 1 0 0 1 .08-1zm2.8 11.4h13.6v1.8H5.6v-1.8z"/>';
  var CROWN_SVG = '<svg class="crown" viewBox="0 0 24 24" aria-hidden="true">' + CROWN_PATH + '</svg>';

  /* ------------------------------ Sozlamalar ------------------------------ */

  function readJSON(key, fallback) {
    try {
      var raw = window.localStorage.getItem(key);
      if (!raw) return fallback;
      var parsed = JSON.parse(raw);
      return (parsed && typeof parsed === 'object') ? parsed : fallback;
    } catch (e) {
      return fallback;
    }
  }

  function writeJSON(key, value) {
    try { window.localStorage.setItem(key, JSON.stringify(value)); } catch (e) { /* xotira yopiq bo'lsa jim o'tamiz */ }
  }

  var prefs = Object.assign({ color: 'white', level: 'normal', sound: true, theme: 'classic', timer: 'unlimited' }, readJSON(STORAGE_PREFS, {}));
  if (!LEVEL_INFO[prefs.level]) prefs.level = 'normal';
  if (prefs.color !== 'white' && prefs.color !== 'black' && prefs.color !== 'random') prefs.color = 'white';
  prefs.sound = prefs.sound !== false;
  if (prefs.theme !== 'dark' && prefs.theme !== 'classic') prefs.theme = 'classic';
  if (!TIMER_INFO[prefs.timer]) prefs.timer = 'unlimited';

  var score = Object.assign({ wins: 0, losses: 0, draws: 0, streak: 0, best: 0 }, readJSON(STORAGE_SCORE, {}));
  score.wins = Math.max(0, Number(score.wins) || 0);
  score.losses = Math.max(0, Number(score.losses) || 0);
  score.draws = Math.max(0, Number(score.draws) || 0);
  score.streak = Math.max(0, Number(score.streak) || 0);
  score.best = Math.max(score.streak, Number(score.best) || 0);

  var setupColor = prefs.color;
  var setupLevel = prefs.level;

  function savePrefs() {
    writeJSON(STORAGE_PREFS, {
      color: prefs.color, level: prefs.level, sound: prefs.sound,
      theme: prefs.theme, timer: prefs.timer
    });
  }

  function saveScore() {
    writeJSON(STORAGE_SCORE, {
      wins: score.wins, losses: score.losses, draws: score.draws,
      streak: score.streak, best: score.best
    });
  }

  function applyBoardTheme() {
    document.documentElement.dataset.board = prefs.theme === 'dark' ? 'dark' : 'classic';
  }

  /* ------------------------------- Ovoz effektlari ------------------------------- */

  var SoundFX = {
    ctx: null,
    noiseBuffer: null,
    unlock: function () {
      if (!prefs.sound) return;
      try {
        var AC = window.AudioContext || window.webkitAudioContext;
        if (!AC) return;
        if (!this.ctx) this.ctx = new AC();
        if (this.ctx.state === 'suspended' && this.ctx.resume) this.ctx.resume().catch(function () {});
      } catch (e) { /* ovoz mavjud bo'lmasa jim */ }
    },
    ensureNoise: function (ctx) {
      if (this.noiseBuffer) return this.noiseBuffer;
      var len = Math.floor(ctx.sampleRate * 0.14);
      var buf = ctx.createBuffer(1, len, ctx.sampleRate);
      var data = buf.getChannelData(0);
      for (var i = 0; i < len; i++) {
        var fade = 1 - (i / len);
        data[i] = (Math.random() * 2 - 1) * fade;
      }
      this.noiseBuffer = buf;
      return buf;
    },
    tone: function (freq, duration, type, volume, delay) {
      if (!prefs.sound) return;
      try {
        this.unlock();
        if (!this.ctx) return;
        var ctx = this.ctx;
        var t0 = ctx.currentTime + (delay || 0);
        var osc = ctx.createOscillator();
        var gain = ctx.createGain();
        osc.type = type || 'sine';
        osc.frequency.setValueAtTime(freq, t0);
        gain.gain.setValueAtTime(0.0001, t0);
        gain.gain.linearRampToValueAtTime(volume || 0.05, t0 + 0.012);
        gain.gain.exponentialRampToValueAtTime(0.0001, t0 + duration);
        osc.connect(gain);
        gain.connect(ctx.destination);
        osc.start(t0);
        osc.stop(t0 + duration + 0.03);
      } catch (e) { /* jim */ }
    },
    /* Yog'och shashka tovushi: qisqa shovqin + past chastotali "taq" */
    knock: function (freq, duration, volume, delay) {
      if (!prefs.sound) return;
      try {
        this.unlock();
        if (!this.ctx) return;
        var ctx = this.ctx;
        var t0 = ctx.currentTime + (delay || 0);
        var vol = volume || 0.05;

        var src = ctx.createBufferSource();
        src.buffer = this.ensureNoise(ctx);
        var filter = ctx.createBiquadFilter();
        filter.type = 'bandpass';
        filter.frequency.setValueAtTime(Math.max(120, freq * 2.2), t0);
        filter.Q.setValueAtTime(1.7, t0);
        var ng = ctx.createGain();
        ng.gain.setValueAtTime(0.0001, t0);
        ng.gain.linearRampToValueAtTime(vol, t0 + 0.004);
        ng.gain.exponentialRampToValueAtTime(0.0001, t0 + duration);
        src.connect(filter);
        filter.connect(ng);
        ng.connect(ctx.destination);
        src.start(t0);
        src.stop(t0 + duration + 0.03);

        var osc = ctx.createOscillator();
        osc.type = 'triangle';
        osc.frequency.setValueAtTime(freq, t0);
        osc.frequency.exponentialRampToValueAtTime(Math.max(45, freq * 0.6), t0 + duration);
        var og = ctx.createGain();
        og.gain.setValueAtTime(0.0001, t0);
        og.gain.linearRampToValueAtTime(vol * 0.85, t0 + 0.005);
        og.gain.exponentialRampToValueAtTime(0.0001, t0 + duration * 1.15);
        osc.connect(og);
        og.connect(ctx.destination);
        osc.start(t0);
        osc.stop(t0 + duration + 0.04);
      } catch (e) { /* jim */ }
    },
    select: function () { this.knock(620, 0.045, 0.042, 0); },
    invalid: function () { this.knock(185, 0.09, 0.035, 0); },
    move: function () { this.knock(350, 0.065, 0.075, 0); this.knock(520, 0.04, 0.028, 0.03); },
    capture: function () { this.knock(245, 0.09, 0.085, 0); this.knock(165, 0.115, 0.055, 0.045); },
    king: function () { this.tone(523.25, 0.1, 'sine', 0.05, 0); this.tone(659.25, 0.1, 'sine', 0.05, 0.085); this.tone(783.99, 0.16, 'sine', 0.055, 0.17); },
    win: function () { this.tone(523.25, 0.14, 'sine', 0.055, 0.05); this.tone(659.25, 0.14, 'sine', 0.055, 0.18); this.tone(783.99, 0.16, 'sine', 0.06, 0.31); this.tone(1046.5, 0.24, 'sine', 0.055, 0.46); },
    lose: function () { this.tone(392, 0.16, 'sine', 0.05, 0.05); this.tone(329.63, 0.17, 'sine', 0.05, 0.2); this.tone(261.63, 0.28, 'sine', 0.05, 0.37); },
    draw: function () { this.tone(440, 0.14, 'sine', 0.045, 0.05); this.tone(440, 0.18, 'sine', 0.04, 0.22); }
  };

  /* --------------------------- Telegram integratsiyasi --------------------------- */

  var backButtonBound = false;

  function applyTheme() {
    var root = document.documentElement;
    var prefersDark = !!(window.matchMedia && window.matchMedia('(prefers-color-scheme: dark)').matches);
    var scheme = prefersDark ? 'dark' : 'light';
    if (tg && (tg.colorScheme === 'dark' || tg.colorScheme === 'light')) scheme = tg.colorScheme;
    root.dataset.theme = scheme;

    var meta = document.querySelector('meta[name="theme-color"]');
    var p = tg && tg.themeParams;
    if (p && p.bg_color) {
      var setVar = function (name, value) {
        if (typeof value === 'string' && value) root.style.setProperty(name, value);
      };
      setVar('--tg-bg', p.bg_color);
      setVar('--tg-card', p.secondary_bg_color || p.section_bg_color || p.bg_color);
      setVar('--tg-text', p.text_color || (scheme === 'dark' ? '#ffffff' : '#111111'));
      setVar('--tg-hint', p.hint_color || p.subtitle_text_color || (scheme === 'dark' ? '#9aa7b8' : '#66707c'));
      setVar('--tg-button', p.button_color || (scheme === 'dark' ? '#e8ac4f' : '#2f7bd8'));
      setVar('--tg-button-text', p.button_text_color || (scheme === 'dark' ? '#241704' : '#ffffff'));
      root.dataset.tg = '1';
      if (meta) meta.setAttribute('content', p.bg_color);
      try {
        if (tg.setHeaderColor) tg.setHeaderColor(p.bg_color);
        if (tg.setBackgroundColor) tg.setBackgroundColor(p.bg_color);
      } catch (e) { /* eski versiyalarda bo'lmasligi mumkin */ }
    } else {
      root.dataset.tg = '0';
      if (meta) meta.setAttribute('content', scheme === 'dark' ? '#0b1118' : '#f2eee5');
    }
  }

  function initTelegram() {
    applyTheme();

    if (window.matchMedia) {
      var mq = window.matchMedia('(prefers-color-scheme: dark)');
      var onSchemeChange = function () {
        if (!tg || !tg.colorScheme) applyTheme();
      };
      if (mq.addEventListener) mq.addEventListener('change', onSchemeChange);
      else if (mq.addListener) mq.addListener(onSchemeChange);
    }

    if (!tg) return;
    try { tg.ready(); } catch (e) {}
    try { tg.expand(); } catch (e) {}
    try { tg.onEvent('themeChanged', applyTheme); } catch (e) {}

    if (tg.BackButton && !backButtonBound) {
      backButtonBound = true;
      try {
        tg.BackButton.onClick(function () {
          if (modalStack.length > 0) closeTopModal();
          else if (!gameView.hidden) goHome();
        });
      } catch (e) {}
    }
  }

  function haptic(kind) {
    if (!tg || !tg.HapticFeedback) return;
    try {
      var h = tg.HapticFeedback;
      if (kind === 'select' && h.selectionChanged) h.selectionChanged();
      else if (kind === 'light' || kind === 'medium' || kind === 'heavy' || kind === 'rigid' || kind === 'soft') h.impactOccurred(kind);
      else if (kind === 'success' || kind === 'warning' || kind === 'error') h.notificationOccurred(kind);
    } catch (e) { /* jim */ }
  }

  /* --------------------------------- Modallar --------------------------------- */

  var modalStack = [];

  function openModal(el) {
    if (!el || modalStack.indexOf(el) !== -1) return;
    modalStack.push(el);
    el.classList.add('show');
    el.setAttribute('aria-hidden', 'false');
    document.body.classList.add('modal-open');
    syncBackButton();
  }

  function closeModal(el) {
    if (!el) return;
    var idx = modalStack.indexOf(el);
    if (idx !== -1) modalStack.splice(idx, 1);
    el.classList.remove('show');
    el.setAttribute('aria-hidden', 'true');
    if (!modalStack.length) document.body.classList.remove('modal-open');
    syncBackButton();
  }

  function closeTopModal() {
    var el = modalStack[modalStack.length - 1];
    if (!el) return;
    if (el === choiceModal) { closeChoiceModal(); return; }
    if (el === onlineModal) { closeOnlineModal(); return; }
    closeModal(el);
  }

  function syncBackButton() {
    if (!tg || !tg.BackButton) return;
    try {
      if (modalStack.length > 0 || !gameView.hidden) tg.BackButton.show();
      else tg.BackButton.hide();
    } catch (e) {}
  }

  function syncSetupUI() {
    var colorBtns = $('colorOptions').querySelectorAll('[data-color]');
    for (var i = 0; i < colorBtns.length; i++) {
      var on = colorBtns[i].dataset.color === setupColor;
      colorBtns[i].classList.toggle('active', on);
      colorBtns[i].setAttribute('aria-checked', on ? 'true' : 'false');
    }
    var levelBtns = $('levelOptions').querySelectorAll('[data-level]');
    for (var j = 0; j < levelBtns.length; j++) {
      var onL = levelBtns[j].dataset.level === setupLevel;
      levelBtns[j].classList.toggle('active', onL);
      levelBtns[j].setAttribute('aria-checked', onL ? 'true' : 'false');
    }
    var note = LEVEL_INFO[setupLevel].note;
    if (setupColor === 'random') note += ' Rang tasodifiy tanlanadi va har yangi o‘yinda qayta tashlanadi.';
    $('setupNote').textContent = note;
  }

  function openSetup() {
    setupColor = prefs.color;
    setupLevel = prefs.level;
    syncSetupUI();
    openModal(setupModal);
  }

  function closeChoiceModal() {
    if (choiceModal.classList.contains('show')) closeModal(choiceModal);
    $('choiceList').innerHTML = '';
  }

  function openChoiceModal(choices) {
    var list = $('choiceList');
    list.innerHTML = '';
    choices.forEach(function (move) {
      var btn = document.createElement('button');
      btn.type = 'button';
      btn.className = 'choice-btn';
      var path = document.createElement('span');
      path.className = 'choice-path';
      path.textContent = move.path.map(C.squareName).join(' → ');
      var meta = document.createElement('span');
      meta.className = 'choice-meta';
      meta.textContent = move.captures.length + ' dona uriladi';
      btn.appendChild(path);
      btn.appendChild(meta);
      btn.addEventListener('click', function () {
        closeChoiceModal();
        humanPlay(move);
      });
      list.appendChild(btn);
    });
    openModal(choiceModal);
  }

  /* -------------------------------- Toast -------------------------------- */

  var toastTimer = null;
  function showToast(message, duration) {
    toastEl.textContent = message;
    toastEl.classList.add('show');
    if (toastTimer) window.clearTimeout(toastTimer);
    toastTimer = window.setTimeout(function () { toastEl.classList.remove('show'); }, duration || 1800);
  }

  /* ------------------------------ O'yin holati ------------------------------ */

  function zeroCounters() { return { quietPlies: 0, threeVsOneMoves: 0 }; }

  var state = {
    mode: 'bot', // 'bot' | 'local' | 'online'
    board: C.createInitialBoard(),
    turn: C.WHITE,
    humanSide: C.WHITE,
    mySide: C.WHITE,
    level: prefs.level,
    names: { white: 'Siz', black: 'Bot' },
    onlineCode: '',
    counters: zeroCounters(),
    repetitions: {},
    repetitionKey: '',
    legalMoves: [],
    selected: null,
    selectedMoves: [],
    lastMove: null,
    hintMove: null,
    result: { over: false, winner: 0, draw: false, reason: null },
    history: [],
    humanMovesMade: 0,
    moveCount: 0,
    gameActive: false,
    animating: false,
    botThinking: false,
    gameId: 0,
    searchSeq: 0,
    resultRecorded: false,
    finishedResult: null,
    scoreBeforeResult: null,
    clock: { enabled: false, initialMs: 0, whiteMs: 0, blackMs: 0, lastTs: 0, label: 'Cheksiz' }
  };

  var cells = [];
  var animationToken = 0;
  var activeGhost = null;
  var pendingAI = null;
  var aiWorker = null;
  var workerBroken = false;
  var clockTimer = null;

  function turnIsMine() {
    if (!state.gameActive) return false;
    if (state.mode === 'local') return true;
    if (state.mode === 'online') return state.turn === state.mySide;
    return state.turn === state.humanSide;
  }

  function isHumanTurn() {
    return state.gameActive && !state.result.over && !state.animating && turnIsMine();
  }

  function isMandatoryCapture() {
    return state.legalMoves.length > 0 && !!state.legalMoves[0].isCapture;
  }

  function seatInfo() {
    if (state.mode === 'local') {
      return {
        bottomSide: C.WHITE, topSide: C.BLACK,
        bottomName: '1-o‘yinchi', topName: '2-o‘yinchi',
        bottomMe: false, topMe: false
      };
    }
    if (state.mode === 'online') {
      return {
        bottomSide: C.WHITE, topSide: C.BLACK,
        bottomName: (state.names && state.names.white) || '1-o‘yinchi',
        topName: (state.names && state.names.black) || '2-o‘yinchi',
        bottomMe: state.mySide === C.WHITE,
        topMe: state.mySide === C.BLACK
      };
    }
    var human = state.humanSide || C.WHITE;
    return {
      bottomSide: human, topSide: -human,
      bottomName: 'Siz', topName: 'Bot',
      bottomMe: true, topMe: false
    };
  }

  function sideName(side) {
    if (state.mode === 'local') return side === C.WHITE ? '1-o‘yinchi' : '2-o‘yinchi';
    if (state.mode === 'online') {
      return side === C.WHITE
        ? ((state.names && state.names.white) || '1-o‘yinchi')
        : ((state.names && state.names.black) || '2-o‘yinchi');
    }
    return side === state.humanSide ? 'Siz' : 'Bot';
  }

  function computeResult() {
    return C.getGameResult(state.board, state.turn, {
      counters: state.counters,
      repetitions: state.repetitions,
      key: state.repetitionKey
    });
  }

  function snapshot() {
    return {
      board: new Int8Array(state.board),
      turn: state.turn,
      counters: { quietPlies: state.counters.quietPlies, threeVsOneMoves: state.counters.threeVsOneMoves },
      repetitions: Object.assign({}, state.repetitions),
      repetitionKey: state.repetitionKey,
      lastMove: state.lastMove ? {
        from: state.lastMove.from, to: state.lastMove.to,
        path: state.lastMove.path.slice(), captures: state.lastMove.captures.slice(),
        isCapture: state.lastMove.isCapture, promote: state.lastMove.promote
      } : null,
      humanMovesMade: state.humanMovesMade,
      moveCount: state.moveCount,
      whiteMs: state.clock.whiteMs,
      blackMs: state.clock.blackMs,
      result: state.result
    };
  }

  function restoreSnapshot(snap) {
    state.board = new Int8Array(snap.board);
    state.turn = snap.turn;
    state.counters = { quietPlies: snap.counters.quietPlies, threeVsOneMoves: snap.counters.threeVsOneMoves };
    state.repetitions = Object.assign({}, snap.repetitions);
    state.repetitionKey = snap.repetitionKey;
    state.lastMove = snap.lastMove ? {
      from: snap.lastMove.from, to: snap.lastMove.to,
      path: snap.lastMove.path.slice(), captures: snap.lastMove.captures.slice(),
      isCapture: snap.lastMove.isCapture, promote: snap.lastMove.promote
    } : null;
    state.humanMovesMade = snap.humanMovesMade;
    state.moveCount = snap.moveCount;
    if (typeof snap.whiteMs === 'number') state.clock.whiteMs = snap.whiteMs;
    if (typeof snap.blackMs === 'number') state.clock.blackMs = snap.blackMs;
    state.clock.lastTs = Date.now();
  }

  function resolveHumanSide() {
    if (prefs.color === 'black') return C.BLACK;
    if (prefs.color === 'white') return C.WHITE;
    return Math.random() < 0.5 ? C.WHITE : C.BLACK;
  }

  /* ------------------------------ Taxtani chizish ------------------------------ */

  function pieceMarkup(piece) {
    var white = piece > 0;
    var king = Math.abs(piece) === C.KING;
    return '<span class="piece ' + (white ? 'white' : 'black') + (king ? ' king' : '') + '" aria-hidden="true">' + CROWN_SVG + '</span>';
  }

  function squareAria(i) {
    var name = C.squareName(i);
    var piece = state.board ? state.board[i] : 0;
    if (!piece) return name + ', bo‘sh katak';
    return name + ', ' + (piece > 0 ? 'oq' : 'qora') + ' ' + (Math.abs(piece) === C.KING ? 'damka' : 'oddiy dona');
  }

  function initBoardDom() {
    for (var i = 0; i < 64; i++) {
      var cell = document.createElement('button');
      cell.type = 'button';
      cell.className = 'cell ' + (((((i >> 3) + (i & 7)) & 1) === 1) ? 'dark' : 'light');
      cell.dataset.index = String(i);
      cell.setAttribute('role', 'gridcell');
      cell.setAttribute('aria-label', squareAria(i));
      cell.setAttribute('aria-pressed', 'false');
      boardEl.insertBefore(cell, fxLayer);
      cells.push(cell);
    }
    boardEl.addEventListener('click', function (event) {
      var target = event.target && event.target.closest ? event.target.closest('.cell') : null;
      if (!target) return;
      onCellClick(Number(target.dataset.index));
    });
  }

  function renderBoard() {
    var targets = {};
    var captureTargets = {};
    if (state.selected !== null) {
      for (var k = 0; k < state.selectedMoves.length; k++) {
        var sm = state.selectedMoves[k];
        targets[sm.to] = true;
        if (sm.isCapture) captureTargets[sm.to] = true;
      }
    }

    for (var i = 0; i < 64; i++) {
      var cell = cells[i];
      var p = state.board ? state.board[i] : 0;
      var dark = ((((i >> 3) + (i & 7)) & 1) === 1);
      cell.className = 'cell ' + (dark ? 'dark' : 'light');
      if (state.lastMove && (i === state.lastMove.from || i === state.lastMove.to)) cell.classList.add('last-move');
      if (i === state.selected) cell.classList.add('selected');
      if (targets[i]) cell.classList.add(captureTargets[i] ? 'hint-capture' : 'hint-move');
      if (state.hintMove) {
        if (i === state.hintMove.from) cell.classList.add('hint-from');
        if (i === state.hintMove.to) cell.classList.add('hint-to');
      }
      cell.innerHTML = p ? pieceMarkup(p) : '';
      cell.setAttribute('aria-label', squareAria(i));
      cell.setAttribute('aria-pressed', i === state.selected ? 'true' : 'false');
    }
  }

  /* ------------------------------ Natija matnlari ------------------------------ */

  function drawText(result) {
    if (result.reason === 'repetition') return 'Bir xil pozitsiya 3 marta takrorlandi.';
    if (result.reason === 'quiet_king_moves') return '30 yarim yurish faqat damkalar bilan, urishsiz o‘tdi.';
    if (result.reason === 'three_vs_one') return '3+ damka yolg‘iz damkani 15 yurishda ura olmadi.';
    if (result.reason === 'one_vs_one') return 'Bitta damkaga qarshi bitta damka — teng kuch.';
    return 'Teng kuch bilan yakunlandi.';
  }

  function resultInfo(result) {
    var r = result || state.result || {};
    var mode = state.mode;
    if (r.winner === 0) {
      var dtext = drawText(r);
      return {
        kind: 'draw', icon: '🤝', title: 'Durang', eyebrow: 'O‘yin tugadi',
        text: dtext, status: 'Durang — ' + dtext,
        share: 'Shashkada durang o‘ynadik! 🤝'
      };
    }
    if (mode === 'local') {
      var wname = r.winner === C.WHITE ? '1-o‘yinchi (oq)' : '2-o‘yinchi (qora)';
      var why = r.reason === 'timeout' ? 'Vaqti tugadi.'
        : (r.reason === 'no_moves' || r.reason === 'no_pieces') ? 'Raqibning yurishi qolmadi.'
        : 'Barcha donalar urib tashlandi.';
      return {
        kind: 'win', icon: '🏆', title: wname + ' yutdi!', eyebrow: 'O‘yin tugadi',
        text: why, status: wname + ' g‘alaba qozondi!',
        share: 'Bir telefonda shashka o‘ynadik — ' + wname + ' yutdi! 🏆'
      };
    }
    var my = mode === 'online' ? state.mySide : state.humanSide;
    var oppName = mode === 'online'
      ? ((state.names && state.names[my === C.WHITE ? 'black' : 'white']) || 'Raqib')
      : 'Bot';
    if (r.winner === my) {
      var winText = mode === 'online' ? oppName + 'ni yutdingiz.' : 'Ajoyib! Botni yutdingiz.';
      if (r.reason === 'timeout') winText = 'Raqibning vaqti tugadi.';
      else if (r.reason === 'disconnect') winText = 'Raqib o‘yindan chiqdi.';
      else if (r.reason === 'no_moves' || r.reason === 'no_pieces') winText = 'Raqibning yurishlari qolmadi.';
      return {
        kind: 'win', icon: '🏆', title: 'G‘alaba!', eyebrow: 'Tabriklaymiz',
        text: winText, status: 'G‘alaba! ' + winText,
        share: 'Men shashkada g‘alaba qozondim! 🏆'
      };
    }
    var loseText;
    if (r.reason === 'timeout') loseText = 'Vaqtingiz tugadi.';
    else if (r.reason === 'no_moves' || r.reason === 'no_pieces') loseText = 'Yurishlaringiz qolmadi — keyingi safar omad!';
    else if (mode === 'online') loseText = oppName + ' kuchliroq chiqdi. Yana urinib ko‘ring!';
    else loseText = 'Bot kuchliroq chiqdi. Yana urinib ko‘ring!';
    return {
      kind: 'lose', icon: '♟', title: 'Mag‘lubiyat', eyebrow: 'O‘yin tugadi',
      text: loseText, status: 'Mag‘lubiyat. ' + loseText,
      share: 'Shashkada mag‘lub bo‘ldim — sen ham sinab ko‘r! ♟'
    };
  }

  function setStatus(text, opts) {
    opts = opts || {};
    var line = $('statusLine');
    line.innerHTML = '';
    line.classList.toggle('alert', !!opts.alert);
    if (opts.thinking) {
      var sp = document.createElement('span');
      sp.className = 'spinner';
      sp.setAttribute('aria-hidden', 'true');
      line.appendChild(sp);
    } else {
      var dot = document.createElement('span');
      dot.className = 'status-bullet';
      dot.setAttribute('aria-hidden', 'true');
      line.appendChild(dot);
    }
    var span = document.createElement('span');
    span.id = 'statusText';
    span.textContent = text;
    line.appendChild(span);
  }

  function updateStatus() {
    if (!state.gameActive) {
      setStatus('Yangi o‘yin rejimini tanlang.');
      return;
    }
    if (state.result.over) {
      setStatus(resultInfo(state.result).status, { alert: true });
      return;
    }
    if (state.mode === 'online' && online.disconnected) {
      setStatus('Raqib bilan aloqa uzildi.', { alert: true });
      return;
    }
    if (state.animating) {
      var mineMoving = turnIsMine();
      setStatus(mineMoving ? 'Yurish bajarilmoqda…' : 'Raqib yurmoqda…', { thinking: !mineMoving });
      return;
    }
    if (state.mode === 'local') {
      var mover = sideName(state.turn);
      if (state.selected !== null) {
        setStatus('Yurish uchun yoritilgan katakni tanlang.', { alert: true });
      } else if (isMandatoryCapture()) {
        setStatus(mover + ' majburiy urishi kerak! Urishadigan donani tanlang.', { alert: true });
      } else {
        setStatus(mover + ' navbati — donani tanlang.');
      }
      return;
    }
    if (!isHumanTurn()) {
      if (state.mode === 'online') {
        var opp = (state.names && state.names[state.mySide === C.WHITE ? 'black' : 'white']) || 'Raqib';
        setStatus(opp + ' navbati…', { thinking: true });
      } else {
        setStatus(state.botThinking ? 'Bot o‘ylayapti…' : 'Botning navbati…', { thinking: state.botThinking });
      }
      return;
    }
    if (state.selected !== null) {
      setStatus('Yurish uchun yoritilgan katakni tanlang.', { alert: true });
      return;
    }
    if (isMandatoryCapture()) {
      setStatus('Majburiy urish! Urishadigan donani tanlang.', { alert: true });
      return;
    }
    setStatus('Sizning navbatingiz — donani tanlang.');
  }

  function bumpScore(kind) {
    var ids = { wins: 'winsCount', losses: 'lossesCount', draws: 'drawsCount' };
    var el = $(ids[kind]);
    if (!el) return;
    el.classList.remove('bump');
    void el.offsetWidth;
    el.classList.add('bump');
  }

  function updateHomeStats() {
    $('homeWins').textContent = String(score.wins);
    $('homeLosses').textContent = String(score.losses);
    $('homeDraws').textContent = String(score.draws);
    $('homeStreak').textContent = String(score.streak);
    $('homeBestStreak').textContent = String(score.best);
    $('streakChip').textContent = 'Seriya: ' + score.streak;
  }

  function syncHomeUI() {
    var timerBtns = $('timerOptions').querySelectorAll('[data-timer]');
    for (var i = 0; i < timerBtns.length; i++) {
      var onT = timerBtns[i].dataset.timer === prefs.timer;
      timerBtns[i].classList.toggle('active', onT);
      timerBtns[i].setAttribute('aria-checked', onT ? 'true' : 'false');
    }
    $('timerChip').textContent = TIMER_INFO[prefs.timer].label;

    var themeBtns = $('themeOptions').querySelectorAll('[data-board-theme]');
    for (var j = 0; j < themeBtns.length; j++) {
      var onTh = themeBtns[j].dataset.boardTheme === prefs.theme;
      themeBtns[j].classList.toggle('active', onTh);
      themeBtns[j].setAttribute('aria-checked', onTh ? 'true' : 'false');
    }
    $('boardThemeChip').textContent = prefs.theme === 'dark' ? 'To‘q mavzu' : 'Klassik yog‘och';
    updateHomeStats();
  }

  function captureCountBy(side) {
    var c = C.countPieces(state.board);
    if (side === C.WHITE) return Math.max(0, 12 - (c.blackMen + c.blackKings));
    return Math.max(0, 12 - (c.whiteMen + c.whiteKings));
  }

  function formatClock(ms) {
    if (!state.clock.enabled) return '∞';
    var total = Math.max(0, Math.ceil(ms / 1000));
    var m = Math.floor(total / 60);
    var s = total % 60;
    return m + ':' + (s < 10 ? '0' : '') + s;
  }

  function updateClocks() {
    var seat = seatInfo();
    var bottomMs = seat.bottomSide === C.WHITE ? state.clock.whiteMs : state.clock.blackMs;
    var topMs = seat.topSide === C.WHITE ? state.clock.whiteMs : state.clock.blackMs;
    var bc = $('bottomClock');
    var tc = $('topClock');
    bc.textContent = formatClock(bottomMs);
    tc.textContent = formatClock(topMs);
    var live = state.clock.enabled && state.gameActive && !state.result.over;
    bc.classList.toggle('low', live && bottomMs <= 10000);
    tc.classList.toggle('low', live && topMs <= 10000);
    $('timerModeLabel').textContent = 'Taymer: ' + (state.clock.label || 'Cheksiz');
  }

  function updateChrome() {
    $('winsCount').textContent = String(score.wins);
    $('lossesCount').textContent = String(score.losses);
    $('drawsCount').textContent = String(score.draws);
    $('streakCount').textContent = String(score.streak);
    $('bestStreak').textContent = String(score.best);

    var seat = seatInfo();
    $('bottomName').textContent = seat.bottomName;
    $('topName').textContent = seat.topName;
    $('bottomDisc').className = 'mini-disc ' + (seat.bottomSide === C.WHITE ? 'white' : 'black');
    $('topDisc').className = 'mini-disc ' + (seat.topSide === C.WHITE ? 'white' : 'black');
    $('bottomPlayer').classList.toggle('me', seat.bottomMe);
    $('topPlayer').classList.toggle('me', seat.topMe);
    $('bottomCaptured').textContent = String(captureCountBy(seat.bottomSide));
    $('topCaptured').textContent = String(captureCountBy(seat.topSide));

    var pill = $('turnPill');
    var pillText = 'Yangi o‘yin';
    pill.className = 'turn-pill';
    if (state.gameActive) {
      if (state.result.over) {
        pill.classList.add('over');
        pillText = 'Tugadi';
      } else if (state.mode === 'local') {
        pill.classList.add('you');
        pillText = sideName(state.turn) + ' navbati';
      } else if (turnIsMine()) {
        pill.classList.add('you');
        pillText = 'Sizning navbatingiz';
      } else if (state.mode === 'online') {
        pill.classList.add('bot');
        pillText = 'Raqib navbati';
      } else {
        pill.classList.add('bot');
        pillText = state.botThinking ? 'Bot o‘ylayapti' : 'Bot navbati';
      }
    }
    $('turnPillText').textContent = pillText;

    var chipText;
    if (state.mode === 'local') chipText = '2 kishi';
    else if (state.mode === 'online') chipText = 'Onlayn' + (state.onlineCode ? ' · ' + state.onlineCode : '');
    else chipText = (LEVEL_INFO[state.level] || LEVEL_INFO.normal).chip;
    $('modeChip').textContent = chipText;

    var displayHuman = state.gameActive && state.mode === 'bot'
      ? state.humanSide
      : (state.mode === 'online' ? state.mySide : C.WHITE);
    if (state.mode === 'local') {
      $('sideLabel').textContent = 'Oq: 1 · Qora: 2';
      $('levelLabel').textContent = 'Bir telefonda';
    } else if (state.mode === 'online') {
      $('sideLabel').textContent = displayHuman === C.WHITE ? 'Oq (siz)' : 'Qora (siz)';
      var oppName = (state.names && state.names[displayHuman === C.WHITE ? 'black' : 'white']) || 'Raqib';
      $('levelLabel').textContent = oppName + (state.onlineCode ? ' · xona ' + state.onlineCode : '');
    } else {
      var info = LEVEL_INFO[state.level] || LEVEL_INFO.normal;
      $('sideLabel').textContent = displayHuman === C.WHITE ? 'Oq' : 'Qora';
      $('levelLabel').textContent = info.label + ' bot';
    }
    $('moveCount').textContent = String(state.moveCount || 0);

    var canUndo = state.gameActive && !state.animating && state.mode !== 'online' && (
      state.mode === 'bot' ? state.humanMovesMade > 0 : state.history.length > 1
    );
    $('undoBtn').disabled = !canUndo;
    var canHint = state.gameActive && !state.result.over && !state.animating && !state.botThinking
      && (state.mode === 'bot' || state.mode === 'local') && isHumanTurn();
    $('hintBtn').disabled = !canHint;
    boardEl.setAttribute('aria-busy', (state.animating || state.botThinking) ? 'true' : 'false');

    updateClocks();
    updateStatus();
  }

  function updateUI() {
    renderBoard();
    updateChrome();
  }

  /* --------------------------- Yurishlarni qo'llash --------------------------- */

  function resetClockForNewGame() {
    var info = TIMER_INFO[prefs.timer] || TIMER_INFO.unlimited;
    state.clock = {
      enabled: info.seconds > 0,
      initialMs: info.seconds * 1000,
      whiteMs: info.seconds * 1000,
      blackMs: info.seconds * 1000,
      lastTs: Date.now(),
      label: info.label
    };
  }

  function beginGame(mode, cfg) {
    cfg = cfg || {};
    cancelAnimation();
    closeChoiceModal();
    if (modalStack.indexOf(setupModal) !== -1) closeModal(setupModal);
    if (modalStack.indexOf(resultModal) !== -1) closeModal(resultModal);
    if (modalStack.indexOf(onlineModal) !== -1) closeModal(onlineModal);

    state.gameId++;
    state.searchSeq++;
    pendingAI = null;
    state.botThinking = false;
    state.animating = false;

    state.mode = (mode === 'local' || mode === 'online') ? mode : 'bot';
    if (state.mode === 'bot') {
      state.humanSide = resolveHumanSide();
      state.mySide = state.humanSide;
      state.level = prefs.level;
      state.names = {
        white: state.humanSide === C.WHITE ? 'Siz' : 'Bot',
        black: state.humanSide === C.BLACK ? 'Siz' : 'Bot'
      };
      state.onlineCode = '';
    } else if (state.mode === 'local') {
      state.humanSide = C.WHITE;
      state.mySide = C.WHITE;
      state.level = prefs.level;
      state.names = { white: '1-o‘yinchi', black: '2-o‘yinchi' };
      state.onlineCode = '';
    } else {
      state.mySide = cfg.mySide === C.BLACK ? C.BLACK : C.WHITE;
      state.humanSide = state.mySide;
      state.names = {
        white: (cfg.names && cfg.names.white) || '1-o‘yinchi',
        black: (cfg.names && cfg.names.black) || '2-o‘yinchi'
      };
      state.onlineCode = cfg.code || state.onlineCode || '';
      state.level = 'normal';
    }

    state.board = C.createInitialBoard();
    state.turn = C.WHITE;
    state.counters = zeroCounters();
    state.repetitions = {};
    state.repetitionKey = C.positionKey(state.board, state.turn);
    state.repetitions[state.repetitionKey] = 1;
    state.legalMoves = C.generateMoves(state.board, state.turn);
    state.selected = null;
    state.selectedMoves = [];
    state.lastMove = null;
    state.hintMove = null;
    state.humanMovesMade = 0;
    state.moveCount = 0;
    state.result = computeResult();
    state.gameActive = true;
    state.resultRecorded = false;
    state.finishedResult = null;
    state.scoreBeforeResult = null;
    state.history = [];
    resetClockForNewGame();
    state.history.push(snapshot());

    enterGameView();
    updateUI();

    if (state.mode === 'bot' && prefs.color === 'random') {
      showToast('Siz ' + (state.humanSide === C.WHITE ? 'oq' : 'qora') + ' donalar bilan o‘ynaysiz.', 1700);
    }

    if (!state.result.over && state.mode === 'bot' && state.turn !== state.humanSide) {
      scheduleAIMove(420);
    }
  }

  function applyGameMove(move, mover) {
    var before = state.board;
    var next = C.applyMove(before, move);
    state.counters = C.advanceCounters(state.counters, before, move, mover, next);
    state.board = next;
    state.turn = -mover;
    state.repetitionKey = C.positionKey(state.board, state.turn);
    state.repetitions[state.repetitionKey] = (state.repetitions[state.repetitionKey] || 0) + 1;
    state.lastMove = {
      from: move.from, to: move.to,
      path: move.path.slice(), captures: move.captures.slice(),
      isCapture: move.isCapture, promote: move.promote
    };
    state.hintMove = null;
    if (state.mode === 'bot' && mover === state.humanSide) state.humanMovesMade++;
    state.moveCount++;
    state.legalMoves = C.generateMoves(state.board, state.turn);
    state.result = computeResult();
    state.history.push(snapshot());
  }

  function syncResultModal() {
    if (!state.finishedResult) return;
    var info = resultInfo(state.finishedResult);
    resultModal.dataset.kind = info.kind;
    $('resultHero').textContent = info.icon;
    $('resultEyebrow').textContent = info.eyebrow || 'O‘yin tugadi';
    $('resultModalTitle').textContent = info.title;
    $('resultModalText').textContent = info.text;
    var againLabel = state.mode === 'online' ? 'Yangi o‘yin' : 'Qayta o‘ynash';
    var againSpan = $('resultAgainBtn').querySelector('span');
    if (againSpan) againSpan.textContent = againLabel;
  }

  function finishGameIfNeeded() {
    if (!state.result.over || state.resultRecorded) return;
    state.resultRecorded = true;
    state.finishedResult = Object.assign({}, state.result);

    var kind = null;
    var countStats = state.mode === 'bot' || state.mode === 'online';
    if (countStats) {
      state.scoreBeforeResult = {
        wins: score.wins, losses: score.losses, draws: score.draws,
        streak: score.streak, best: score.best
      };
      var my = state.mode === 'online' ? state.mySide : state.humanSide;
      if (state.result.winner === my) {
        score.wins++;
        score.streak++;
        if (score.streak > score.best) score.best = score.streak;
        kind = 'wins';
      } else if (state.result.winner === 0) {
        score.draws++;
        score.streak = 0;
        kind = 'draws';
      } else {
        score.losses++;
        score.streak = 0;
        kind = 'losses';
      }
      saveScore();
      updateHomeStats();
    }

    updateChrome();
    if (kind) bumpScore(kind);

    var info = resultInfo(state.finishedResult);
    if (info.kind === 'win') { SoundFX.win(); haptic('success'); }
    else if (info.kind === 'lose') { SoundFX.lose(); haptic('error'); }
    else { SoundFX.draw(); haptic('warning'); }

    syncResultModal();
    var gid = state.gameId;
    window.setTimeout(function () {
      if (gid !== state.gameId || !state.gameActive || !state.result.over) return;
      if (modalStack.indexOf(resultModal) === -1) {
        openModal(resultModal);
        haptic('light');
      }
    }, 420);
  }

  function tickClock() {
    var now = Date.now();
    if (!state.clock.enabled || !state.gameActive || state.result.over) {
      state.clock.lastTs = now;
      return;
    }
    if (document.hidden) {
      state.clock.lastTs = now;
      return;
    }
    var delta = Math.max(0, Math.min(1000, now - state.clock.lastTs));
    state.clock.lastTs = now;
    if (delta <= 0) return;

    if (state.turn === C.WHITE) state.clock.whiteMs = Math.max(0, state.clock.whiteMs - delta);
    else state.clock.blackMs = Math.max(0, state.clock.blackMs - delta);

    var activeMs = state.turn === C.WHITE ? state.clock.whiteMs : state.clock.blackMs;
    if (activeMs <= 0 && !state.animating) {
      state.result = { over: true, winner: -state.turn, draw: false, reason: 'timeout' };
      state.legalMoves = [];
      state.selected = null;
      state.selectedMoves = [];
      state.searchSeq++;
      pendingAI = null;
      state.botThinking = false;
      state.hintMove = null;
      if (modalStack.indexOf(choiceModal) !== -1) closeChoiceModal();
      updateUI();
      finishGameIfNeeded();
      return;
    }
    updateClocks();
  }

  /* ------------------------------- Animatsiya ------------------------------- */

  function wait(ms) {
    return new Promise(function (resolve) { window.setTimeout(resolve, ms); });
  }

  function nextFrame() {
    return new Promise(function (resolve) {
      if (window.requestAnimationFrame) window.requestAnimationFrame(function () { resolve(); });
      else window.setTimeout(resolve, 16);
    });
  }

  function cancelAnimation() {
    animationToken++;
    if (activeGhost && activeGhost.parentNode) activeGhost.parentNode.removeChild(activeGhost);
    activeGhost = null;
    fxLayer.innerHTML = '';
    for (var i = 0; i < cells.length; i++) cells[i].classList.remove('anim-origin', 'is-captured');
    state.animating = false;
  }

  function isPromotionSquare(sq, mover) {
    var row = sq >> 3;
    return mover === C.WHITE ? row === 0 : row === 7;
  }

  function playReducedMotionSounds(move, pieceBefore) {
    if (move.isCapture) {
      for (var i = 0; i < move.captures.length; i++) SoundFX.capture();
    } else {
      SoundFX.move();
    }
    if (move.promote && Math.abs(pieceBefore) === C.MAN) SoundFX.king();
  }

  async function runMoveAnimation(move, mover, token) {
    var pieceBefore = state.board[move.from];
    var reduce = !!(window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches);
    if (reduce) {
      playReducedMotionSounds(move, pieceBefore);
      return;
    }

    var originCell = cells[move.from];
    originCell.classList.add('anim-origin');

    var ghost = document.createElement('div');
    ghost.className = 'ghost';
    ghost.innerHTML = pieceMarkup(pieceBefore);
    ghost.style.transform = 'translate(' + ((move.from & 7) * 100) + '%, ' + ((move.from >> 3) * 100) + '%)';
    fxLayer.appendChild(ghost);
    activeGhost = ghost;
    void ghost.offsetWidth;
    await nextFrame();
    if (token !== animationToken) return;

    var ghostPiece = ghost.firstElementChild;
    var stepMs = move.isCapture ? 155 : 190;
    var steps = move.path.length - 1;

    for (var step = 1; step <= steps; step++) {
      var sq = move.path[step];
      ghost.style.transform = 'translate(' + ((sq & 7) * 100) + '%, ' + ((sq >> 3) * 100) + '%)';
      await wait(stepMs);
      if (token !== animationToken) return;

      if (move.isCapture) SoundFX.capture();
      else if (step === steps) SoundFX.move();

      if (ghostPiece && Math.abs(pieceBefore) === C.MAN && isPromotionSquare(sq, mover) && !ghostPiece.classList.contains('king')) {
        ghostPiece.classList.add('king');
        ghostPiece.innerHTML = CROWN_SVG;
      }
    }

    if (move.captures.length > 0) {
      for (var i = 0; i < move.captures.length; i++) cells[move.captures[i]].classList.add('is-captured');
      await wait(165);
      if (token !== animationToken) return;
    }

    if (move.promote && Math.abs(pieceBefore) === C.MAN) SoundFX.king();
    if (ghost.parentNode) ghost.parentNode.removeChild(ghost);
    if (activeGhost === ghost) activeGhost = null;
    originCell.classList.remove('anim-origin');
  }

  function performMove(move, opts) {
    opts = opts || {};
    if (!move || state.animating) return;
    var token = ++animationToken;
    var gameId = state.gameId;
    var mover = state.turn;

    state.selected = null;
    state.selectedMoves = [];
    state.hintMove = null;
    state.botThinking = false;
    state.animating = true;
    renderBoard();
    updateChrome();

    if (state.mode === 'online' && !opts.remote) sendOnlineMove(move);

    runMoveAnimation(move, mover, token).catch(function (err) {
      console.error('Animatsiya xatosi:', err);
    }).then(function () {
      if (token !== animationToken || gameId !== state.gameId) return;
      applyGameMove(move, mover);
      state.animating = false;
      updateUI();
      if (state.result.over) {
        finishGameIfNeeded();
        updateChrome();
      } else if (state.mode === 'bot' && state.turn !== state.humanSide) {
        scheduleAIMove();
      }
      processRemoteQueue();
    });
  }

  /* --------------------------------- AI navbat --------------------------------- */

  function ensureWorker() {
    if (workerBroken) return null;
    if (aiWorker) return aiWorker;
    if (typeof window.Worker !== 'function') { workerBroken = true; return null; }
    try {
      aiWorker = new window.Worker('ai-worker.js');
      aiWorker.onmessage = function (event) {
        var data = event.data || {};
        if (!pendingAI || data.id !== pendingAI.seq) return;
        var p = pendingAI;
        pendingAI = null;
        if (data.error) {
          console.warn('AI worker xatosi, asosiy oqimga o‘tamiz:', data.error);
          fallbackAI(p);
          return;
        }
        handleAIResult(data.result, p.gameId, p.seq);
      };
      aiWorker.onerror = function (event) {
        console.warn('AI worker ishlamadi, asosiy oqimga o‘tamiz:', event && event.message ? event.message : event);
        workerBroken = true;
        try { aiWorker.terminate(); } catch (e) {}
        aiWorker = null;
        if (pendingAI) {
          var p = pendingAI;
          pendingAI = null;
          fallbackAI(p);
        }
      };
      return aiWorker;
    } catch (e) {
      workerBroken = true;
      aiWorker = null;
      return null;
    }
  }

  function fallbackAI(p) {
    window.setTimeout(function () {
      if (!p || p.gameId !== state.gameId || p.seq !== state.searchSeq) return;
      var res = null;
      try {
        res = C.findBestMove(state.board.slice(), state.turn, {
          mode: state.level,
          timeLimitMs: LEVEL_INFO[state.level].timeLimitMs,
          counters: { quietPlies: state.counters.quietPlies, threeVsOneMoves: state.counters.threeVsOneMoves }
        });
      } catch (err) {
        console.error('AI hisoblash xatosi:', err);
      }
      handleAIResult(res, p.gameId, p.seq);
    }, 30);
  }

  function scheduleAIMove(delayMs) {
    if (!state.gameActive || state.result.over || state.animating) return;
    if (state.mode !== 'bot' || state.turn === state.humanSide || state.botThinking) return;

    var gameId = state.gameId;
    var seq = ++state.searchSeq;
    state.botThinking = true;
    updateChrome();

    var delay = typeof delayMs === 'number' ? delayMs : 340;
    window.setTimeout(function () {
      if (gameId !== state.gameId || seq !== state.searchSeq) return;
      if (!state.gameActive || state.result.over || state.animating) return;
      if (state.mode !== 'bot' || state.turn === state.humanSide) return;

      var payload = {
        id: seq,
        board: state.board.slice(),
        side: state.turn,
        mode: state.level,
        timeLimitMs: LEVEL_INFO[state.level].timeLimitMs,
        counters: { quietPlies: state.counters.quietPlies, threeVsOneMoves: state.counters.threeVsOneMoves }
      };

      var w = ensureWorker();
      if (w) {
        pendingAI = { gameId: gameId, seq: seq };
        try {
          w.postMessage(payload);
        } catch (err) {
          console.warn('Worker ga yuborish xatosi:', err);
          workerBroken = true;
          pendingAI = null;
          try { w.terminate(); } catch (e) {}
          aiWorker = null;
          fallbackAI({ gameId: gameId, seq: seq });
        }
      } else {
        fallbackAI({ gameId: gameId, seq: seq });
      }
    }, delay);
  }

  function sameMove(a, b) {
    if (!a || !b) return false;
    if (a.from !== b.from || a.to !== b.to) return false;
    if (!a.path || !b.path || !a.captures || !b.captures) return false;
    if (a.path.length !== b.path.length || a.captures.length !== b.captures.length) return false;
    if (a.path.join(',') !== b.path.join(',')) return false;
    var ac = a.captures.slice().sort(function (x, y) { return x - y; }).join(',');
    var bc = b.captures.slice().sort(function (x, y) { return x - y; }).join(',');
    return ac === bc;
  }

  function findLegalMove(candidate) {
    if (!candidate) return null;
    for (var i = 0; i < state.legalMoves.length; i++) {
      if (sameMove(state.legalMoves[i], candidate)) return state.legalMoves[i];
    }
    return null;
  }

  function handleAIResult(res, gameId, seq) {
    if (gameId !== state.gameId || seq !== state.searchSeq) return;
    if (!state.gameActive || state.result.over || state.animating) return;
    if (state.mode !== 'bot' || state.turn === state.humanSide) return;

    var candidate = res && res.move ? res.move : null;
    var move = findLegalMove(candidate);

    if (!move) {
      state.legalMoves = C.generateMoves(state.board, state.turn);
      if (state.legalMoves.length === 0) {
        state.botThinking = false;
        state.result = computeResult();
        updateUI();
        if (state.result.over) { finishGameIfNeeded(); updateChrome(); }
        return;
      }
      move = state.legalMoves[0];
    }

    state.botThinking = false;
    performMove(move, {});
  }

  /* ------------------------------- Inson yurishi ------------------------------- */

  function clearSelection(shouldRender) {
    var had = state.selected !== null;
    state.selected = null;
    state.selectedMoves = [];
    if (shouldRender && had) {
      renderBoard();
      updateChrome();
    }
    return had;
  }

  function selectPiece(index) {
    state.selected = index;
    state.selectedMoves = state.legalMoves.filter(function (m) { return m.from === index; });
    state.hintMove = null;
    renderBoard();
    updateChrome();
    SoundFX.select();
    haptic('select');
  }

  function humanPlay(move) {
    state.selected = null;
    state.selectedMoves = [];
    state.hintMove = null;
    haptic(move.isCapture ? 'medium' : 'light');
    performMove(move, {});
  }

  function onCellClick(index) {
    if (!state.gameActive || state.result.over || state.animating || state.botThinking) return;
    if (!isHumanTurn()) return;

    if (state.selected !== null) {
      var choices = state.selectedMoves.filter(function (m) { return m.to === index; });
      if (choices.length === 1) {
        humanPlay(choices[0]);
        return;
      }
      if (choices.length > 1) {
        haptic('select');
        openChoiceModal(choices);
        return;
      }
    }

    var piece = state.board[index];
    var mySideForClick = state.mode === 'local' ? state.turn
      : (state.mode === 'online' ? state.mySide : state.humanSide);
    var own = piece !== 0 && (piece > 0 ? C.WHITE : C.BLACK) === mySideForClick;

    if (own) {
      if (state.selected === index) {
        clearSelection(true);
        SoundFX.select();
        return;
      }
      var movesFrom = state.legalMoves.filter(function (m) { return m.from === index; });
      if (movesFrom.length > 0) {
        selectPiece(index);
      } else {
        haptic('warning');
        SoundFX.invalid();
        if (isMandatoryCapture()) showToast('Majburiy urish! Avval urishadigan donani tanlang.');
        else showToast('Bu dona hozir yura olmaydi.');
      }
      return;
    }

    if (state.selected !== null) {
      clearSelection(true);
    }
  }

  /* --------------------------------- Undo --------------------------------- */

  function undoMove() {
    if (!state.gameActive || state.animating) return;
    if (state.mode === 'online') return;
    if (state.mode === 'bot' && state.humanMovesMade === 0) return;
    if (state.mode === 'local' && state.history.length <= 1) return;

    state.searchSeq++;
    pendingAI = null;
    state.botThinking = false;
    if (choiceModal.classList.contains('show')) closeChoiceModal();
    if (resultModal.classList.contains('show')) closeModal(resultModal);

    if (state.resultRecorded && state.scoreBeforeResult) {
      score = Object.assign({}, state.scoreBeforeResult);
      saveScore();
      updateHomeStats();
    }
    state.resultRecorded = false;
    state.finishedResult = null;
    state.scoreBeforeResult = null;

    if (state.history.length > 0) state.history.pop();
    var snap = null;
    if (state.mode === 'local') {
      if (state.history.length > 0) snap = state.history[state.history.length - 1];
    } else {
      var beforeHuman = state.humanMovesMade;
      while (state.history.length > 0) {
        var top = state.history[state.history.length - 1];
        if (top.humanMovesMade < beforeHuman && top.turn === state.humanSide) { snap = top; break; }
        state.history.pop();
      }
    }
    if (!snap) {
      beginGame(state.mode);
      return;
    }

    restoreSnapshot(snap);
    state.selected = null;
    state.selectedMoves = [];
    state.hintMove = null;
    state.animating = false;
    state.legalMoves = C.generateMoves(state.board, state.turn);
    state.result = computeResult();

    SoundFX.select();
    haptic('light');
    updateUI();
    showToast('Yurish qaytarildi.');
  }

  /* ------------------------------- Maslahat ------------------------------- */

  function requestHint() {
    if (!state.gameActive || state.result.over || state.animating || state.botThinking) return;
    if (state.mode !== 'bot' && state.mode !== 'local') return;
    if (!isHumanTurn()) return;

    var gid = state.gameId;
    var side = state.turn;
    var movesAtStart = state.moveCount;
    state.hintMove = null;
    renderBoard();
    setStatus('Maslahat tayyorlanmoqda…', { thinking: true });
    haptic('select');

    window.setTimeout(function () {
      if (gid !== state.gameId || !state.gameActive || state.result.over) return;
      if (side !== state.turn || movesAtStart !== state.moveCount) return;
      var res = null;
      try {
        res = C.findBestMove(state.board.slice(), state.turn, {
          mode: 'normal',
          timeLimitMs: 350,
          counters: {
            quietPlies: state.counters.quietPlies,
            threeVsOneMoves: state.counters.threeVsOneMoves
          }
        });
      } catch (e) {
        console.error('Maslahat xatosi:', e);
      }
      var chosen = findLegalMove(res && res.move ? res.move : null);
      if (!chosen) {
        updateChrome();
        showToast('Hozir maslahat topilmadi.');
        return;
      }
      state.hintMove = { from: chosen.from, to: chosen.to };
      renderBoard();
      updateChrome();
      SoundFX.select();
      haptic('select');
      showToast('Maslahat: ' + C.moveToNotation(chosen) + ' — yoritilgan yurishni sinab ko‘ring.', 2600);
    }, 40);
  }

  /* --------------------------- Natijani ulashish --------------------------- */

  function appBaseUrl() {
    return window.location.origin + window.location.pathname;
  }

  function appShareUrl(code) {
    return appBaseUrl() + (code ? '?room=' + encodeURIComponent(code) : '');
  }

  function openTelegramShare(url, text) {
    var share = 'https://t.me/share/url?url=' + encodeURIComponent(url) + '&text=' + encodeURIComponent(text);
    if (tg && tg.openTelegramLink) {
      try { tg.openTelegramLink(share); return; } catch (e) { /* pastdagi zaxira */ }
    }
    try { window.open(share, '_blank', 'noopener'); } catch (e) { window.location.href = share; }
  }

  function shareResult() {
    var r = state.finishedResult || state.result;
    if (!r || !r.over) return;
    var info = resultInfo(r);
    var modeLabel = state.mode === 'bot' ? 'Botga qarshi' : state.mode === 'online' ? 'Do‘st bilan onlayn' : 'Bir telefonda 2 kishi';
    var text = info.share + ' (' + modeLabel + ')';
    openTelegramShare(appBaseUrl(), text);
    haptic('select');
    SoundFX.select();
  }

  /* --------------------------- Ekranlar orasida o‘tish --------------------------- */

  function enterGameView() {
    homeView.hidden = true;
    gameView.hidden = false;
    homeBackBtn.hidden = false;
    syncBackButton();
    try { window.scrollTo(0, 0); } catch (e) {}
  }

  function showHomeView() {
    homeView.hidden = false;
    gameView.hidden = true;
    homeBackBtn.hidden = true;
    syncBackButton();
    updateHomeStats();
    try { window.scrollTo(0, 0); } catch (e) {}
  }

  function goHome() {
    if (online.active || online.conn || online.peer) leaveOnline();
    state.searchSeq++;
    pendingAI = null;
    state.botThinking = false;
    cancelAnimation();
    state.gameActive = false;
    state.selected = null;
    state.selectedMoves = [];
    state.hintMove = null;
    state.gameId++;
    if (modalStack.indexOf(resultModal) !== -1) closeModal(resultModal);
    if (modalStack.indexOf(choiceModal) !== -1) closeChoiceModal();
    if (modalStack.indexOf(setupModal) !== -1) closeModal(setupModal);
    if (modalStack.indexOf(onlineModal) !== -1) closeModal(onlineModal);
    state.mode = 'bot';
    state.board = C.createInitialBoard();
    state.result = { over: false, winner: 0, draw: false, reason: null };
    state.lastMove = null;
    state.moveCount = 0;
    state.humanMovesMade = 0;
    state.legalMoves = [];
    state.clock = { enabled: false, initialMs: 0, whiteMs: 0, blackMs: 0, lastTs: 0, label: 'Cheksiz' };
    removeRoomParamFromUrl();
    showHomeView();
    renderBoard();
    updateChrome();
  }

  function startLocalGame() {
    SoundFX.unlock();
    haptic('light');
    if (online.active || online.peer || online.conn) leaveOnline();
    removeRoomParamFromUrl();
    beginGame('local');
  }

  function restartCurrentGame() {
    SoundFX.unlock();
    haptic('light');
    if (state.mode === 'online') {
      if (online.conn && online.conn.open) {
        sendOnline({ type: 'restart' });
        beginGame('online', { mySide: state.mySide, names: state.names, code: state.onlineCode });
        showToast('Yangi o‘yin boshlandi.', 1300);
      } else {
        showToast('Raqib bilan aloqa yo‘q.');
      }
      return;
    }
    if (modalStack.indexOf(resultModal) !== -1) closeModal(resultModal);
    beginGame(state.mode === 'local' ? 'local' : 'bot');
  }

  /* ------------------------------ Onlayn o‘yin (PeerJS) ------------------------------ */

  var PEER_CDN = [
    'https://unpkg.com/peerjs@1.5.4/dist/peerjs.min.js',
    'https://cdn.jsdelivr.net/npm/peerjs@1.5.4/dist/peerjs.min.js'
  ];
  var peerLoadPromise = null;

  var online = {
    session: 0,
    peer: null,
    conn: null,
    code: '',
    isHost: false,
    active: false,
    connected: false,
    started: false,
    myName: '',
    hostName: '',
    guestName: '',
    connectTimer: null,
    pendingMoves: []
  };

  function loadScriptOnce(url) {
    return new Promise(function (resolve, reject) {
      var s = document.createElement('script');
      s.src = url;
      s.async = true;
      s.onload = function () {
        if (window.Peer) resolve(window.Peer);
        else reject(new Error('PeerJS yuklanmadi'));
      };
      s.onerror = function () {
        if (s.parentNode) s.parentNode.removeChild(s);
        reject(new Error('CDN xatosi'));
      };
      document.head.appendChild(s);
    });
  }

  function ensurePeerLib() {
    if (window.Peer) return Promise.resolve(window.Peer);
    if (peerLoadPromise) return peerLoadPromise;
    peerLoadPromise = loadScriptOnce(PEER_CDN[0]).catch(function () {
      return loadScriptOnce(PEER_CDN[1]);
    }).catch(function (err) {
      peerLoadPromise = null;
      throw err;
    });
    return peerLoadPromise;
  }

  function roomPeerId(code) { return 'shashka-uz-v1-' + code; }
  function randomRoomCode() { return String(1000 + Math.floor(Math.random() * 9000)); }
  function fallbackName(role) { return role === 'host' ? '1-o‘yinchi' : '2-o‘yinchi'; }

  function myTelegramName() {
    try {
      var u = tg && tg.initDataUnsafe && tg.initDataUnsafe.user;
      if (u && u.first_name) return String(u.first_name).trim().slice(0, 24);
    } catch (e) {}
    return '';
  }

  function cleanName(value, fallback) {
    var s = String(value == null ? '' : value).trim().slice(0, 24);
    return s || fallback;
  }

  function onlineSetStatus(text, kind) {
    var wrap = $('onlineStatusWrap');
    wrap.classList.remove('ok', 'error');
    if (kind === 'ok') wrap.classList.add('ok');
    else if (kind === 'error') wrap.classList.add('error');
    $('onlineStatus').textContent = text;
    $('onlineSpinner').hidden = kind !== 'loading';
  }

  function onlineSetControlsBusy(busy) {
    $('createRoomBtn').disabled = !!busy;
    $('joinRoomBtn').disabled = !!busy;
    $('joinCodeInput').disabled = !!busy;
  }

  function resetOnlineUI() {
    $('roomBox').hidden = true;
    $('roomCode').textContent = '0000';
    $('roomLink').value = '';
    onlineSetControlsBusy(false);
    onlineSetStatus('Xona yarating yoki do‘stingizning 4 xonali kodini kiriting.', '');
  }

  function cleanupOnline(sendBye) {
    online.session++;
    var conn = online.conn;
    var peer = online.peer;
    clearTimeout(online.connectTimer);
    online.connectTimer = null;
    online.peer = null;
    online.conn = null;
    online.code = '';
    online.isHost = false;
    online.active = false;
    online.connected = false;
    online.started = false;
    online.hostName = '';
    online.guestName = '';
    online.pendingMoves = [];
    if (conn) {
      try { if (sendBye && conn.open) conn.send({ type: 'bye' }); } catch (e) {}
      try { conn.close(); } catch (e) {}
    }
    if (peer) { try { peer.destroy(); } catch (e) {} }
  }

  function leaveOnline() {
    cleanupOnline(true);
    resetOnlineUI();
    $('joinCodeInput').value = '';
    removeRoomParamFromUrl();
  }

  function closeOnlineModal() {
    var inOnlineGame = state.gameActive && state.mode === 'online';
    if (!inOnlineGame) {
      cleanupOnline(true);
      resetOnlineUI();
      $('joinCodeInput').value = '';
      removeRoomParamFromUrl();
    }
    closeModal(onlineModal);
  }

  function removeRoomParamFromUrl() {
    try {
      var url = new URL(window.location.href);
      if (!url.searchParams.has('room')) return;
      url.searchParams.delete('room');
      var qs = url.searchParams.toString();
      window.history.replaceState(null, '', url.pathname + (qs ? '?' + qs : '') + url.hash);
    } catch (e) {}
  }

  function readRoomParam() {
    var raw = '';
    try { raw = new URLSearchParams(window.location.search).get('room') || ''; } catch (e) {}
    if (!raw) {
      try {
        var sp = tg && tg.initDataUnsafe && tg.initDataUnsafe.start_param;
        if (sp) raw = String(sp);
      } catch (e) {}
    }
    if (!raw) return '';
    try { raw = decodeURIComponent(raw); } catch (e) {}
    var m = String(raw).match(/(?:^|[^0-9])(\d{4})(?:[^0-9]|$)/);
    return m ? m[1] : '';
  }

  function openOnlineModal(autoCode) {
    if (!(state.gameActive && state.mode === 'online')) {
      if (online.conn || online.peer) cleanupOnline(true);
      resetOnlineUI();
      $('joinCodeInput').value = '';
    }
    var name = myTelegramName();
    $('onlineNameLine').textContent = 'Sizning ismingiz: ' + (name || 'Mehmon (Telegram ismi yo‘q)');
    openModal(onlineModal);
    if (autoCode) {
      $('joinCodeInput').value = autoCode;
      onlineSetStatus('Xonaga ulanmoqda…', 'loading');
      startJoinRoom(autoCode);
    }
  }

  function sendOnline(payload) {
    try {
      if (online.conn && online.conn.open) {
        online.conn.send(payload);
        return true;
      }
    } catch (e) {
      console.warn('Onlayn yuborish xatosi:', e);
    }
    return false;
  }

  function sendOnlineMove(move) {
    var ok = sendOnline({
      type: 'move',
      move: {
        from: move.from, to: move.to,
        path: move.path.slice(), captures: move.captures.slice(),
        isCapture: move.isCapture, promote: move.promote
      }
    });
    if (!ok) showToast('Raqibga yuborilmadi — aloqa uzilgan.', 1800);
  }

  function peerErrorMessage(err) {
    var type = err && err.type ? err.type : '';
    if (type === 'unavailable-id') return 'Bu xona band. Yangi xona yarating yoki boshqa kod sinab ko‘ring.';
    if (type === 'peer-unavailable') return 'Bunday xona topilmadi. Kodni tekshiring yoki do‘stingiz xona yaratishini kuting.';
    if (type === 'network' || type === 'server-error' || type === 'socket-error' || type === 'socket-closed') {
      return 'Server bilan aloqa uzildi. Internetni tekshirib, qayta urinib ko‘ring.';
    }
    if (type === 'webrtc' || type === 'negotiation-failed') return 'Ulanish o‘rnatilmadi. Ikkala tomonda ham internet borligini tekshiring.';
    if (type === 'browser-incompatible') return 'Bu brauzer onlayn o‘yinni qo‘llab-quvvatlamaydi.';
    return 'Ulanish xatosi yuz berdi. Qayta urinib ko‘ring.';
  }

  function handlePeerError(err) {
    console.warn('PeerJS xatosi:', err);
    if (state.gameActive && state.mode === 'online') return;
    var msg = peerErrorMessage(err);
    cleanupOnline(false);
    resetOnlineUI();
    onlineSetStatus(msg, 'error');
  }

  function bindConnection(conn, session) {
    online.conn = conn;

    conn.on('open', function () {
      if (session !== online.session) return;
      online.connected = true;
      clearTimeout(online.connectTimer);
      online.connectTimer = null;
      if (online.isHost) {
        onlineSetStatus('Do‘st ulandi. O‘yin boshlanmoqda…', 'loading');
      } else {
        onlineSetStatus('Xonaga ulandingiz. O‘yin boshlanmoqda…', 'loading');
        try { conn.send({ type: 'hello', name: online.myName }); } catch (e) {}
      }
    });

    conn.on('data', function (data) {
      if (session !== online.session) return;
      onOnlineData(data);
    });

    conn.on('close', function () {
      if (session !== online.session) return;
      onConnectionLost(false);
    });

    conn.on('error', function (err) {
      if (session !== online.session) return;
      console.warn('Ulanish xatosi:', err);
      onConnectionLost(false);
    });
  }

  function startCreateRoom() {
    onlineSetStatus('Ulanish tayyorlanmoqda…', 'loading');
    onlineSetControlsBusy(true);
    ensurePeerLib().then(function (PeerCtor) {
      if (modalStack.indexOf(onlineModal) === -1) return;
      cleanupOnline(true);
      var session = online.session;
      var code = randomRoomCode();
      online.code = code;
      online.isHost = true;
      online.active = true;
      online.myName = myTelegramName() || fallbackName('host');
      $('onlineNameLine').textContent = 'Sizning ismingiz: ' + online.myName;
      $('roomBox').hidden = true;
      $('roomCode').textContent = code;
      $('roomLink').value = appShareUrl(code);
      $('joinCodeInput').value = '';
      try {
        var peer = new PeerCtor(roomPeerId(code), { debug: 1 });
        online.peer = peer;

        peer.on('open', function () {
          if (session !== online.session) return;
          $('roomBox').hidden = false;
          onlineSetStatus('Xona yaratildi. Havolani do‘stingizga yuboring yoki kodni ayting. Do‘st ulanishini kutmoqdamiz…', 'ok');
        });

        peer.on('connection', function (conn) {
          if (session !== online.session) { try { conn.close(); } catch (e) {} return; }
          if (online.conn) { try { conn.close(); } catch (e) {} return; }
          bindConnection(conn, session);
          onlineSetStatus('Do‘st topildi. Ulanish o‘rnatilmoqda…', 'loading');
        });

        peer.on('error', function (err) {
          if (session !== online.session) return;
          handlePeerError(err);
        });
      } catch (err) {
        if (session !== online.session) return;
        cleanupOnline(false);
        resetOnlineUI();
        onlineSetStatus('Ulanishni boshlab bo‘lmadi. Sahifani yangilab qayta urinib ko‘ring.', 'error');
      }
    }).catch(function () {
      onlineSetStatus('PeerJS kutubxonasi yuklanmadi. Internetni tekshirib, qayta urinib ko‘ring.', 'error');
      onlineSetControlsBusy(false);
    });
  }

  function handleConnectFailure(session, msg) {
    if (session !== online.session) return;
    cleanupOnline(false);
    resetOnlineUI();
    onlineSetStatus(msg, 'error');
  }

  function startJoinRoom(codeInput) {
    var code = String(codeInput == null ? $('joinCodeInput').value : codeInput).replace(/\D/g, '').slice(0, 4);
    $('joinCodeInput').value = code;
    if (!/^\d{4}$/.test(code)) {
      onlineSetStatus('4 xonali kodni kiriting (masalan, 4829).', 'error');
      haptic('warning');
      return;
    }
    onlineSetStatus('Ulanish tayyorlanmoqda…', 'loading');
    onlineSetControlsBusy(true);
    ensurePeerLib().then(function (PeerCtor) {
      if (modalStack.indexOf(onlineModal) === -1) return;
      cleanupOnline(true);
      var session = online.session;
      online.code = code;
      online.isHost = false;
      online.active = true;
      online.myName = myTelegramName() || fallbackName('guest');
      $('onlineNameLine').textContent = 'Sizning ismingiz: ' + online.myName;
      $('roomBox').hidden = true;
      try {
        var peer = new PeerCtor(null, { debug: 1 });
        online.peer = peer;

        peer.on('open', function () {
          if (session !== online.session) return;
          onlineSetStatus('Xona egasi topilmoqda…', 'loading');
          var conn;
          try {
            conn = peer.connect(roomPeerId(code), { reliable: true, metadata: { name: online.myName } });
          } catch (e) {
            handleConnectFailure(session, 'Ulanishni boshlab bo‘lmadi. Qayta urinib ko‘ring.');
            return;
          }
          bindConnection(conn, session);
          clearTimeout(online.connectTimer);
          online.connectTimer = window.setTimeout(function () {
            if (session !== online.session || online.connected) return;
            handleConnectFailure(session, 'Xona egasi javob bermayapti. Kodni tekshirib, qayta urinib ko‘ring.');
          }, 15000);
        });

        peer.on('error', function (err) {
          if (session !== online.session) return;
          handlePeerError(err);
        });
      } catch (err) {
        if (session !== online.session) return;
        cleanupOnline(false);
        resetOnlineUI();
        onlineSetStatus('Ulanishni boshlab bo‘lmadi. Qayta urinib ko‘ring.', 'error');
      }
    }).catch(function () {
      onlineSetStatus('PeerJS kutubxonasi yuklanmadi. Internetni tekshirib, qayta urinib ko‘ring.', 'error');
      onlineSetControlsBusy(false);
    });
  }

  function startOnlineGame() {
    if (online.started) return;
    online.started = true;
    online.active = true;
    state.onlineCode = online.code;
    if (modalStack.indexOf(onlineModal) !== -1) closeModal(onlineModal);
    beginGame('online', {
      mySide: online.isHost ? C.WHITE : C.BLACK,
      names: {
        white: cleanName(online.hostName, fallbackName('host')),
        black: cleanName(online.guestName, fallbackName('guest'))
      },
      code: online.code
    });
    removeRoomParamFromUrl();
    showToast('Onlayn o‘yin boshlandi! Siz ' + (online.isHost ? 'oq' : 'qora') + ' donalardasiz.', 1900);
    haptic('success');
    SoundFX.select();
  }

  function onOnlineData(data) {
    if (!data || typeof data !== 'object') return;

    if (data.type === 'hello') {
      if (!online.isHost) return;
      online.guestName = cleanName(data.name, fallbackName('guest'));
      online.hostName = cleanName(online.myName, fallbackName('host'));
      sendOnline({ type: 'welcome', name: online.hostName });
      startOnlineGame();
      return;
    }

    if (data.type === 'welcome') {
      if (online.isHost) return;
      online.hostName = cleanName(data.name, fallbackName('host'));
      online.guestName = cleanName(online.myName, fallbackName('guest'));
      startOnlineGame();
      return;
    }

    if (data.type === 'move') {
      if (!state.gameActive || state.mode !== 'online' || state.result.over) return;
      online.pendingMoves.push(data.move);
      processRemoteQueue();
      return;
    }

    if (data.type === 'restart') {
      if (state.mode !== 'online') return;
      if (modalStack.indexOf(resultModal) !== -1) closeModal(resultModal);
      beginGame('online', { mySide: state.mySide, names: state.names, code: state.onlineCode });
      showToast('Raqib yangi o‘yin boshladi.', 1400);
      return;
    }

    if (data.type === 'bye') {
      onConnectionLost(true);
      return;
    }
  }

  function processRemoteQueue() {
    if (!online.pendingMoves.length) return;
    if (!state.gameActive || state.mode !== 'online' || state.result.over) {
      online.pendingMoves = [];
      return;
    }
    if (state.animating) return;
    if (state.turn === state.mySide) {
      online.pendingMoves = [];
      return;
    }
    var mv = online.pendingMoves.shift();
    var matched = findLegalMove(mv);
    if (!matched) {
      showToast('Raqibning yurishi qabul qilinmadi.');
      processRemoteQueue();
      return;
    }
    performMove(matched, { remote: true });
  }

  function onConnectionLost(bye) {
    if (!online.active && !online.connected) return;
    online.connected = false;
    var inGame = state.gameActive && state.mode === 'online' && !state.result.over;
    if (inGame) {
      online.active = false;
      var peer = online.peer;
      online.peer = null;
      online.conn = null;
      online.pendingMoves = [];
      if (peer) { try { peer.destroy(); } catch (e) {} }
      state.result = { over: true, winner: state.mySide, draw: false, reason: 'disconnect' };
      state.legalMoves = [];
      state.selected = null;
      state.selectedMoves = [];
      state.hintMove = null;
      state.searchSeq++;
      updateUI();
      finishGameIfNeeded();
      showToast(bye ? 'Raqib o‘yindan chiqdi.' : 'Raqib uzildi. Siz g‘alaba qozondingiz!', 2400);
      return;
    }
    cleanupOnline(false);
    resetOnlineUI();
    onlineSetStatus(bye ? 'Raqib ulanishni uzdi. Qayta urinib ko‘ring.' : 'Ulanish uzildi. Qayta urinib ko‘ring.', 'error');
  }

  function shareRoom() {
    if (!online.code) return;
    var url = appShareUrl(online.code);
    var text = 'Shashkada o‘ynaymizmi? Xona kodi: ' + online.code + '. Havolani bosing:';
    openTelegramShare(url, text);
    haptic('select');
    SoundFX.select();
  }

  function copyRoomLink() {
    var link = $('roomLink').value;
    if (!link) return;
    var done = function () {
      showToast('Havola nusxalandi.');
      haptic('select');
    };
    var fallback = function () {
      var input = $('roomLink');
      try {
        input.focus();
        input.select();
        input.setSelectionRange(0, input.value.length);
        var ok = document.execCommand && document.execCommand('copy');
        if (ok) done();
        else showToast('Havolani qo‘lda nusxalab oling.');
      } catch (e) {
        showToast('Havolani qo‘lda nusxalab oling.');
      }
    };
    if (navigator.clipboard && navigator.clipboard.writeText) {
      navigator.clipboard.writeText(link).then(done).catch(fallback);
    } else {
      fallback();
    }
  }

  /* ------------------------------- Hodisalar ------------------------------- */

  function syncSoundUI() {
    $('soundBtn').setAttribute('aria-pressed', prefs.sound ? 'true' : 'false');
    $('soundOnIcon').hidden = !prefs.sound;
    $('soundOffIcon').hidden = prefs.sound;
  }

  function bindEvents() {
    // Bot sozlamalari oynasi
    $('colorOptions').addEventListener('click', function (event) {
      var btn = event.target.closest('[data-color]');
      if (!btn) return;
      setupColor = btn.dataset.color;
      syncSetupUI();
      haptic('select');
      SoundFX.select();
    });

    $('levelOptions').addEventListener('click', function (event) {
      var btn = event.target.closest('[data-level]');
      if (!btn) return;
      setupLevel = btn.dataset.level;
      syncSetupUI();
      haptic('select');
      SoundFX.select();
    });

    $('startBtn').addEventListener('click', function () {
      prefs.color = setupColor;
      prefs.level = setupLevel;
      savePrefs();
      SoundFX.unlock();
      haptic('light');
      closeModal(setupModal);
      beginGame('bot');
    });

    $('setupClose').addEventListener('click', function () {
      if (modalStack.indexOf(setupModal) !== -1) closeModal(setupModal);
    });

    setupModal.addEventListener('click', function (event) {
      if (event.target === setupModal) closeModal(setupModal);
    });

    // Bosh ekran rejimlari
    $('modeBotBtn').addEventListener('click', function () {
      SoundFX.unlock();
      haptic('select');
      SoundFX.select();
      openSetup();
    });

    $('modeOnlineBtn').addEventListener('click', function () {
      SoundFX.unlock();
      haptic('select');
      SoundFX.select();
      openOnlineModal();
    });

    $('modeLocalBtn').addEventListener('click', function () {
      SoundFX.unlock();
      haptic('select');
      SoundFX.select();
      startLocalGame();
    });

    // Taymer tanlovi
    $('timerOptions').addEventListener('click', function (event) {
      var btn = event.target.closest('[data-timer]');
      if (!btn) return;
      if (!TIMER_INFO[btn.dataset.timer]) return;
      prefs.timer = btn.dataset.timer;
      savePrefs();
      syncHomeUI();
      haptic('select');
      SoundFX.unlock();
      SoundFX.select();
    });

    // Taxta mavzusi
    $('themeOptions').addEventListener('click', function (event) {
      var btn = event.target.closest('[data-board-theme]');
      if (!btn) return;
      prefs.theme = btn.dataset.boardTheme === 'dark' ? 'dark' : 'classic';
      savePrefs();
      applyBoardTheme();
      syncHomeUI();
      haptic('select');
      SoundFX.unlock();
      SoundFX.select();
    });

    // O‘yin tugmalari
    homeBackBtn.addEventListener('click', function () {
      haptic('light');
      goHome();
    });
    $('restartBtn').addEventListener('click', restartCurrentGame);
    $('undoBtn').addEventListener('click', undoMove);
    $('hintBtn').addEventListener('click', requestHint);

    // Natija oynasi
    $('resultAgainBtn').addEventListener('click', function () {
      SoundFX.unlock();
      haptic('light');
      if (modalStack.indexOf(resultModal) !== -1) closeModal(resultModal);
      if (state.mode === 'online') {
        if (online.conn && online.conn.open) {
          sendOnline({ type: 'restart' });
          beginGame('online', { mySide: state.mySide, names: state.names, code: state.onlineCode });
        } else {
          goHome();
          window.setTimeout(function () { openOnlineModal(); }, 80);
        }
        return;
      }
      beginGame(state.mode === 'local' ? 'local' : 'bot');
    });

    $('resultShareBtn').addEventListener('click', shareResult);
    $('resultHomeBtn').addEventListener('click', function () {
      haptic('light');
      goHome();
    });

    // Ovoz
    $('soundBtn').addEventListener('click', function () {
      prefs.sound = !prefs.sound;
      savePrefs();
      syncSoundUI();
      if (prefs.sound) {
        SoundFX.unlock();
        SoundFX.select();
        showToast('Ovoz yoqildi.', 1200);
      } else {
        showToast('Ovoz o‘chirildi.', 1200);
      }
      haptic('select');
    });

    // Qoidalar
    $('rulesBtn').addEventListener('click', function () { openModal(rulesModal); });
    $('rulesClose').addEventListener('click', function () { closeModal(rulesModal); });
    $('rulesOkBtn').addEventListener('click', function () { closeModal(rulesModal); });
    rulesModal.addEventListener('click', function (event) {
      if (event.target === rulesModal) closeModal(rulesModal);
    });

    // Urish varianti
    $('choiceClose').addEventListener('click', closeChoiceModal);
    choiceModal.addEventListener('click', function (event) {
      if (event.target === choiceModal) closeChoiceModal();
    });

    // Onlayn oyna
    $('onlineClose').addEventListener('click', closeOnlineModal);
    onlineModal.addEventListener('click', function (event) {
      if (event.target === onlineModal) closeOnlineModal();
    });
    $('createRoomBtn').addEventListener('click', function () {
      SoundFX.unlock();
      haptic('select');
      startCreateRoom();
    });
    $('shareRoomBtn').addEventListener('click', shareRoom);
    $('copyRoomBtn').addEventListener('click', copyRoomLink);
    $('leaveRoomBtn').addEventListener('click', function () {
      haptic('light');
      cleanupOnline(true);
      resetOnlineUI();
      $('joinCodeInput').value = '';
      removeRoomParamFromUrl();
    });
    $('joinRoomBtn').addEventListener('click', function () {
      SoundFX.unlock();
      haptic('select');
      startJoinRoom();
    });
    $('joinCodeInput').addEventListener('input', function () {
      var v = this.value.replace(/\D/g, '').slice(0, 4);
      if (this.value !== v) this.value = v;
    });
    $('joinCodeInput').addEventListener('keydown', function (event) {
      if (event.key === 'Enter') {
        event.preventDefault();
        startJoinRoom();
      }
    });

    // Escape
    document.addEventListener('keydown', function (event) {
      if (event.key === 'Escape') closeTopModal();
    });

    // Sahifa fonda qolganda taymerni to‘xtatib turish
    document.addEventListener('visibilitychange', function () {
      state.clock.lastTs = Date.now();
      if (!document.hidden && prefs.sound) SoundFX.unlock();
    });

    window.addEventListener('pagehide', function () {
      if (online.conn && online.conn.open) {
        try { online.conn.send({ type: 'bye' }); } catch (e) {}
      }
    });
  }

  /* --------------------------------- Ishga tushirish --------------------------------- */

  initTelegram();
  initBoardDom();
  bindEvents();
  syncSoundUI();
  applyBoardTheme();
  syncHomeUI();
  renderBoard();
  updateChrome();
  showHomeView();
  clockTimer = window.setInterval(tickClock, 200);

  var autoRoom = readRoomParam();
  if (autoRoom) {
    window.setTimeout(function () {
      if (!state.gameActive) openOnlineModal(autoRoom);
    }, 160);
  }
})();
