/* Shashka — interfeys: bosh ekran, botga qarshi, Firebase onlayn (tasodifiy raqib va nikneym bilan topish). */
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
  var settingsModal = $('settingsModal');
  var searchModal = $('searchModal');
  var playersModal = $('playersModal');
  var inviteModal = $('inviteModal');
  var onlineErrorModal = $('onlineErrorModal');
  var nicknameModal = $('nicknameModal');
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
  var STORAGE_NICKNAME = 'shashka_nickname_v1';
  var STORAGE_UID = 'shashka_uid_v1';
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
    if (el === nicknameModal) {
      if (nicknameFirstTime) saveNicknameFromModal();
      else closeModal(nicknameModal);
      return;
    }
    if (el === searchModal) { cancelOnlineSearch(); return; }
    if (el === playersModal) { cancelPendingInvite(true); closeModal(playersModal); return; }
    if (el === inviteModal) { declineInvite(); return; }
    if (el === onlineErrorModal) { handleOnlineErrorAction(); return; }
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
    mode: 'bot', // 'bot' | 'online'
    board: C.createInitialBoard(),
    turn: C.WHITE,
    humanSide: C.WHITE,
    mySide: C.WHITE,
    level: prefs.level,
    names: { white: 'Siz', black: 'Bot' },
    onlineGameId: '',
    onlineSeq: 0,
    onlineOppUid: '',
    onlineOppName: '',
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
    var my = mode === 'online' ? state.mySide : state.humanSide;
    var oppName = mode === 'online'
      ? ((state.names && state.names[my === C.WHITE ? 'black' : 'white']) || 'Raqib')
      : 'Bot';
    if (r.winner === my) {
      var winText = mode === 'online' ? oppName + 'ni yutdingiz.' : 'Ajoyib! Botni yutdingiz.';
      if (r.reason === 'timeout') winText = 'Raqibning vaqti tugadi.';
      else if (r.reason === 'disconnect' || r.reason === 'left') winText = 'Raqib o‘yindan chiqdi.';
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
    else if (r.reason === 'left' || r.reason === 'disconnect') loseText = 'O‘yin yakunlandi.';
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
    if (state.mode === 'online' && online.connectionLost) {
      setStatus('Internet aloqasi uzildi.', { alert: true });
      return;
    }
    if (state.animating) {
      var mineMoving = turnIsMine();
      setStatus(mineMoving ? 'Yurish bajarilmoqda…' : 'Raqib yurmoqda…', { thinking: !mineMoving });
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
    syncProfileUI();
    renderOnlineCount();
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
    if (state.mode === 'online') chipText = 'Onlayn';
    else chipText = (LEVEL_INFO[state.level] || LEVEL_INFO.normal).chip;
    $('modeChip').textContent = chipText;

    var displayHuman = state.mode === 'online'
      ? state.mySide
      : (state.gameActive ? state.humanSide : C.WHITE);
    if (state.mode === 'online') {
      $('sideLabel').textContent = displayHuman === C.WHITE ? 'Oq (siz)' : 'Qora (siz)';
      var oppName = (state.names && state.names[displayHuman === C.WHITE ? 'black' : 'white']) || 'Raqib';
      $('levelLabel').textContent = oppName;
    } else {
      var info = LEVEL_INFO[state.level] || LEVEL_INFO.normal;
      $('sideLabel').textContent = displayHuman === C.WHITE ? 'Oq' : 'Qora';
      $('levelLabel').textContent = info.label + ' bot';
    }
    $('moveCount').textContent = String(state.moveCount || 0);

    var canUndo = state.gameActive && !state.animating && state.mode === 'bot' && state.humanMovesMade > 0;
    $('undoBtn').disabled = !canUndo;
    var canHint = state.gameActive && !state.result.over && !state.animating && !state.botThinking
      && state.mode === 'bot' && isHumanTurn();
    $('hintBtn').disabled = !canHint;
    $('restartBtn').hidden = state.mode === 'online';
    boardEl.setAttribute('aria-busy', (state.animating || state.botThinking) ? 'true' : 'false');

    updateClocks();
    updateStatus();
  }

  function updateUI() {
    renderBoard();
    updateChrome();
  }

  /* --------------------------- Yurishlarni qo'llash --------------------------- */

  function timerLabelForSeconds(seconds) {
    if (seconds === 180) return '3 daqiqa';
    if (seconds === 300) return '5 daqiqa (Blits)';
    return 'Cheksiz';
  }

  function timerSecondsFromPref(value) {
    var info = TIMER_INFO[value] || TIMER_INFO.unlimited;
    return info.seconds;
  }

  function resetClockForNewGame(overrideSeconds) {
    var info = TIMER_INFO[prefs.timer] || TIMER_INFO.unlimited;
    var seconds = typeof overrideSeconds === 'number' ? overrideSeconds : info.seconds;
    var label = typeof overrideSeconds === 'number' ? timerLabelForSeconds(seconds) : info.label;
    state.clock = {
      enabled: seconds > 0,
      initialMs: seconds * 1000,
      whiteMs: seconds * 1000,
      blackMs: seconds * 1000,
      lastTs: Date.now(),
      label: label
    };
  }

  function beginGame(mode, cfg) {
    cfg = cfg || {};
    cancelAnimation();
    closeChoiceModal();
    if (modalStack.indexOf(setupModal) !== -1) closeModal(setupModal);
    if (modalStack.indexOf(resultModal) !== -1) closeModal(resultModal);
    if (modalStack.indexOf(searchModal) !== -1) closeModal(searchModal);
    if (modalStack.indexOf(playersModal) !== -1) closeModal(playersModal);
    if (modalStack.indexOf(inviteModal) !== -1) closeModal(inviteModal);
    if (modalStack.indexOf(onlineErrorModal) !== -1) closeModal(onlineErrorModal);

    state.gameId++;
    state.searchSeq++;
    pendingAI = null;
    state.botThinking = false;
    state.animating = false;

    state.mode = mode === 'online' ? 'online' : 'bot';
    if (state.mode === 'bot') {
      state.humanSide = resolveHumanSide();
      state.mySide = state.humanSide;
      state.level = prefs.level;
      state.names = {
        white: state.humanSide === C.WHITE ? 'Siz' : 'Bot',
        black: state.humanSide === C.BLACK ? 'Siz' : 'Bot'
      };
      state.onlineGameId = '';
      state.onlineSeq = 0;
      state.onlineOppUid = '';
      state.onlineOppName = '';
    } else {
      state.mySide = cfg.mySide === C.BLACK ? C.BLACK : C.WHITE;
      state.humanSide = state.mySide;
      state.names = {
        white: (cfg.names && cfg.names.white) || '1-o‘yinchi',
        black: (cfg.names && cfg.names.black) || '2-o‘yinchi'
      };
      state.onlineGameId = cfg.gameId || '';
      state.onlineSeq = Number(cfg.seq) || 0;
      state.onlineOppUid = cfg.opponentUid || '';
      state.onlineOppName = cfg.opponentName || '';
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
    resetClockForNewGame(state.mode === 'online' ? (typeof cfg.timerSeconds === 'number' ? cfg.timerSeconds : 0) : undefined);
    if (state.mode === 'online' && typeof cfg.whiteMs === 'number' && typeof cfg.blackMs === 'number') {
      state.clock.whiteMs = cfg.whiteMs;
      state.clock.blackMs = cfg.blackMs;
    }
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

    var isOnline = state.mode === 'online';
    var opponentLeft = isOnline && (state.finishedResult.reason === 'disconnect' || state.finishedResult.reason === 'left');
    var againBtn = $('resultAgainBtn');
    againBtn.hidden = opponentLeft;
    var againLabel = isOnline ? 'Yana o‘ynash' : 'Qayta o‘ynash';
    var againSpan = againBtn.querySelector('span');
    if (againSpan) againSpan.textContent = againLabel;

    var homeLabel = isOnline ? 'Bosh menyuga qaytish' : 'Bosh ekran';
    var homeSpan = $('resultHomeBtn').querySelector('span');
    if (homeSpan) homeSpan.textContent = homeLabel;
  }

  function finishGameIfNeeded() {
    if (!state.result.over || state.resultRecorded) return;
    state.resultRecorded = true;
    state.finishedResult = Object.assign({}, state.result);
    if (state.mode === 'online' && !online.applyingRemoteFinish) broadcastOnlineFinished();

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

    runMoveAnimation(move, mover, token).catch(function (err) {
      console.error('Animatsiya xatosi:', err);
    }).then(function () {
      if (token !== animationToken || gameId !== state.gameId) return;
      applyGameMove(move, mover);
      state.animating = false;
      if (state.mode === 'online') {
        if (opts.remote) {
          if (typeof opts.seq === 'number') state.onlineSeq = Math.max(state.onlineSeq, opts.seq);
        } else {
          state.onlineSeq++;
          pushOnlineSnapshot();
        }
      }
      updateUI();
      if (state.result.over) {
        finishGameIfNeeded();
        updateChrome();
      } else if (state.mode === 'bot' && state.turn !== state.humanSide) {
        scheduleAIMove();
      }
      drainOnlineQueue();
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
    var mySideForClick = state.mode === 'online' ? state.mySide : state.humanSide;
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
    if (state.mode !== 'bot') return;
    if (state.humanMovesMade === 0) return;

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
    var beforeHuman = state.humanMovesMade;
    while (state.history.length > 0) {
      var top = state.history[state.history.length - 1];
      if (top.humanMovesMade < beforeHuman && top.turn === state.humanSide) { snap = top; break; }
      state.history.pop();
    }
    if (!snap) {
      beginGame('bot');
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
    if (state.mode !== 'bot') return;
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
    var modeLabel = state.mode === 'online' ? 'Onlayn o‘yin' : 'Botga qarshi';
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
    if (state.mode === 'online' || online.activeGame || online.gameRef) leaveOnlineForHome();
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
    if (modalStack.indexOf(searchModal) !== -1) closeModal(searchModal);
    if (modalStack.indexOf(playersModal) !== -1) closeModal(playersModal);
    if (modalStack.indexOf(inviteModal) !== -1) closeModal(inviteModal);
    if (modalStack.indexOf(onlineErrorModal) !== -1) closeModal(onlineErrorModal);
    if (modalStack.indexOf(settingsModal) !== -1) closeModal(settingsModal);
    state.mode = 'bot';
    state.board = C.createInitialBoard();
    state.turn = C.WHITE;
    state.result = { over: false, winner: 0, draw: false, reason: null };
    state.lastMove = null;
    state.moveCount = 0;
    state.humanMovesMade = 0;
    state.legalMoves = [];
    state.onlineGameId = '';
    state.onlineSeq = 0;
    state.onlineOppUid = '';
    state.onlineOppName = '';
    state.clock = { enabled: false, initialMs: 0, whiteMs: 0, blackMs: 0, lastTs: 0, label: 'Cheksiz' };
    refreshPresence();
    showHomeView();
    renderBoard();
    updateChrome();
  }

  function restartCurrentGame() {
    SoundFX.unlock();
    haptic('light');
    if (state.mode === 'online') return;
    if (modalStack.indexOf(resultModal) !== -1) closeModal(resultModal);
    beginGame('bot');
  }

  /* -------------------------- Firebase onlayn o‘yin -------------------------- */

  var ONLINE_NOT_READY_TEXT = 'Onlayn rejim hali ulanmagan (firebase-config.js ni to‘ldiring)';
  var PAIR_TIMEOUT_MS = 15000;
  var PRESENCE_GRACE_MS = 4000;
  var INVITE_TIMEOUT_MS = 20000;

  var playerUid = '';
  var nickname = '';
  var storedNickname = '';
  var nicknameFirstTime = false;
  var suggestedNickname = '';
  var firebaseDb = null;
  var onlineConfigured = false;
  var onlineErrorAction = 'close';
  var onlineErrorKind = '';
  var pendingOnlineAction = null;
  var pendingOnlineActionTimer = null;

  var online = {
    uid: '',
    connected: false,
    everConnected: false,
    connectionLost: false,
    players: {},
    playerCount: 0,
    onlineRef: null,
    presenceRef: null,
    infoRef: null,
    incomingRef: null,
    incomingHandler: null,
    invitesMap: {},
    incomingInvite: null,
    matchRef: null,
    matchHandler: null,
    searching: false,
    searchTimer: null,
    searchStartedAt: 0,
    searchToken: 0,
    enteringGame: false,
    pendingInvite: null,
    gameRef: null,
    gameHandler: null,
    latestGameData: null,
    applyingRemoteFinish: false,
    oppPresenceRef: null,
    oppPresenceHandler: null,
    oppGoneTimer: null,
    activeGame: false,
    playersLoaded: false
  };

  function storageGet(key) {
    try { return window.localStorage.getItem(key) || ''; } catch (e) { return ''; }
  }

  function storageSet(key, value) {
    try { window.localStorage.setItem(key, value); } catch (e) { /* jim */ }
  }

  function telegramUser() {
    try {
      return (tg && tg.initDataUnsafe && tg.initDataUnsafe.user) ? tg.initDataUnsafe.user : null;
    } catch (e) { return null; }
  }

  function telegramFirstName() {
    var u = telegramUser();
    return u && u.first_name ? String(u.first_name).trim().slice(0, 20) : '';
  }

  function generateUid() {
    var u = telegramUser();
    if (u && u.id !== undefined && u.id !== null && String(u.id)) return String(u.id);
    var saved = storageGet(STORAGE_UID);
    if (saved && /^[a-zA-Z0-9_]+$/.test(saved)) return saved;
    var rnd = 'b_' + Date.now().toString(36) + Math.random().toString(36).slice(2, 8);
    storageSet(STORAGE_UID, rnd);
    return rnd;
  }

  function sanitizeKey(value) {
    return String(value == null ? '' : value).replace(/[.#$\/\[\]]/g, '_');
  }

  function makeGameId(prefix, uid1, uid2) {
    return prefix + '_' + sanitizeKey(uid1) + '_' + sanitizeKey(uid2) + '_' + Date.now().toString(36) + Math.random().toString(36).slice(2, 6);
  }

  function syncProfileUI() {
    var name = nickname || suggestedNickname || 'O‘yinchi';
    var nickEl = $('playerNickname');
    if (nickEl) nickEl.textContent = name;
    var avEl = $('playerAvatar');
    if (avEl) avEl.textContent = name.trim().charAt(0).toUpperCase() || 'O';
  }

  function renderOnlineCount() {
    var el = $('onlineCount');
    if (!el) return;
    el.textContent = String(onlineConfigured ? online.playerCount : 0);
  }

  function initProfile() {
    playerUid = generateUid();
    online.uid = playerUid;
    storedNickname = String(storageGet(STORAGE_NICKNAME) || '').trim().slice(0, 20);
    if (storedNickname.length < 2) storedNickname = '';
    var first = telegramFirstName();
    if (first.length >= 2) suggestedNickname = first;
    else if (first.length === 1) suggestedNickname = first + ' o‘yinchi';
    else suggestedNickname = 'O‘yinchi' + String(100 + Math.floor(Math.random() * 900));
    nickname = storedNickname || suggestedNickname;
    syncProfileUI();
    renderOnlineCount();
    if (storedNickname && onlineConfigState() === 'ready') initOnlineConnection();
    if (!storedNickname) openNicknameModal(true);
  }

  function openNicknameModal(firstTime) {
    nicknameFirstTime = !!firstTime;
    $('nicknameError').hidden = true;
    $('nicknameInput').value = firstTime ? (storedNickname || suggestedNickname) : nickname;
    $('nicknameClose').hidden = !!firstTime && !storedNickname;
    $('nicknameHint').textContent = firstTime
      ? 'Telegramdagi ismingiz avtomatik taklif qilindi. O‘zingizga qulay nikneym tanlashingiz mumkin.'
      : 'Yangi nikneym kiriting (2–20 ta belgi). U onlayn o‘yinchilar ro‘yxatida ko‘rinadi.';
    openModal(nicknameModal);
    window.setTimeout(function () {
      try {
        $('nicknameInput').focus();
        if (firstTime) $('nicknameInput').select();
      } catch (e) {}
    }, 80);
  }

  function saveNicknameFromModal() {
    var value = String($('nicknameInput').value || '').replace(/\s+/g, ' ').trim();
    if (value.length < 2) {
      $('nicknameError').textContent = 'Nikneym kamida 2 ta belgidan iborat bo‘lsin.';
      $('nicknameError').hidden = false;
      haptic('warning');
      return;
    }
    if (value.length > 20) value = value.slice(0, 20);
    nickname = value;
    storedNickname = value;
    storageSet(STORAGE_NICKNAME, value);
    $('nicknameError').hidden = true;
    syncProfileUI();
    closeModal(nicknameModal);
    if (onlineConfigured) {
      updateNicknameOnline();
      if (online.searching && firebaseDb) {
        firebaseDb.ref('queue/' + online.uid).update({ name: nickname }).catch(function () {});
      }
      if (state.gameActive && state.mode === 'online') {
        var key = state.mySide === C.WHITE ? 'white' : 'black';
        state.names[key] = nickname;
        updateChrome();
      }
    } else if (onlineConfigState() === 'ready') {
      initOnlineConnection();
    }
    showToast('Nikneym saqlandi.', 1300);
    haptic('select');
    SoundFX.select();
  }

  function updateNicknameOnline() {
    if (!onlineConfigured || !firebaseDb) return;
    if (online.connected) {
      firebaseDb.ref('online/' + online.uid).update({ name: nickname, timer: prefs.timer, ts: Date.now() }).catch(function () {});
    }
    firebaseDb.ref('players/' + online.uid).set({ name: nickname, updatedAt: Date.now() }).catch(function () {});
  }

  function onlineConfigState() {
    var cfg = window.FIREBASE_CONFIG;
    if (!cfg || typeof cfg !== 'object') return 'unconfigured';
    var dbUrl = String(cfg.databaseURL || '').trim();
    var apiKey = String(cfg.apiKey || '').trim();
    var projectId = String(cfg.projectId || '').trim();
    if (!dbUrl || !/^https?:\/\//i.test(dbUrl)) return 'unconfigured';
    if (/PLACEHOLDER|YOUR_|CHANGE_ME/i.test(dbUrl + ' ' + apiKey + ' ' + projectId)) return 'unconfigured';
    var fb = window.firebase;
    if (!fb || typeof fb.initializeApp !== 'function' || typeof fb.database !== 'function') return 'sdk-missing';
    return 'ready';
  }

  function closeModalIfOpen(el) {
    if (el && modalStack.indexOf(el) !== -1) closeModal(el);
  }

  function showOnlineError(title, text, buttonLabel, action, kind) {
    onlineErrorAction = action || 'close';
    onlineErrorKind = kind || '';
    if (onlineErrorKind === 'connection') online.connectionLost = true;
    else if (state.mode === 'online' && !state.gameActive) online.connectionLost = false;
    $('onlineErrorTitle').textContent = title;
    $('onlineErrorText').textContent = text;
    $('onlineErrorBtn').textContent = buttonLabel || 'Tushunarli';
    openModal(onlineErrorModal);
    haptic('warning');
  }

  function showOnlineNotConfigured() {
    var cfgState = onlineConfigState();
    if (cfgState === 'unconfigured') {
      showOnlineError('Onlayn rejim hali ulanmagan', ONLINE_NOT_READY_TEXT, 'Tushunarli', 'close', 'not-configured');
      showToast(ONLINE_NOT_READY_TEXT, 2600);
    } else if (cfgState === 'sdk-missing') {
      showOnlineError('Onlayn xizmat yuklanmadi', 'Firebase kutubxonasi yuklanmadi. Internetni tekshirib, sahifani yangilang.', 'Tushunarli', 'close', 'sdk');
    } else {
      showOnlineError('Internet aloqasi yo‘q', 'Internet aloqasi yo‘q yoki onlayn xizmatga ulanib bo‘lmadi. Internetni tekshirib, qayta urinib ko‘ring.', 'Tushunarli', 'close', 'connection');
    }
  }

  function desiredOnlineStatus() {
    if (online.searching) return 'busy';
    if (state.gameActive && state.mode === 'online') return 'busy';
    return 'free';
  }

  function refreshPresence() {
    if (!onlineConfigured || !firebaseDb || !online.connected || !online.uid) return;
    firebaseDb.ref('online/' + online.uid).update({
      name: nickname,
      status: desiredOnlineStatus(),
      timer: prefs.timer,
      ts: Date.now()
    }).catch(function () {});
  }

  function setupPresenceConnection() {
    if (!onlineConfigured || !firebaseDb || !online.uid) return;
    var uid = online.uid;
    online.presenceRef = firebaseDb.ref('online/' + uid);
    online.presenceRef.onDisconnect().remove();
    firebaseDb.ref('queue/' + uid).onDisconnect().remove();
    firebaseDb.ref('matches/' + uid).onDisconnect().remove();
    firebaseDb.ref('invites/' + uid).onDisconnect().remove();
    if (online.pendingInvite && online.pendingInvite.ref) {
      try { online.pendingInvite.ref.onDisconnect().remove(); } catch (e) {}
    }
    online.presenceRef.set({
      uid: uid,
      name: nickname,
      status: desiredOnlineStatus(),
      timer: prefs.timer,
      ts: Date.now()
    }).catch(function (err) { console.warn('Presence xatosi:', err); });
  }

  function initOnlineConnection() {
    if (onlineConfigured) return;
    if (!nickname || !playerUid) return;
    if (onlineConfigState() !== 'ready') return;
    try {
      if (!window.firebase.apps || window.firebase.apps.length === 0) {
        window.firebase.initializeApp(window.FIREBASE_CONFIG);
      }
      firebaseDb = window.firebase.database();
      online.uid = playerUid;
      onlineConfigured = true;
    } catch (e) {
      console.warn('Firebase ishga tushmadi:', e);
      firebaseDb = null;
      onlineConfigured = false;
      return;
    }

    var uid = online.uid;
    firebaseDb.ref('queue/' + uid).remove().catch(function () {});
    firebaseDb.ref('matches/' + uid).remove().catch(function () {});
    firebaseDb.ref('invites/' + uid).remove().catch(function () {});
    firebaseDb.ref('players/' + uid).set({ name: nickname, updatedAt: Date.now() }).catch(function () {});

    online.infoRef = firebaseDb.ref('.info/connected');
    online.infoRef.on('value', function (snap) {
      var connected = snap.val() === true;
      var was = online.connected;
      online.connected = connected;
      if (connected) {
        setupPresenceConnection();
        if (was || online.everConnected) {
          online.connectionLost = false;
          if (onlineErrorModal.classList.contains('show') && onlineErrorKind === 'connection') {
            closeModal(onlineErrorModal);
            showToast('Aloqa tiklandi.', 1400);
          }
          if (state.mode === 'online' && state.gameActive) updateUI();
        }
        online.everConnected = true;
        refreshPresence();
        if (pendingOnlineAction) {
          var action = pendingOnlineAction;
          pendingOnlineAction = null;
          clearTimeout(pendingOnlineActionTimer);
          pendingOnlineActionTimer = null;
          try { action(); } catch (e) { console.error(e); }
        }
      } else if (was || online.everConnected) {
        handleOnlineDisconnect();
      }
    });

    online.onlineRef = firebaseDb.ref('online');
    online.onlineRef.on('value', function (snap) {
      var val = snap.val() || {};
      online.players = (val && typeof val === 'object') ? val : {};
      online.playersLoaded = true;
      var count = 0;
      var keys = Object.keys(online.players);
      for (var i = 0; i < keys.length; i++) {
        if (online.players[keys[i]] && typeof online.players[keys[i]] === 'object') count++;
      }
      online.playerCount = count;
      renderOnlineCount();
      if (playersModal.classList.contains('show')) renderPlayersList();
    }, function (err) {
      console.warn('Onlayn ro‘yxat xatosi:', err);
    });

    online.incomingRef = firebaseDb.ref('invites/' + uid);
    online.incomingHandler = function (snap) {
      online.invitesMap = snap.val() || {};
      processIncomingInvites();
    };
    online.incomingRef.on('value', online.incomingHandler, function (err) {
      console.warn('Takliflar xatosi:', err);
    });

    online.matchRef = firebaseDb.ref('matches/' + uid);
    online.matchHandler = function (snap) {
      var m = snap.val();
      if (!m || !m.gameId || !m.color) return;
      if (!online.searching || online.enteringGame) return;
      if (m.ts && Number(m.ts) < online.searchStartedAt - 1000) {
        firebaseDb.ref('matches/' + uid).remove().catch(function () {});
        return;
      }
      online.enteringGame = true;
      firebaseDb.ref('matches/' + uid).remove().catch(function () {});
      enterOnlineGame(m.gameId, m.color === 'white' ? C.WHITE : C.BLACK, m.opponentUid, m.opponentName);
    };
    online.matchRef.on('value', online.matchHandler, function (err) {
      console.warn('Match xatosi:', err);
    });
  }

  function handleOnlineDisconnect() {
    online.connected = false;
    if (online.searching) {
      leaveQueueAndMatches();
      closeModalIfOpen(searchModal);
      showOnlineError('Internet aloqasi uzildi', 'Internet aloqasi uzildi. Raqib qidirish to‘xtatildi. Iltimos, internetni tekshirib, qayta urinib ko‘ring.', 'Tushunarli', 'close', 'connection');
      return;
    }
    if (state.gameActive && state.mode === 'online' && !state.result.over) {
      online.connectionLost = true;
      updateUI();
      showOnlineError('Internet aloqasi uzildi', 'Internet aloqasi uzildi. Iltimos, internetni tekshirib, qayta urinib ko‘ring yoki bosh menyuga qayting.', 'Bosh menyuga qaytish', 'home', 'connection');
      return;
    }
    if (onlineConfigured) showToast('Internet aloqasi uzildi.', 1800);
  }

  function withOnlineReady(callback) {
    var cfgState = onlineConfigState();
    if (cfgState !== 'ready') {
      showOnlineNotConfigured();
      return;
    }
    if (!nickname) {
      openNicknameModal(true);
      return;
    }
    if (!onlineConfigured) initOnlineConnection();
    if (!onlineConfigured) {
      showOnlineNotConfigured();
      return;
    }
    if (online.connected) {
      callback();
      return;
    }
    pendingOnlineAction = callback;
    clearTimeout(pendingOnlineActionTimer);
    showToast('Onlayn xizmatga ulanmoqda…', 1500);
    pendingOnlineActionTimer = window.setTimeout(function () {
      if (pendingOnlineAction === callback && !online.connected) {
        pendingOnlineAction = null;
        showOnlineNotConfigured();
      }
    }, 4000);
  }

  /* --------------------------- Tasodifiy raqib --------------------------- */

  function resetSearchUI() {
    $('searchFallback').hidden = true;
    $('searchAnim').hidden = false;
    $('searchTitle').textContent = 'Raqib qidirilmoqda...';
    $('searchSub').textContent = 'Sizni navbatga qo‘ydik. Kimdir qo‘shilishi bilan o‘yin avtomatik boshlanadi.';
    $('searchCancelBtn').hidden = false;
  }

  function showSearchFallback() {
    $('searchAnim').hidden = true;
    $('searchTitle').textContent = 'Raqib topilmadi';
    $('searchSub').textContent = '15 soniya ichida hech kim qo‘shilmadi. Bot bilan mashq qilishingiz yoki qayta qidirishingiz mumkin.';
    $('searchFallback').hidden = false;
    $('searchCancelBtn').hidden = false;
  }

  function startRandomSearch() {
    withOnlineReady(beginRandomSearch);
  }

  function beginRandomSearch() {
    if (!onlineConfigured || !firebaseDb || !online.connected) return;
    if (state.gameActive && state.mode === 'online') return;
    if (online.enteringGame) return;
    if (online.pendingInvite) cancelPendingInvite(true);
    closeModalIfOpen(playersModal);
    closeModalIfOpen(inviteModal);
    resetSearchUI();
    openModal(searchModal);
    SoundFX.unlock();
    haptic('select');
    if (online.searching) return;
    online.searchToken++;
    online.searching = true;
    online.searchStartedAt = Date.now();
    firebaseDb.ref('matches/' + online.uid).remove().catch(function () {});
    refreshPresence();
    clearTimeout(online.searchTimer);
    online.searchTimer = window.setTimeout(function () {
      if (!online.searching) return;
      leaveQueueAndMatches();
      showSearchFallback();
      haptic('warning');
    }, PAIR_TIMEOUT_MS);
    joinRandomQueue();
  }

  function joinRandomQueue() {
    if (!firebaseDb) return;
    var searchToken = online.searchToken;
    var queueRef = firebaseDb.ref('queue');
    var matchedOpp = null;
    queueRef.transaction(function (q) {
      q = (q && typeof q === 'object') ? q : {};
      matchedOpp = null;
      var nowTs = Date.now();
      Object.keys(q).forEach(function (k) {
        if (k === online.uid) return;
        var entry = q[k];
        var ts = entry && typeof entry === 'object' ? Number(entry.joinedAt) || 0 : 0;
        if (!entry || typeof entry !== 'object' || !entry.name || (ts && nowTs - ts > 10 * 60 * 1000)) {
          delete q[k];
        }
      });
      var keys = Object.keys(q).filter(function (k) {
        return k !== online.uid && q[k] && typeof q[k] === 'object' && q[k].name;
      });
      if (keys.length) {
        if (q[online.uid]) delete q[online.uid];
        keys.sort(function (a, b) {
          var ta = Number(q[a].joinedAt) || 0;
          var tb = Number(q[b].joinedAt) || 0;
          return ta - tb || (a < b ? -1 : 1);
        });
        var oppKey = keys[0];
        matchedOpp = {
          uid: oppKey,
          name: String(q[oppKey].name),
          timer: q[oppKey].timer || 'unlimited'
        };
        delete q[oppKey];
        return Object.keys(q).length ? q : null;
      }
      q[online.uid] = {
        uid: online.uid,
        name: nickname,
        timer: prefs.timer,
        joinedAt: Date.now()
      };
      return q;
    }, function (error, committed) {
      if (!online.searching) return;
      if (error) {
        console.warn('Navbat xatosi:', error);
        leaveQueueAndMatches();
        closeModalIfOpen(searchModal);
        showOnlineError('Navbatga qo‘shilib bo‘lmadi', 'Onlayn navbatga qo‘shilib bo‘lmadi. Internetni tekshirib, qayta urinib ko‘ring.', 'Tushunarli', 'close', 'connection');
        return;
      }
      if (!committed) return;
      if (matchedOpp) createRandomMatch(matchedOpp, searchToken);
    });
  }

  function buildInitialGame(cfg) {
    var seconds = typeof cfg.seconds === 'number' ? cfg.seconds : 0;
    return {
      whiteUid: cfg.whiteUid,
      whiteName: String(cfg.whiteName || 'O‘yinchi').slice(0, 24),
      blackUid: cfg.blackUid,
      blackName: String(cfg.blackName || 'O‘yinchi').slice(0, 24),
      board: Array.prototype.slice.call(C.createInitialBoard()),
      turn: C.WHITE,
      seq: 0,
      status: 'active',
      lastMove: null,
      timerSeconds: seconds,
      createdAt: Date.now(),
      updatedAt: Date.now()
    };
  }

  function createRandomMatch(opp, token) {
    if (!firebaseDb) return;
    var uid = online.uid;
    var gameId = makeGameId('r', opp.uid, uid);
    var game = buildInitialGame({
      whiteUid: opp.uid,
      whiteName: opp.name,
      blackUid: uid,
      blackName: nickname,
      seconds: timerSecondsFromPref(opp.timer)
    });
    var ts = Date.now();
    var updates = {};
    updates['games/' + gameId] = game;
    updates['matches/' + opp.uid] = {
      gameId: gameId, color: 'white', opponentUid: uid, opponentName: nickname, ts: ts
    };
    updates['matches/' + uid] = {
      gameId: gameId, color: 'black', opponentUid: opp.uid, opponentName: opp.name, ts: ts
    };
    firebaseDb.ref().update(updates).then(function () {
      var cancelled = token !== online.searchToken && !online.enteringGame
        && !(online.activeGame && state.mode === 'online');
      if (!cancelled) return;
      var cleanup = {};
      cleanup['games/' + gameId] = null;
      cleanup['matches/' + opp.uid] = null;
      cleanup['matches/' + uid] = null;
      firebaseDb.ref().update(cleanup).catch(function () {});
    }).catch(function (err) {
      console.warn('O‘yin yaratish xatosi:', err);
      leaveQueueAndMatches();
      closeModalIfOpen(searchModal);
      showOnlineError('O‘yin yaratilmadi', 'Onlayn o‘yin yaratilmadi. Internetni tekshirib, qayta urinib ko‘ring.', 'Tushunarli', 'close', 'connection');
    });
  }

  function leaveQueueAndMatches() {
    clearTimeout(online.searchTimer);
    online.searchTimer = null;
    online.searching = false;
    online.enteringGame = false;
    if (onlineConfigured && firebaseDb && online.uid) {
      firebaseDb.ref('queue/' + online.uid).remove().catch(function () {});
      firebaseDb.ref('matches/' + online.uid).remove().catch(function () {});
    }
    refreshPresence();
  }

  function cancelOnlineSearch() {
    var wasSearching = online.searching;
    online.searchToken++;
    leaveQueueAndMatches();
    closeModalIfOpen(searchModal);
    if (wasSearching) {
      showToast('Raqib qidirish bekor qilindi.', 1300);
      haptic('select');
    }
  }

  /* --------------------------- O‘yin sinxronizatsiyasi --------------------------- */

  function normalizeLastMove(lm) {
    if (!lm || typeof lm !== 'object') return null;
    var from = Number(lm.from);
    var to = Number(lm.to);
    var path = Array.isArray(lm.path) ? lm.path.map(Number) : [from, to];
    var captures = Array.isArray(lm.captures) ? lm.captures.map(Number) : [];
    return {
      from: from,
      to: to,
      path: path,
      captures: captures,
      isCapture: !!lm.isCapture,
      promote: !!lm.promote
    };
  }

  function normalizeOnlineResult(r) {
    var winner = r && r.winner !== undefined ? Number(r.winner) : 0;
    if (winner !== C.WHITE && winner !== C.BLACK) winner = 0;
    return {
      over: true,
      winner: winner,
      draw: winner === 0 || !!(r && r.draw),
      reason: (r && r.reason) || 'finished'
    };
  }

  function boardFromArray(arr) {
    var b = new Int8Array(64);
    if (Array.isArray(arr)) {
      for (var i = 0; i < 64; i++) b[i] = Number(arr[i]) || 0;
    } else if (arr && typeof arr === 'object') {
      for (var k in arr) {
        if (!Object.prototype.hasOwnProperty.call(arr, k)) continue;
        var idx = Number(k);
        if (idx >= 0 && idx < 64) b[idx] = Number(arr[k]) || 0;
      }
    }
    return b;
  }

  function applySnapshotBoard(data) {
    if (!data) return;
    if (data.board) state.board = boardFromArray(data.board);
    if (data.turn === C.WHITE || data.turn === C.BLACK) state.turn = data.turn;
    state.lastMove = normalizeLastMove(data.lastMove);
    state.repetitionKey = C.positionKey(state.board, state.turn);
  }

  function resyncOnlineFromSnapshot(data) {
    if (!data || !state.gameActive || state.mode !== 'online') return;
    if (data.status === 'finished' || (data.result && data.result.over)) {
      adoptTerminalSnapshot(data);
      return;
    }
    applySnapshotBoard(data);
    state.onlineSeq = Number(data.seq) || 0;
    state.moveCount = state.onlineSeq;
    state.selected = null;
    state.selectedMoves = [];
    state.hintMove = null;
    state.counters = zeroCounters();
    state.repetitions = {};
    state.repetitionKey = C.positionKey(state.board, state.turn);
    state.repetitions[state.repetitionKey] = 1;
    state.legalMoves = C.generateMoves(state.board, state.turn);
    state.result = computeResult();
    if (typeof data.whiteMs === 'number' && typeof data.blackMs === 'number') {
      state.clock.whiteMs = data.whiteMs;
      state.clock.blackMs = data.blackMs;
    }
    state.clock.lastTs = Date.now();
    updateUI();
    if (state.result.over) {
      state.resultRecorded = false;
      finishGameIfNeeded();
    }
  }

  function adoptTerminalSnapshot(data) {
    if (!data || !state.gameActive || state.mode !== 'online') return;
    if (state.result.over) return;
    applySnapshotBoard(data);
    state.onlineSeq = Math.max(state.onlineSeq, Number(data.seq) || 0);
    state.moveCount = Math.max(state.moveCount, Number(data.seq) || 0);
    state.result = normalizeOnlineResult(data.result || {});
    state.legalMoves = [];
    state.selected = null;
    state.selectedMoves = [];
    state.hintMove = null;
    if (modalStack.indexOf(choiceModal) !== -1) closeChoiceModal();
    online.applyingRemoteFinish = true;
    updateUI();
    finishGameIfNeeded();
    updateChrome();
    online.applyingRemoteFinish = false;
  }

  function processOnlineSnapshot(data) {
    if (!data || !state.gameActive || state.mode !== 'online') return;
    if (data.status === 'finished' || (data.result && data.result.over)) {
      adoptTerminalSnapshot(data);
      return;
    }
    var seq = Number(data.seq) || 0;
    if (seq <= state.onlineSeq) return;

    if (typeof data.whiteMs === 'number' && typeof data.blackMs === 'number') {
      state.clock.whiteMs = data.whiteMs;
      state.clock.blackMs = data.blackMs;
      state.clock.lastTs = Date.now();
      updateClocks();
    }

    if (seq === state.onlineSeq + 1 && data.lastMove) {
      var matched = findLegalMove(normalizeLastMove(data.lastMove));
      if (matched && state.turn !== state.mySide) {
        performMove(matched, { remote: true, seq: seq });
        return;
      }
    }
    resyncOnlineFromSnapshot(data);
  }

  function onOnlineGameValue(data) {
    if (!state.gameActive || state.mode !== 'online' || !online.gameRef) return;
    if (!data || typeof data !== 'object') {
      if (!state.result.over) {
        showToast('O‘yin xonasi yopildi.', 1900);
        goHome();
      }
      return;
    }
    online.latestGameData = data;
    drainOnlineQueue();
  }

  function drainOnlineQueue() {
    if (!state.gameActive || state.mode !== 'online') {
      online.latestGameData = null;
      return;
    }
    if (state.animating) return;
    var data = online.latestGameData;
    if (!data) return;
    online.latestGameData = null;
    processOnlineSnapshot(data);
  }

  function serializeLastMove(lm) {
    if (!lm) return null;
    return {
      from: lm.from,
      to: lm.to,
      path: lm.path.slice(),
      captures: lm.captures.slice(),
      isCapture: !!lm.isCapture,
      promote: !!lm.promote
    };
  }

  function currentResultPayload() {
    if (!state.result.over) return null;
    return {
      winner: state.result.winner,
      draw: !!state.result.draw,
      reason: state.result.reason || 'finished'
    };
  }

  function pushOnlineSnapshot() {
    if (!onlineConfigured || !firebaseDb || !online.activeGame || !state.onlineGameId || state.mode !== 'online') return;
    var payload = {
      board: Array.prototype.slice.call(state.board),
      turn: state.turn,
      seq: state.onlineSeq,
      lastMove: serializeLastMove(state.lastMove),
      status: state.result.over ? 'finished' : 'active',
      result: currentResultPayload(),
      whiteMs: Math.round(state.clock.whiteMs || 0),
      blackMs: Math.round(state.clock.blackMs || 0),
      updatedAt: Date.now()
    };
    firebaseDb.ref('games/' + state.onlineGameId).update(payload).catch(function (err) {
      console.warn('Onlayn yurish yuborilmadi:', err);
      showToast('Yurish raqibga yuborilmadi. Internetni tekshiring.', 2000);
    });
  }

  function broadcastOnlineFinished() {
    if (!onlineConfigured || !firebaseDb || !online.activeGame || !state.onlineGameId || state.mode !== 'online') return;
    firebaseDb.ref('games/' + state.onlineGameId).update({
      status: 'finished',
      result: currentResultPayload() || { winner: 0, draw: true, reason: 'finished' },
      whiteMs: Math.round(state.clock.whiteMs || 0),
      blackMs: Math.round(state.clock.blackMs || 0),
      updatedAt: Date.now()
    }).catch(function (err) {
      console.warn('Natija yuborilmadi:', err);
    });
  }

  function attachOnlineGameListeners(gameId, oppUid) {
    online.gameRef = firebaseDb.ref('games/' + gameId);
    online.gameHandler = function (snap) { onOnlineGameValue(snap.val()); };
    online.gameRef.on('value', online.gameHandler, function (err) {
      console.warn('O‘yin sinxronizatsiya xatosi:', err);
    });
    if (oppUid) {
      online.oppPresenceRef = firebaseDb.ref('online/' + oppUid);
      online.oppPresenceHandler = function (snap) { onOpponentPresence(snap.val()); };
      online.oppPresenceRef.on('value', online.oppPresenceHandler, function (err) {
        console.warn('Raqib holati xatosi:', err);
      });
    }
  }

  function detachOnlineGameListeners() {
    if (online.gameRef && online.gameHandler) {
      try { online.gameRef.off('value', online.gameHandler); } catch (e) {}
    }
    online.gameRef = null;
    online.gameHandler = null;
    if (online.oppPresenceRef && online.oppPresenceHandler) {
      try { online.oppPresenceRef.off('value', online.oppPresenceHandler); } catch (e) {}
    }
    online.oppPresenceRef = null;
    online.oppPresenceHandler = null;
    clearTimeout(online.oppGoneTimer);
    online.oppGoneTimer = null;
    online.latestGameData = null;
    online.activeGame = false;
    online.connectionLost = false;
  }

  function onOpponentPresence(val) {
    if (!state.gameActive || state.mode !== 'online' || state.result.over) return;
    if (val && typeof val === 'object') {
      if (online.oppGoneTimer) {
        clearTimeout(online.oppGoneTimer);
        online.oppGoneTimer = null;
      }
      var oppName = val.name ? String(val.name).trim() : '';
      if (oppName && state.names) {
        var key = state.mySide === C.WHITE ? 'black' : 'white';
        if (state.names[key] !== oppName) {
          state.names[key] = oppName;
          updateChrome();
        }
      }
      return;
    }
    if (online.oppGoneTimer) return;
    online.oppGoneTimer = window.setTimeout(function () {
      online.oppGoneTimer = null;
      if (!state.gameActive || state.mode !== 'online' || state.result.over) return;
      state.result = { over: true, winner: state.mySide, draw: false, reason: 'disconnect' };
      state.legalMoves = [];
      state.selected = null;
      state.selectedMoves = [];
      state.hintMove = null;
      if (modalStack.indexOf(choiceModal) !== -1) closeChoiceModal();
      updateUI();
      finishGameIfNeeded();
      updateChrome();
      showToast('Raqib o‘yindan chiqdi.', 2200);
    }, PRESENCE_GRACE_MS);
  }

  function enterOnlineGame(gameId, mySide, oppUid, oppName, prefetchedData) {
    if (!firebaseDb || !gameId) {
      online.enteringGame = false;
      return;
    }
    clearTimeout(online.searchTimer);
    online.searchTimer = null;
    online.searching = false;
    closeModalIfOpen(searchModal);
    closeModalIfOpen(playersModal);
    closeModalIfOpen(inviteModal);
    closeModalIfOpen(onlineErrorModal);

    var proceed = function (data) {
      if (!data || typeof data !== 'object') {
        online.enteringGame = false;
        showToast('O‘yin xonasi topilmadi. Qayta urinib ko‘ring.', 2000);
        refreshPresence();
        return;
      }
      detachOnlineGameListeners();
      online.enteringGame = false;
      online.activeGame = true;
      online.connectionLost = false;
      online.latestGameData = null;
      online.applyingRemoteFinish = false;
      beginGame('online', {
        mySide: mySide,
        names: {
          white: data.whiteName || '1-o‘yinchi',
          black: data.blackName || '2-o‘yinchi'
        },
        gameId: gameId,
        seq: Number(data.seq) || 0,
        timerSeconds: Number(data.timerSeconds) || 0,
        opponentUid: oppUid,
        opponentName: oppName || (mySide === C.WHITE ? data.blackName : data.whiteName)
      });
      if ((Number(data.seq) || 0) > 0 || data.status === 'finished' || (data.result && data.result.over)) {
        resyncOnlineFromSnapshot(data);
      }
      attachOnlineGameListeners(gameId, oppUid);
      refreshPresence();
      showToast('Onlayn o‘yin boshlandi! Siz ' + (mySide === C.WHITE ? 'oq' : 'qora') + ' donalardasiz.', 1900);
      haptic('success');
      SoundFX.select();
    };

    if (prefetchedData) {
      proceed(prefetchedData);
      return;
    }
    firebaseDb.ref('games/' + gameId).once('value').then(function (snap) {
      proceed(snap.val());
    }).catch(function (err) {
      console.warn('O‘yin ma’lumotini olish xatosi:', err);
      online.enteringGame = false;
      online.searching = false;
      clearTimeout(online.searchTimer);
      showToast('O‘yin ma’lumotini olib bo‘lmadi. Internetni tekshiring.', 2200);
      refreshPresence();
    });
  }

  function leaveOnlineForHome() {
    if (online.pendingInvite) cancelPendingInvite(true);
    online.incomingInvite = null;
    clearTimeout(online.searchTimer);
    online.searchTimer = null;
    online.searching = false;
    online.enteringGame = false;
    if (onlineConfigured && firebaseDb && online.uid) {
      firebaseDb.ref('queue/' + online.uid).remove().catch(function () {});
      firebaseDb.ref('matches/' + online.uid).remove().catch(function () {});
      if (online.activeGame && state.mode === 'online' && state.gameActive && !state.result.over && state.onlineGameId) {
        firebaseDb.ref('games/' + state.onlineGameId).update({
          status: 'finished',
          result: { winner: -state.mySide, draw: false, reason: 'left' },
          updatedAt: Date.now()
        }).catch(function () {});
      }
    }
    detachOnlineGameListeners();
    state.onlineGameId = '';
    state.onlineSeq = 0;
    refreshPresence();
  }

  /* --------------------------- Nikneym bilan topish --------------------------- */

  function openPlayersModal() {
    withOnlineReady(function () {
      $('playerSearchInput').value = '';
      renderPlayersList();
      openModal(playersModal);
      haptic('select');
      SoundFX.select();
    });
  }

  function renderPlayersList() {
    var list = $('playersList');
    if (!list) return;
    $('playersSpinner').hidden = true;
    var wrap = $('playersStatusWrap');
    wrap.classList.remove('ok', 'error');

    if (!onlineConfigured) {
      list.innerHTML = '';
      $('playersStatus').textContent = onlineConfigState() === 'unconfigured' ? ONLINE_NOT_READY_TEXT : 'Onlayn xizmatga ulanib bo‘lmadi.';
      return;
    }

    if (!online.playersLoaded) {
      list.innerHTML = '';
      $('playersSpinner').hidden = false;
      $('playersStatus').textContent = 'Onlayn o‘yinchilar yuklanmoqda…';
      return;
    }

    var query = String($('playerSearchInput').value || '').trim().toLowerCase();
    var entries = [];
    var players = online.players || {};
    Object.keys(players).forEach(function (uid) {
      var p = players[uid];
      if (!p || typeof p !== 'object') return;
      var name = String(p.name || 'O‘yinchi').trim() || 'O‘yinchi';
      entries.push({
        uid: uid,
        name: name,
        status: p.status === 'free' ? 'free' : 'busy',
        isSelf: uid === online.uid
      });
    });
    entries.sort(function (a, b) {
      if (a.isSelf !== b.isSelf) return a.isSelf ? -1 : 1;
      if (a.status !== b.status) return a.status === 'free' ? -1 : 1;
      return a.name.localeCompare(b.name, 'uz');
    });

    $('playersStatus').textContent = entries.length <= 1
      ? 'Hozircha boshqa onlayn o‘yinchi yo‘q. Do‘stingiz ham shu havolani ochsin.'
      : 'Onlayn: ' + entries.length + ' ta o‘yinchi';

    var filtered = entries.filter(function (e) {
      return !query || e.name.toLowerCase().indexOf(query) !== -1;
    });

    list.innerHTML = '';
    if (!filtered.length) {
      var empty = document.createElement('p');
      empty.className = 'players-empty';
      empty.textContent = query ? 'Bu nikneym bo‘yicha o‘yinchi topilmadi.' : 'Hozircha onlayn o‘yinchi yo‘q.';
      list.appendChild(empty);
      return;
    }

    filtered.forEach(function (entry) {
      var row = document.createElement('div');
      row.className = 'player-row ' + entry.status + (entry.isSelf ? ' self' : '');
      row.dataset.uid = entry.uid;

      var av = document.createElement('span');
      av.className = 'player-avatar';
      av.setAttribute('aria-hidden', 'true');
      av.textContent = entry.name.charAt(0).toUpperCase() || 'O';

      var meta = document.createElement('span');
      meta.className = 'player-meta';
      var strong = document.createElement('strong');
      strong.textContent = entry.name + (entry.isSelf ? ' (siz)' : '');
      var st = document.createElement('span');
      st.className = 'player-status';
      st.textContent = entry.isSelf ? 'Siz' : (entry.status === 'free' ? 'Bo‘sh' : 'O‘yinda');
      meta.appendChild(strong);
      meta.appendChild(st);

      row.appendChild(av);
      row.appendChild(meta);

      if (!entry.isSelf) {
        var btn = document.createElement('button');
        btn.type = 'button';
        btn.className = 'btn btn-primary';
        var pendingThis = online.pendingInvite && online.pendingInvite.targetUid === entry.uid;
        btn.textContent = pendingThis ? 'Kutilmoqda…' : 'Chaqirish';
        btn.disabled = entry.status !== 'free' || !!online.pendingInvite || online.searching;
        btn.dataset.inviteUid = entry.uid;
        row.appendChild(btn);
      }

      list.appendChild(row);
    });
  }

  function cleanupPendingInvite(pending, removeNode) {
    if (!pending) return;
    if (online.pendingInvite === pending) online.pendingInvite = null;
    clearTimeout(pending.timer);
    if (pending.ref) {
      if (pending.handler) {
        try { pending.ref.off('value', pending.handler); } catch (e) {}
      }
      if (removeNode) {
        try { pending.ref.remove().catch(function () {}); } catch (e) {}
      }
    }
    if (playersModal.classList.contains('show')) renderPlayersList();
  }

  function cancelPendingInvite(silent) {
    var pending = online.pendingInvite;
    if (!pending) return;
    cleanupPendingInvite(pending, true);
    if (!silent) showToast('Taklif bekor qilindi.', 1300);
  }

  function sendInvite(targetUid) {
    if (!onlineConfigured || !online.connected) {
      showOnlineNotConfigured();
      return;
    }
    if (online.pendingInvite) {
      showToast('Avvalgi taklifga javob kutilmoqda.', 1600);
      return;
    }
    if (online.searching) {
      showToast('Avval raqib qidirishni bekor qiling.', 1600);
      return;
    }
    var target = online.players[targetUid];
    if (!target || typeof target !== 'object') {
      showToast('Bu o‘yinchi endi onlayn emas.', 1700);
      renderPlayersList();
      return;
    }
    if (targetUid === online.uid) return;
    if (target.status !== 'free') {
      showToast('Bu o‘yinchi hozir o‘yinda.', 1600);
      renderPlayersList();
      return;
    }

    var targetName = String(target.name || 'O‘yinchi');
    var ref = firebaseDb.ref('invites/' + targetUid + '/' + online.uid);
    var pending = {
      targetUid: targetUid,
      targetName: targetName,
      ref: ref,
      handler: null,
      timer: null
    };
    online.pendingInvite = pending;
    ref.onDisconnect().remove();
    var payload = {
      fromUid: online.uid,
      fromName: nickname,
      timerSeconds: timerSecondsFromPref(prefs.timer),
      ts: Date.now(),
      status: 'pending'
    };
    renderPlayersList();

    ref.set(payload).then(function () {
      if (online.pendingInvite !== pending) return;
      pending.handler = function (snap) {
        if (online.pendingInvite !== pending) return;
        var d = snap.val();
        if (!d) {
          cleanupPendingInvite(pending, false);
          showToast(pending.targetName + ' javob bermadi.', 1600);
          return;
        }
        if (d.status === 'accepted' && d.gameId) {
          var targetUidNow = pending.targetUid;
          var targetNameNow = pending.targetName;
          cleanupPendingInvite(pending, true);
          closeModalIfOpen(playersModal);
          online.enteringGame = true;
          enterOnlineGame(d.gameId, C.WHITE, targetUidNow, targetNameNow);
          return;
        }
        if (d.status === 'declined') {
          var nameNow = pending.targetName;
          cleanupPendingInvite(pending, true);
          showToast(nameNow + ' taklifni rad etdi.', 1800);
          renderPlayersList();
        }
      };
      ref.on('value', pending.handler, function (err) {
        console.warn('Taklif javobi xatosi:', err);
      });
      pending.timer = window.setTimeout(function () {
        if (online.pendingInvite !== pending) return;
        var nameNow = pending.targetName;
        cleanupPendingInvite(pending, true);
        showToast(nameNow + ' javob bermadi.', 1800);
      }, INVITE_TIMEOUT_MS);
      showToast('Taklif yuborildi. Javob kutilmoqda...', 1700);
      haptic('select');
      SoundFX.select();
    }).catch(function (err) {
      console.warn('Taklif yuborish xatosi:', err);
      cleanupPendingInvite(pending, true);
      showOnlineError('Taklif yuborilmadi', 'Taklif yuborilmadi. Internetni tekshirib, qayta urinib ko‘ring.', 'Tushunarli', 'close', 'connection');
    });
  }

  function autoDeclineInvite(fromUid) {
    if (!onlineConfigured || !firebaseDb || !online.connected) return;
    firebaseDb.ref('invites/' + online.uid + '/' + fromUid).update({ status: 'declined', declinedAt: Date.now() }).catch(function () {});
  }

  function processIncomingInvites() {
    var map = online.invitesMap || {};
    var pendingList = [];
    Object.keys(map).forEach(function (fromUid) {
      var inv = map[fromUid];
      if (!inv || typeof inv !== 'object') return;
      if (fromUid === online.uid || inv.status !== 'pending') return;
      pendingList.push({
        fromUid: fromUid,
        fromName: String(inv.fromName || 'O‘yinchi'),
        timerSeconds: Number(inv.timerSeconds) || 0,
        ts: Number(inv.ts) || 0
      });
    });
    pendingList.sort(function (a, b) {
      return a.ts - b.ts || (a.fromUid < b.fromUid ? -1 : 1);
    });
    pendingList = pendingList.filter(function (p) {
      if (p.ts && Date.now() - p.ts > 60000) {
        autoDeclineInvite(p.fromUid);
        return false;
      }
      return true;
    });

    var busyWithOnline = online.searching || online.enteringGame || (state.gameActive && state.mode === 'online');
    if (busyWithOnline) {
      pendingList.forEach(function (p) { autoDeclineInvite(p.fromUid); });
      if (online.incomingInvite) {
        online.incomingInvite = null;
        closeModalIfOpen(inviteModal);
      }
      return;
    }

    if (online.incomingInvite) {
      var stillPending = pendingList.some(function (p) {
        return p.fromUid === online.incomingInvite.fromUid;
      });
      if (stillPending) return;
      online.incomingInvite = null;
      closeModalIfOpen(inviteModal);
    }

    if (!pendingList.length) return;
    var next = pendingList[0];
    online.incomingInvite = next;
    $('inviteFromName').textContent = next.fromName;
    openModal(inviteModal);
    haptic('select');
    SoundFX.select();
  }

  function acceptInvite() {
    var inv = online.incomingInvite;
    if (!inv) return;
    if (!onlineConfigured || !online.connected) {
      showOnlineNotConfigured();
      return;
    }
    var fromUid = inv.fromUid;
    var fromName = inv.fromName;
    online.incomingInvite = null;
    closeModalIfOpen(inviteModal);
    if (state.gameActive && state.mode === 'online') return;

    var gameId = makeGameId('c', fromUid, online.uid);
    var game = buildInitialGame({
      whiteUid: fromUid,
      whiteName: fromName,
      blackUid: online.uid,
      blackName: nickname,
      seconds: inv.timerSeconds
    });
    online.enteringGame = true;
    var inviteRef = firebaseDb.ref('invites/' + online.uid + '/' + fromUid);
    firebaseDb.ref('games/' + gameId).set(game).then(function () {
      return new Promise(function (resolve, reject) {
        inviteRef.transaction(function (cur) {
          if (!cur || typeof cur !== 'object' || cur.status !== 'pending') return;
          return {
            fromUid: cur.fromUid || fromUid,
            fromName: cur.fromName || fromName,
            timerSeconds: cur.timerSeconds || inv.timerSeconds,
            status: 'accepted',
            gameId: gameId,
            acceptedAt: Date.now()
          };
        }, function (err, committed) {
          if (err) reject(err);
          else resolve(!!committed);
        });
      });
    }).then(function (committed) {
      if (!committed) {
        online.enteringGame = false;
        if (firebaseDb) firebaseDb.ref('games/' + gameId).remove().catch(function () {});
        showToast('Taklif allaqachon bekor qilingan.', 1900);
        refreshPresence();
        processIncomingInvites();
        return;
      }
      enterOnlineGame(gameId, C.BLACK, fromUid, fromName, game);
    }).catch(function (err) {
      console.warn('Taklifni qabul qilish xatosi:', err);
      online.enteringGame = false;
      if (firebaseDb) firebaseDb.ref('games/' + gameId).remove().catch(function () {});
      showOnlineError('O‘yin boshlanmadi', 'Taklifni qabul qilib bo‘lmadi. Internetni tekshirib, qayta urinib ko‘ring.', 'Tushunarli', 'close', 'connection');
      processIncomingInvites();
    });
    haptic('light');
    SoundFX.select();
  }

  function declineInvite() {
    var inv = online.incomingInvite;
    if (!inv) {
      closeModalIfOpen(inviteModal);
      return;
    }
    online.incomingInvite = null;
    closeModalIfOpen(inviteModal);
    if (onlineConfigured && firebaseDb && online.connected) {
      firebaseDb.ref('invites/' + online.uid + '/' + inv.fromUid).update({ status: 'declined', declinedAt: Date.now() }).catch(function () {});
    }
    showToast('Taklif rad etildi.', 1300);
    haptic('select');
    SoundFX.select();
  }

  function handleOnlineErrorAction() {
    var action = onlineErrorAction;
    onlineErrorKind = '';
    closeModalIfOpen(onlineErrorModal);
    if (action === 'home') goHome();
  }

  /* ------------------------------ Sozlamalar oynasi ------------------------------ */

  function openSettings() {
    syncHomeUI();
    openModal(settingsModal);
    haptic('select');
    SoundFX.select();
  }

  function closeSettings() {
    closeModalIfOpen(settingsModal);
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

    $('modeRandomBtn').addEventListener('click', function () {
      SoundFX.unlock();
      haptic('select');
      SoundFX.select();
      startRandomSearch();
    });

    $('modeFindBtn').addEventListener('click', function () {
      SoundFX.unlock();
      haptic('select');
      SoundFX.select();
      openPlayersModal();
    });

    $('editNicknameBtn').addEventListener('click', function () {
      SoundFX.unlock();
      haptic('select');
      openNicknameModal(false);
    });

    // Taymer tanlovi
    $('timerOptions').addEventListener('click', function (event) {
      var btn = event.target.closest('[data-timer]');
      if (!btn) return;
      if (!TIMER_INFO[btn.dataset.timer]) return;
      prefs.timer = btn.dataset.timer;
      savePrefs();
      syncHomeUI();
      refreshPresence();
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
        goHome();
        window.setTimeout(function () { startRandomSearch(); }, 80);
        return;
      }
      beginGame('bot');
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

    // Sozlamalar oynasi
    $('settingsBtn').addEventListener('click', function () {
      SoundFX.unlock();
      openSettings();
    });
    $('settingsClose').addEventListener('click', closeSettings);
    settingsModal.addEventListener('click', function (event) {
      if (event.target === settingsModal) closeSettings();
    });

    // Nikneym oynasi
    $('nicknameSaveBtn').addEventListener('click', saveNicknameFromModal);
    $('nicknameClose').addEventListener('click', function () {
      if (nicknameFirstTime && !storedNickname) {
        haptic('warning');
        return;
      }
      if (nicknameFirstTime) saveNicknameFromModal();
      else closeModal(nicknameModal);
    });
    $('nicknameInput').addEventListener('keydown', function (event) {
      if (event.key === 'Enter') {
        event.preventDefault();
        saveNicknameFromModal();
      }
    });
    nicknameModal.addEventListener('click', function (event) {
      if (event.target !== nicknameModal) return;
      if (nicknameFirstTime && !storedNickname) return;
      if (nicknameFirstTime) saveNicknameFromModal();
      else closeModal(nicknameModal);
    });

    // Tasodifiy raqib qidirish oynasi
    $('searchCancelBtn').addEventListener('click', cancelOnlineSearch);
    $('searchRetryBtn').addEventListener('click', function () {
      if (!onlineConfigured || !online.connected) {
        showOnlineNotConfigured();
        return;
      }
      haptic('select');
      beginRandomSearch();
    });
    $('searchBotBtn').addEventListener('click', function () {
      haptic('light');
      leaveQueueAndMatches();
      closeModalIfOpen(searchModal);
      window.setTimeout(function () { openSetup(); }, 60);
    });
    searchModal.addEventListener('click', function (event) {
      if (event.target === searchModal) cancelOnlineSearch();
    });

    // Onlayn o‘yinchilar ro‘yxati
    $('playersClose').addEventListener('click', function () {
      cancelPendingInvite(true);
      closeModal(playersModal);
    });
    playersModal.addEventListener('click', function (event) {
      if (event.target !== playersModal) return;
      cancelPendingInvite(true);
      closeModal(playersModal);
    });
    $('playerSearchInput').addEventListener('input', renderPlayersList);
    $('playersList').addEventListener('click', function (event) {
      var btn = event.target.closest('[data-invite-uid]');
      if (!btn || btn.disabled) return;
      SoundFX.unlock();
      haptic('select');
      SoundFX.select();
      sendInvite(btn.dataset.inviteUid);
    });

    // Chaqiruv oynasi
    $('inviteAcceptBtn').addEventListener('click', acceptInvite);
    $('inviteDeclineBtn').addEventListener('click', declineInvite);

    // Onlayn xato / aloqa oynasi
    $('onlineErrorBtn').addEventListener('click', handleOnlineErrorAction);
    onlineErrorModal.addEventListener('click', function (event) {
      if (event.target === onlineErrorModal) handleOnlineErrorAction();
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

  }

  /* --------------------------------- Ishga tushirish --------------------------------- */

  initTelegram();
  initBoardDom();
  bindEvents();
  initProfile();
  syncSoundUI();
  applyBoardTheme();
  syncHomeUI();
  renderBoard();
  updateChrome();
  showHomeView();
  clockTimer = window.setInterval(tickClock, 200);
})();
