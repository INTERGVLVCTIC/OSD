'use strict';
const $ = id => document.getElementById(id), app = $('app'), E = QuizEngine;
const esc = s => String(s).replace(/[&<>"']/g, c => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const load = (k, fallback) => { try { return JSON.parse(localStorage.getItem(k)) ?? fallback; } catch { return fallback; } };
const save = (k, value) => { try { localStorage.setItem(k, JSON.stringify(value)); } catch {} };
let history = load('hawkins-v2-history', []);
if (!Array.isArray(history)) history = [];
history = history.filter(h => h && typeof h.date === 'string' && Array.isArray(h.players) && h.players.every(p => p && typeof p.name === 'string' && Number.isFinite(p.score))).slice(0, 50);
let muted = load('hawkins-muted', true) !== false, game = null, interval = null, options = [], activeAudio = null;
function sound(name) {
  if (muted) return;
  activeAudio?.pause(); activeAudio = new Audio(`assets/audio/${name}.wav`); activeAudio.volume = .35;
  activeAudio.play().catch(() => {});
}
const seasons = [1, 2, 3, 4, 5];
const difficulties = ['Смешанная', 'Лёгкая', 'Средняя', 'Сложная'];
const lengths = [6, 12, 24, 40];
const settingsKey = 'hawkins-v21-settings';
const stored = load(settingsKey, {});
const settings = {
  mode: stored.mode === 2 ? 2 : 1,
  length: lengths.includes(stored.length) ? stored.length : 12,
  names: [0, 1].map(i => typeof stored.names?.[i] === 'string' ? stored.names[i].slice(0, 24) : `Игрок ${i + 1}`),
  seasons: Array.isArray(stored.seasons) ? seasons.filter(s => stored.seasons.includes(s)) : seasons,
  difficulty: [0, 1, 2, 3].includes(stored.difficulty) ? stored.difficulty : 0,
  timed: stored.timed !== false
};
const questionById = new Map(BANK.map(q => [q.id, q]));
const back = (label = 'В главное меню') => `<button id="home">${label}</button>`;

function muteButton() {
  const button = $('mute');
  const label = muted ? 'Звук выключен' : 'Звук включён';
  button.setAttribute('aria-label', label);
  button.setAttribute('aria-pressed', String(muted));
  button.title = label;
  button.innerHTML = `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
    <path d="M3 9h4l5-4v14l-5-4H3z"/>${muted ? '<path d="m16 9 5 6m0-6-5 6"/>' : '<path d="M16 9a4 4 0 0 1 0 6m2-9a8 8 0 0 1 0 12"/>'}</svg>`;
}
$('mute').onclick = () => {
  muted = !muted;
  save('hawkins-muted', muted);
  if (muted) activeAudio?.pause();
  else sound('confirm');
  muteButton();
};
muteButton();

function view(screen, html, focusId) {
  app.dataset.screen = screen;
  app.innerHTML = html;
  ($(focusId) || app).focus({preventScroll: true});
}
function home(focusId) {
  clearInterval(interval);
  game = null;
  view('menu', `<div class="menu">
    <div><h1>STRANGER<br>THINGS</h1><p class="subtitle">Викторина из Изнанки</p>
    <p class="muted">5 сезонов · ${BANK.length.toLocaleString('ru-RU')} вопросов</p></div>
    <div class="menu-actions">
      <button class="primary" id="start">Начать игру</button>
      <button id="settings">Настройки игры</button>
      <button id="history">История игр</button>
      <button id="rules">Правила игры</button>
    </div><footer>HAWKINS ARCHIVE / 1986</footer>
  </div>`, focusId);
  $('start').onclick = start;
  $('settings').onclick = () => showSettings();
  $('history').onclick = () => showHistory(0);
  $('rules').onclick = () => showRules(0);
}
function optionsFor(values, selected) {
  return values.map(([value, name]) =>
    `<option value="${value}" ${value === selected ? 'selected' : ''}>${name}</option>`).join('');
}
function showSettings(error = '') {
  view('settings', `<div class="panel">
    <h2>Настройки игры</h2>
    <div class="settings-fields">
      <label>Режим<select id="mode">${optionsFor([[1,'Одиночная игра'],[2,'Дуэль · один экран']], settings.mode)}</select></label>
      <label>Вопросов на игрока<select id="length">${optionsFor(lengths.map(n => [n,n]), settings.length)}</select></label>
      <label class="player-field">Имя первого игрока<input id="p1" maxlength="24" autocomplete="off" value="${esc(settings.names[0])}"></label>
      <label class="player-field" id="second" ${settings.mode === 1 ? 'hidden' : ''}>Имя второго игрока<input id="p2" maxlength="24" autocomplete="off" value="${esc(settings.names[1])}"></label>
      <label>Сложность<select id="difficulty">${optionsFor(difficulties.map((name,i) => [i,name]), settings.difficulty)}</select></label>
    </div>
    <div class="settings-options">
      <fieldset><legend>Сезоны · спойлеры</legend><div class="seasons">${seasons.map(season =>
        `<label><input type="checkbox" value="${season}" aria-label="Сезон ${season}" ${settings.seasons.includes(season) ? 'checked' : ''}>${season}</label>`).join('')}</div></fieldset>
      <label class="check"><input type="checkbox" id="timed" ${settings.timed ? 'checked' : ''}> Играть на время</label>
    </div>
    <p id="error" role="alert">${esc(error)}</p>
    <div class="controls">${back('Назад')}<button class="primary" id="start">Начать игру</button></div>
  </div>`);
  const update = () => {
    settings.mode = +$('mode').value;
    settings.length = +$('length').value;
    settings.names = [$('p1').value, $('p2').value];
    settings.seasons = [...app.querySelectorAll('.seasons :checked')].map(box => +box.value);
    settings.difficulty = +$('difficulty').value;
    settings.timed = $('timed').checked;
    $('second').hidden = settings.mode === 1;
    $('error').textContent = '';
    save(settingsKey, settings);
  };
  app.querySelectorAll('input,select').forEach(control => {
    control.oninput = update;
    control.onchange = update;
  });
  $('home').onclick = () => home('settings');
  $('start').onclick = start;
}
function start() {
  try {
    game = E.create(BANK, {
      names: settings.names.slice(0, settings.mode), length: settings.length,
      seasons: settings.seasons, difficulty: settings.difficulty, timed: settings.timed
    });
  } catch (error) {
    showSettings(error.message);
    return;
  }
  handoff();
}

function pagination(index, count) {
  return `<nav class="pagination" aria-label="Страницы">
    <button id="prev" ${index === 0 ? 'disabled' : ''}>Назад</button>
    <span aria-live="polite">${index + 1} / ${count}</span>
    <button id="forward" ${index + 1 >= count ? 'disabled' : ''}>Вперёд</button>
  </nav>`;
}
function bindPages(draw, index) {
  $('prev').onclick = () => draw(index - 1, 'prev');
  $('forward').onclick = () => draw(index + 1, 'forward');
}
function showHistory(index, focus) {
  const item = history[index];
  view('history', `<div class="panel"><h2>История игр</h2>
    ${item ? `<p class="muted">${esc(item.date)}</p><ul class="result-list">${item.players.map(p =>
      `<li>${esc(p.name.slice(0, 24))} · <strong>${p.score}</strong></li>`).join('')}</ul>${pagination(index, history.length)}`
      : '<p>Здесь появятся твои результаты.</p>'}
    <div class="controls">${back()}${item ? '<button id="reset">Очистить историю</button>' : ''}</div>
  </div>`, focus);
  if (item) {
    bindPages(showHistory, index);
    $('reset').onclick = () => {
      if (confirm('Удалить сохранённые результаты?')) {
        history = [];
        save('hawkins-v2-history', history);
        showHistory(0, 'home');
      }
    };
  }
  $('home').onclick = () => home('history');
}
const rules = [
  'Выбери сезоны и сложность. В соло отвечаешь сам. В дуэли передавай устройство: каждому достаются разные вопросы одинаковой сложности.',
  'Верный ответ приносит 100, 200 или 300 очков. Скорость добавляет до 50%. Каждый предыдущий верный ответ в серии даёт 25 очков, максимум 100.',
  'После архива идёт блиц с коротким таймером, затем финал с двойными очками. При равном счёте в дуэли играйте дополнительные пары без бонуса за серию. Если вопросы кончатся, будет ничья.',
  'Пауза скрывает вопрос и останавливает отсчёт. При сворачивании страницы игра автоматически ставится на паузу.'
];
function showRules(index, focus) {
  view('rules', `<div class="panel"><h2>Правила игры</h2><p>${rules[index]}</p>
    ${pagination(index, rules.length)}${back()}</div>`, focus);
  bindPages(showRules, index);
  $('home').onclick = () => home('rules');
}
function handoff() {
  clearInterval(interval);
  if (game.done) return finish();
  if (game.players.length === 1) return question();
  const turn = game.queue[game.i];
  view('handoff', `<div class="panel">
    <p class="muted">${E.rounds[turn.round].name}</p>
    <h2>${esc(game.players[turn.p].name)}, твой ход</h2>
    <p>Передай устройство следующему игроку.</p>
    <button id="go" class="primary">Готов к вопросу</button>
  </div>`);
  $('go').onclick = question;
}
function question() {
  const turn = game.queue[game.i];
  const q = turn.q, player = game.players[turn.p], round = E.rounds[turn.round];
  const limit = round.seconds[q.d];
  const progress = Math.round(game.i / game.queue.length * 100);
  options = E.shuffle(q.a.map((text, index) => ({text, index})));
  view('question', `<article id="card" class="game-card">
    <header class="hud">
      <div class="hud-line hud-top"><strong class="hud-name">${esc(player.name)}</strong>
        <span class="hud-counter">${turn.round === 3 ? `Доп. пара ${game.tiePairs}` : `Вопрос ${turn.turn + 1}/${game.length}`}</span></div>
      <div class="hud-line hud-meta"><span>${round.name}</span><span>Сезон ${q.s} · ${difficulties[q.d]}</span></div>
      <div class="hud-line"><strong class="hud-score"><span id="score">${player.score}</span> очков</strong>
        <span>Серия: <span id="streak">${player.streak}</span> · ×${round.multiplier}</span>
        ${game.timed ? `<strong id="clock" role="timer" aria-label="Осталось времени">${limit} сек.</strong>` : '<span>Без таймера</span>'}</div>
      <div class="track" role="progressbar" aria-label="Прогресс игры" aria-valuenow="${progress}"><div class="bar" style="width:${progress}%"></div></div>
      ${game.timed ? '<div class="track" aria-hidden="true"><div class="bar" id="timebar" style="width:100%"></div></div>' : ''}
    </header>
    <div class="task-region"><div id="task"><h2>${esc(q.q)}</h2>
      <div id="answers">${options.map((option,i) => `<button class="answer" data-i="${i}"><span class="letter" aria-hidden="true">${'АБВГ'[i]}</span><span>${esc(option.text)}</span></button>`).join('')}</div>
    </div><p id="paused" hidden>Игра на паузе. Нажми «Продолжить», чтобы увидеть вопрос.</p></div>
    <div class="feedback"><strong id="feedback" aria-live="polite"></strong><button class="primary" id="next" aria-hidden="true" disabled>Далее</button></div>
    <div class="controls"><button id="pause">Пауза</button><button id="quit">Выйти из игры</button></div>
  </article>`);
  app.querySelectorAll('.answer').forEach(button => {
    button.onclick = () => answer(options[+button.dataset.i].index);
  });
  $('next').onclick = () => { if (game?.active?.locked) { E.next(game); handoff(); } };
  $('pause').onclick = () => setPaused(!game.active.paused);
  $('quit').onclick = () => {
    const resumeOnCancel = !game.active.paused && !game.active.locked;
    setPaused(true);
    if (confirm('Выйти без сохранения результата?')) home();
    else if (resumeOnCancel && !document.hidden) setPaused(false);
  };
  // Flush layout after the question and all four interactive buttons are mounted.
  $('answers').getBoundingClientRect();
  E.begin(game, performance.now());
  if (document.hidden) setPaused(true);
  if (game.timed) interval = setInterval(tick, 100);
}
function tick() {
  if (!game?.active || game.active.paused || game.active.locked || !game.timed) return;
  const remaining = E.remaining(game, performance.now());
  $('clock').textContent = `${Math.ceil(remaining)} сек.`;
  $('timebar').style.width = `${remaining / game.active.limit * 100}%`;
  if (remaining <= 0) answer(null);
}
function setPaused(paused) {
  const active = game?.active;
  if (!active || active.locked || active.paused === paused) return;
  const now = performance.now();
  if (paused) {
    if (game.timed && E.remaining(game, now) <= 0) return answer(null);
    E.pause(game, now);
  } else E.resume(game, now);
  $('task').classList.toggle('obscured', paused);
  $('task').inert = paused;
  $('paused').hidden = !paused;
  $('pause').textContent = paused ? 'Продолжить' : 'Пауза';
}
document.addEventListener('visibilitychange', () => { if (document.hidden) setPaused(true); });

function answer(index) {
  const result = E.answer(game, index, performance.now());
  if (!result) return;
  clearInterval(interval);
  const player = game.players[result.p];
  $('score').textContent = player.score;
  $('streak').textContent = player.streak;
  $('card').dataset.feedback = result.ok ? 'success' : 'failure';
  app.querySelectorAll('.answer').forEach(button => {
    button.disabled = true;
    const original = options[+button.dataset.i].index;
    if (original === 0) {
      button.classList.add('correct');
      button.setAttribute('aria-label', `Правильный ответ: ${options[+button.dataset.i].text}`);
    } else if (original === result.index) button.classList.add('wrong');
  });
  $('pause').disabled = true;
  if (result.index === null && game.timed) {
    $('clock').textContent = '0 сек.';
    $('timebar').style.width = '0%';
  }
  $('feedback').textContent = result.ok ? `Верно! +${result.points}` :
    result.index === null ? 'Время вышло' : 'Неверно!';
  $('next').disabled = false;
  $('next').removeAttribute('aria-hidden');
  $('next').focus({preventScroll: true});
  sound(result.ok ? 'confirm' : result.index === null ? 'timeout' : 'error');
}
function finish() {
  const players = game.players.map(p => ({name:p.name,score:p.score}));
  history.unshift({ date: new Date().toLocaleDateString('ru-RU'), players });
  history = history.slice(0,50);
  save('hawkins-v2-history', history);
  showResults();
}
function showResults() {
  const players = [...game.players].sort((a,b) => b.score - a.score);
  const title = players.length === 1 ? 'Игра завершена' :
    players[0].score === players[1].score ? 'Ничья' : `Победитель: ${players[0].name}`;
  view('results', `<div class="panel"><h2>${esc(title)}</h2>
    <ul class="result-list">${players.map(p => `<li>${esc(p.name)} · <strong>${p.score}</strong> очков · Верно: ${p.right}/${p.total}</li>`).join('')}</ul>
    <button id="review">Разбор ошибок</button>${back()}</div>`);
  $('home').onclick = () => home('start');
  $('review').onclick = () => showReview(0);
}
function showReview(index, focus) {
  const mistakes = game.log.filter(result => !result.ok);
  const result = mistakes[index], q = result && questionById.get(result.id);
  view('review', `<div class="panel"><h2>Разбор ошибок</h2>
    ${q ? `<p class="muted">${esc(game.players[result.p].name)} · Сезон ${q.s}</p>
    <p>${esc(q.q)}</p><p>Твой ответ: ${result.index === null ? 'Время вышло' : esc(q.a[result.index])}</p>
    <p>Верный ответ: ${esc(q.a[0])}</p>${pagination(index, mistakes.length)}` : '<p>Без ошибок!</p>'}
    ${back('К результатам')}</div>`, focus);
  if (q) bindPages(showReview, index);
  $('home').onclick = showResults;
}
home();
