'use strict';
// Pure game rules. The UI supplies a monotonic clock and random source.
const QuizEngine = (() => {
  const rounds = [
    { name: 'Хоукинс · архив', seconds: [0, 20, 30, 45], multiplier: 1 },
    { name: 'Перехват · блиц', seconds: [0, 12, 18, 25], multiplier: 1 },
    { name: 'Изнанка · финал', seconds: [0, 20, 30, 45], multiplier: 2 },
    { name: 'Последний сигнал · тай-брейк', seconds: [0, 15, 20, 30], multiplier: 1 }
  ];
  function shuffle(items, random = Math.random) {
    const a = [...items];
    for (let i = a.length - 1; i > 0; i--) {
      const j = Math.floor(random() * (i + 1)); [a[i], a[j]] = [a[j], a[i]];
    }
    return a;
  }
  function create(bank, config, random = Math.random) {
    const { names, length, seasons, difficulty = 0, timed = true } = config;
    if (![1, 2].includes(names.length) || !Number.isInteger(length) || length < 3) throw Error('Некорректные настройки игры.');
    const ids = new Set();
    const pool = bank.filter(q => {
      if (ids.has(q.id)) throw Error('В базе обнаружен повторяющийся идентификатор.');
      ids.add(q.id); return seasons.includes(q.s) && (!difficulty || q.d === difficulty);
    });
    const groups = [1, 2, 3].map(d => shuffle(pool.filter(q => q.d === d), random));
    const n = names.length;
    const capacity = groups.reduce((s, g) => s + Math.floor(g.length / n), 0);
    if (capacity < length) throw Error(`Доступно ${capacity} вопросов на игрока. Сократи игру или расширь выбор сезонов и сложности.`);
    const queue = [];
    for (let turn = 0; turn < length; turn++) {
      const group = shuffle(groups.filter(g => g.length >= n), random)[0];
      const round = Math.min(2, Math.floor(turn * 3 / length));
      for (let p = 0; p < n; p++) queue.push({ q: group.pop(), p, turn, round });
    }
    return { players: names.map((name, i) => ({ name: name.trim() || `Игрок ${i + 1}`, score: 0, streak: 0, right: 0, total: 0 })),
      length, timed, queue, reserves: groups, i: 0, active: null, log: [], tiePairs: 0, done: false };
  }
  function begin(g, now) {
    if (g.done || g.active) throw Error('Ход недоступен.');
    const t = g.queue[g.i];
    const rule = rounds[t.round], limit = rule.seconds[t.q.d];
    g.active = { ...t, limit, remaining: limit, deadline: now + limit * 1000, paused: false, locked: false };
    return g.active;
  }
  function remaining(g, now) {
    const a = g.active;
    if (g.timed && !a.paused && !a.locked) a.remaining = Math.max(0, (a.deadline - now) / 1000);
    return a.remaining;
  }
  function pause(g, now) {
    const a = g.active;
    if (!a || a.locked || a.paused) return false;
    remaining(g, now); a.paused = true; return true;
  }
  function resume(g, now) {
    const a = g.active;
    if (!a || a.locked || !a.paused) return false;
    a.deadline = now + a.remaining * 1000; a.paused = false; return true;
  }
  function answer(g, index, now) {
    const a = g.active;
    if (!a || a.locked || a.paused) return null;
    remaining(g, now);
    if (g.timed && a.remaining <= 0) index = null;
    if (index !== null && (!Number.isInteger(index) || index < 0 || index > 3)) return null;
    a.locked = true;
    const p = g.players[a.p], ok = index === 0, base = a.q.d * 100;
    const points = ok ? Math.round((base + (g.timed ? base * .5 * a.remaining / a.limit : 0) + (a.round === 3 ? 0 : Math.min(p.streak * 25, 100))) * rounds[a.round].multiplier) : 0;
    p.score += points; p.streak = ok ? p.streak + 1 : 0; p.right += +ok; p.total++;
    const result = { id: a.q.id, p: a.p, index, ok, points, round: a.round };
    g.log.push(result); return result;
  }
  function next(g, random = Math.random) {
    if (!g.active?.locked) return false;
    g.active = null; g.i++;
    if (g.i < g.queue.length) return true;
    if (g.players.length === 2 && g.players[0].score === g.players[1].score) {
      const group = shuffle(g.reserves.filter(r => r.length >= 2), random)[0];
      if (group) {
        g.tiePairs++;
        for (let p = 0; p < 2; p++) g.queue.push({ q: group.pop(), p, turn: g.length + g.tiePairs - 1, round: 3 });
        return true;
      }
    }
    g.done = true; return false;
  }
  return { rounds, shuffle, create, begin, remaining, pause, resume, answer, next };
})();
if (typeof module !== 'undefined') module.exports = QuizEngine;
