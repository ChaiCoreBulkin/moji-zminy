// Розрахунки для «Мої зміни». Тільки логіка, без інтерфейсу.
(function (root) {
  'use strict';

  // Налаштування за замовчуванням. Особистих ставок тут немає — їх вводять у додатку.
  const DEFAULTS = {
    rates: {
      base: 0,          // тариф, Kč/год (Časová mzda)
      premium: 0,       // премія, Kč/год (prémie časové)
      continuous: 0,    // безперервне виробництво, Kč/год (Nepřetržitý provoz)
      hazard: 0,        // шкідливі умови, Kč за год присутності (Přípl. ztíž. prac. pr.)
      night: 0,         // нічні, Kč/год (Příplatek noční)
      weekend: 0,       // субота/неділя, Kč/год (Příplatek sobota / NE)
      weekendShift: 0,  // за кожну зміну у вихідний, Kč (Směna So-Ne)
      otPct: 25,        // доплата за понаднормові, % від середнього (Práce přesčas)
      avg: 0            // середній заробіток, Kč/год (Průměr) — відпустка, свята
    },
    monthly: {          // щомісячні суми за замовчуванням (можна змінити в конкретному місяці)
      bonus1Name: 'Zakázka zvl. zřetele',
      bonus1: 0,
      bonus2Name: 'Mimořádné odměny',
      bonus2: 0,
      meal: 0           // Stravenkový paušál — без податку
    },
    deductions: {
      social: 7.1,      // %
      health: 4.5,      // %
      tax: 15,          // %
      taxCredit: 2570,  // Sleva na poplatníka, Kč/міс
      insurance: 0      // Poj. odpovědnosti, Kč/міс
    },
    shifts: {           // start — година початку, len — тривалість, brk — неоплачувані обіди, night — нічні години
      d12: { start: 6, len: 12, brk: 1, night: 0 },
      n12: { start: 18, len: 12, brk: 1, night: 7 },
      d8: { start: 6, len: 8, brk: 0.5, night: 0 },
      a8: { start: 14, len: 8, brk: 0.5, night: 0 },
      n8: { start: 22, len: 8, brk: 0.5, night: 7.5 }
    },
    vacHours: 11,       // скільки годин оплачується за день відпустки
    holHours: 11,       // скільки годин оплачується за свято / простій
    schedule: {
      start: '',        // дата першого дня схеми, РРРР-ММ-ДД
      pattern: 'ДД--ННН--ДД---НН--ДДД--НН---'
    },
    vacation: { balance: 0, date: '' } // залишок відпустки (год) на дату
  };

  const TYPES = {
    d12: { name: 'День 12 год', short: 'Д', kind: 'shift' },
    n12: { name: 'Ніч 12 год', short: 'Н', kind: 'shift' },
    d8: { name: 'Ранок 8 год (6–14)', short: 'Р8', kind: 'shift' },
    a8: { name: 'Обід 8 год (14–22)', short: 'О8', kind: 'shift' },
    n8: { name: 'Ніч 8 год (22–6)', short: 'Н8', kind: 'shift' },
    vac: { name: 'Відпустка', short: 'В', kind: 'vac' },
    hol: { name: 'Свято / простій', short: 'С', kind: 'hol' },
    off: { name: 'Вихідний', short: '', kind: 'off' }
  };

  const PATTERN_CODES = { 'Д': 'd12', 'Н': 'n12', 'р': 'd8', 'д': 'd8', 'о': 'a8', 'н': 'n8', '-': 'off', 'В': 'off' };

  function isObj(v) { return v && typeof v === 'object' && !Array.isArray(v); }
  function deepMerge(base, over) {
    const out = Array.isArray(base) ? base.slice() : Object.assign({}, base);
    if (!isObj(over)) return out;
    for (const k of Object.keys(over)) {
      out[k] = isObj(base[k]) && isObj(over[k]) ? deepMerge(base[k], over[k]) : over[k];
    }
    return out;
  }

  function newData() {
    return { settings: deepMerge(DEFAULTS, {}), days: {}, months: {} };
  }
  function normalize(data) {
    data = data || {};
    return {
      settings: deepMerge(DEFAULTS, data.settings || {}),
      days: data.days || {},
      months: data.months || {}
    };
  }

  function pad(n) { return String(n).padStart(2, '0'); }
  function key(y, m, d) { return y + '-' + pad(m + 1) + '-' + pad(d); }
  function keyOf(date) { return key(date.getFullYear(), date.getMonth(), date.getDate()); }
  function monthKey(y, m) { return y + '-' + pad(m + 1); }
  function parseKey(k) { const p = k.split('-').map(Number); return new Date(p[0], p[1] - 1, p[2]); }
  function dayDiff(a, b) {
    return Math.round((Date.UTC(b.getFullYear(), b.getMonth(), b.getDate()) -
      Date.UTC(a.getFullYear(), a.getMonth(), a.getDate())) / 864e5);
  }
  function daysInMonth(y, m) { return new Date(y, m + 1, 0).getDate(); }
  function isWeekend(date) { const w = date.getDay(); return w === 0 || w === 6; }

  function scheduled(data, date) {
    const s = data.settings.schedule;
    if (!s.start || !s.pattern) return { t: 'off', auto: true };
    const pat = Array.from(s.pattern);
    const n = dayDiff(parseKey(s.start), date);
    if (n < 0) return { t: 'off', auto: true };
    return { t: PATTERN_CODES[pat[n % pat.length]] || 'off', auto: true };
  }

  function dayEntry(data, date) {
    const saved = data.days[keyOf(date)];
    if (saved) return Object.assign({ ot: false }, saved, { auto: false });
    return Object.assign({ ot: false }, scheduled(data, date));
  }

  // Години однієї зміни: оплачувані, нічні, на суботу / неділю (пропорційно присутності).
  function shiftHours(data, date, t) {
    const s = data.settings.shifts[t];
    const paid = s.len - s.brk;
    const first = Math.min(24, s.start + s.len) - s.start; // присутність у перший календарний день
    const second = s.len - first;                           // перехід через північ
    const next = new Date(date.getFullYear(), date.getMonth(), date.getDate() + 1);
    const share = (h) => (s.len ? paid * h / s.len : 0);
    let sat = 0, sun = 0;
    if (date.getDay() === 6) sat += share(first);
    if (date.getDay() === 0) sun += share(first);
    if (second > 0 && next.getDay() === 6) sat += share(second);
    if (second > 0 && next.getDay() === 0) sun += share(second);
    // 300 Kč «Směna So-Ne» — тільки за зміну, яка повністю на суботі / неділі (звірено з пасхами 09 і 10/2026)
    const fullWeekend = isWeekend(date) && (second <= 0 || isWeekend(next));
    return { paid: paid, presence: s.len, night: s.night, sat: sat, sun: sun, weekendStart: fullWeekend };
  }

  function emptyHours() {
    return { base: 0, ot: 0, premium: 0, continuous: 0, hazard: 0, night: 0, sat: 0, sun: 0,
      weekendShifts: 0, vac: 0, hol: 0, shifts: 0, vacDays: 0, holDays: 0 };
  }

  function addDay(h, data, date, e) {
    const kind = (TYPES[e.t] || TYPES.off).kind;
    const st = data.settings;
    if (kind === 'shift') {
      const x = shiftHours(data, date, e.t);
      if (e.ot) { h.ot += x.paid; }
      else { h.base += x.paid; h.continuous += x.paid; h.hazard += x.presence; }
      h.premium += x.paid;
      h.night += x.night;
      h.sat += x.sat;
      h.sun += x.sun;
      if (x.weekendStart) h.weekendShifts += 1;
      h.shifts += 1;
    } else if (kind === 'vac') { h.vac += st.vacHours; h.vacDays += 1; }
    else if (kind === 'hol') { h.hol += st.holHours; h.holDays += 1; }
  }

  function monthValues(data, y, m) {
    const d = data.settings.monthly;
    const o = data.months[monthKey(y, m)] || {};
    const pick = (k) => (o[k] === undefined || o[k] === null || o[k] === '' ? d[k] : Number(o[k]));
    return { bonus1: pick('bonus1'), bonus2: pick('bonus2'), meal: pick('meal') };
  }

  const R = (x) => Math.round(x + 1e-9);
  const CEIL = (x) => Math.ceil(Math.round(x * 1000) / 1000);

  // Гроші з годин + щомісячних сум.
  function money(data, h, mv) {
    const st = data.settings, r = st.rates, dd = st.deductions, mo = st.monthly;
    const lines = [
      ['Основна', 'Časová mzda', h.base, R(r.base * h.base)],
      ['Понаднормові', 'Mzda za přesčas', h.ot, R(r.base * h.ot)],
      ['Премія', 'prémie časové', h.premium, R(r.premium * h.premium)],
      ['Доплата за понаднормові', 'Práce přesčas ' + r.otPct + '%', h.ot, R(r.avg * r.otPct / 100 * h.ot)],
      ['Субота', 'Příplatek sobota', h.sat, R(r.weekend * h.sat)],
      ['Неділя', 'Příplatek NE', h.sun, R(r.weekend * h.sun)],
      ['Зміни у вихідні', 'Směna So-Ne', h.weekendShifts, R(r.weekendShift * h.weekendShifts), 'зм.'],
      ['Нічні', 'Příplatek noční', h.night, R(r.night * h.night)],
      ['Шкідливі умови', 'Přípl. ztíž. prac. pr.', h.hazard, R(r.hazard * h.hazard)],
      ['Безперервне виробництво', 'Nepřetržitý provoz', h.continuous, R(r.continuous * h.continuous)],
      [mo.bonus1Name, 'бонус', null, R(mv.bonus1)],
      [mo.bonus2Name, 'бонус', null, R(mv.bonus2)],
      ['Відпустка', 'Řádná dovolená', h.vac, R(r.avg * h.vac)],
      ['Свята / простій', 'Svátek / překážka', h.hol, R(r.avg * h.hol)]
    ].map((l) => ({ name: l[0], cz: l[1], hours: l[2], amount: l[3], unit: l[4] || 'год' }));

    const gross = lines.reduce((s, l) => s + l.amount, 0);
    const social = CEIL(gross * dd.social / 100);
    const health = CEIL(gross * dd.health / 100);
    const taxBase = Math.ceil(gross / 100) * 100;
    const taxRaw = R(taxBase * dd.tax / 100);
    const tax = Math.max(0, taxRaw - dd.taxCredit);
    const net = gross - social - health - tax;
    const meal = R(mv.meal);
    const insurance = R(dd.insurance);
    const card = net + meal - insurance;
    return { lines, gross, social, health, taxBase, taxRaw, tax, net, meal, insurance, card };
  }

  // Повний розрахунок місяця. today — дата, до якої (включно) рахується «вже відпрацьовано».
  function computeMonth(data, y, m, today) {
    const n = daysInMonth(y, m);
    const all = emptyHours(), done = emptyHours();
    const days = [];
    for (let d = 1; d <= n; d++) {
      const date = new Date(y, m, d);
      const e = dayEntry(data, date);
      days.push({ date, key: keyOf(date), e });
      addDay(all, data, date, e);
      if (today && dayDiff(date, today) >= 0) addDay(done, data, date, e);
    }
    const mv = monthValues(data, y, m);
    const full = money(data, all, mv);
    const sofar = money(data, done, { bonus1: 0, bonus2: 0, meal: 0 });
    return {
      y, m, days, hours: all, doneHours: done, monthValues: mv,
      full, sofarGross: sofar.gross,
      workedHours: done.base + done.ot,
      plannedHours: all.base + all.ot
    };
  }

  // Залишок відпустки: баланс на дату мінус відпустки після цієї дати (включно із запланованими).
  function vacationLeft(data, horizonMonths) {
    const v = data.settings.vacation;
    if (!v.date) return null;
    const from = parseKey(v.date);
    let used = 0;
    const keys = Object.keys(data.days).filter((k) => data.days[k].t === 'vac' && dayDiff(from, parseKey(k)) > 0);
    used = keys.length * data.settings.vacHours;
    return v.balance - used;
  }

  const api = { DEFAULTS, TYPES, PATTERN_CODES, newData, normalize, deepMerge, key, keyOf, monthKey,
    parseKey, dayDiff, daysInMonth, dayEntry, scheduled, shiftHours, computeMonth, money, emptyHours,
    monthValues, vacationLeft };
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  root.Calc = api;
})(typeof self !== 'undefined' ? self : this);
