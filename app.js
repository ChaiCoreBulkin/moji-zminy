// Інтерфейс «Мої зміни». Дані зберігаються тільки на цьому пристрої (localStorage).
(function () {
  'use strict';
  const C = window.Calc;
  const STORE = 'moji-zminy-v1';
  const MONTHS = ['Січень', 'Лютий', 'Березень', 'Квітень', 'Травень', 'Червень', 'Липень', 'Серпень',
    'Вересень', 'Жовтень', 'Листопад', 'Грудень'];
  const MONTHS_GEN = ['січня', 'лютого', 'березня', 'квітня', 'травня', 'червня', 'липня', 'серпня',
    'вересня', 'жовтня', 'листопада', 'грудня'];
  const WD = ['Пн', 'Вт', 'Ср', 'Чт', 'Пт', 'Сб', 'Нд'];
  const WD_FULL = ['неділя', 'понеділок', 'вівторок', 'середа', 'четвер', 'пʼятниця', 'субота'];

  let data = load();
  const now = new Date();
  let view = { tab: 'home', y: now.getFullYear(), m: now.getMonth() };
  let editKey = null;

  const $ = (s) => document.querySelector(s);
  const esc = (s) => String(s == null ? '' : s).replace(/[&<>"']/g, (c) =>
    ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const kc = (n) => Math.round(n).toLocaleString('uk-UA') + ' Kč';
  const hrs = (n) => (Math.round(n * 10) / 10).toLocaleString('uk-UA');
  const today = () => { const d = new Date(); return new Date(d.getFullYear(), d.getMonth(), d.getDate()); };

  function load() {
    try { const raw = localStorage.getItem(STORE); if (raw) return C.normalize(JSON.parse(raw)); } catch (e) { /* пошкоджені дані */ }
    return C.newData();
  }
  function save() {
    localStorage.setItem(STORE, JSON.stringify(data));
  }
  function getPath(obj, path) { return path.split('.').reduce((o, k) => (o == null ? o : o[k]), obj); }
  function setPath(obj, path, val) {
    const ks = path.split('.'); const last = ks.pop();
    const o = ks.reduce((a, k) => (a[k] = a[k] || {}), obj); o[last] = val;
  }
  function num(v) { const n = parseFloat(String(v).replace(',', '.').replace(/\s/g, '')); return isNaN(n) ? 0 : n; }

  // ---------- навігація ----------
  document.querySelectorAll('.tabs button').forEach((b) =>
    b.addEventListener('click', () => { view.tab = b.dataset.tab; render(); window.scrollTo(0, 0); }));

  function render() {
    document.querySelectorAll('.tabs button').forEach((b) => b.classList.toggle('on', b.dataset.tab === view.tab));
    const titles = { home: 'Мої зміни', cal: 'Календар', month: 'Деталі місяця', hist: 'Історія', set: 'Налаштування' };
    $('#title').textContent = titles[view.tab];
    const v = $('#view');
    if (view.tab === 'home') v.innerHTML = homeHTML();
    if (view.tab === 'cal') v.innerHTML = monthNav() + calHTML();
    if (view.tab === 'month') v.innerHTML = monthNav() + monthHTML();
    if (view.tab === 'hist') v.innerHTML = histHTML();
    if (view.tab === 'set') v.innerHTML = setHTML();
    bind();
  }

  function monthNav() {
    return '<div class="monthnav"><button data-nav="-1">‹</button><b>' + MONTHS[view.m] + ' ' + view.y +
      '</b><button data-nav="1">›</button></div>';
  }
  function shiftMonth(d) {
    const x = new Date(view.y, view.m + d, 1); view.y = x.getFullYear(); view.m = x.getMonth(); render();
  }

  // ---------- головна ----------
  function nextShift() {
    const t = today(); const hourNow = new Date().getHours() + new Date().getMinutes() / 60;
    for (let i = 0; i < 90; i++) {
      const d = new Date(t.getFullYear(), t.getMonth(), t.getDate() + i);
      const e = C.dayEntry(data, d);
      const ty = C.TYPES[e.t];
      if (!ty || ty.kind !== 'shift') continue;
      const s = data.settings.shifts[e.t];
      if (i === 0 && s.start + s.len <= hourNow) continue; // сьогоднішня вже закінчилась
      return { d, e, s, i };
    }
    return null;
  }
  function hhmm(h) { h = ((h % 24) + 24) % 24; const m = Math.round((h % 1) * 60); return String(Math.floor(h)).padStart(2, '0') + ':' + String(m).padStart(2, '0'); }

  function homeHTML() {
    const t = today();
    const r = C.computeMonth(data, t.getFullYear(), t.getMonth(), t);
    let h = '';
    if (!data.settings.rates.base) {
      h += '<div class="card warn">Спочатку введи ставки з пасхи і дату початку графіка в <b>Налаштуваннях</b>.' +
        '<button class="btn block" data-go="set">Відкрити налаштування</button></div>';
    } else if (!data.settings.schedule.start) {
      h += '<div class="card warn">Вкажи дату початку графіка в <b>Налаштуваннях</b>, і календар заповниться сам.</div>';
    }
    const last = data.meta && data.meta.lastBackup;
    const daysSince = last ? C.dayDiff(new Date(last), t) : null;
    if (Object.keys(data.days).length || data.settings.rates.base) {
      if (daysSince === null || daysSince > 14) {
        h += '<div class="card warn">' + (last ? 'Остання копія даних — ' + daysSince + ' дн. тому.' : 'Ти ще не зберігав копію даних.') +
          '<button class="btn block" data-act="export">Зберегти копію</button></div>';
      }
    }
    const pct = r.plannedHours ? Math.min(100, r.workedHours / r.plannedHours * 100) : 0;
    h += '<div class="card"><h3>' + MONTHS[t.getMonth()] + ' — години</h3>' +
      '<div class="big">' + hrs(r.workedHours) + ' <span class="muted">з ' + hrs(r.plannedHours) + ' год</span></div>' +
      '<div class="bar"><i style="width:' + pct.toFixed(1) + '%"></i></div>' +
      '<div class="muted">Змін: ' + countShifts(r, t) + ' з ' + r.hours.shifts +
      (r.hours.ot ? ' · понаднормових ' + hrs(r.hours.ot) + ' год' : '') + '</div></div>';

    h += '<div class="card"><h3>Гроші</h3>' +
      '<div class="row"><div class="l">Зароблено на сьогодні<span class="cz">brutto, тільки за змінами</span></div><div class="r mid">' + kc(r.sofarGross) + '</div></div>' +
      '<div class="row"><div class="l">Прогноз на місяць<span class="cz">brutto (hrubá mzda)</span></div><div class="r mid">' + kc(r.full.gross) + '</div></div>' +
      '<div class="row total"><div class="l">Прийде на картку<span class="cz">прогноз (bezhotovostně)</span></div><div class="r good">' + kc(r.full.card) + '</div></div>' +
      '</div>';

    const ns = nextShift();
    if (ns) {
      const when = ns.i === 0 ? 'Сьогодні' : ns.i === 1 ? 'Завтра' : ns.d.getDate() + ' ' + MONTHS_GEN[ns.d.getMonth()] + ', ' + WD_FULL[ns.d.getDay()];
      h += '<div class="card"><h3>Найближча зміна</h3><div class="mid">' + when + '</div>' +
        '<div class="muted">' + C.TYPES[ns.e.t].name + (ns.e.ot ? ' · понаднормова' : '') + ' · ' + hhmm(ns.s.start) + '–' + hhmm(ns.s.start + ns.s.len) + '</div></div>';
    }
    const vl = C.vacationLeft(data);
    if (vl !== null) {
      h += '<div class="card"><h3>Відпустка</h3><div class="mid">' + hrs(vl) + ' год</div>' +
        '<div class="muted">≈ ' + hrs(vl / (data.settings.vacHours || 11)) + ' дн., з урахуванням запланованих</div></div>';
    }
    return h;
  }
  function countShifts(r, t) {
    return r.days.filter((x) => C.TYPES[x.e.t] && C.TYPES[x.e.t].kind === 'shift' && C.dayDiff(x.date, t) >= 0).length;
  }

  // ---------- календар ----------
  function calHTML() {
    const r = C.computeMonth(data, view.y, view.m, null);
    const first = new Date(view.y, view.m, 1);
    const lead = (first.getDay() + 6) % 7;
    const tk = C.keyOf(today());
    let h = '<div class="cal">' + WD.map((w) => '<div class="wd">' + w + '</div>').join('');
    for (let i = 0; i < lead; i++) h += '<div class="d empty"></div>';
    r.days.forEach((x) => {
      const cls = ['d', 't-' + x.e.t];
      if (x.key === tk) cls.push('today');
      if (x.e.ot) cls.push('ot');
      if (!x.e.auto) cls.push('manual');
      h += '<div class="' + cls.join(' ') + '" data-day="' + x.key + '"><span class="n">' + x.date.getDate() +
        '</span><span class="s">' + (C.TYPES[x.e.t] ? C.TYPES[x.e.t].short : '') + '</span></div>';
    });
    h += '</div>';
    h += '<div class="legend"><span><i style="background:var(--day)"></i>Д — день</span><span><i style="background:var(--night)"></i>Н — ніч</span><span>Р8 / О8 / Н8 — 8 год: ранок / обід / ніч</span>' +
      '<span><i style="background:var(--vac)"></i>В — відпустка</span><span><i style="background:var(--hol)"></i>С — свято / простій</span>' +
      '<span><b style="color:var(--ot)">+</b> понаднормова</span><span>• змінено вручну</span></div>';
    h += '<div class="card" style="margin-top:12px"><div class="row"><div class="l">Години за місяць</div><div class="r">' + hrs(r.plannedHours) + ' год</div></div>' +
      '<div class="row"><div class="l">Прогноз на картку</div><div class="r good">' + kc(r.full.card) + '</div></div></div>';
    h += '<p class="help">Натисни на день, щоб змінити його. Без змін дні беруться з графіка.</p>';
    return h;
  }

  function openSheet(k) {
    editKey = k;
    const d = C.parseKey(k);
    const e = C.dayEntry(data, d);
    $('#sheet-title').textContent = d.getDate() + ' ' + MONTHS_GEN[d.getMonth()] + ', ' + WD_FULL[d.getDay()];
    $('#sheet-types').innerHTML = Object.keys(C.TYPES).map((t) =>
      '<button data-type="' + t + '" class="' + (e.t === t ? 'on' : '') + '">' + C.TYPES[t].name + '</button>').join('');
    $('#sheet-ot').checked = !!e.ot;
    $('#sheet').classList.remove('hidden');
  }
  function setDay(patch) {
    const d = C.parseKey(editKey);
    const cur = C.dayEntry(data, d);
    const next = { t: patch.t || cur.t, ot: patch.ot !== undefined ? patch.ot : !!cur.ot };
    if (C.TYPES[next.t].kind !== 'shift') next.ot = false;
    const sch = C.scheduled(data, d);
    if (next.t === sch.t && !next.ot) delete data.days[editKey];
    else data.days[editKey] = next;
    save();
    openSheet(editKey);
    render();
  }
  $('#sheet-types').addEventListener('click', (ev) => { const b = ev.target.closest('button'); if (b) setDay({ t: b.dataset.type }); });
  $('#sheet-ot').addEventListener('change', (ev) => setDay({ ot: ev.target.checked }));
  $('#sheet-reset').addEventListener('click', () => { delete data.days[editKey]; save(); openSheet(editKey); render(); });
  $('#sheet-close').addEventListener('click', () => $('#sheet').classList.add('hidden'));
  $('#sheet').addEventListener('click', (ev) => { if (ev.target.id === 'sheet') $('#sheet').classList.add('hidden'); });

  // ---------- деталі місяця ----------
  function monthHTML() {
    const r = C.computeMonth(data, view.y, view.m, null);
    const f = r.full;
    const mk = C.monthKey(view.y, view.m);
    const o = data.months[mk] || {};
    const mo = data.settings.monthly;
    let h = '<div class="card"><h3>Нарахування (hrubá mzda)</h3>';
    f.lines.filter((l) => l.amount || l.hours).forEach((l) => {
      h += '<div class="row"><div class="l">' + esc(l.name) + '<span class="cz">' + esc(l.cz) +
        (l.hours !== null && l.hours ? ' · ' + hrs(l.hours) + ' ' + l.unit : '') + '</span></div><div class="r">' + kc(l.amount) + '</div></div>';
    });
    h += '<div class="row total"><div class="l">Brutto</div><div class="r">' + kc(f.gross) + '</div></div></div>';

    const dd = data.settings.deductions;
    h += '<div class="card"><h3>Утримання (srážky)</h3>' +
      '<div class="row sub"><div class="l">Соціальне страхування<span class="cz">Sociální pojištění ' + dd.social + '%</span></div><div class="r">−' + kc(f.social) + '</div></div>' +
      '<div class="row sub"><div class="l">Медичне страхування<span class="cz">Zdravotní pojištění ' + dd.health + '%</span></div><div class="r">−' + kc(f.health) + '</div></div>' +
      '<div class="row sub"><div class="l">Податок<span class="cz">Daň zálohová: ' + kc(f.taxRaw) + ' − знижка ' + kc(dd.taxCredit) + '</span></div><div class="r">−' + kc(f.tax) + '</div></div>' +
      '<div class="row total"><div class="l">Чиста зарплата<span class="cz">Čistá mzda</span></div><div class="r">' + kc(f.net) + '</div></div>' +
      '<div class="row"><div class="l">Харчування<span class="cz">Stravenkový paušál</span></div><div class="r">+' + kc(f.meal) + '</div></div>' +
      (f.insurance ? '<div class="row sub"><div class="l">Страхування відповідальності<span class="cz">Poj. odpovědnosti</span></div><div class="r">−' + kc(f.insurance) + '</div></div>' : '') +
      '<div class="row total"><div class="l">На картку<span class="cz">Bezhotovostně</span></div><div class="r good">' + kc(f.card) + '</div></div></div>';

    h += '<div class="card"><h3>Суми саме цього місяця</h3>' +
      monthField(mk, 'bonus1', mo.bonus1Name, o.bonus1, mo.bonus1) +
      monthField(mk, 'bonus2', mo.bonus2Name, o.bonus2, mo.bonus2) +
      monthField(mk, 'meal', 'Харчування (stravenky)', o.meal, mo.meal) +
      '<p class="help">Порожнє поле — береться сума за замовчуванням із налаштувань. Впиши іншу, якщо цього місяця вона відрізняється.</p></div>';
    return h;
  }
  function monthField(mk, k, label, val, def) {
    return '<div class="field"><label>' + esc(label) + '<small>за замовч.: ' + kc(def) + '</small></label>' +
      '<input inputmode="decimal" data-month="' + mk + '" data-mkey="' + k + '" value="' + (val === undefined || val === '' ? '' : esc(val)) + '" placeholder="' + esc(def) + '"></div>';
  }

  // ---------- історія ----------
  function histHTML() {
    const t = today();
    const keys = Object.keys(data.days).sort();
    let start = keys.length ? C.parseKey(keys[0]) : null;
    if (data.settings.schedule.start) {
      const s = C.parseKey(data.settings.schedule.start);
      if (!start || s < start) start = s;
    }
    if (!start) return '<div class="card muted">Поки що немає даних. Введи графік у налаштуваннях або відміть зміни в календарі.</div>';
    const list = [];
    let y = t.getFullYear(), m = t.getMonth();
    for (let i = 0; i < 36; i++) {
      if (new Date(y, m + 1, 0) < start) break;
      list.push([y, m]);
      m--; if (m < 0) { m = 11; y--; }
    }
    let h = '<div class="card"><h3>По місяцях</h3>';
    list.forEach(([yy, mm]) => {
      const r = C.computeMonth(data, yy, mm, null);
      if (!r.hours.shifts && !r.hours.vacDays && !r.hours.holDays) return; // порожній місяць не показуємо
      h += '<div class="row hist-item" data-open="' + yy + '-' + mm + '"><div class="l"><b>' + MONTHS[mm] + ' ' + yy + '</b>' +
        '<span class="cz">' + hrs(r.plannedHours) + ' год · ' + r.hours.shifts + ' змін · brutto ' + kc(r.full.gross) + '</span></div>' +
        '<div class="r good">' + kc(r.full.card) + '</div></div>';
    });
    h += '</div><p class="help">Натисни на місяць, щоб побачити розбивку.</p>';
    return h;
  }

  // ---------- налаштування ----------
  function f(path, label, hint, type) {
    const v = getPath(data.settings, path);
    const t = type || 'num';
    const input = t === 'num'
      ? '<input inputmode="decimal" data-path="' + path + '" value="' + esc(v) + '">'
      : t === 'date' ? '<input type="date" data-path="' + path + '" data-kind="text" value="' + esc(v) + '">'
        : '<input type="text" data-path="' + path + '" data-kind="text" value="' + esc(v) + '">';
    return '<div class="field"><label>' + label + (hint ? '<small>' + hint + '</small>' : '') + '</label>' + input + '</div>';
  }
  function setHTML() {
    let h = '';
    h += '<div class="card"><h3>Ставки, Kč</h3>' +
      f('rates.base', 'Тариф за годину', 'Tar. mzda / Časová mzda') +
      f('rates.premium', 'Премія за годину', 'prémie časové') +
      f('rates.continuous', 'Безперервне виробництво, за год', 'Nepřetržitý provoz') +
      f('rates.hazard', 'Шкідливі умови, за год присутності', 'Přípl. ztíž. prac. pr.') +
      f('rates.night', 'Нічні, за год', 'Příplatek noční') +
      f('rates.weekend', 'Субота / неділя, за год', 'Příplatek sobota, NE') +
      f('rates.weekendShift', 'За зміну у вихідний', 'Směna So-Ne') +
      f('rates.otPct', 'Понаднормові, %', 'Práce přesčas, від середнього') +
      f('rates.avg', 'Середній заробіток за год', 'Průměr — відпустка, свята') + '</div>';

    h += '<div class="card"><h3>Щомісячні суми, Kč</h3>' +
      f('monthly.bonus1Name', 'Назва бонусу 1', '', 'text') + f('monthly.bonus1', 'Бонус 1', 'щомісяця') +
      f('monthly.bonus2Name', 'Назва бонусу 2', '', 'text') + f('monthly.bonus2', 'Бонус 2', 'щомісяця') +
      f('monthly.meal', 'Харчування', 'Stravenkový paušál, без податку') + '</div>';

    h += '<div class="card"><h3>Утримання</h3>' +
      f('deductions.social', 'Соціальне, %', 'Sociální pojištění') +
      f('deductions.health', 'Медичне, %', 'Zdravotní pojištění') +
      f('deductions.tax', 'Податок, %', 'Daň zálohová') +
      f('deductions.taxCredit', 'Знижка на платника, Kč', 'Sleva na poplatníka') +
      f('deductions.insurance', 'Страхування відповідальності, Kč', 'Poj. odpovědnosti') + '</div>';

    h += '<div class="card"><h3>Графік</h3>' +
      f('schedule.start', 'Перший день схеми', 'з цього дня починається схема нижче', 'date') +
      '<div class="field col"><label>Схема днів</label><input class="wide" type="text" data-path="schedule.pattern" data-kind="text" value="' + esc(data.settings.schedule.pattern) + '" autocapitalize="off" autocorrect="off" spellcheck="false"></div>' +
      '<p class="help">Д — денна 12 год, Н — нічна 12 год; 8 год: р — ранок 6–14, о — обід 14–22, н — ніч 22–6; «-» — вихідний. Схема повторюється по колу. ' +
      'За замовчуванням: 2-2-3 / 2-2-3 з чергуванням день / ніч (28 днів). Якщо у тебе інакше — виправ.</p></div>';

    h += '<div class="card"><h3>Зміни</h3>';
    [['d12', 'Денна 12 год'], ['n12', 'Нічна 12 год'], ['d8', 'Ранкова 8 год'], ['a8', 'Обідня 8 год'], ['n8', 'Нічна 8 год']].forEach(([k, n]) => {
      h += f('shifts.' + k + '.start', n + ': початок, год', 'напр. 6 або 18') +
        f('shifts.' + k + '.brk', n + ': неоплачені обіди, год', '') +
        f('shifts.' + k + '.night', n + ': нічних годин', 'за які доплата за ніч');
    });
    h += '</div>';

    h += '<div class="card"><h3>Відпустка і свята</h3>' +
      f('vacHours', 'Годин за день відпустки', '') +
      f('holHours', 'Годин за свято / простій', '') +
      f('vacation.balance', 'Залишок відпустки, год', 'Zůst. dov. з пасхи') +
      f('vacation.date', 'На дату', 'дата цієї пасхи', 'date') + '</div>';

    const last = data.meta && data.meta.lastBackup;
    h += '<div class="card"><h3>Копія даних</h3>' +
      '<p class="muted">Дані зберігаються тільки на цьому телефоні. Зберігай копію у «Файли» / iCloud Drive, щоб нічого не втратити.</p>' +
      '<p class="muted">Остання копія: ' + (last ? new Date(last).toLocaleDateString('uk-UA') : 'ще не було') + '</p>' +
      '<button class="btn block" data-act="export">Зберегти копію</button>' +
      '<button class="btn ghost block" data-act="import">Відновити з копії</button></div>';
    h += '<div class="card"><h3>Оновлення</h3><p class="muted">Версія: <b>v5</b>. Якщо в новій версії щось не з’явилось — натисни кнопку. Твої дані не зникнуть.</p>' +
      '<button class="btn ghost block" data-act="update">Оновити додаток</button></div>';
    return h;
  }

  // ---------- копія ----------
  async function exportBackup() {
    const stamp = C.keyOf(today());
    const json = JSON.stringify({ app: 'moji-zminy', v: 1, savedAt: new Date().toISOString(), data: data }, null, 1);
    const name = 'moji-zminy-' + stamp + '.json';
    const file = new File([json], name, { type: 'application/json' });
    const done = () => { data.meta = Object.assign({}, data.meta, { lastBackup: new Date().toISOString() }); save(); render(); };
    try {
      if (navigator.canShare && navigator.canShare({ files: [file] })) {
        await navigator.share({ files: [file], title: name });
        done(); return;
      }
    } catch (e) {
      if (e && e.name === 'AbortError') return; // користувач закрив меню — копію не збережено
    }
    const a = document.createElement('a');
    a.href = URL.createObjectURL(file); a.download = name;
    document.body.appendChild(a); a.click(); a.remove();
    setTimeout(() => URL.revokeObjectURL(a.href), 4000);
    done();
  }
  $('#import-file').addEventListener('change', async (ev) => {
    const file = ev.target.files[0]; ev.target.value = '';
    if (!file) return;
    try {
      const obj = JSON.parse(await file.text());
      if (!obj || obj.app !== 'moji-zminy' || !obj.data) throw new Error('не та копія');
      const when = obj.savedAt ? new Date(obj.savedAt).toLocaleString('uk-UA') : 'невідомо коли';
      if (!confirm('Замінити всі поточні дані копією від ' + when + '?')) return;
      data = C.normalize(obj.data); save(); render();
      alert('Готово, дані відновлено.');
    } catch (e) { alert('Не вдалося прочитати файл копії: ' + e.message); }
  });

  // Примусове оновлення: прибрати старий кеш і service worker (дані в localStorage не чіпаємо).
  async function forceUpdate() {
    try {
      if ('serviceWorker' in navigator) {
        const regs = await navigator.serviceWorker.getRegistrations();
        await Promise.all(regs.map((r) => r.unregister()));
      }
      if (window.caches) { const ks = await caches.keys(); await Promise.all(ks.map((k) => caches.delete(k))); }
    } catch (e) { /* все одно перезавантажуємо */ }
    location.replace(location.pathname + '?v=' + Date.now());
  }

  // ---------- події ----------
  function bind() {
    const v = $('#view');
    v.querySelectorAll('[data-nav]').forEach((b) => b.addEventListener('click', () => shiftMonth(+b.dataset.nav)));
    v.querySelectorAll('[data-day]').forEach((b) => b.addEventListener('click', () => openSheet(b.dataset.day)));
    v.querySelectorAll('[data-go]').forEach((b) => b.addEventListener('click', () => { view.tab = b.dataset.go; render(); }));
    v.querySelectorAll('[data-open]').forEach((b) => b.addEventListener('click', () => {
      const p = b.dataset.open.split('-').map(Number); view.y = p[0]; view.m = p[1]; view.tab = 'month'; render();
    }));
    v.querySelectorAll('[data-act="export"]').forEach((b) => b.addEventListener('click', exportBackup));
    v.querySelectorAll('[data-act="import"]').forEach((b) => b.addEventListener('click', () => $('#import-file').click()));
    v.querySelectorAll('[data-act="update"]').forEach((b) => b.addEventListener('click', forceUpdate));
    v.querySelectorAll('input[data-path]').forEach((inp) => inp.addEventListener('change', () => {
      const val = inp.dataset.kind === 'text' ? inp.value.trim() : num(inp.value);
      setPath(data.settings, inp.dataset.path, val); save();
    }));
    v.querySelectorAll('input[data-month]').forEach((inp) => inp.addEventListener('change', () => {
      const mk = inp.dataset.month, k = inp.dataset.mkey;
      data.months[mk] = data.months[mk] || {};
      if (inp.value.trim() === '') delete data.months[mk][k]; else data.months[mk][k] = num(inp.value);
      save(); render();
    }));
  }

  render();
  if ('serviceWorker' in navigator) {
    navigator.serviceWorker.register('sw.js', { updateViaCache: 'none' })
      .then((reg) => reg.update()).catch(() => {});
    // коли нова версія взяла керування — перезавантажити один раз
    let reloaded = false;
    navigator.serviceWorker.addEventListener('controllerchange', () => {
      if (reloaded) return; reloaded = true; location.reload();
    });
  }
})();
