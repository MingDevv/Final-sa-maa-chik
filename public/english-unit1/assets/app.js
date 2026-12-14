/* ============================================================
   Unit Test 1 · English — app logic (vanilla JS, no dependencies)
   ============================================================ */
(() => {
  'use strict';

  const $ = (sel, root = document) => root.querySelector(sel);
  const $$ = (sel, root = document) => Array.from(root.querySelectorAll(sel));
  const reduceMotion = () => window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches;

  const HTML_ESC = { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' };
  const esc = (v) => String(v == null ? '' : v).replace(/[&<>"']/g, (c) => HTML_ESC[c]);
  const norm = (v) => String(v || '').toLowerCase().replace(/\s+/g, ' ').trim();
  const fmtPoint = (n) => (Math.round(n * 10) / 10).toString();
  const pad2 = (n) => String(n).padStart(2, '0');
  const formatClock = (ms) => {
    const sec = Math.max(0, Math.floor(ms / 1000));
    return `${pad2(Math.floor(sec / 60))}:${pad2(sec % 60)}`;
  };
  const shuffle = (arr) => {
    const a = [...arr];
    for (let i = a.length - 1; i > 0; i--) {
      const j = Math.floor(Math.random() * (i + 1));
      [a[i], a[j]] = [a[j], a[i]];
    }
    return a;
  };
  const sample = (arr, n) => shuffle(arr).slice(0, Math.max(0, Math.min(n, arr.length)));

  const state = {
    data: null,
    cardById: new Map(),
    passageById: new Map(),
    tab: 'summary',
    cards: { filter: 'vocab', order: [], idx: 0, flipped: false, hint: false },
    quiz: {
      mode: 'paper', paperId: 'paper1', topic: 'vocab', count: 20,
      phase: 'setup', config: null, runtimeTitle: '', runtime: [], answers: [],
      idx: 0, selected: null, answered: false, score: 0,
      lastPassage: null, passageOpen: true, startedAt: 0,
    },
    match: {
      filter: 'vocab', size: 6, pairs: [], leftOrder: [], rightOrder: [], picked: null,
      matched: new Set(), wrongFlash: [], mistakes: 0, elapsedMs: 0, runningSince: null,
      timerId: null, done: false, locked: false, hasStarted: false, roundSeq: 0,
    },
  };

  /* ------------------------------------------------------------
     Helpers
     ------------------------------------------------------------ */
  let toastTimer = null;
  function toast(msg) {
    const el = $('#toast');
    if (!el) return;
    el.textContent = msg;
    el.hidden = false;
    clearTimeout(toastTimer);
    toastTimer = setTimeout(() => { el.hidden = true; }, 2600);
  }

  function scrollToPanelTop() {
    const panel = $(`#panel-${state.tab}`);
    if (!panel) return;
    const offset = window.innerWidth <= 1020 ? 136 : 86;
    const top = panel.getBoundingClientRect().top + window.scrollY - offset;
    window.scrollTo({ top: Math.max(0, top), behavior: reduceMotion() ? 'auto' : 'smooth' });
  }

  /* ------------------------------------------------------------
     Read aloud — one shared voice player for the whole page
     ------------------------------------------------------------ */
  const ICON_SPEAK = '<svg class="ic-speak" viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M11 5 6.5 9H3v6h3.5L11 19z"/><path d="M15.5 8.5a5 5 0 0 1 0 7"/><path d="M18.5 5.5a9 9 0 0 1 0 13"/></svg>';
  const ICON_STOP = '<svg class="ic-stop" viewBox="0 0 24 24" width="16" height="16" fill="currentColor" aria-hidden="true"><rect x="6.5" y="6.5" width="11" height="11" rx="2.4"/></svg>';
  const SPEECH_RATES = [0.75, 1, 1.25, 1.5];
  const speechSupported = typeof window.speechSynthesis !== 'undefined' && window.speechSynthesis !== null && typeof window.SpeechSynthesisUtterance === 'function';
  const synth = speechSupported ? window.speechSynthesis : null;

  const IS_IOS = /iP(hone|ad|od)/.test(navigator.platform || '')
    || (/Mac/.test(navigator.platform || '') && typeof document !== 'undefined' && 'ontouchend' in document);

  const player = {
    supported: speechSupported,
    voices: [],
    enVoice: null, thVoice: null, enBackup: null, thBackup: null,
    token: 0, key: '', title: '', segments: [], queue: [], idx: 0,
    rate: 1, paused: false, done: false, playing: false,
    anyStarted: false, stalled: false, watchdogFirst: false,
    errors: 0, startedCount: 0, warnedThai: false,
    keepAlive: null, doneTimer: null, startGuard: null, stallTimer: null,
    highlightEl: null, highlightSelector: null,
  };

  try {
    const savedRate = Number(window.localStorage.getItem('english-unit1-rate'));
    if (SPEECH_RATES.includes(savedRate)) player.rate = savedRate;
  } catch (err) { /* storage can be blocked */ }

  const NOVELTY_VOICE = /bells|boing|bubbles|cellos|jester|organ|superstar|trinoids|whisper|wobble|zarvox|bahh|bad news|good news|albert|fred|junior|ralph|hysterical|deranged/i;

  function voiceScore(v, prefix) {
    const name = String(v.name || '').toLowerCase();
    const lang = String(v.lang || '').replace('_', '-').toLowerCase();
    let score = 0;
    if (NOVELTY_VOICE.test(name)) score -= 200;
    if (/natural|neural/.test(name)) score += 80;
    if (/premium|enhanced/.test(name)) score += 55;
    if (/google/.test(name)) score += 50;
    if (/siri/.test(name)) score += 45;
    if (/online/.test(name)) score += 25;
    if (prefix === 'en') {
      if (/\b(samantha|alex|allison|ava|serena|daniel|karen|moira|tessa|libby|sonia|ryan|guy|aria|jenny|zira|david|mark)\b/.test(name)) score += 38;
      if (lang === 'en-us') score += 9;
      else if (lang === 'en-gb') score += 6;
      else if (lang === 'en-au' || lang === 'en-ca') score += 4;
      else score -= 3;
    } else {
      if (/kanya|premwadee|narisa|achara|niwat/.test(name)) score += 40;
      if (lang === 'th-th') score += 9;
    }
    if (v.localService !== false) score += 3;
    if (v.default) score += 2;
    return score;
  }

  function loadVoices() {
    if (!speechSupported) return;
    let list = [];
    try { list = synth.getVoices() || []; } catch (err) { list = []; }
    if (!list.length) return;
    player.voices = list;
    const pick = (prefix) => {
      const cands = list.filter((v) => String(v.lang || '').replace('_', '-').toLowerCase().startsWith(`${prefix}-`));
      const ranked = cands.slice().sort((a, b) => voiceScore(b, prefix) - voiceScore(a, prefix));
      return { best: ranked[0] || null, local: ranked.find((v) => v.localService !== false) || null };
    };
    const en = pick('en');
    const th = pick('th');
    player.enVoice = en.best && voiceScore(en.best, 'en') > 0 ? en.best : null;
    player.thVoice = th.best && voiceScore(th.best, 'th') > 0 ? th.best : null;
    player.enBackup = en.local && en.local !== player.enVoice && voiceScore(en.local, 'en') > 0 ? en.local : null;
    player.thBackup = th.local && th.local !== player.thVoice && voiceScore(th.local, 'th') > 0 ? th.local : null;
  }

  function initSpeech() {
    if (!speechSupported) return;
    loadVoices();
    if (typeof synth.addEventListener === 'function') synth.addEventListener('voiceschanged', loadVoices);
    else synth.onvoiceschanged = loadVoices;
    setTimeout(loadVoices, 250);
    setTimeout(loadVoices, 1000);
    window.addEventListener('pagehide', () => { try { synth.cancel(); } catch (err) { /* ignore */ } });
    // iOS Safari breaks speech after the page is hidden; reset the player so the next tap starts fresh.
    document.addEventListener('visibilitychange', () => {
      if (document.hidden && IS_IOS && player.key && !player.done) stopSpeech();
    });
  }

  function detectSpeechLang(text) {
    const thai = (String(text).match(/[\u0E00-\u0E7F]/g) || []).length;
    const latin = (String(text).match(/[A-Za-z]/g) || []).length;
    if (thai > 0 && latin === 0) return 'th';
    if (thai >= 2 && thai >= latin * 0.15) return 'th';
    return 'en';
  }

  function speechable(text, lang) {
    let t = String(text == null ? '' : text);
    t = t.replace(/_{3,}/g, ' blank ');
    t = t.replace(/(\d)\s*[–—-]\s*(\d)/g, lang === 'th' ? '$1 ถึง $2' : '$1 to $2');
    t = t.replace(/[•●▪]/g, '. ').replace(/·/g, ', ').replace(/[—–]/g, ', ');
    t = t.replace(/→|=>/g, ' to ');
    t = t.replace(/÷/g, lang === 'th' ? ' หาร ' : ' divided by ');
    t = t.replace(/×/g, lang === 'th' ? ' คูณ ' : ' times ');
    t = t.replace(/%/g, lang === 'th' ? ' เปอร์เซ็นต์ ' : ' percent ');
    t = t.replace(/(ข้อ|คะแนน)\s*\/\s*ฉบับ/g, '$1 ต่อ ฉบับ');
    t = t.replace(/\s*\/\s*/g, lang === 'th' ? ' หรือ ' : ' or ');
    t = t.replace(/\+/g, lang === 'th' ? ' บวก ' : ' plus ');
    t = t.replace(/&/g, ' and ');
    t = t.replace(/=/g, lang === 'th' ? ' เท่ากับ ' : ' equals ');
    t = t.replace(/[<>]/g, ' ');
    t = t.replace(/\s+/g, ' ').trim();
    t = t.replace(/\s+([,.;:!?])/g, '$1').replace(/([,;:])(?=\S)/g, '$1 ');
    t = t.replace(/^[-–—,.;:]+\s*/, '');
    return /[A-Za-z0-9\u0E00-\u0E7F]/.test(t) ? t : '';
  }

  function splitSpeechText(text, lang) {
    const limit = lang === 'th' ? 140 : 170;
    let pieces;
    if (lang === 'en') {
      // protect decimals such as 1.5 from the sentence splitter
      const guarded = text.replace(/(\d)\.(\d)/g, '$1\u0001$2');
      pieces = (guarded.match(/[^.!?]+(?:[.!?]+["')\]]*|$)/g) || [guarded])
        .map((s) => s.replace(/\u0001/g, '.').trim())
        .filter(Boolean);
    } else {
      pieces = [text];
    }
    const out = [];
    pieces.forEach((piece) => {
      let rest = piece;
      while (rest.length > limit) {
        const win = rest.slice(0, limit + 1);
        let cut = -1;
        const patterns = lang === 'en' ? [/[.!?]["')\]]?\s+/g, /[,;:]\s+/g, /\s+/g] : [/[,;]\s*/g, /\s+/g];
        for (const re of patterns) {
          let m;
          let last = -1;
          while ((m = re.exec(win))) {
            if (m.index + m[0].length > limit * 0.35) last = m.index + m[0].length;
          }
          if (last > 0) { cut = last; break; }
        }
        if (cut <= 0) cut = limit;
        const head = rest.slice(0, cut).trim();
        if (head) out.push(head);
        rest = rest.slice(cut).trim();
      }
      if (rest) out.push(rest);
    });
    const merged = [];
    out.forEach((piece) => {
      const prev = merged[merged.length - 1];
      if (prev && (prev + ' ' + piece).length <= limit && (prev.length < 32 || piece.length < 24)) {
        merged[merged.length - 1] = `${prev} ${piece}`;
      } else {
        merged.push(piece);
      }
    });
    return merged;
  }

  function textToSegments(raw, opts = {}) {
    const segments = [];
    String(raw == null ? '' : raw).split(/\n+/).forEach((line) => {
      const cleanLine = line.replace(/\s+/g, ' ').trim();
      if (!cleanLine) return;
      const lang = opts.lang || detectSpeechLang(cleanLine);
      const spoken = speechable(cleanLine, lang);
      if (!spoken) return;
      splitSpeechText(spoken, lang).forEach((chunk) => {
        segments.push({ text: chunk, lang, hl: opts.hl || null, slow: !!opts.slow });
      });
    });
    return segments;
  }

  const SKIP_TAGS = new Set(['SCRIPT', 'STYLE', 'NOSCRIPT', 'BUTTON', 'SVG', 'IMG', 'INPUT', 'SELECT', 'TEXTAREA', 'AUDIO', 'VIDEO', 'CANVAS', 'IFRAME', 'HR']);
  const BLOCK_TAGS = new Set(['P', 'H1', 'H2', 'H3', 'H4', 'H5', 'H6', 'LI', 'DT', 'DD', 'BLOCKQUOTE', 'SUMMARY', 'FIGCAPTION', 'PRE', 'CAPTION']);

  // Turn a rendered element into readable text blocks without buttons, images or navigation cards.
  function extractSpokenBlocks(root, skipSelector) {
    const out = [];
    if (!root) return out;
    const skipSel = skipSelector || '.no-read, .no-print';
    const pushText = (raw) => {
      String(raw == null ? '' : raw).split(/\n+/).forEach((line) => {
        const t = line.replace(/\s+/g, ' ').trim();
        if (t) out.push(t);
      });
    };
    const visit = (el) => {
      if (!el || el.nodeType !== 1) return;
      if (SKIP_TAGS.has(el.tagName)) return;
      if (el.hidden || el.getAttribute('aria-hidden') === 'true') return;
      let skip = false;
      try { skip = el.matches(skipSel); } catch (err) { skip = false; }
      if (skip) return;
      if (el.tagName === 'TR') {
        Array.from(el.children).forEach((cell) => {
          if (cell.tagName === 'TD' || cell.tagName === 'TH') pushText(cell.innerText != null ? cell.innerText : cell.textContent);
        });
        return;
      }
      if (el.matches && el.matches('.stat-badge')) {
        // Flex layout puts each child on its own line in innerText; read the badge as one phrase instead.
        pushText(Array.from(el.children).map((child) => String(child.innerText != null ? child.innerText : child.textContent).trim()).filter(Boolean).join(' '));
        return;
      }
      if (BLOCK_TAGS.has(el.tagName) || !el.children.length) {
        pushText(el.innerText != null ? el.innerText : el.textContent);
        return;
      }
      let buf = '';
      const flush = () => { if (buf.trim()) { pushText(buf); buf = ''; } };
      Array.from(el.childNodes).forEach((child) => {
        if (child.nodeType === 3) { buf += ` ${child.nodeValue}`; return; }
        if (child.nodeType !== 1) return;
        flush();
        visit(child);
      });
      flush();
    };
    Array.from(root.children).forEach(visit);
    return out;
  }

  function isActiveReadKey(key) {
    return !!key && player.key === key && player.segments.length > 0 && !player.done;
  }

  function syncReadButtons() {
    $$('[data-read-key]').forEach((btn) => {
      const on = isActiveReadKey(btn.dataset.readKey);
      btn.classList.toggle('is-reading', on);
      btn.setAttribute('aria-pressed', on ? 'true' : 'false');
      const label = btn.querySelector('.read-label');
      if (label) {
        if (!btn.dataset.ariaIdle) btn.dataset.ariaIdle = btn.getAttribute('aria-label') || '';
        if (btn.dataset.ariaIdle) btn.setAttribute('aria-label', on ? (btn.dataset.ariaStop || 'หยุดอ่าน') : btn.dataset.ariaIdle);
        if (!btn.dataset.labelStart && !label.dataset.idle) label.dataset.idle = label.textContent;
        const idle = btn.dataset.labelStart || label.dataset.idle || '';
        label.textContent = on ? (btn.dataset.labelStop || 'หยุดอ่าน') : idle;
      }
      if (btn.classList.contains('fc-audio') || btn.classList.contains('mini-audio')) {
        btn.setAttribute('aria-label', `${on ? 'หยุดออกเสียง' : 'ออกเสียง'} ${btn.dataset.speakName || ''}`.trim());
      }
    });
  }

  function updateReaderBar() {
    const bar = $('#readerBar');
    if (!bar) return;
    const total = player.segments.length;
    if (!player.key || !total) {
      bar.hidden = true;
      document.body.classList.remove('has-reader-bar');
      syncReadButtons();
      return;
    }
    bar.hidden = false;
    document.body.classList.add('has-reader-bar');
    bar.classList.toggle('is-paused', player.paused);
    bar.classList.toggle('is-done', player.done);
    bar.classList.toggle('is-stalled', player.stalled);
    const titleEl = $('#readerTitle');
    const snippetEl = $('#readerSnippet');
    if (titleEl) titleEl.textContent = player.title || 'กำลังอ่าน';
    const seg = player.segments[Math.min(player.idx, total - 1)];
    let snippet;
    if (player.done) snippet = 'อ่านจบแล้ว';
    else if (player.paused) snippet = `พักไว้ที่ ${player.idx + 1}/${total} · ${seg ? seg.text : ''}`;
    else if (player.stalled) snippet = 'ยังไม่มีเสียง: เช็กปุ่มปิดเสียงและระดับเสียง แล้วกดปุ่มอ่านอีกครั้ง';
    else snippet = seg ? seg.text : 'กำลังเตรียมเสียง…';
    if (snippetEl) { snippetEl.textContent = snippet; snippetEl.title = snippet; }
    const cur = player.done ? total : Math.min(total, player.idx + 1);
    const fill = $('#readerProgressBar');
    if (fill) fill.style.width = `${total ? (cur / total) * 100 : 0}%`;
    const prog = $('#readerProgress');
    if (prog) {
      prog.setAttribute('aria-valuemax', String(total));
      prog.setAttribute('aria-valuenow', String(cur));
    }
    const toggle = $('#readerToggle');
    if (toggle) {
      toggle.disabled = !!player.done;
      toggle.setAttribute('aria-label', player.paused ? 'อ่านต่อ' : 'พักการอ่าน');
      toggle.title = player.paused ? 'อ่านต่อ' : 'พักการอ่าน';
    }
    const rate = $('#readerRate');
    if (rate) {
      rate.textContent = `${player.rate}×`;
      rate.setAttribute('aria-label', `ความเร็วเสียง ${player.rate} เท่า`);
    }
    syncReadButtons();
  }

  function clearHighlight() {
    $$('.is-speaking').forEach((el) => el.classList.remove('is-speaking'));
    player.highlightEl = null;
    player.highlightSelector = null;
  }

  function followHighlight(el) {
    if (!el) return;
    if (el.matches && el.matches('.passage-text p')) {
      const box = el.closest('.passage-text');
      if (!box) return;
      const boxRect = box.getBoundingClientRect();
      const elRect = el.getBoundingClientRect();
      const target = Math.max(0, box.scrollTop + (elRect.top - boxRect.top) - 10);
      if (Math.abs(target - box.scrollTop) > 6) box.scrollTo({ top: target, behavior: reduceMotion() ? 'auto' : 'smooth' });
      return;
    }
    if (el.tagName === 'TR') {
      const r = el.getBoundingClientRect();
      const topLimit = window.innerWidth <= 1020 ? 156 : 90;
      const bottomLimit = window.innerHeight - 128;
      if (r.top < topLimit || r.bottom > bottomLimit) el.scrollIntoView({ block: 'center', behavior: reduceMotion() ? 'auto' : 'smooth' });
    }
  }

  function applyHighlight(selector) {
    if (!selector) {
      if (player.highlightEl) clearHighlight();
      return;
    }
    if (player.highlightSelector === selector && player.highlightEl && document.contains(player.highlightEl)) return;
    clearHighlight();
    let el = null;
    try { el = document.querySelector(selector); } catch (err) { el = null; }
    if (!el) return;
    el.classList.add('is-speaking');
    player.highlightEl = el;
    player.highlightSelector = selector;
    followHighlight(el);
  }

  function clearStartGuard() {
    if (player.startGuard) { clearTimeout(player.startGuard); player.startGuard = null; }
    if (player.stallTimer) { clearTimeout(player.stallTimer); player.stallTimer = null; }
  }

  function stopKeepAlive() {
    if (player.keepAlive) {
      clearInterval(player.keepAlive);
      player.keepAlive = null;
    }
  }

  // Chrome can silently stop long speech after ~15 seconds; a gentle resume keeps it awake.
  function startKeepAlive() {
    stopKeepAlive();
    player.keepAlive = setInterval(() => {
      if (!player.playing || player.paused || !synth) return;
      try { synth.resume(); } catch (err) { /* ignore */ }
    }, 7000);
  }

  // If no utterance has started after a moment, show a clear hint instead of a silently stuck bar.
  function scheduleStartGuard(token) {
    clearStartGuard();
    player.startGuard = setTimeout(() => {
      player.startGuard = null;
      if (token !== player.token || player.anyStarted || player.done) return;
      try { if (synth.paused) synth.resume(); } catch (err) { /* ignore */ }
      player.stallTimer = setTimeout(() => {
        player.stallTimer = null;
        if (token !== player.token || player.anyStarted || player.done || player.paused) return;
        player.stalled = true;
        updateReaderBar();
        toast('ยังไม่มีเสียงออก: เช็กปุ่มปิดเสียงหรือระดับเสียงบนมือถือ แล้วกดปุ่มอ่านอีกครั้ง');
      }, 1200);
    }, 800);
  }

  function hideReader() {
    clearStartGuard();
    stopKeepAlive();
    player.key = '';
    player.title = '';
    player.segments = [];
    player.queue = [];
    player.idx = 0;
    player.playing = false;
    player.paused = false;
    player.done = false;
    player.anyStarted = false;
    player.stalled = false;
    player.watchdogFirst = false;
    player.errors = 0;
    player.startedCount = 0;
    clearHighlight();
    updateReaderBar();
  }

  function stopSpeech() {
    if (player.doneTimer) {
      clearTimeout(player.doneTimer);
      player.doneTimer = null;
    }
    clearStartGuard();
    player.token++;
    stopKeepAlive();
    // Only touch cancel() when there is something to stop; on iOS Safari stray cancel() calls can silence the next speak().
    const hadWork = !!(player.key || player.segments.length || player.queue.length
      || (synth && (synth.speaking || synth.pending || synth.paused)));
    player.queue = [];
    if (hadWork) {
      try { synth.cancel(); } catch (err) { /* ignore */ }
    }
    hideReader();
  }

  function finishSpeech(token) {
    if (token !== player.token) return;
    clearStartGuard();
    stopKeepAlive();
    clearHighlight();
    player.queue = [];
    player.playing = false;
    player.paused = false;
    player.stalled = false;
    if (player.startedCount === 0) {
      toast('อ่านออกเสียงไม่สำเร็จ เครื่องนี้อาจยังไม่มีเสียงอ่าน ลองกดปุ่มอ่านอีกครั้ง');
      hideReader();
      return;
    }
    player.done = true;
    player.idx = Math.max(0, player.segments.length - 1);
    updateReaderBar();
    if (player.doneTimer) clearTimeout(player.doneTimer);
    player.doneTimer = setTimeout(() => {
      if (token !== player.token) return;
      hideReader();
    }, 1400);
  }

  function failSpeech(token, message) {
    if (token !== player.token) return;
    toast(message || 'อ่านออกเสียงไม่สำเร็จ ลองกดปุ่มอ่านอีกครั้ง');
    stopSpeech();
  }

  // Called when a voice cannot be used: clear the old queue and retry the same sentence with the new voice settings.
  function requeueFrom(token, startIdx, delay) {
    setTimeout(() => {
      if (token !== player.token) return;
      if (player.doneTimer) { clearTimeout(player.doneTimer); player.doneTimer = null; }
      clearStartGuard();
      stopKeepAlive();
      player.token++;
      const newToken = player.token;
      player.queue = [];
      try { synth.cancel(); } catch (err) { /* ignore */ }
      try { if (synth.paused) synth.resume(); } catch (err) { /* ignore */ }
      player.paused = false;
      player.playing = false;
      player.done = false;
      player.stalled = false;
      player.anyStarted = false;
      player.watchdogFirst = false;
      player.errors = 0;
      player.idx = Math.max(0, Math.min(startIdx, player.segments.length - 1));
      updateReaderBar();
      speakBatch(newToken, player.idx);
    }, delay);
  }

  // Queue the entire reading synchronously. iOS Safari only authorises speak() inside the tap, so queueing
  // everything at once keeps the rest of the passage playing without relying on later callbacks.
  function speakBatch(token, startIdx) {
    if (token !== player.token) return;
    if (!synth || typeof synth.speak !== 'function') {
      failSpeech(token, 'อ่านออกเสียงไม่สำเร็จ ลองกดปุ่มอ่านอีกครั้ง');
      return;
    }
    const segs = player.segments;
    player.queue = [];
    for (let i = startIdx; i < segs.length; i++) {
      const seg = segs[i];
      const u = new SpeechSynthesisUtterance(seg.text);
      const wantLang = seg.lang === 'th' ? 'th' : 'en';
      const voice = wantLang === 'th' ? player.thVoice : player.enVoice;
      if (voice) {
        u.voice = voice;
        u.lang = voice.lang || (wantLang === 'th' ? 'th-TH' : 'en-US');
      } else {
        u.lang = wantLang === 'th' ? 'th-TH' : 'en-US';
      }
      u.rate = Math.min(2, Math.max(0.5, player.rate * (seg.slow ? 0.85 : 1)));
      u.pitch = 1;
      u.volume = 1;
      u.onstart = () => {
        if (token !== player.token) return;
        player.anyStarted = true;
        player.startedCount++;
        player.errors = 0;
        player.idx = i;
        player.stalled = false;
        clearStartGuard();
        if (player.paused) {
          try { synth.pause(); } catch (err) { /* ignore */ }
        } else {
          player.playing = true;
        }
        applyHighlight(seg.hl);
        updateReaderBar();
      };
      u.onend = () => {
        if (token !== player.token) return;
        if (i >= segs.length - 1) { finishSpeech(token); return; }
        if (player.idx <= i) { player.idx = i + 1; updateReaderBar(); }
      };
      u.onerror = (ev) => {
        if (token !== player.token) return;
        const err = ev && ev.error ? ev.error : '';
        // Our own cancel() bumps the token before calling it, so anything left here is a real error or a pause.
        if (err === 'interrupted' || err === 'canceled') return;
        player.errors++;
        const backup = wantLang === 'th' ? player.thBackup : player.enBackup;
        if (voice && voice.localService === false && (err === 'network' || err === 'synthesis-failed') && backup) {
          // Network voice failed (often offline): retry the same sentence with an on-device voice.
          if (wantLang === 'th') player.thVoice = backup; else player.enVoice = backup;
          requeueFrom(token, i, 90);
          return;
        }
        if (voice && (err === 'voice-unavailable' || err === 'language-unavailable')) {
          // The forced voice is not installed: retry with a backup voice, or let the system pick by language only.
          if (wantLang === 'th') player.thVoice = (player.thBackup && player.thBackup !== voice) ? player.thBackup : null;
          else player.enVoice = (player.enBackup && player.enBackup !== voice) ? player.enBackup : null;
          requeueFrom(token, i, 90);
          return;
        }
        if (wantLang === 'th' && !player.warnedThai && (err === 'language-unavailable' || err === 'voice-unavailable' || err === 'synthesis-failed')) {
          player.warnedThai = true;
          toast('เครื่องนี้ยังไม่มีเสียงภาษาไทย ระบบจะข้ามข้อความภาษาไทยและอ่านเฉพาะภาษาอังกฤษให้ฟัง');
        }
        if (i >= segs.length - 1) finishSpeech(token);
      };
      player.queue.push(u);
      try {
        synth.speak(u);
      } catch (err) {
        player.errors++;
        if (i >= segs.length - 1) { failSpeech(token, 'อ่านออกเสียงไม่สำเร็จ ลองกดปุ่มอ่านอีกครั้ง'); return; }
      }
    }
    if (player.watchdogFirst) {
      player.watchdogFirst = false;
      setTimeout(() => {
        if (token !== player.token || player.anyStarted || player.paused || player.done) return;
        if (synth.speaking || synth.pending) return;
        if (player.queue[0]) { try { synth.speak(player.queue[0]); } catch (err) { /* ignore */ } }
      }, 650);
    }
    startKeepAlive();
    scheduleStartGuard(token);
    updateReaderBar();
  }

  function requestSpeech(title, segments, opts = {}) {
    if (!speechSupported) {
      toast('เบราว์เซอร์นี้ไม่รองรับการอ่านออกเสียง ลองเปิดใน Safari หรือ Chrome');
      return;
    }
    const clean = (segments || []).filter((s) => s && s.text && s.text.trim());
    if (!clean.length) { toast('ไม่มีข้อความให้อ่านในส่วนนี้'); return; }
    loadVoices();
    if (player.doneTimer) { clearTimeout(player.doneTimer); player.doneTimer = null; }
    clearStartGuard();
    stopKeepAlive();
    const hadActiveSpeech = !!(synth.speaking || synth.pending || synth.paused)
      || (player.key !== '' && player.segments.length > 0 && !player.done);
    // Do not call cancel() when nothing is playing: on iOS Safari it can swallow the first spoken utterance.
    if (hadActiveSpeech) {
      player.token++;
      player.queue = [];
      try { synth.cancel(); } catch (err) { /* ignore */ }
      try { if (synth.paused) synth.resume(); } catch (err) { /* ignore */ }
    } else if (synth.paused) {
      try { synth.resume(); } catch (err) { /* ignore */ }
    }
    const token = ++player.token;
    player.key = opts.key || '';
    player.title = title || 'กำลังอ่าน';
    player.segments = clean;
    player.idx = 0;
    player.paused = false;
    player.done = false;
    player.playing = false;
    player.anyStarted = false;
    player.stalled = false;
    player.errors = 0;
    player.startedCount = 0;
    player.watchdogFirst = hadActiveSpeech;
    player.highlightEl = null;
    player.highlightSelector = null;
    clearHighlight();
    updateReaderBar();
    if (hadActiveSpeech && !IS_IOS) {
      // Chrome can drop the first utterance when speak() follows cancel() in the same tick; a short pause avoids that.
      setTimeout(() => {
        if (token !== player.token || player.done) return;
        speakBatch(token, 0);
        if (player.paused) { try { synth.pause(); } catch (err) { /* ignore */ } }
      }, 70);
    } else {
      // iOS Safari needs the first speak() inside the tap that started it.
      speakBatch(token, 0);
    }
  }

  function restartSpeechAtCurrentPosition() {
    if (!synth || !player.segments.length || player.done) return;
    const startIdx = Math.max(0, Math.min(player.idx, player.segments.length - 1));
    clearStartGuard();
    player.token++;
    const token = player.token;
    player.queue = [];
    try { synth.cancel(); } catch (err) { /* ignore */ }
    try { if (synth.paused) synth.resume(); } catch (err) { /* ignore */ }
    player.playing = false;
    player.anyStarted = false;
    player.stalled = false;
    player.watchdogFirst = true;
    player.highlightEl = null;
    player.highlightSelector = null;
    clearHighlight();
    updateReaderBar();
    if (IS_IOS) {
      speakBatch(token, startIdx);
      if (player.paused) { try { synth.pause(); } catch (err) { /* ignore */ } }
    } else {
      setTimeout(() => {
        if (token !== player.token) return;
        speakBatch(token, startIdx);
        if (player.paused) { try { synth.pause(); } catch (err) { /* ignore */ } }
      }, 70);
    }
  }

  function toggleReader() {
    if (!synth || !player.segments.length || player.done) return;
    if (player.paused) {
      player.paused = false;
      try { synth.resume(); } catch (err) { /* ignore */ }
      updateReaderBar();
      return;
    }
    player.paused = true;
    const token = player.token;
    try { synth.pause(); } catch (err) { /* ignore */ }
    updateReaderBar();
    // Some browsers ignore pause() when it arrives before the utterance has actually started.
    setTimeout(() => {
      if (token === player.token && player.paused && synth.speaking && !synth.paused) {
        try { synth.pause(); } catch (err) { /* ignore */ }
      }
    }, 180);
  }

  function cycleRate() {
    const i = SPEECH_RATES.indexOf(player.rate);
    player.rate = SPEECH_RATES[(i + 1) % SPEECH_RATES.length];
    try { window.localStorage.setItem('english-unit1-rate', String(player.rate)); } catch (err) { /* ignore */ }
    const active = player.key !== '' && player.segments.length > 0 && !player.done;
    if (active) {
      // Apply the new speed right away by restarting the current sentence at the new rate.
      restartSpeechAtCurrentPosition();
      toast(`ความเร็วเสียง ${player.rate}×`);
    } else {
      updateReaderBar();
      toast(`ความเร็วเสียง ${player.rate}× ใช้กับการอ่านครั้งถัดไป`);
    }
  }

  /* ------------------------------------------------------------
     Tabs
     ------------------------------------------------------------ */
  const TABS = ['summary', 'cards', 'quiz', 'match'];

  function showTab(tab, { push = true, scroll = true } = {}) {
    if (!TABS.includes(tab)) tab = 'summary';
    const prev = state.tab;
    if (prev === 'match' && tab !== 'match') pauseMatchTicking();
    if (prev !== tab) stopSpeech();
    state.tab = tab;
    $$('.tab').forEach((b) => {
      const on = b.dataset.tab === tab;
      b.classList.toggle('is-active', on);
      b.setAttribute('aria-selected', on ? 'true' : 'false');
    });
    $$('.panel').forEach((p) => {
      const on = p.id === `panel-${tab}`;
      p.hidden = !on;
      p.classList.toggle('is-active', on);
    });
    if (push) {
      try { history.replaceState(null, '', `#${tab}`); } catch (err) { /* ignore */ }
    }
    if (tab === 'match') resumeMatchIfNeeded();
    if (scroll) window.scrollTo({ top: 0, behavior: reduceMotion() ? 'auto' : 'smooth' });
    if (tab === 'summary') updateSummaryNav();
  }

  /* ------------------------------------------------------------
     Summary + glossary
     ------------------------------------------------------------ */
  function fillCounts(html) {
    const c = state.data.meta.counts;
    return html
      .replaceAll('{{Q_COUNT}}', String(c.questions))
      .replaceAll('{{CARD_COUNT}}', String(c.flashcards))
      .replaceAll('{{PAIR_COUNT}}', String(c.matchPairs))
      .replaceAll('{{PASSAGE_COUNT}}', String(c.passages))
      .replaceAll('{{VOCAB_QUESTIONS}}', String(state.data.topics.find((t) => t.id === 'vocab').bankCount));
  }

  function renderSummary() {
    const sections = state.data.summary;
    $('#summaryNav').innerHTML = sections.map((s, i) =>
      `<button type="button" data-sum-target="sum-${esc(s.id)}"${i === 0 ? ' class="is-active"' : ''}>${esc(s.nav)}</button>`
    ).join('');
    $('#summaryRoot').innerHTML = sections.map((s, i) => `
      <article class="sum-section card" id="sum-${esc(s.id)}">
        <div class="section-head">
          <span class="section-no">${pad2(i + 1)}</span>
          <h2>${esc(s.title)}</h2>
          <button type="button" class="read-btn section-read no-print" data-read-section="${esc(s.id)}" data-read-key="section:${esc(s.id)}" data-label-start="อ่านท่อนนี้" data-label-stop="หยุดอ่าน" aria-label="อ่านสรุปท่อน ${esc(s.title)} ให้ฟัง" aria-pressed="false">${ICON_SPEAK}${ICON_STOP}<span class="read-label">อ่านท่อนนี้</span></button>
        </div>
        ${fillCounts(s.html)}
      </article>`).join('');
    renderGlossary();
    updateSummaryNav();
  }

  function readSummarySection(id) {
    const key = `section:${id}`;
    if (isActiveReadKey(key)) { stopSpeech(); return; }
    const sec = document.getElementById(`sum-${id}`);
    if (!sec) return;
    const blocks = extractSpokenBlocks(sec, '.glossary-box, .original-sheet, .quick-grid, .no-print, .no-read, .sr-only, .callout-icon, .step-n, .section-no');
    const segs = [];
    blocks.forEach((block) => segs.push(...textToSegments(block)));
    if (!segs.length) { toast('ไม่มีข้อความให้อ่านในท่อนนี้'); return; }
    const heading = sec.querySelector('h2');
    requestSpeech(heading ? heading.textContent.trim() : 'สรุป', segs, { key });
  }

  const GLOSSARY_GROUPS = [
    { deck: 'core', label: 'คำศัพท์ประจำบท', dot: 'blue' },
    { deck: 'extra', label: 'คำศัพท์ประจำบท (เพิ่มเติม)', dot: 'purple' },
    { deck: 'story', label: 'คำศัพท์จากเนื้อเรื่อง', dot: 'amber' },
  ];

  function renderGlossary() {
    const holder = $('#summaryGlossary');
    if (!holder) return;
    const vocab = state.data.flashcards.filter((c) => c.group === 'vocab');
    const rows = (deck) => {
      const cards = vocab.filter((c) => c.deck === deck);
      return cards.map((c) => {
        const search = norm([c.front, c.meaning, c.pos, c.note, c.short].join(' '));
        return `<tr id="gl-${esc(c.id)}" data-card-id="${esc(c.id)}" data-search="${esc(search)}">
          <td class="word" lang="en"><span class="word-text">${esc(c.front)}</span><button type="button" class="mini-audio no-print" data-read-word="${esc(c.front)}" data-card-id="${esc(c.id)}" data-read-key="word:${esc(c.id)}" data-speak-name="${esc(c.front)}" aria-label="ออกเสียง ${esc(c.front)}" title="ออกเสียงคำนี้" aria-pressed="false">${ICON_SPEAK}${ICON_STOP}</button></td>
          <td class="pos">${esc(c.pos)}</td>
          <td>${esc(c.meaning)}${c.note ? `<span class="note">${esc(c.note)}</span>` : ''}</td>
        </tr>`;
      }).join('');
    };
    holder.className = 'glossary-box';
    holder.innerHTML = `
      <div class="glossary-head">
        <b>คลังคำศัพท์ 85 คำ</b>
        <div class="glossary-search">
          <input id="glossarySearch" type="search" placeholder="ค้นหาคำอังกฤษหรือความหมายไทย…" aria-label="ค้นหาคำศัพท์" autocomplete="off" spellcheck="false">
        </div>
        <button type="button" class="read-btn sm glossary-read no-print" data-glossary-read data-read-key="glossary" data-label-start="ฟังคำที่แสดง" data-label-stop="หยุดอ่าน" aria-label="อ่านออกเสียงคำศัพท์และความหมายทุกคำที่แสดงอยู่" aria-pressed="false">${ICON_SPEAK}${ICON_STOP}<span class="read-label">ฟังคำที่แสดง</span></button>
        <span class="glossary-count" id="glossaryCount">แสดง 85 จาก 85 คำ</span>
      </div>
      ${GLOSSARY_GROUPS.map((g) => {
        const count = vocab.filter((c) => c.deck === g.deck).length;
        return `<section class="glossary-group" data-group="${g.deck}">
          <h4 class="glossary-title"><span class="dot ${g.dot}"></span>${esc(g.label)} <span>${count} คำ</span></h4>
          <div class="table-wrap">
            <table class="table compact glossary-table">
              <thead><tr><th>คำศัพท์</th><th>ชนิดคำ</th><th>ความหมาย</th></tr></thead>
              <tbody>${rows(g.deck)}</tbody>
            </table>
          </div>
        </section>`;
      }).join('')}
      <p class="glossary-empty" id="glossaryEmpty" hidden>ไม่พบคำที่ค้นหา ลองพิมพ์คำอื่นหรือล้างช่องค้นหา</p>`;
    const input = $('#glossarySearch');
    input.addEventListener('input', filterGlossary);
  }

  function readVocabWord(word, cardId) {
    const key = `word:${cardId}`;
    if (isActiveReadKey(key)) { stopSpeech(); return; }
    const segs = textToSegments(word, { lang: 'en', slow: true, hl: `#gl-${cardId}` });
    requestSpeech(`คำศัพท์ · ${word}`, segs, { key });
  }

  function readGlossaryList() {
    if (isActiveReadKey('glossary')) { stopSpeech(); return; }
    const segs = [];
    let visibleCount = 0;
    $$('.glossary-table tbody tr').forEach((tr) => {
      if (tr.hidden) return;
      const card = state.cardById.get(tr.dataset.cardId);
      if (!card) return;
      visibleCount++;
      const hl = `#gl-${card.id}`;
      segs.push(...textToSegments(card.front, { lang: 'en', slow: true, hl }));
      segs.push(...textToSegments(card.short || card.meaning, { hl }));
    });
    if (!segs.length) { toast('ไม่พบคำศัพท์ที่แสดงอยู่ให้อ่าน'); return; }
    requestSpeech(`คลังคำศัพท์ที่แสดง ${visibleCount} คำ`, segs, { key: 'glossary' });
  }

  function filterGlossary() {
    const input = $('#glossarySearch');
    if (!input) return;
    if (isActiveReadKey('glossary')) stopSpeech();
    const needle = norm(input.value);
    const rows = $$('.glossary-table tbody tr');
    let shown = 0;
    rows.forEach((tr) => {
      const hit = !needle || tr.dataset.search.includes(needle);
      tr.hidden = !hit;
      if (hit) shown++;
    });
    $$('.glossary-group').forEach((group) => {
      const any = $$('tbody tr', group).some((tr) => !tr.hidden);
      group.classList.toggle('is-hidden', !any);
    });
    const countEl = $('#glossaryCount');
    if (countEl) countEl.textContent = needle ? `พบ ${shown} จาก ${rows.length} คำ` : `แสดง ${rows.length} จาก ${rows.length} คำ`;
    const emptyEl = $('#glossaryEmpty');
    if (emptyEl) emptyEl.hidden = shown !== 0;
  }

  function updateSummaryNav() {
    if (state.tab !== 'summary') return;
    const sections = $$('.sum-section');
    if (!sections.length) return;
    const marker = window.scrollY + (window.innerWidth <= 1020 ? 155 : 125);
    let current = sections[0].id;
    for (const s of sections) {
      if (s.getBoundingClientRect().top + window.scrollY <= marker) current = s.id;
    }
    $$('#summaryNav button').forEach((b) => b.classList.toggle('is-active', b.dataset.sumTarget === current));
  }

  /* ------------------------------------------------------------
     Flashcards
     ------------------------------------------------------------ */
  const CARD_FILTERS = [
    { key: 'vocab', label: 'คำศัพท์ทั้งหมด', test: (c) => c.group === 'vocab' },
    { key: 'core', label: 'ประจำบท', test: (c) => c.deck === 'core' },
    { key: 'extra', label: 'เพิ่มเติม', test: (c) => c.deck === 'extra' },
    { key: 'story', label: 'จากเนื้อเรื่อง', test: (c) => c.deck === 'story' },
    { key: 'writing', label: 'Writing', test: (c) => c.group === 'writing' },
  ];

  function cardFilterMeta(key) {
    return CARD_FILTERS.find((f) => f.key === key) || CARD_FILTERS[0];
  }
  function cardPool(key) {
    return state.data.flashcards.filter(cardFilterMeta(key).test);
  }

  function renderCardFilters() {
    $('#cardFilters').innerHTML = CARD_FILTERS.map((f) => {
      const count = state.data.flashcards.filter(f.test).length;
      const active = state.cards.filter === f.key;
      return `<button type="button" class="chip${active ? ' is-active' : ''}" data-card-filter="${f.key}" aria-pressed="${active}">${esc(f.label)} <span class="count">${count}</span></button>`;
    }).join('');
  }

  function setCardFilter(key, { render = true } = {}) {
    if (!CARD_FILTERS.some((f) => f.key === key)) key = 'vocab';
    state.cards.filter = key;
    state.cards.order = cardPool(key).map((c) => c.id);
    state.cards.idx = 0;
    state.cards.flipped = false;
    state.cards.hint = false;
    renderCardFilters();
    if (render) renderFlashcard();
  }

  function currentCard() {
    const c = state.cards;
    if (!c.order.length) return null;
    if (c.idx < 0) c.idx = 0;
    if (c.idx >= c.order.length) c.idx = c.order.length - 1;
    return state.cardById.get(c.order[c.idx]);
  }

  function readCardFront(card) {
    const key = `card:${card.id}:front`;
    if (isActiveReadKey(key)) { stopSpeech(); return; }
    const segs = textToSegments(card.front, { slow: card.group === 'vocab', hl: '#fcCard' });
    requestSpeech(`การ์ด · ${card.front}`, segs, { key });
  }

  function readCardBack(card) {
    const key = `card:${card.id}:back`;
    if (isActiveReadKey(key)) { stopSpeech(); return; }
    const segs = [];
    segs.push(...textToSegments(card.front, { slow: card.group === 'vocab', hl: '#fcCard' }));
    segs.push(...textToSegments(card.meaning, { hl: '#fcCard' }));
    if (card.note) segs.push(...textToSegments(card.note, { hl: '#fcCard' }));
    if (!segs.length) { toast('ไม่พบข้อความบนการ์ดใบนี้'); return; }
    requestSpeech(`การ์ด · ${card.front}`, segs, { key });
  }

  function renderFlashcard() {
    stopSpeech();
    const c = state.cards;
    const card = currentCard();
    const total = c.order.length;
    if (!card) return;
    const meta = cardFilterMeta(c.filter);
    $('#cardDeckLabel').textContent = `${meta.label} · ${total} ${card.group === 'vocab' ? 'คำ' : 'ใบ'}`;
    $('#cardProgressLabel').textContent = `ความคืบหน้า ${c.idx + 1} / ${total}`;
    $('#cardProgressBar').style.width = `${((c.idx + 1) / total) * 100}%`;
    $('#cardPrev').disabled = c.idx <= 0;
    $('#cardNext').disabled = c.idx >= total - 1;
    $('#cardFlip').textContent = c.flipped ? 'พลิกกลับ' : 'พลิกการ์ด';
    $('#cardHintBtn').textContent = c.hint ? 'ซ่อนคำใบ้' : 'ดูคำใบ้';
    const hintText = $('#cardHintText');
    hintText.textContent = c.hint ? card.hint : 'อยากได้ตัวช่วย? ดูชนิดคำหรือตัวอักษรแรก';
    hintText.classList.toggle('is-shown', c.hint);

    const wordLen = card.front.length;
    const sizeClass = wordLen > 21 ? ' long' : wordLen > 13 ? ' mid' : '';
    const audio = `<button type="button" class="fc-audio" data-fc-read="front" data-read-key="card:${esc(card.id)}:front" data-speak-name="${esc(card.front)}" aria-label="ออกเสียง ${esc(card.front)}" aria-pressed="false" title="ออกเสียงคำนี้">${ICON_SPEAK}${ICON_STOP}</button>`;
    const hintSvg = `<svg viewBox="0 0 24 24" width="15" height="15" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M20 12a8 8 0 1 1-3.2-6.4"/><path d="M20 4v5h-5"/></svg>`;
    $('#flashcardStage').innerHTML = `
      ${audio}
      <div class="fc-scene">
        <div class="fc-card${c.flipped ? ' is-flipped' : ''}" id="fcCard" data-group="${esc(card.group)}" tabindex="0" role="group" aria-label="แฟลชการ์ด ${esc(card.front)} — แตะหรือกด Space เพื่อพลิก">
          <div class="fc-face fc-front" aria-hidden="${c.flipped ? 'true' : 'false'}"${c.flipped ? ' inert' : ''}>
            <span class="fc-cat">${esc(card.category)}</span>
            <div class="fc-word${sizeClass}" lang="en">${esc(card.front)}</div>
            <div class="fc-tap">${hintSvg} แตะที่การ์ดเพื่อดูคำแปล</div>
          </div>
          <div class="fc-face fc-back" aria-hidden="${c.flipped ? 'false' : 'true'}"${c.flipped ? '' : ' inert'}>
            <span class="fc-cat">${esc(card.category)}</span>
            <div class="fc-back-word" lang="en">${esc(card.front)}</div>
            <div class="fc-meaning">${esc(card.meaning)}</div>
            <div class="fc-pos">${esc(card.pos)}</div>
            <button type="button" class="read-btn sm fc-back-audio no-print" data-fc-read="back" data-read-key="card:${esc(card.id)}:back" data-label-start="อ่านคำอธิบาย" data-label-stop="หยุดอ่าน" aria-label="อ่านการ์ด ${esc(card.front)} และคำอธิบายให้ฟัง" aria-pressed="false">${ICON_SPEAK}${ICON_STOP}<span class="read-label">อ่านคำอธิบาย</span></button>
            ${card.note ? `<p class="fc-note">${esc(card.note)}</p>` : ''}
            <div class="fc-tap back">${hintSvg} แตะเพื่อพลิกกลับด้านหน้า</div>
          </div>
        </div>
      </div>`;
  }

  function toggleFlip() {
    if (state.tab !== 'cards') return;
    const cardEl = $('#fcCard');
    if (!cardEl) return;
    state.cards.flipped = !state.cards.flipped;
    cardEl.classList.toggle('is-flipped', state.cards.flipped);
    const front = $('.fc-front', cardEl);
    const back = $('.fc-back', cardEl);
    if (front) {
      front.setAttribute('aria-hidden', state.cards.flipped ? 'true' : 'false');
      front.inert = state.cards.flipped;
    }
    if (back) {
      back.setAttribute('aria-hidden', state.cards.flipped ? 'false' : 'true');
      back.inert = !state.cards.flipped;
    }
    $('#cardFlip').textContent = state.cards.flipped ? 'พลิกกลับ' : 'พลิกการ์ด';
  }

  function goCard(delta) {
    const c = state.cards;
    const next = c.idx + delta;
    if (next < 0 || next >= c.order.length) return;
    c.idx = next;
    c.flipped = false;
    c.hint = false;
    renderFlashcard();
  }

  function shuffleCards() {
    state.cards.order = shuffle(state.cards.order);
    state.cards.idx = 0;
    state.cards.flipped = false;
    state.cards.hint = false;
    renderFlashcard();
    toast('สลับลำดับการ์ดแล้ว');
  }

  /* ------------------------------------------------------------
     Quiz
     ------------------------------------------------------------ */
  function topicMeta(topic) {
    return state.data.topics.find((t) => t.id === topic) || state.data.topics[0];
  }

  function describeConfig(config) {
    if (!config) return { title: 'ข้อสอบ', sub: '' };
    if (config.mode === 'paper') {
      const paper = state.data.papers.find((p) => p.id === config.paperId) || state.data.papers[0];
      return { title: `${paper.label} · ${paper.title}`, sub: paper.subtitle };
    }
    const t = topicMeta(config.topic);
    return { title: `${t.th} · ฝึกตามหัวข้อ`, sub: t.blurb };
  }

  function getSetupView() {
    const q = state.quiz;
    if (q.mode === 'paper') {
      const paper = state.data.papers.find((p) => p.id === q.paperId) || state.data.papers[0];
      return {
        mode: 'paper', paper, total: paper.count, topic: null,
        title: `${paper.label} · ${paper.title}`, sub: paper.subtitle,
        detail: `${paper.count} ข้อ · ${paper.desc}`,
      };
    }
    const t = topicMeta(q.topic);
    const total = q.count === 'all' ? t.bankCount : Math.min(Number(q.count) || t.bankCount, t.bankCount);
    return {
      mode: 'topic', paper: null, total, topic: t,
      title: `${t.th} · ฝึกตามหัวข้อ`, sub: t.blurb,
      detail: `สุ่ม ${total} ข้อจากคลัง ${t.bankCount} ข้อ · เฉลยทันทีทุกข้อ`,
    };
  }

  function renderQuiz() {
    stopSpeech();
    const q = state.quiz;
    const root = $('#quizRoot');
    if (q.phase === 'playing') root.innerHTML = renderQuizPlay();
    else if (q.phase === 'result') root.innerHTML = renderQuizResult();
    else root.innerHTML = renderQuizSetup();
  }

  function renderQuizSetup() {
    const q = state.quiz;
    const view = getSetupView();
    const paperCards = state.data.papers.map((p) => {
      const selected = q.mode === 'paper' && q.paperId === p.id;
      const pills = p.parts.map((part) => {
        const t = topicMeta(part.topic);
        return `<span class="paper-pill">${esc(t.th)} ${part.count} ข้อ</span>`;
      }).join('');
      return `<button type="button" class="paper-card${selected ? ' is-selected' : ''}" data-action="select-paper" data-paper="${esc(p.id)}" aria-pressed="${selected}">
        <span class="paper-top"><span class="paper-label">${esc(p.label)}</span><span class="paper-check" aria-hidden="true">✓</span></span>
        <span class="paper-title">${esc(p.title)}</span>
        <span class="paper-sub">${esc(p.subtitle)}</span>
        <span class="paper-desc">${esc(p.desc)}</span>
        <span class="paper-foot">${pills}</span>
      </button>`;
    }).join('');

    const topicChips = state.data.topics.map((t) => {
      const active = q.mode === 'topic' && q.topic === t.id;
      return `<button type="button" class="chip${active ? ' is-active' : ''}" data-action="select-topic" data-topic="${esc(t.id)}" aria-pressed="${active}">${esc(t.th)} <span class="count">${t.bankCount}</span></button>`;
    }).join('');

    let countBlock = '';
    if (q.mode === 'topic') {
      const counts = state.data.meta.practiceCounts[q.topic] || [10, 'all'];
      const bank = topicMeta(q.topic).bankCount;
      countBlock = `<div class="count-block"><span>จำนวนข้อ:</span><div class="count-chips">${counts.map((c) => {
        const val = c === 'all' ? 'all' : String(c);
        const label = c === 'all' ? `ทั้งหมด (${bank})` : `${c} ข้อ`;
        const active = String(q.count) === val;
        return `<button type="button" class="count-chip${active ? ' is-active' : ''}" data-action="select-count" data-count="${val}" aria-pressed="${active}">${label}</button>`;
      }).join('')}</div></div>`;
    }

    return `<div class="quiz-setup">
      <div class="setup-panel">
        <h3>เลือกชุดข้อสอบจำลอง</h3>
        <div class="paper-grid">${paperCards}</div>
        <div class="setup-divider">หรือฝึกตามหัวข้อที่ต้องการ</div>
        <div class="topic-chips" role="group" aria-label="เลือกหัวข้อฝึก">${topicChips}</div>
        ${countBlock}
      </div>
      <div class="setup-summary">
        <div><b>${esc(view.title)}</b><span>${esc(view.detail)}</span></div>
        <button type="button" class="btn primary" data-action="start-quiz">เริ่มทำข้อสอบ →</button>
      </div>
      <p class="setup-hint">สุ่มข้อและสลับตัวเลือกใหม่ทุกครั้ง · มีสรุปคะแนนและหัวข้อที่ควรทบทวน · ระหว่างทำข้อสอบกดปุ่มอ่านให้ฟังเพื่อฟังบทอ่าน โจทย์ และเฉลยได้ · คีย์ลัด <kbd>1</kbd>–<kbd>4</kbd> เลือกคำตอบ, <kbd>Enter</kbd> ไปข้อถัดไป</p>
    </div>`;
  }

  function buildRuntime(config) {
    const data = state.data;
    let list = [];
    if (config.mode === 'paper') {
      const paper = data.papers.find((p) => p.id === config.paperId) || data.papers[0];
      const writing = [];
      let reading = [];
      for (const part of paper.parts) {
        const topicPool = data.questions.filter((x) => x.topic === part.topic);
        if (part.onePassage) {
          const passage = sample(data.passages, 1)[0];
          const pPool = topicPool.filter((x) => x.passageId === passage.id);
          reading = sample(pPool, part.count);
        } else {
          writing.push(...sample(topicPool, part.count));
        }
      }
      // Writing questions mixed together, then the reading passage block at the end
      list = [...shuffle(writing), ...reading];
    } else {
      const pool = data.questions.filter((x) => x.topic === config.topic);
      const n = config.count === 'all' ? pool.length : Math.min(Number(config.count) || 10, pool.length);
      list = sample(pool, n);
    }
    return list;
  }

  function toRuntime(list) {
    return list.map((question) => ({
      q: question,
      choices: shuffle(question.choices.map((text, i) => ({ text, isCorrect: i === question.answerIndex }))),
    }));
  }

  function startRuntime(list, config, title) {
    const q = state.quiz;
    q.config = { ...config };
    q.runtime = toRuntime(list);
    q.answers = new Array(q.runtime.length).fill(null);
    q.idx = 0;
    q.selected = null;
    q.answered = false;
    q.score = 0;
    q.phase = 'playing';
    q.runtimeTitle = title || describeConfig(config).title;
    q.lastPassage = null;
    q.passageOpen = true;
    q.startedAt = Date.now();
    renderQuiz();
    scrollToPanelTop();
  }

  function startQuiz(config) {
    if (!config) config = getSetupView().mode === 'paper'
      ? { mode: 'paper', paperId: state.quiz.paperId, topic: state.quiz.topic, count: state.quiz.count }
      : { mode: 'topic', topic: state.quiz.topic, count: state.quiz.count };
    const list = buildRuntime(config);
    if (!list.length) { toast('ยังไม่มีข้อสอบในชุดนี้'); return; }
    startRuntime(list, config, describeConfig(config).title);
  }

  function formatPrompt(text) {
    return esc(text).replace(/_{3,}/g, '<span class="blank" aria-label="ช่องว่าง">________</span>');
  }

  function topicBadgeClass(topic) {
    return ['vocab', 'sentences', 'connectors', 'reading'].includes(topic) ? topic : '';
  }

  function renderQuizPlay() {
    const qz = state.quiz;
    const total = qz.runtime.length;
    const current = qz.runtime[qz.idx];
    const q = current.q;
    const passage = q.passageId ? state.passageById.get(q.passageId) : null;
    if (passage && qz.lastPassage !== q.passageId) {
      qz.lastPassage = q.passageId;
      qz.passageOpen = true;
    }
    const topic = topicMeta(q.topic);
    const isVocab = q.topic === 'vocab';
    const letters = ['A', 'B', 'C', 'D'];
    const correctIndex = current.choices.findIndex((c) => c.isCorrect);

    const passageHtml = passage ? `
      <details class="passage-box" id="passageDetails"${qz.passageOpen ? ' open' : ''}>
        <summary>
          <span class="p-badge">Unseen Reading</span>
          <b lang="en" id="passageTitle">${esc(passage.title)}</b>
          <span class="p-thai">${esc(passage.thaiTitle)}</span>
          <span class="p-toggle">แตะเพื่อย่อ/ขยายบทอ่าน</span>
        </summary>
        <div class="passage-text">
          <div class="passage-tools no-print">
            <button type="button" class="read-btn sm" data-action="read-passage" data-read-key="passage:${esc(passage.id)}" data-label-start="อ่านบทอ่านให้ฟัง" data-label-stop="หยุดอ่าน" aria-label="อ่านบทอ่าน ${esc(passage.title)} ให้ฟัง" aria-pressed="false">${ICON_SPEAK}${ICON_STOP}<span class="read-label">อ่านบทอ่านให้ฟัง</span></button>
            <span class="passage-audio-note">เสียงอ่านภาษาอังกฤษ · กดพัก หยุด หรือเปลี่ยนความเร็วได้ที่แถบล่าง</span>
          </div>
          ${passage.text.split('\n\n').map((p, i) => `<p lang="en" data-p="${i}">${esc(p)}</p>`).join('')}
        </div>
      </details>` : '';

    const choicesHtml = current.choices.map((choice, i) => {
      let cls = '';
      let mark = '';
      if (qz.answered) {
        if (i === correctIndex) { cls = ' is-correct'; mark = '✓'; }
        else if (i === qz.selected) { cls = ' is-wrong'; mark = '✗'; }
        else { cls = ' is-muted'; }
      }
      return `<button type="button" class="choice${cls}" data-action="choose-choice" data-index="${i}"${qz.answered ? ' disabled' : ''} lang="en">
        <span class="letter">${letters[i]}</span>
        <span class="choice-text">${esc(choice.text)}</span>
        ${mark ? `<span class="choice-mark" aria-hidden="true">${mark}</span>` : ''}
      </button>`;
    }).join('');

    let explainHtml = '';
    if (qz.answered) {
      const isGood = qz.answers[qz.idx] && qz.answers[qz.idx].correct;
      explainHtml = `<div class="explain-box ${isGood ? 'is-good' : 'is-bad'}" role="status">
        <div class="explain-head">
          <span>${isGood ? '✓ ถูกต้อง' : '✗ ยังไม่ถูก'}</span><span>·</span><span>เฉลย: <span class="ans" lang="en">${esc(current.choices[correctIndex].text)}</span></span>
          <button type="button" class="read-btn xs explain-read no-print" data-action="read-explain" data-read-key="explain:${esc(q.id)}:${qz.idx}" data-label-start="อ่านเฉลย" data-label-stop="หยุดอ่าน" aria-label="อ่านเฉลยข้อนี้ให้ฟัง" aria-pressed="false">${ICON_SPEAK}${ICON_STOP}<span class="read-label">อ่านเฉลย</span></button>
        </div>
        <div>${esc(q.explanation)}</div>
      </div>`;
    }

    const progressPct = (qz.idx / total) * 100;
    return `<div class="quiz-stage">
      <div class="quiz-top">
        <div class="quiz-top-row">
          <span class="quiz-counter">ข้อ <b>${qz.idx + 1}</b> / ${total}</span>
          <span class="score-pill">คะแนน: <b>${qz.score}</b></span>
        </div>
        <div class="progress-track"><span class="progress-fill" style="width:${progressPct}%"></span></div>
        <div class="quiz-top-foot">
          <span class="quiz-title-mini">${esc(qz.runtimeTitle)}</span>
          <button type="button" class="text-btn" data-action="exit-quiz">ออกจากชุดนี้</button>
        </div>
      </div>
      ${passageHtml}
      <div class="q-card">
        <div class="q-badges">
          <span class="q-badge ${topicBadgeClass(q.topic)}">${esc(topic.th)}</span>
          <span class="q-sub">${esc(q.subtopic)}</span>
          <button type="button" class="read-btn sm q-read-btn no-print" data-action="read-question" data-read-key="question:${esc(q.id)}:${qz.idx}" data-label-start="อ่านโจทย์ให้ฟัง" data-label-stop="หยุดอ่าน" aria-label="อ่านคำถามและตัวเลือกข้อนี้ให้ฟัง" aria-pressed="false">${ICON_SPEAK}${ICON_STOP}<span class="read-label">อ่านโจทย์ให้ฟัง</span></button>
        </div>
        <div class="q-prompt" id="qPrompt"${isVocab ? ' lang="en"' : ''}>${formatPrompt(q.prompt)}</div>
        ${q.quote ? `<blockquote class="q-quote" id="qQuote" lang="en">${esc(q.quote)}</blockquote>` : ''}
        <div class="choice-list" role="group" aria-label="ตัวเลือก">${choicesHtml}</div>
        ${explainHtml}
        <div class="quiz-actions">
          <span class="quiz-kbd-hint">${qz.answered ? 'กด Enter เพื่อไปข้อถัดไป' : 'กด 1–4 เพื่อเลือกคำตอบ'}</span>
          ${qz.answered ? `<button type="button" class="btn primary" data-action="next-question">${qz.idx + 1 >= total ? 'ดูสรุปคะแนน →' : 'ข้อถัดไป →'}</button>` : ''}
        </div>
      </div>
    </div>`;
  }

  function readPassage() {
    const qz = state.quiz;
    const current = qz.runtime[qz.idx];
    const pid = current && current.q.passageId;
    if (!pid) { toast('ข้อนี้ไม่มีบทอ่านให้ฟัง'); return; }
    const key = `passage:${pid}`;
    if (isActiveReadKey(key)) { stopSpeech(); return; }
    const passage = state.passageById.get(pid);
    if (!passage) return;
    const details = $('#passageDetails');
    if (details && !details.open) { details.open = true; qz.passageOpen = true; }
    const segs = [];
    segs.push(...textToSegments(passage.title, { lang: 'en', hl: '#passageTitle' }));
    passage.text.split('\n\n').forEach((para, i) => {
      segs.push(...textToSegments(para, { lang: 'en', hl: `#passageDetails .passage-text p[data-p="${i}"]` }));
    });
    requestSpeech(`บทอ่าน · ${passage.title}`, segs, { key });
  }

  function readQuestion() {
    const qz = state.quiz;
    if (qz.phase !== 'playing') return;
    const current = qz.runtime[qz.idx];
    if (!current) return;
    const q = current.q;
    const key = `question:${q.id}:${qz.idx}`;
    if (isActiveReadKey(key)) { stopSpeech(); return; }
    const letters = ['A', 'B', 'C', 'D'];
    const segs = [];
    segs.push(...textToSegments(q.prompt, { hl: '#qPrompt' }));
    if (q.quote) segs.push(...textToSegments(q.quote, { hl: '#qQuote' }));
    current.choices.forEach((choice, i) => {
      segs.push(...textToSegments(`${letters[i]}. ${choice.text}`, { hl: `.choice[data-index="${i}"]` }));
    });
    if (!segs.length) { toast('ไม่มีข้อความให้อ่านในข้อนี้'); return; }
    requestSpeech(`โจทย์ข้อ ${qz.idx + 1}`, segs, { key });
  }

  function readExplanation() {
    const qz = state.quiz;
    const current = qz.runtime[qz.idx];
    if (!current || !qz.answered) return;
    const q = current.q;
    const key = `explain:${q.id}:${qz.idx}`;
    if (isActiveReadKey(key)) { stopSpeech(); return; }
    const correct = current.choices.find((c) => c.isCorrect);
    const segs = [];
    segs.push(...textToSegments('คำตอบที่ถูกคือ', { lang: 'th' }));
    if (correct) segs.push(...textToSegments(correct.text, { lang: 'en', hl: '.explain-box .ans' }));
    if (q.quote) segs.push(...textToSegments(q.quote, { hl: '#qQuote' }));
    if (q.explanation) segs.push(...textToSegments(q.explanation));
    requestSpeech(`เฉลยข้อ ${qz.idx + 1}`, segs, { key });
  }

  function readReviewItem(idx) {
    const qz = state.quiz;
    const current = qz.runtime[idx];
    const ans = qz.answers[idx];
    if (!current || !ans) return;
    const key = `review:${idx}`;
    if (isActiveReadKey(key)) { stopSpeech(); return; }
    const q = current.q;
    const itemEl = document.querySelector(`.review-item[data-review="${idx}"]`);
    if (itemEl && !itemEl.open) itemEl.open = true;
    const segs = [];
    segs.push(...textToSegments(q.prompt));
    if (q.quote) segs.push(...textToSegments(q.quote));
    segs.push(...textToSegments('คำตอบที่ถูกคือ', { lang: 'th' }));
    const correct = current.choices[ans.correctIndex];
    if (correct) segs.push(...textToSegments(correct.text, { lang: 'en' }));
    if (q.explanation) segs.push(...textToSegments(q.explanation));
    requestSpeech(`ทบทวนข้อ ${idx + 1}`, segs, { key });
  }

  function chooseAnswer(index) {
    const qz = state.quiz;
    if (qz.phase !== 'playing' || qz.answered) return;
    const current = qz.runtime[qz.idx];
    if (!current || index < 0 || index >= current.choices.length) return;
    const chosen = current.choices[index];
    const correctIndex = current.choices.findIndex((c) => c.isCorrect);
    qz.selected = index;
    qz.answered = true;
    qz.answers[qz.idx] = { chosenIndex: index, correctIndex, correct: chosen.isCorrect };
    if (chosen.isCorrect) qz.score++;
    renderQuiz();
    if (document.activeElement && typeof document.activeElement.blur === 'function') document.activeElement.blur();
  }

  function nextQuestion() {
    const qz = state.quiz;
    if (qz.phase !== 'playing' || !qz.answered) return;
    if (qz.idx + 1 >= qz.runtime.length) {
      qz.phase = 'result';
      renderQuiz();
      scrollToPanelTop();
      return;
    }
    qz.idx++;
    qz.selected = null;
    qz.answered = false;
    renderQuiz();
    scrollToPanelTop();
  }

  function finishToSetup() {
    const qz = state.quiz;
    qz.phase = 'setup';
    qz.runtime = [];
    qz.answers = [];
    qz.idx = 0;
    qz.selected = null;
    qz.answered = false;
    qz.score = 0;
    qz.lastPassage = null;
    renderQuiz();
    scrollToPanelTop();
  }

  function retryWrong() {
    const qz = state.quiz;
    const wrong = qz.runtime.filter((r, i) => qz.answers[i] && !qz.answers[i].correct).map((r) => r.q);
    if (!wrong.length) return;
    const title = `ทบทวนข้อที่ผิด · ${describeConfig(qz.config).title}`;
    startRuntime(wrong, qz.config, title);
  }

  function renderQuizResult() {
    const qz = state.quiz;
    const total = qz.runtime.length;
    const score = qz.runtime.reduce((sum, _r, i) => sum + (qz.answers[i] && qz.answers[i].correct ? 1 : 0), 0);
    const pct = total ? Math.round((score / total) * 100) : 0;
    const cfg = describeConfig(qz.config);

    let headline;
    if (pct >= 80) headline = 'พร้อมสอบมาก! เก็บรายละเอียดจากข้อที่พลาดแล้วไปพักได้เลย';
    else if (pct >= 60) headline = 'พื้นฐานแน่นแล้ว! ทวนข้อที่พลาดอีกครั้งจะช่วยดันคะแนนขึ้น';
    else if (pct >= 40) headline = 'ผ่านครึ่งมาแล้ว! โฟกัสหัวข้อแถบสีส้มด้านล่างก่อนสอบ';
    else headline = 'ยังมีเวลาเก็บเพิ่ม! เริ่มจากแฟลชการ์ดและสรุปก่อน แล้วกลับมาลองใหม่';

    let pointsHtml;
    if (total === 20) {
      pointsHtml = `<div class="result-points"><b>${fmtPoint(score / 2)} / 10</b> คะแนนตามแนวข้อสอบ (20 ข้อ ÷ 2)</div>`;
    } else {
      const scaled = total ? fmtPoint((score / total) * 10) : '0';
      pointsHtml = `<div class="result-points"><b>${score} / ${total} ข้อ</b> ร้อยละ ${pct} · ถ้าคิดเป็น 10 คะแนน = ${scaled}</div>`;
    }

    // breakdown by subtopic
    const groups = new Map();
    qz.runtime.forEach((r, i) => {
      const key = r.q.subtopic;
      if (!groups.has(key)) groups.set(key, { label: key, total: 0, correct: 0 });
      const g = groups.get(key);
      g.total++;
      if (qz.answers[i] && qz.answers[i].correct) g.correct++;
    });
    const bdRows = [...groups.values()].sort((a, b) => (a.correct / a.total) - (b.correct / b.total) || b.total - a.total);
    const weakCount = bdRows.filter((g) => g.correct / g.total < 0.6).length;
    const bdHtml = bdRows.map((g) => {
      const gpct = Math.round((g.correct / g.total) * 100);
      const weak = gpct < 60;
      return `<div class="bd-row${weak ? ' is-weak' : ''}">
        <div class="bd-label">${esc(g.label)}${weak ? '<span class="weak-tag">ควรทบทวน</span>' : ''}</div>
        <div class="bd-score">${g.correct}/${g.total} · ${gpct}%</div>
        <div class="bd-track"><span class="bd-fill" style="width:${gpct}%"></span></div>
      </div>`;
    }).join('');

    const wrong = qz.runtime.map((r, i) => ({ r, i, a: qz.answers[i] })).filter((x) => x.a && !x.a.correct);
    const reviewHtml = wrong.length
      ? `<div class="review-list">${wrong.map(({ r, i, a }) => {
          const q = r.q;
          return `<details class="review-item" data-review="${i}">
            <summary>
              <span class="review-meta">ข้อ ${i + 1} · ${esc(q.subtopic)}</span>
              <span class="review-q"${q.topic === 'vocab' ? ' lang="en"' : ''}>${formatPrompt(q.prompt)}</span>
              <span class="review-answers">
                <span class="your">ตอบ: <span lang="en">${esc(r.choices[a.chosenIndex].text)}</span></span>
                <span class="right">เฉลย: <span lang="en">${esc(r.choices[a.correctIndex].text)}</span></span>
              </span>
            </summary>
            <div class="review-body">
              <button type="button" class="read-btn xs review-read no-print" data-action="read-review" data-idx="${i}" data-read-key="review:${i}" data-label-start="อ่านเฉลยข้อนี้" data-label-stop="หยุดอ่าน" aria-label="อ่านโจทย์และเฉลยข้อ ${i + 1} ให้ฟัง" aria-pressed="false">${ICON_SPEAK}${ICON_STOP}<span class="read-label">อ่านเฉลยข้อนี้</span></button>
              ${q.quote ? `<div class="r-quote" lang="en">${esc(q.quote)}</div>` : ''}
              <div class="r-exp">${esc(q.explanation)}</div>
            </div>
          </details>`;
        }).join('')}</div>`
      : `<div class="result-empty">เยี่ยมมาก! ไม่มีข้อที่ตอบผิดในชุดนี้ ลองทำชุดใหม่หรือเปลี่ยนไปทำ Paper อื่นเพื่อเก็บความมั่นใจเพิ่มได้เลย</div>`;

    return `<div class="result-wrap">
      <div class="result-hero">
        <div>
          <div class="result-kicker">สรุปคะแนน · ${esc(qz.runtimeTitle)}</div>
          <h3 class="result-title">${headline}</h3>
          <p class="result-sub">${esc(cfg.title)} · ตอบถูก ${score} จาก ${total} ข้อ (ร้อยละ ${pct})${weakCount ? ` · มี ${weakCount} หัวข้อที่ควรทบทวน` : ' · ทุกหัวข้อผ่านเกณฑ์ 60%'}</p>
          ${pointsHtml}
        </div>
        <div class="score-ring" style="--p:${pct}" role="img" aria-label="ตอบถูก ${score} จาก ${total} ข้อ ร้อยละ ${pct}">
          <div class="score-ring-inner"><b>${score}/${total}</b><span>${pct}%</span></div>
        </div>
      </div>
      <div class="result-grid">
        <section class="result-card" aria-label="สรุปตามหัวข้อ">
          <h3>ความแม่นยำรายหัวข้อ</h3>
          <div class="bd-list">${bdHtml}</div>
          <p class="bd-note">แถบสีส้มและป้าย “ควรทบทวน” คือหัวข้อที่ทำได้ต่ำกว่า 60% · กลับไปอ่านสรุปหรือทบทวนแฟลชการ์ดในหัวข้อนั้นก่อนสอบ</p>
        </section>
        <section class="result-card" aria-label="ทบทวนข้อที่ตอบผิด">
          <h3>ทบทวนข้อที่ตอบผิด ${wrong.length ? `<span class="meta-pill">${wrong.length} ข้อ</span>` : ''}</h3>
          ${reviewHtml}
        </section>
      </div>
      <div class="result-actions">
        ${wrong.length ? `<button type="button" class="btn primary" data-action="retry-wrong">ทบทวนข้อที่ผิด (${wrong.length} ข้อ)</button>` : ''}
        <button type="button" class="btn ${wrong.length ? 'navy' : 'primary'}" data-action="new-quiz">ทำชุดใหม่</button>
        <button type="button" class="btn ghost" data-action="change-setup">เปลี่ยนชุดข้อสอบ</button>
      </div>
    </div>`;
  }

  function setQuizPreset(paperId) {
    const paper = state.data.papers.find((p) => p.id === paperId);
    if (!paper) return;
    const q = state.quiz;
    q.mode = 'paper';
    q.paperId = paper.id;
    q.count = paper.count;
    q.phase = 'setup';
    q.runtime = [];
    q.answers = [];
    q.idx = 0;
    q.selected = null;
    q.answered = false;
    q.score = 0;
    q.lastPassage = null;
    renderQuiz();
  }

  /* ------------------------------------------------------------
     Matching game
     ------------------------------------------------------------ */
  const MATCH_FILTERS = ['vocab', 'core', 'extra', 'story', 'writing'];

  function renderMatchFilters() {
    const m = state.match;
    $('#matchFilters').innerHTML = MATCH_FILTERS.map((key) => {
      const set = state.data.matchSets[key];
      if (!set) return '';
      const active = m.filter === key;
      return `<button type="button" class="chip${active ? ' is-active' : ''}" data-action="match-filter" data-filter="${key}" aria-pressed="${active}">${esc(set.label)} <span class="count">${set.items.length}</span></button>`;
    }).join('');
    $$('#matchSize button').forEach((b) => b.classList.toggle('is-active', Number(b.dataset.size) === m.size));
  }

  function currentMatchElapsed() {
    const m = state.match;
    return m.elapsedMs + (m.runningSince ? Date.now() - m.runningSince : 0);
  }

  function updateMatchTime() {
    const el = $('#matchTime');
    if (el) el.textContent = formatClock(currentMatchElapsed());
  }

  function startMatchTicking() {
    const m = state.match;
    if (m.runningSince || m.done) return;
    m.runningSince = Date.now();
    clearInterval(m.timerId);
    m.timerId = setInterval(() => {
      if (state.match.done) return;
      updateMatchTime();
    }, 200);
    updateMatchTime();
  }

  function pauseMatchTicking() {
    const m = state.match;
    if (!m) return;
    if (m.runningSince) {
      m.elapsedMs += Date.now() - m.runningSince;
      m.runningSince = null;
    }
    if (m.timerId) {
      clearInterval(m.timerId);
      m.timerId = null;
    }
    updateMatchTime();
  }

  function resumeMatchIfNeeded() {
    const m = state.match;
    if (m.hasStarted && !m.done && !m.runningSince) startMatchTicking();
  }

  function updateMatchStats() {
    const m = state.match;
    const total = m.pairs.length;
    const done = m.matched.size;
    const setDone = $('#matchDone'); if (setDone) setDone.textContent = String(done);
    const setTotal = $('#matchTotal'); if (setTotal) setTotal.textContent = String(total);
    const setMistakes = $('#matchMistakes'); if (setMistakes) setMistakes.textContent = String(m.mistakes);
    const bar = $('#matchProgressBar'); if (bar) bar.style.width = total ? `${(done / total) * 100}%` : '0%';
    updateMatchTime();
  }

  function renderMatchBoard() {
    const m = state.match;
    const col = (side) => {
      const order = side === 'left' ? m.leftOrder : m.rightOrder;
      return `<div class="match-col" role="group" aria-label="${side === 'left' ? 'คำศัพท์หรือหลักไวยากรณ์' : 'ความหมาย'}">${order.map((item) => {
        const isMatched = m.matched.has(item.id);
        const isPicked = !!(m.picked && m.picked.id === item.id && m.picked.side === side);
        const isWrong = m.wrongFlash.some((w) => w.id === item.id && w.side === side);
        const text = side === 'left' ? item.left : item.right;
        return `<button type="button" class="match-btn ${side}${isMatched ? ' is-matched' : ''}${isPicked ? ' is-picked' : ''}${isWrong ? ' is-wrong' : ''}" data-action="match-pick" data-side="${side}" data-id="${esc(item.id)}"${isMatched ? ' disabled' : ''} aria-pressed="${isPicked}"${side === 'left' ? ' lang="en"' : ''}>${esc(text)}</button>`;
      }).join('')}</div>`;
    };
    $('#matchBoard').innerHTML = col('left') + col('right');
  }

  function announceMatch(msg) {
    const live = $('#matchLive');
    if (live) live.textContent = msg;
  }

  function newMatchRound() {
    const m = state.match;
    pauseMatchTicking();
    m.roundSeq++;
    const set = state.data.matchSets[m.filter] || state.data.matchSets.vocab;
    const size = Math.min(m.size, set.items.length);
    const pairs = sample(set.items, size);
    m.pairs = pairs;
    m.leftOrder = shuffle(pairs);
    m.rightOrder = shuffle(pairs);
    m.picked = null;
    m.matched = new Set();
    m.wrongFlash = [];
    m.mistakes = 0;
    m.elapsedMs = 0;
    m.runningSince = null;
    m.done = false;
    m.locked = false;
    m.hasStarted = false;
    const result = $('#matchResult');
    if (result) result.innerHTML = '';
    renderMatchBoard();
    updateMatchStats();
    announceMatch('เริ่มรอบใหม่ เลือกการ์ดเพื่อเริ่มจับคู่');
  }

  function setMatchFilter(key) {
    if (!MATCH_FILTERS.includes(key)) key = 'vocab';
    state.match.filter = key;
    renderMatchFilters();
    newMatchRound();
  }

  function renderMatchFinish() {
    const m = state.match;
    const elapsed = currentMatchElapsed();
    const accuracy = m.pairs.length ? Math.round((m.pairs.length / (m.pairs.length + m.mistakes)) * 100) : 100;
    $('#matchResult').innerHTML = `<div class="match-finish">
      <div><b>จับคู่ครบแล้ว!</b><span>ใช้เวลา ${formatClock(elapsed)} · ผิดพลาด ${m.mistakes} ครั้ง · ความแม่นยำ ${accuracy}%</span></div>
      <button type="button" class="btn primary" data-action="match-new">เล่นชุดใหม่อีกครั้ง</button>
    </div>`;
  }

  function onMatchPick(side, id) {
    const m = state.match;
    if (m.locked || m.done || m.matched.has(id)) return;
    if (!m.hasStarted) {
      m.hasStarted = true;
      startMatchTicking();
    }
    if (!m.picked) {
      m.picked = { side, id };
      renderMatchBoard();
      announceMatch('เลือกแล้ว ไปเลือกคู่ที่ตรงกันอีกฝั่ง');
      return;
    }
    if (m.picked.side === side) {
      m.picked = m.picked.id === id ? null : { side, id };
      renderMatchBoard();
      return;
    }
    // opposite side: check whether both cards share the same pair id
    if (m.picked.id === id) {
      m.matched.add(id);
      m.picked = null;
      renderMatchBoard();
      updateMatchStats();
      if (m.matched.size === m.pairs.length) {
        m.done = true;
        pauseMatchTicking();
        updateMatchStats();
        renderMatchFinish();
        announceMatch(`จับคู่ครบแล้ว ใช้เวลา ${formatClock(currentMatchElapsed())} ผิดพลาด ${m.mistakes} ครั้ง`);
      } else {
        announceMatch(`จับคู่ถูก ครบ ${m.matched.size} จาก ${m.pairs.length} คู่`);
      }
      return;
    }
    // wrong pair: flash red briefly, then clear
    m.mistakes++;
    const wrongPair = [{ ...m.picked }, { side, id }];
    m.picked = null;
    m.wrongFlash = wrongPair;
    m.locked = true;
    const seq = m.roundSeq;
    renderMatchBoard();
    updateMatchStats();
    announceMatch('ยังไม่ถูก ลองเลือกใหม่อีกครั้ง');
    setTimeout(() => {
      if (state.match.roundSeq !== seq) return;
      state.match.wrongFlash = [];
      state.match.locked = false;
      renderMatchBoard();
    }, 560);
  }

  /* ------------------------------------------------------------
     Event wiring
     ------------------------------------------------------------ */
  function bindEvents() {
    // top tabs
    $$('.tab').forEach((btn) => btn.addEventListener('click', () => showTab(btn.dataset.tab)));
    $$('[data-tab-link]').forEach((link) => link.addEventListener('click', (e) => {
      e.preventDefault();
      showTab(link.dataset.tabLink || 'summary');
    }));

    // delegated clicks on document
    document.addEventListener('click', (e) => {
      const goto = e.target.closest('[data-goto]');
      if (goto) {
        const target = goto.dataset.goto;
        if (goto.dataset.quizPreset) setQuizPreset(goto.dataset.quizPreset);
        if (goto.dataset.deckPreset) setCardFilter(goto.dataset.deckPreset);
        if (goto.dataset.matchPreset) setMatchFilter(goto.dataset.matchPreset);
        if (TABS.includes(target)) showTab(target);
      }
    });

    // shared reader bar
    $('#readerToggle').addEventListener('click', (e) => { toggleReader(); e.currentTarget.blur(); });
    $('#readerStop').addEventListener('click', (e) => { stopSpeech(); e.currentTarget.blur(); });
    $('#readerRate').addEventListener('click', (e) => { cycleRate(); e.currentTarget.blur(); });

    // summary read-aloud + glossary
    $('#summaryRoot').addEventListener('click', (e) => {
      const secBtn = e.target.closest('[data-read-section]');
      if (secBtn) { readSummarySection(secBtn.dataset.readSection); return; }
      const wordBtn = e.target.closest('[data-read-word]');
      if (wordBtn) { readVocabWord(wordBtn.dataset.readWord, wordBtn.dataset.cardId); return; }
      if (e.target.closest('[data-glossary-read]')) readGlossaryList();
    });

    // summary nav + print
    $('#summaryNav').addEventListener('click', (e) => {
      const btn = e.target.closest('[data-sum-target]');
      if (!btn) return;
      const target = document.getElementById(btn.dataset.sumTarget);
      if (target) target.scrollIntoView({ behavior: reduceMotion() ? 'auto' : 'smooth', block: 'start' });
    });
    $('#printSummary').addEventListener('click', () => {
      const input = $('#glossarySearch');
      if (input && input.value) { input.value = ''; filterGlossary(); }
      window.print();
    });
    window.addEventListener('beforeprint', () => {
      const input = $('#glossarySearch');
      if (input && input.value) { input.value = ''; filterGlossary(); }
      $$('details').forEach((d) => { d.dataset.wasOpen = d.open ? '1' : '0'; });
    });
    window.addEventListener('afterprint', () => {
      $$('details').forEach((d) => { if (d.dataset.wasOpen === '0') d.open = false; });
    });
    let navTick = false;
    window.addEventListener('scroll', () => {
      if (navTick) return;
      navTick = true;
      requestAnimationFrame(() => { navTick = false; updateSummaryNav(); });
    }, { passive: true });

    // flashcard filters + controls
    $('#cardFilters').addEventListener('click', (e) => {
      const btn = e.target.closest('[data-card-filter]');
      if (!btn) return;
      setCardFilter(btn.dataset.cardFilter);
      btn.blur();
    });
    $('#flashcardStage').addEventListener('click', (e) => {
      const audioBtn = e.target.closest('[data-fc-read]');
      if (audioBtn) {
        const card = currentCard();
        if (card) {
          if (audioBtn.dataset.fcRead === 'back') readCardBack(card);
          else readCardFront(card);
        }
        return;
      }
      if (e.target.closest('#fcCard')) toggleFlip();
    });
    $('#cardFlip').addEventListener('click', (e) => { toggleFlip(); e.currentTarget.blur(); });
    $('#cardPrev').addEventListener('click', (e) => { goCard(-1); e.currentTarget.blur(); });
    $('#cardNext').addEventListener('click', (e) => { goCard(1); e.currentTarget.blur(); });
    $('#cardHintBtn').addEventListener('click', (e) => {
      const card = currentCard();
      if (!card) return;
      state.cards.hint = !state.cards.hint;
      $('#cardHintBtn').textContent = state.cards.hint ? 'ซ่อนคำใบ้' : 'ดูคำใบ้';
      const hintText = $('#cardHintText');
      hintText.textContent = state.cards.hint ? card.hint : 'อยากได้ตัวช่วย? ดูชนิดคำหรือตัวอักษรแรก';
      hintText.classList.toggle('is-shown', state.cards.hint);
      e.currentTarget.blur();
    });
    $('#cardShuffle').addEventListener('click', (e) => { shuffleCards(); e.currentTarget.blur(); });
    $('#cardReset').addEventListener('click', (e) => {
      setCardFilter(state.cards.filter);
      e.currentTarget.blur();
      toast('เริ่มทบทวนจากใบแรกแล้ว');
    });

    // quiz
    const quizRoot = $('#quizRoot');
    quizRoot.addEventListener('click', (e) => {
      const btn = e.target.closest('[data-action]');
      if (!btn) return;
      const action = btn.dataset.action;
      const q = state.quiz;
      if (action === 'select-paper') {
        const paper = state.data.papers.find((p) => p.id === btn.dataset.paper);
        if (paper) { q.mode = 'paper'; q.paperId = paper.id; q.count = paper.count; renderQuiz(); }
      } else if (action === 'select-topic') {
        const topic = btn.dataset.topic;
        if (state.data.topics.some((t) => t.id === topic)) {
          q.mode = 'topic'; q.topic = topic;
          const counts = state.data.meta.practiceCounts[topic] || [10];
          if (!counts.map(String).includes(String(q.count))) q.count = counts[0];
          renderQuiz();
        }
      } else if (action === 'select-count') {
        const val = btn.dataset.count;
        q.count = val === 'all' ? 'all' : Number(val);
        renderQuiz();
      } else if (action === 'start-quiz') {
        const view = getSetupView();
        const config = view.mode === 'paper'
          ? { mode: 'paper', paperId: q.paperId, topic: q.topic, count: q.count }
          : { mode: 'topic', topic: q.topic, count: q.count };
        startQuiz(config);
      } else if (action === 'choose-choice') {
        chooseAnswer(Number(btn.dataset.index));
      } else if (action === 'read-passage') {
        readPassage();
      } else if (action === 'read-question') {
        readQuestion();
      } else if (action === 'read-explain') {
        readExplanation();
      } else if (action === 'read-review') {
        readReviewItem(Number(btn.dataset.idx));
      } else if (action === 'next-question') {
        nextQuestion();
      } else if (action === 'exit-quiz') {
        finishToSetup();
      } else if (action === 'retry-wrong') {
        retryWrong();
      } else if (action === 'new-quiz') {
        startQuiz(q.config);
      } else if (action === 'change-setup') {
        finishToSetup();
      }
      if (document.activeElement && document.activeElement !== document.body && typeof document.activeElement.blur === 'function') {
        document.activeElement.blur();
      }
    });
    quizRoot.addEventListener('toggle', (e) => {
      const target = e.target;
      if (!target) return;
      if (target.id === 'passageDetails') {
        state.quiz.passageOpen = target.open;
        if (!target.open) {
          const current = state.quiz.runtime[state.quiz.idx];
          const pid = current && current.q.passageId;
          if (pid && isActiveReadKey(`passage:${pid}`)) stopSpeech();
        }
      }
      if (target.classList && target.classList.contains('review-item') && !target.open) {
        const idx = target.dataset.review;
        if (idx != null && isActiveReadKey(`review:${idx}`)) stopSpeech();
      }
    }, true);

    // matching
    const matchPanel = $('#panel-match');
    matchPanel.addEventListener('click', (e) => {
      const btn = e.target.closest('[data-action]');
      if (!btn) return;
      const action = btn.dataset.action;
      if (action === 'match-filter') setMatchFilter(btn.dataset.filter);
      else if (action === 'match-pick') onMatchPick(btn.dataset.side, btn.dataset.id);
      else if (action === 'match-new') {
        newMatchRound();
        if (document.activeElement && typeof document.activeElement.blur === 'function') document.activeElement.blur();
      }
    });
    $('#matchSize').addEventListener('click', (e) => {
      const btn = e.target.closest('button[data-size]');
      if (!btn) return;
      const size = Number(btn.dataset.size);
      if (size !== 6 && size !== 8) return;
      state.match.size = size;
      renderMatchFilters();
      newMatchRound();
      btn.blur();
    });
    $('#matchNew').addEventListener('click', (e) => { newMatchRound(); e.currentTarget.blur(); });

    // keyboard shortcuts
    document.addEventListener('keydown', (e) => {
      if (e.metaKey || e.ctrlKey || e.altKey) return;
      const tag = (e.target && e.target.tagName ? e.target.tagName : '').toLowerCase();
      if (['input', 'textarea', 'select'].includes(tag)) return;

      if (state.tab === 'cards') {
        if (e.key === ' ' || e.key === 'Spacebar') {
          if (tag === 'button' || tag === 'a') return;
          e.preventDefault();
          toggleFlip();
        } else if (e.key === 'Enter') {
          if (tag === 'button' || tag === 'a') return;
          e.preventDefault();
          toggleFlip();
        } else if (e.key === 'ArrowLeft') {
          e.preventDefault();
          goCard(-1);
        } else if (e.key === 'ArrowRight') {
          e.preventDefault();
          goCard(1);
        }
      } else if (state.tab === 'quiz' && state.quiz.phase === 'playing') {
        if (['1', '2', '3', '4'].includes(e.key) && !state.quiz.answered) {
          if (tag === 'button' && e.target.closest('[data-action="exit-quiz"], [data-action="change-setup"]')) return;
          e.preventDefault();
          chooseAnswer(Number(e.key) - 1);
        } else if (e.key === 'Enter' && state.quiz.answered) {
          if (tag === 'button' || tag === 'a') return;
          e.preventDefault();
          nextQuestion();
        }
      }
    });
  }

  /* ------------------------------------------------------------
     Boot
     ------------------------------------------------------------ */
  async function boot() {
    try {
      const res = await fetch('assets/data.json', { cache: 'no-store' });
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      state.data = await res.json();
    } catch (err) {
      $('#loadError').hidden = false;
      $('#loadError').innerHTML = '<b>โหลดข้อมูลไม่สำเร็จ</b><p>ลองรีเฟรชหน้านี้อีกครั้ง ถ้ายังขึ้นแบบเดิม ให้ตรวจว่าอินเทอร์เน็ตพร้อมและเปิดผ่านลิงก์ของเว็บนี้</p>';
      return;
    }

    const data = state.data;
    data.flashcards.forEach((c) => state.cardById.set(c.id, c));
    data.passages.forEach((p) => state.passageById.set(p.id, p));
    const counts = data.meta.counts;
    const setHero = (id, val) => { const el = $(id); if (el) el.textContent = String(val); };
    setHero('#heroQCount', counts.questions);
    setHero('#heroCardCount', counts.flashcards);
    setHero('#heroPairCount', counts.matchPairs);

    // initial state from URL hash
    let initialTab = 'summary';
    try {
      const h = (location.hash || '').replace('#', '');
      if (TABS.includes(h)) initialTab = h;
    } catch (err) { /* ignore */ }

    initSpeech();

    // initial flashcard deck
    setCardFilter('vocab', { render: false });
    renderSummary();
    renderQuiz();
    renderMatchFilters();
    newMatchRound();
    bindEvents();
    showTab(initialTab, { push: false, scroll: false });
    renderFlashcard();
  }

  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', boot);
  else boot();
})();
