// Boxing timer core: pure logic, no DOM. Loaded as a classic script in the
// browser (exposes globalThis.BoxingCore) and through node:vm in tests.
(function (root) {
  'use strict';

  const MODES = {
    bag: {
      label: 'Груша',
      defaults: { rounds: 6, work: 180, rest: 60, callEvery: 8 },
      calls: [
        'Раз-два',
        'Раз-два-три',
        'Джеб, джеб, прямой',
        'Боковой, апперкот',
        'Двойка, уклон, двойка',
        'Апперкот, боковой, прямой',
        'Серия в корпус',
        'Нырок, боковой',
        'Джеб в корпус, прямой в голову',
        'Работай на скорость!',
        'Двигайся! Ноги!',
        'Мощные одиночные!'
      ]
    },
    pairs: {
      label: 'Работа в парах',
      defaults: { rounds: 4, work: 180, rest: 60, callEvery: 0 },
      calls: [
        'Первый номер атакует, второй защищается',
        'Второй номер атакует, первый защищается',
        'Только джеб',
        'Атака и контратака',
        'Ближний бой',
        'Работа у канатов',
        'Вольный бой'
      ]
    },
    func: {
      label: 'Функционалка',
      defaults: { rounds: 5, work: 60, rest: 30, callEvery: 0 },
      calls: [
        'Бёрпи',
        'Скакалка',
        'Отжимания',
        'Выпрыгивания из приседа',
        'Скалолаз',
        'Планка',
        'Выпады',
        'Бой с тенью с гантелями'
      ]
    }
  };

  const DEFAULT_PHRASES = {
    prep: 'Приготовиться',
    start: 'Руки выше! Пора работать!',
    ten: 'Добей его!',
    end: 'Стоп! Отдых.',
    restTen: 'Десять секунд. Приготовиться.',
    finish: 'Тренировка окончена. Красавчик!'
  };

  function defaultBlock(mode) {
    const m = MODES[mode];
    if (!m) throw new Error('Unknown mode: ' + mode);
    return Object.assign({ mode: mode }, m.defaults, { calls: m.calls.slice() });
  }

  function toInt(v, min) {
    const n = Math.floor(Number(v));
    return Number.isFinite(n) && n >= min ? n : min;
  }

  // Turns a program (list of blocks) into a flat list of timed segments.
  function buildTimeline(blocks, prepSec) {
    const segs = [];
    const prep = toInt(prepSec, 0);
    if (prep > 0) segs.push({ type: 'prep', duration: prep });

    const valid = blocks.filter(function (b) {
      return MODES[b.mode] && toInt(b.rounds, 0) > 0 && toInt(b.work, 0) > 0;
    });

    valid.forEach(function (b, bi) {
      const rounds = toInt(b.rounds, 1);
      const calls = (b.calls || []).map(function (s) { return String(s).trim(); }).filter(Boolean);
      for (let r = 1; r <= rounds; r++) {
        const lastOfBlock = r === rounds;
        const lastOverall = lastOfBlock && bi === valid.length - 1;
        segs.push({
          type: 'work',
          duration: toInt(b.work, 1),
          mode: b.mode,
          blockIndex: bi,
          blockCount: valid.length,
          round: r,
          rounds: rounds,
          // Pairs and functional rounds get one task each, rotating.
          task: b.mode !== 'bag' && calls.length ? calls[(r - 1) % calls.length] : '',
          calls: b.mode === 'bag' ? calls : [],
          callEvery: b.mode === 'bag' ? Math.max(0, toInt(b.callEvery, 0)) : 0,
          isLast: lastOverall
        });
        const rest = toInt(b.rest, 0);
        if (!lastOverall && rest > 0) {
          const next = lastOfBlock ? valid[bi + 1] : b;
          segs.push({
            type: 'rest',
            duration: rest,
            blockIndex: bi,
            nextMode: next.mode,
            nextBlock: lastOfBlock
          });
        }
      }
    });
    return segs;
  }

  function crossed(prev, now, t) {
    return prev > t && now <= t;
  }

  // Events to fire while remaining time moves from prevRem to rem (seconds).
  function segmentEvents(seg, prevRem, rem) {
    const ev = [];
    if (seg.type === 'work') {
      if (seg.callEvery >= 3 && seg.calls && seg.calls.length) {
        const a = seg.duration - prevRem;
        const b = seg.duration - rem;
        const first = Math.floor(a / seg.callEvery) + 1;
        for (let k = first; k * seg.callEvery <= b; k++) {
          const at = k * seg.callEvery;
          // Keep the last 12 seconds free for the ten-second call.
          if (seg.duration - at > 12) ev.push({ type: 'call', index: k - 1 });
        }
      }
      if (seg.duration > 20 && crossed(prevRem, rem, 10)) ev.push({ type: 'ten' });
    } else {
      if (seg.duration > 15 && crossed(prevRem, rem, 10)) ev.push({ type: 'restTen' });
      [3, 2, 1].forEach(function (t) {
        if (seg.duration > t && crossed(prevRem, rem, t)) ev.push({ type: 'beep', n: t });
      });
    }
    return ev;
  }

  function totalSeconds(segs) {
    return segs.reduce(function (s, x) { return s + x.duration; }, 0);
  }

  function formatTime(sec) {
    const s = Math.max(0, Math.ceil(sec));
    const m = Math.floor(s / 60);
    const r = s % 60;
    return m + ':' + (r < 10 ? '0' : '') + r;
  }

  root.BoxingCore = {
    MODES: MODES,
    DEFAULT_PHRASES: DEFAULT_PHRASES,
    defaultBlock: defaultBlock,
    buildTimeline: buildTimeline,
    segmentEvents: segmentEvents,
    totalSeconds: totalSeconds,
    formatTime: formatTime
  };
})(typeof globalThis !== 'undefined' ? globalThis : this);
