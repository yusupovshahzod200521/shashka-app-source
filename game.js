/* Shashka — interfeys, Telegram WebApp integratsiyasi, animatsiya va AI navbati. */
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
  var rulesModal = $('rulesModal');
  var choiceModal = $('choiceModal');
  var toastEl = $('toast');

  var LEVEL_INFO = {
    easy: {
      label: 'Oddiy', chip: 'Oddiy', timeLimitMs: 0,
      note: 'Oddiy: bot tasodifiy va sodda yurishlar qiladi, ba’zida xato qiladi. Uni tezda yengish mumkin.'
    },
    normal: {
      label: 'Normal', chip: 'Normal', timeLimitMs: 1500,
      note: 'Normal: bot Minimax bilan 3–4 yurishni oldindan hisoblaydi. Telefonda qotib qolmasligi uchun vaqt chegarasi bor.'
    },
    hard: {
      label: 'Qiyin', chip: 'Qiyin', timeLimitMs: 1200,
      note: 'Qiyin: bot Alpha-Beta pruning va iterativ chuqurlashuv bilan 6+ yurishni ko‘radi. Vaqt chegarasi hisobni xavfsiz to‘xtatadi.'
    }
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

  var prefs = Object.assign({ color: 'white', level: 'normal', sound: true }, readJSON(STORAGE_PREFS, {}));
  if (!LEVEL_INFO[prefs.level]) prefs.level = 'normal';
  if (prefs.color !== 'white' && prefs.color !== 'black' && prefs.color !== 'random') prefs.color = 'white';
  prefs.sound = prefs.sound !== false;

  var score = Object.assign({ wins: 0, losses: 0, draws: 0 }, readJSON(STORAGE_SCORE, {}));
  score.wins = Math.max(0, Number(score.wins) || 0);
  score.losses = Math.max(0, Number(score.losses) || 0);
  score.draws = Math.max(0, Number(score.draws) || 0);

  var setupColor = prefs.color;
  var setupLevel = prefs.level;

  function savePrefs() { writeJSON(STORAGE_PREFS, { color: prefs.color, level: prefs.level, sound: prefs.sound }); }
  function saveScore() { writeJSON(STORAGE_SCORE, { wins: score.wins, losses: score.losses, draws: score.draws }); }

  /* ------------------------------- Ovoz effektlari ------------------------------- */

  var SoundFX = {
    ctx: null,
    unlock: function () {
      if (!prefs.sound) return;
      try {
        var AC = window.AudioContext || window.webkitAudioContext;
        if (!AC) return;
        if (!this.ctx) this.ctx = new AC();
        if (this.ctx.state === 'suspended' && this.ctx.resume) this.ctx.resume().catch(function () {});
      } catch (e) { /* ovoz mavjud bo'lmasa jim */ }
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
    select: function () { this.tone(660, 0.045, 'sine', 0.022, 0); },
    invalid: function () { this.tone(190, 0.09, 'square', 0.018, 0); },
    move: function () { this.tone(310, 0.07, 'sine', 0.05, 0); this.tone(470, 0.055, 'sine', 0.03, 0.04); },
    capture: function () { this.tone(175, 0.095, 'triangle', 0.065, 0); this.tone(115, 0.12, 'triangle', 0.04, 0.05); },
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
        tg.BackButton.onClick(function () { closeTopModal(); });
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
    if (el === setupModal && !state.gameActive) return;
    if (el === choiceModal) { closeChoiceModal(); return; }
    closeModal(el);
  }

  function syncBackButton() {
    if (!tg || !tg.BackButton) return;
    try {
      if (modalStack.length > 0) tg.BackButton.show();
      else tg.BackButton.hide();
    } catch (e) {}
  }

  function openSetup() {
    setupColor = prefs.color;
    setupLevel = prefs.level;
    syncSetupUI();
    openModal(setupModal);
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
    $('setupClose').hidden = !state.gameActive;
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
    board: C.createInitialBoard(), // birinchi ochilishda bezak uchun boshlang'ich taxta
    turn: C.WHITE,
    humanSide: C.WHITE,
    level: prefs.level,
    counters: zeroCounters(),
    repetitions: {},
    repetitionKey: '',
    legalMoves: [],
    selected: null,
    selectedMoves: [],
    lastMove: null,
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
    finishedResult: null
  };

  var cells = [];
  var animationToken = 0;
  var activeGhost = null;
  var pendingAI = null;
  var aiWorker = null;
  var workerBroken = false;

  function isMandatoryCapture() {
    return state.legalMoves.length > 0 && !!state.legalMoves[0].isCapture;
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
      cell.innerHTML = p ? pieceMarkup(p) : '';
      cell.setAttribute('aria-label', squareAria(i));
      cell.setAttribute('aria-pressed', i === state.selected ? 'true' : 'false');
    }
  }

  /* ------------------------------ Natija matnlari ------------------------------ */

  function resultInfo(result) {
    var human = state.humanSide;
    if (result.winner === human) {
      return {
        kind: 'win', icon: '🏆', title: 'G‘alaba!',
        text: 'Ajoyib! Botni yutdingiz.',
        status: 'G‘alaba! Siz botni yutdingiz.'
      };
    }
    if (result.winner === -human) {
      return {
        kind: 'lose', icon: '♟', title: 'Mag‘lubiyat',
        text: result.reason === 'no_moves' ? 'Yurish qolmadi — keyingi safar omad!' : 'Bot kuchliroq chiqdi. Yana urinib ko‘ring!',
        status: 'Mag‘lubiyat. Keyingi safar omad!'
      };
    }
    var text = 'Teng kuch bilan yakunlandi.';
    if (result.reason === 'repetition') text = 'Bir xil pozitsiya 3 marta takrorlandi.';
    else if (result.reason === 'quiet_king_moves') text = '15 tadan yurish faqat damkalar bilan, urishsiz o‘tdi.';
    else if (result.reason === 'three_vs_one') text = '3+ damka yolg‘iz damkani 15 yurishda ura olmadi.';
    else if (result.reason === 'one_vs_one') text = 'Bitta damkaga qarshi bitta damka — teng kuch.';
    return { kind: 'draw', icon: '🤝', title: 'Durang', text: text, status: 'Durang — ' + text };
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
      setStatus('Yangi o‘yinni sozlang.');
      return;
    }
    if (state.result.over) {
      setStatus(resultInfo(state.result).status, { alert: true });
      return;
    }
    if (state.animating) {
      setStatus(state.turn === state.humanSide ? 'Yurish bajarilmoqda…' : 'Bot yurmoqda…', { thinking: state.turn !== state.humanSide });
      return;
    }
    if (state.turn !== state.humanSide) {
      setStatus(state.botThinking ? 'Bot o‘ylayapti…' : 'Botning navbati…', { thinking: state.botThinking });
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

  function updateResultCard() {
    var card = $('resultCard');
    if (!state.gameActive || !state.result.over || !state.finishedResult) {
      card.hidden = true;
      card.className = 'result-card';
      return;
    }
    var info = resultInfo(state.finishedResult);
    card.className = 'result-card ' + info.kind;
    $('resultIcon').textContent = info.icon;
    $('resultTitle').textContent = info.title;
    $('resultText').textContent = info.text;
    card.hidden = false;
  }

  function bumpScore(kind) {
    var ids = { wins: 'winsCount', losses: 'lossesCount', draws: 'drawsCount' };
    var el = $(ids[kind]);
    if (!el) return;
    el.classList.remove('bump');
    void el.offsetWidth;
    el.classList.add('bump');
  }

  function updateChrome() {
    // Hisob
    $('winsCount').textContent = String(score.wins);
    $('lossesCount').textContent = String(score.losses);
    $('drawsCount').textContent = String(score.draws);

    // Pastki (o'yinchi) va yuqori (bot) belgilari
    var displayHuman = state.gameActive
      ? state.humanSide
      : (prefs.color === 'black' ? C.BLACK : C.WHITE);
    var humanClass = displayHuman === C.WHITE ? 'white' : 'black';
    var botClass = displayHuman === C.WHITE ? 'black' : 'white';
    $('bottomPlayer').innerHTML = '<span class="mini-disc ' + humanClass + '" aria-hidden="true"></span><span class="player-name">Siz</span>';
    $('topPlayer').innerHTML = '<span class="player-name">Bot</span><span class="mini-disc ' + botClass + '" aria-hidden="true"></span>';

    // Navbat ko'rsatkichi
    var pill = $('turnPill');
    var pillText = 'Yangi o‘yin';
    pill.className = 'turn-pill';
    if (state.gameActive) {
      if (state.result.over) {
        pill.classList.add('over');
        pillText = 'Tugadi';
      } else if (state.turn === state.humanSide) {
        pill.classList.add('you');
        pillText = 'Sizning navbatingiz';
      } else {
        pill.classList.add('bot');
        pillText = state.botThinking ? 'Bot o‘ylayapti' : 'Bot navbati';
      }
    }
    $('turnPillText').textContent = pillText;

    var levelKey = state.gameActive ? state.level : prefs.level;
    var info = LEVEL_INFO[levelKey] || LEVEL_INFO.normal;
    $('modeChip').textContent = info.chip;
    $('modeChip').title = info.note;
    $('sideLabel').textContent = displayHuman === C.WHITE ? 'Oq' : 'Qora';
    $('levelLabel').textContent = info.label + ' bot';
    $('moveCount').textContent = String(state.moveCount || 0);

    var undoBtn = $('undoBtn');
    undoBtn.disabled = !state.gameActive || state.humanMovesMade === 0 || state.animating;
    boardEl.setAttribute('aria-busy', (state.animating || state.botThinking) ? 'true' : 'false');

    updateStatus();
    updateResultCard();
  }

  function updateUI() {
    renderBoard();
    updateChrome();
  }

  /* --------------------------- Yurishlarni qo'llash --------------------------- */

  function beginGame() {
    cancelAnimation();
    state.gameId++;
    state.searchSeq++;
    pendingAI = null;
    state.botThinking = false;
    state.animating = false;

    state.humanSide = resolveHumanSide();
    state.level = prefs.level;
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
    state.humanMovesMade = 0;
    state.moveCount = 0;
    state.result = computeResult();
    state.gameActive = true;
    state.resultRecorded = false;
    state.finishedResult = null;
    state.history = [];
    state.history.push(snapshot());

    closeChoiceModal();
    if (modalStack.indexOf(setupModal) !== -1) closeModal(setupModal);
    updateUI();

    if (prefs.color === 'random') {
      showToast('Siz ' + (state.humanSide === C.WHITE ? 'oq' : 'qora') + ' donalar bilan o‘ynaysiz.', 1700);
    }

    if (!state.result.over && state.turn !== state.humanSide) {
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
    if (mover === state.humanSide) state.humanMovesMade++;
    state.moveCount++;
    state.legalMoves = C.generateMoves(state.board, state.turn);
    state.result = computeResult();
    state.history.push(snapshot());
  }

  function endGameIfNeeded() {
    if (!state.result.over || state.resultRecorded) return;
    state.resultRecorded = true;
    state.finishedResult = Object.assign({}, state.result);

    var kind;
    if (state.result.winner === state.humanSide) { score.wins++; kind = 'wins'; }
    else if (state.result.winner === -state.humanSide) { score.losses++; kind = 'losses'; }
    else { score.draws++; kind = 'draws'; }
    saveScore();
    updateChrome();
    bumpScore(kind);

    var info = resultInfo(state.finishedResult);
    if (info.kind === 'win') { SoundFX.win(); haptic('success'); }
    else if (info.kind === 'lose') { SoundFX.lose(); haptic('error'); }
    else { SoundFX.draw(); haptic('warning'); }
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

  function performMove(move, byAI) {
    if (!move || state.animating) return;
    var token = ++animationToken;
    var gameId = state.gameId;
    var mover = state.turn;

    state.selected = null;
    state.selectedMoves = [];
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
      updateUI();
      if (state.result.over) {
        endGameIfNeeded();
        updateChrome();
      } else if (state.turn !== state.humanSide) {
        scheduleAIMove();
      }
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
    if (state.turn === state.humanSide || state.botThinking) return;

    var gameId = state.gameId;
    var seq = ++state.searchSeq;
    state.botThinking = true;
    updateChrome();

    var delay = typeof delayMs === 'number' ? delayMs : 340;
    window.setTimeout(function () {
      if (gameId !== state.gameId || seq !== state.searchSeq) return;
      if (!state.gameActive || state.result.over || state.animating) return;
      if (state.turn === state.humanSide) return;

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
    if (a.path.length !== b.path.length || a.captures.length !== b.captures.length) return false;
    if (a.path.join(',') !== b.path.join(',')) return false;
    var ac = a.captures.slice().sort(function (x, y) { return x - y; }).join(',');
    var bc = b.captures.slice().sort(function (x, y) { return x - y; }).join(',');
    return ac === bc;
  }

  function handleAIResult(res, gameId, seq) {
    if (gameId !== state.gameId || seq !== state.searchSeq) return;
    if (!state.gameActive || state.result.over || state.animating) return;
    if (state.turn === state.humanSide) return;

    var candidate = res && res.move ? res.move : null;
    var move = null;
    if (candidate) {
      for (var i = 0; i < state.legalMoves.length; i++) {
        if (sameMove(state.legalMoves[i], candidate)) { move = state.legalMoves[i]; break; }
      }
    }

    if (!move) {
      // Ehtiyot chorasi: qonuniy yurishlar qayta hisoblanadi.
      state.legalMoves = C.generateMoves(state.board, state.turn);
      if (state.legalMoves.length === 0) {
        state.botThinking = false;
        state.result = computeResult();
        updateUI();
        if (state.result.over) { endGameIfNeeded(); updateChrome(); }
        return;
      }
      move = state.legalMoves[0];
    }

    state.botThinking = false;
    performMove(move, true);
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
    renderBoard();
    updateChrome();
    SoundFX.select();
    haptic('select');
  }

  function humanPlay(move) {
    state.selected = null;
    state.selectedMoves = [];
    haptic(move.isCapture ? 'medium' : 'light');
    performMove(move, false);
  }

  function onCellClick(index) {
    if (!state.gameActive || state.result.over || state.animating || state.botThinking) return;
    if (state.turn !== state.humanSide) return;

    // 1) Tanlangan dona uchun nishon katakmi?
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
    var own = piece !== 0 && (piece > 0 ? C.WHITE : C.BLACK) === state.humanSide;

    if (own) {
      if (state.selected === index) { // tanlovni bekor qilish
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

    // Bo'sh yoki raqib katagi: tanlovni bekor qilamiz.
    if (state.selected !== null) {
      clearSelection(true);
    } else if (piece !== 0) {
      // Hech narsa tanlanmagan bo'lsa jim qoldiramiz.
    }
  }

  /* --------------------------------- Undo --------------------------------- */

  function undoMove() {
    if (!state.gameActive || state.animating || state.humanMovesMade === 0) return;

    state.searchSeq++;
    pendingAI = null;
    state.botThinking = false;
    if (choiceModal.classList.contains('show')) closeChoiceModal();

    var beforeHuman = state.humanMovesMade;

    // Agar o'yin tugagan bo'lsa, hisobdan ham qaytaramiz.
    if (state.result.over && state.resultRecorded && state.finishedResult) {
      var r = state.finishedResult;
      if (r.winner === state.humanSide) score.wins = Math.max(0, score.wins - 1);
      else if (r.winner === -state.humanSide) score.losses = Math.max(0, score.losses - 1);
      else score.draws = Math.max(0, score.draws - 1);
      saveScore();
    }

    // Joriy holatni tashlaymiz va odamning navbatiga qaytamiz.
    if (state.history.length > 0) state.history.pop();
    var snap = null;
    while (state.history.length > 0) {
      var top = state.history[state.history.length - 1];
      if (top.humanMovesMade < beforeHuman && top.turn === state.humanSide) { snap = top; break; }
      state.history.pop();
    }
    if (!snap) {
      // Bu holat sog'lom o'yinda yuz bermaydi; xavfsizlik uchun yangi o'yin boshlaymiz.
      beginGame();
      return;
    }

    restoreSnapshot(snap);
    state.resultRecorded = false;
    state.finishedResult = null;
    state.selected = null;
    state.selectedMoves = [];
    state.animating = false;
    state.legalMoves = C.generateMoves(state.board, state.turn);
    state.result = computeResult();

    SoundFX.select();
    haptic('light');
    updateUI();
    showToast('Yurish qaytarildi.');
  }

  /* ------------------------------- Hodisalar ------------------------------- */

  function bindEvents() {
    // Sozlamalar oynasi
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
      beginGame();
    });

    $('setupClose').addEventListener('click', function () { closeModal(setupModal); });

    setupModal.addEventListener('click', function (event) {
      if (event.target === setupModal && state.gameActive) closeModal(setupModal);
    });

    // Asosiy tugmalar
    $('restartBtn').addEventListener('click', function () {
      SoundFX.unlock();
      haptic('light');
      beginGame();
    });

    $('undoBtn').addEventListener('click', undoMove);

    $('newBtn').addEventListener('click', function () {
      SoundFX.unlock();
      openSetup();
    });

    $('resultAgainBtn').addEventListener('click', function () {
      SoundFX.unlock();
      haptic('light');
      beginGame();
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

    // Tanlov oynasi
    $('choiceClose').addEventListener('click', closeChoiceModal);
    choiceModal.addEventListener('click', function (event) {
      if (event.target === choiceModal) closeChoiceModal();
    });

    // Escape
    document.addEventListener('keydown', function (event) {
      if (event.key === 'Escape') closeTopModal();
    });

    // Sahifa fonda qolganda ovoz kontekstini majburan ochmaymiz; qaytganda tiklanadi.
    document.addEventListener('visibilitychange', function () {
      if (!document.hidden && prefs.sound) SoundFX.unlock();
    });
  }

  function syncSoundUI() {
    $('soundBtn').setAttribute('aria-pressed', prefs.sound ? 'true' : 'false');
    $('soundOnIcon').hidden = !prefs.sound;
    $('soundOffIcon').hidden = prefs.sound;
  }

  /* --------------------------------- Ishga tushirish --------------------------------- */

  initTelegram();
  initBoardDom();
  bindEvents();
  syncSoundUI();
  renderBoard();
  updateChrome();

  // Birinchi tashrifda sozlamalar oynasi ochiladi (kichik kechikish bilan animatsiya uchun).
  window.setTimeout(function () {
    if (!state.gameActive && modalStack.length === 0) {
      openSetup();
    }
  }, 70);

})();
