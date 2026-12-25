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
function muteButton() { $('mute').textContent = muted ? 'Звук выключен' : 'Звук включён'; $('mute').setAttribute('aria-pressed', String(muted)); }
$('mute').onclick = () => { muted = !muted; save('hawkins-muted', muted); if (muted) activeAudio?.pause(); else sound('confirm'); muteButton(); };
muteButton();
function view(html) { app.innerHTML = html; app.focus({ preventScroll: true }); }
function home() {
  clearInterval(interval); game = null;
  view(`<div class="meta">АРХИВ ХОУКИНСА / ${BANK.length} ВОПРОСОВ</div><h2>Поймай сигнал</h2><p class="lead">Собери команду. Проверь память. Найди выход из Изнанки.</p>
  <p class="notice">В архиве все пять сезонов. Выбери только те, которые уже посмотрел.</p>
  <div class="form-grid"><div><label for="mode">Режим игры</label><select id="mode"><option value="1">Одиночная игра</option><option value="2">Дуэль · один экран</option></select></div><div><label for="length">Вопросов на игрока</label><select id="length"><option>6</option><option selected>12</option><option>24</option><option>40</option></select></div></div>
  <label for="p1">Имя первого игрока</label><input id="p1" maxlength="24" value="Игрок 1" autocomplete="off"><div id="second" hidden><label for="p2">Имя второго игрока</label><input id="p2" maxlength="24" value="Игрок 2" autocomplete="off"></div>
  <fieldset><legend>Сезоны · возможны спойлеры</legend><div class="seasons">${[1,2,3,4,5].map(s => `<label><input type="checkbox" value="${s}" checked><span>${s}</span></label>`).join('')}</div></fieldset>
  <label for="difficulty">Сложность</label><select id="difficulty"><option value="0">Смешанная</option><option value="1">Лёгкая</option><option value="2">Средняя</option><option value="3">Сложная</option></select>
  <label class="check"><input type="checkbox" id="timed" checked> Играть на время</label><p class="muted">Три раунда: архив, блиц и финал с двойными очками. В одной игре вопросы не повторяются.</p>
  <p id="error" role="alert"></p><button class="primary" id="start">ВОЙТИ В ИЗНАНКУ <span aria-hidden="true">→</span></button>
  <details><summary>Как играть</summary><p>За правильный ответ: 100, 200 или 300 очков по сложности. Бонус за скорость — до 50%. Каждый предыдущий ответ в серии добавляет 25 очков, максимум 100. В финале сумма удваивается.</p><p>Блиц сокращает время на ответ. В дуэли игроки получают разные вопросы одинаковой сложности. При равном счёте начинаются дополнительные пары вопросов без бонуса за серию. Если запас пар исчерпан, фиксируется ничья.</p><p>Пауза скрывает задание и останавливает отсчёт. При сворачивании страницы игра автоматически ставится на паузу.</p></details>
  <details><summary>История · ${history.length} игр</summary>${history.map(h => `<p>${esc(h.date)} · ${h.players.map(p => `${esc(p.name)}: ${p.score}`).join(' / ')}</p>`).join('') || '<p>Здесь появятся твои результаты.</p>'}${history.length ? '<button id="reset">Очистить историю</button>' : ''}</details>`);
  $('mode').onchange = () => { $('second').hidden = $('mode').value === '1'; };
  $('start').onclick = () => {
    const names = [ $('p1').value ]; if ($('mode').value === '2') names.push($('p2').value);
    try {
      game = E.create(BANK, {names, length: +$('length').value, seasons: [...app.querySelectorAll('.seasons input:checked')].map(x => +x.value), difficulty: +$('difficulty').value, timed: $('timed').checked});
      handoff();
    } catch (e) { $('error').textContent = e.message; }
  };
  if ($('reset')) $('reset').onclick = () => { if (confirm('Удалить сохранённые результаты?')) { history = []; save('hawkins-v2-history', []); home(); } };
}
function handoff() {
  clearInterval(interval);
  if (game.done) return finish();
  if (game.players.length === 1) return question();
  const t = game.queue[game.i];
  view(`<div class="meta">${esc(E.rounds[t.round].name)}</div><h2>${esc(game.players[t.p].name)}, твой ход</h2><p>Передай устройство. Следующий вопрос откроется после нажатия кнопки.</p><button id="go" class="primary">Я ГОТОВ</button>`);
  $('go').onclick = question;
}
function question() {
  const a = E.begin(game, performance.now()), q = a.q, p = game.players[a.p];
  options = E.shuffle(q.a.map((text, index) => ({text, index})));
  view(`<div class="meta">${esc(E.rounds[a.round].name)} / СЕЗОН ${q.s} / ${['','ЛЕГКО','СРЕДНЕ','СЛОЖНО'][q.d]}</div>
  <div class="row"><p>${esc(p.name)} · ${a.round === 3 ? 'Дополнительная пара ' + game.tiePairs : `${a.turn + 1}/${game.length}`}</p><p class="score">${p.score} <small>очков</small></p></div>
  <div class="track" role="progressbar" aria-label="Прогресс игры" aria-valuenow="${Math.round(game.i / game.queue.length * 100)}" aria-valuemin="0" aria-valuemax="100"><div class="bar" style="width:${game.i / game.queue.length * 100}%"></div></div>
  <p class="muted">Серия: ${p.streak} · ${E.rounds[a.round].multiplier === 2 ? 'Очки ×2' : 'Очки ×1'}</p>
  ${game.timed ? `<div id="clock" role="timer" aria-label="Осталось времени">${a.limit} сек.</div><div class="track"><div class="bar" id="timebar" style="width:100%"></div></div>` : '<p class="muted">Без ограничения времени</p>'}
  <div id="task"><h2>${esc(q.q)}</h2>${q.image ? `<figure><img id="question-image" src="${esc(q.image.src)}" alt="${esc(q.image.alt)}"><figcaption>${esc(q.image.credit)}</figcaption></figure>` : ''}
  <div id="answers">${options.map((o, i) => `<button class="answer" data-i="${i}"><span class="letter" aria-hidden="true">${'АБВГ'[i]}</span><span>${esc(o.text)}</span></button>`).join('')}</div></div><p id="paused" hidden>Сигнал приостановлен. Задание скрыто.</p>
  <div id="feedback" aria-live="polite" tabindex="-1"></div><div class="row controls"><button id="pause">Пауза</button><button id="quit">Выйти</button></div>`);
  app.querySelectorAll('.answer').forEach(b => b.onclick = () => answer(options[+b.dataset.i].index));
  $('pause').onclick = togglePause;
  $('quit').onclick = () => { setPaused(true); if (confirm('Выйти без сохранения результата?')) home(); };
  if ($('question-image')) $('question-image').onerror = () => { setPaused(true); $('paused').textContent = 'Не удалось загрузить кадр. Проверь подключение и начни новую игру.'; $('pause').disabled = true; };
  interval = setInterval(tick, 100);
}
function tick() {
  if (!game?.active || game.active.paused || game.active.locked || !game.timed) return;
  const r = E.remaining(game, performance.now());
  $('clock').textContent = `${Math.ceil(r)} сек.`; $('timebar').style.width = `${r / game.active.limit * 100}%`;
  if (r <= 0) answer(null);
}
function setPaused(paused) {
  const a = game?.active;
  if (!a || a.locked) return;
  if (paused) { if (game.timed && E.remaining(game, performance.now()) <= 0) return answer(null); E.pause(game, performance.now()); }
  else E.resume(game, performance.now());
  $('task').hidden = paused; $('paused').hidden = !paused; $('pause').textContent = paused ? 'Продолжить' : 'Пауза';
}
function togglePause() { setPaused(!game.active.paused); }
document.addEventListener('visibilitychange', () => { if (document.hidden) setPaused(true); });
function answer(index) {
  const result = E.answer(game, index, performance.now()); if (!result) return;
  clearInterval(interval);
  app.querySelectorAll('.answer').forEach(b => { b.disabled = true; const i = options[+b.dataset.i].index; if (i === 0) b.classList.add('correct'); else if (i === result.index) b.classList.add('wrong'); });
  $('pause').disabled = true;
  const q = game.active.q;
  $('feedback').innerHTML = `<p><strong>${result.ok ? `Верно! +${result.points}` : result.index === null ? 'Время вышло' : 'Неверно'}</strong></p><p>Правильный ответ: ${esc(q.a[0])}</p><button class="primary" id="next">ДАЛЕЕ →</button>`;
  $('feedback').focus({preventScroll: true});
  sound(result.ok ? 'confirm' : result.index === null ? 'timeout' : 'error');
  $('next').onclick = () => { E.next(game); handoff(); };
}
function finish() {
  const sorted = [...game.players].sort((a,b) => b.score - a.score), tie = sorted.length === 2 && sorted[0].score === sorted[1].score;
  history.unshift({ date: new Date().toLocaleDateString('ru-RU'), players: game.players.map(p => ({name:p.name,score:p.score})) }); history = history.slice(0,50); save('hawkins-v2-history', history);
  view(`<div class="meta">СИГНАЛ ВОССТАНОВЛЕН</div><h2>${sorted.length === 1 ? 'Игра завершена' : tie ? 'Ничья' : `Победитель: ${esc(sorted[0].name)}`}</h2>${tie ? '<p>Все доступные дополнительные пары сыграны.</p>' : ''}${sorted.map(p => `<p>${esc(p.name)} <span class="score">${p.score}</span> · Верно: ${p.right}/${p.total}</p>`).join('')}
  <details><summary>Разбор ошибок</summary>${game.log.filter(l => !l.ok).map(l => { const q = BANK.find(q => q.id === l.id); return `<p>${esc(game.players[l.p].name)} · Сезон ${q.s}<br>${esc(q.q)}<br>Твой ответ: ${l.index === null ? 'Время вышло' : esc(q.a[l.index])}<br>Правильный ответ: ${esc(q.a[0])}</p>`; }).join('') || '<p>Без ошибок!</p>'}</details><button class="primary" id="home">В ГЛАВНОЕ МЕНЮ</button>`);
  $('home').onclick = home;
}
home();
