// Механика «с группами». Пары делятся на группы, в группе каждая пара играет
// с каждой один матч (до двух сетов, при 1:1 — супертай-брейк до 10). Первые
// два места выходят в плей-офф, где победитель группы играет со вторым местом
// другой группы. Нижней сетки нет.
//
// Плей-офф хранится так же, как верхняя сетка в механике «с сетками»
// (cat.up), поэтому для него переиспользуются те же функции и компоненты:
// playoffView() собирает «категорию-вид», где пары стоят в порядке жеребьёвки.
import {
  BYE,
  bracketSize,
  champion,
  counts,
  isWalkover,
  participants,
  winner,
  matchResult,
  newCategory,
  newMatch,
  newRounds,
  normalizeCategory,
  normalizeMatch,
  playedCount,
  matchCount,
  roundCounts,
  setResult,
  shuffle,
} from "@/lib/tournament";

export const MODE_BRACKET = "bracket";
export const MODE_GROUPS = "groups";
export const GROUP_SIZES = [8, 12, 16];
export const MODE_NAMES = { bracket: "С сетками", groups: "С группами" };

const SCHEDULE = {
  3: [[0, 1], [0, 2], [1, 2]],
  4: [[0, 1], [2, 3], [0, 2], [1, 3], [0, 3], [1, 2]],
};

export const groupsCount = (size) => (size === 8 ? 2 : 4);
export const groupSize = (size) => size / groupsCount(size);
// Сколько пар в плей-офф. При 12 парах (4 группы по 3) в нём все 12: победители
// групп сразу в 1/4 («проход» в 1/8), вторые и третьи места играют 1/8.
export const qualifiers = (size) => (size === 12 ? 12 : groupsCount(size) * 2);
// Сколько первых мест группы проходят дальше без дополнительного матча
export const topPlaces = (size) => (size === 12 ? 1 : 2);
export const groupLetter = (g) => "ABCDEFGH"[g];
export const clampGroupsSize = (n) => GROUP_SIZES.find((s) => s >= Math.round(n)) ?? 16;
export const schedule = (size) => SCHEDULE[groupSize(size)];
export const isGroups = (cat) => cat?.mode === MODE_GROUPS;
export const modeOf = (categories) => (categories.some(isGroups) ? MODE_GROUPS : MODE_BRACKET);

const newGroupMatches = (size) =>
  Array.from({ length: groupsCount(size) }, () => schedule(size).map(newMatch));
const newPlayoffTimes = (size) => roundCounts(qualifiers(size)).up.map(() => "");

/* ---------- создание и нормализация ---------- */

export function newGroupsCategory(i, size = 12) {
  const base = newCategory(i);
  return {
    mode: MODE_GROUPS,
    name: base.name,
    group: base.group,
    date: "",
    time: base.time,
    info: "",
    size,
    teams: base.teams,
    gm: newGroupMatches(size),
    up: newRounds("up", qualifiers(size)),
    lo: [],
    rt: { up: newPlayoffTimes(size), lo: [] },
    draw: null,
  };
}

export const newGroupsCategories = () =>
  ["1ª Masculina", "2ª Masculina", "3ª Masculina", "4ª Masculina", "1ª Femenina", "2ª Femenina", "4ª Femenina"].map(
    (_, i) => newGroupsCategory(i)
  );

const str = (v) => (typeof v === "string" ? v : "");

export function normalizeGroupsCategory(raw, i) {
  const base = newGroupsCategory(i);
  if (!raw || typeof raw !== "object") return base;
  const size = GROUP_SIZES.includes(Number(raw.size)) ? Number(raw.size) : 12;
  const q = qualifiers(size);
  const rc = roundCounts(q);
  const sched = schedule(size);
  const draw =
    Array.isArray(raw.draw) &&
    raw.draw.length === q &&
    raw.draw.every((d) => d && Number.isInteger(d.g) && d.g >= 0 && d.g < groupsCount(size) && Number.isInteger(d.p) && d.p >= 0 && d.p <= (size === 12 ? 2 : 1))
      ? raw.draw.map((d) => ({ g: d.g, p: d.p }))
      : null;
  return {
    mode: MODE_GROUPS,
    name: typeof raw.name === "string" ? raw.name : base.name,
    group: typeof raw.group === "string" ? raw.group : base.group,
    date: str(raw.date),
    time: str(raw.time),
    info: str(raw.info).slice(0, 1000),
    size,
    teams: base.teams.map((_, t) => ({ a: str(raw.teams?.[t]?.a), b: str(raw.teams?.[t]?.b) })),
    gm: Array.from({ length: groupsCount(size) }, (_, g) =>
      sched.map((_, m) => normalizeMatch(raw.gm?.[g]?.[m]))
    ),
    up: rc.up.map((n, r) => Array.from({ length: n }, (_, k) => normalizeMatch(raw.up?.[r]?.[k]))),
    lo: [],
    rt: { up: rc.up.map((_, r) => str(raw.rt?.up?.[r])), lo: [] },
    draw,
  };
}

// mode задан — все категории приводятся к нему; иначе по полю mode каждой.
export function normalizeTournamentCategories(raw, mode) {
  if (!Array.isArray(raw)) return mode === MODE_GROUPS ? newGroupsCategories() : null;
  return raw.map((c, i) =>
    (mode ?? c?.mode) === MODE_GROUPS ? normalizeGroupsCategory(c, i) : normalizeCategory(c, i)
  );
}

// Меняет число пар: матчи и плей-офф пересоздаются, имена остаются
export function resizeGroups(cat, size) {
  const n = clampGroupsSize(size);
  cat.size = n;
  cat.gm = newGroupMatches(n);
  cat.up = newRounds("up", qualifiers(n));
  cat.rt = { up: newPlayoffTimes(n), lo: [] };
  cat.draw = null;
}

export function resetGroupsResults(cat) {
  cat.gm = newGroupMatches(cat.size);
  cat.up = newRounds("up", qualifiers(cat.size));
  cat.draw = null;
}

/* ---------- группы ---------- */

export const groupTeams = (cat, g) => {
  const gs = groupSize(cat.size);
  return Array.from({ length: gs }, (_, k) => g * gs + k);
};
// Индексы двух пар в матче m группы g
export function matchPair(cat, g, m) {
  const gs = groupSize(cat.size);
  const [a, b] = schedule(cat.size)[m];
  return [g * gs + a, g * gs + b];
}
export const matchDecided = (cat, g, m) => matchResult(cat.gm[g][m]).w !== null;
export const groupDone = (cat, g) => cat.gm[g].every((_, m) => matchDecided(cat, g, m));
export const allGroupsDone = (cat) => cat.gm.every((_, g) => groupDone(cat, g));

// Матчи, сеты и геймы пары только по матчам её группы. `among` — учитывать
// только матчи против этих пар (для очной встречи).
export function groupStats(cat, g, t, among = null) {
  const st = { w: 0, l: 0, sw: 0, sl: 0, gw: 0, gl: 0 };
  cat.gm[g].forEach((match, m) => {
    const p = matchPair(cat, g, m);
    const k = p.indexOf(t);
    if (k === -1) return;
    if (among && !(among.includes(p[0]) && among.includes(p[1]))) return;
    const { w } = matchResult(match);
    if (w === null) return;
    if (w === k) st.w++;
    else st.l++;
    if (match.wo === 0 || match.wo === 1) return;
    match.s.forEach((set, si) => {
      const res = setResult(set[0], set[1]);
      if (res.win === null) return;
      if (res.win === k) st.sw++;
      else st.sl++;
      // геймы супертай-брейка (10:8) в счёт геймов не идут
      const superTb = si === 2 && Math.max(+set[0], +set[1]) >= 10;
      if (!superTb) {
        st.gw += +set[k];
        st.gl += +set[1 - k];
      }
    });
  });
  return st;
}

// Таблица группы. Порядок: победы; при равенстве побед — очная встреча
// (только когда в группе сыграны ВСЕ матчи, иначе она может сдвинуть другие
// пары на 1–2 места раньше времени); затем разница сетов и геймов.
export function groupTable(cat, g) {
  const diff = (st) => [st.sw - st.sl, st.gw - st.gl];
  const rows = groupTeams(cat, g).map((t) => ({ t, st: groupStats(cat, g, t) }));
  rows.sort((a, b) => b.st.w - a.st.w || a.t - b.t);
  const done = groupDone(cat, g);

  const ordered = [];
  for (let i = 0; i < rows.length; ) {
    let j = i;
    while (j < rows.length && rows[j].st.w === rows[i].st.w) j++;
    const bucket = rows.slice(i, j);
    if (bucket.length > 1) {
      const among = bucket.map((r) => r.t);
      for (const r of bucket) r.h2h = done ? groupStats(cat, g, r.t, among) : null;
      bucket.sort((a, b) => {
        if (done) {
          const d = b.h2h.w - a.h2h.w || diff(b.h2h)[0] - diff(a.h2h)[0] || diff(b.h2h)[1] - diff(a.h2h)[1];
          if (d) return d;
        }
        return diff(b.st)[0] - diff(a.st)[0] || diff(b.st)[1] - diff(a.st)[1] || a.t - b.t;
      });
    }
    ordered.push(...bucket);
    i = j;
  }
  return ordered.map(({ h2h, ...r }, i) => ({ ...r, place: i + 1 }));
}

/* ---------- жеребьёвка и плей-офф ---------- */

// Победитель группы — против второго места другой группы; порядок матчей и
// сторон случайный.
// 12 пар: слоты 0,3,6,9 — победители групп (проход в 1/4), в слотах 1–2, 4–5,
// 7–8, 10–11 — матчи 1/8 «второе место против третьего места другой группы».
// Победитель группы не попадает в четвертьфинале на пару своей же группы.
function makeDraw12() {
  const ids = [0, 1, 2, 3];
  let w = ids;
  let s = [1, 2, 3, 0];
  let t = [2, 3, 0, 1];
  for (let n = 0; n < 2000; n++) {
    const ws = shuffle(ids);
    const ss = shuffle(ids);
    const ts = shuffle(ids);
    if (ids.every((j) => ss[j] !== ts[j] && ss[j] !== ws[j] && ts[j] !== ws[j])) {
      [w, s, t] = [ws, ss, ts];
      break;
    }
  }
  return ids.flatMap((j) => {
    const match = [{ g: s[j], p: 1 }, { g: t[j], p: 2 }];
    if (Math.random() < 0.5) match.reverse();
    return [{ g: w[j], p: 0 }, ...match];
  });
}

export function makeDraw(cat) {
  if (cat.size === 12) return makeDraw12();
  const G = groupsCount(cat.size);
  const ids = Array.from({ length: G }, (_, g) => g);
  const winners = shuffle(ids);
  let seconds = null;
  for (let n = 0; n < 500 && !seconds; n++) {
    const s = shuffle(ids);
    if (s.every((g, i) => g !== winners[i])) seconds = s;
  }
  seconds ??= winners.map((_, i) => winners[(i + 1) % G]);
  return winners.flatMap((wg, i) => {
    const pair = [{ g: wg, p: 0 }, { g: seconds[i], p: 1 }];
    return Math.random() < 0.5 ? pair : pair.reverse();
  });
}

// Реальные номера пар по слотам плей-офф (по текущим таблицам групп)
export const resolveDraw = (cat) =>
  cat.draw ? cat.draw.map(({ g, p }) => groupTable(cat, g)[p].t) : null;

export const drawLabel = ({ g, p }) => `${p + 1} ${groupLetter(g)}`;

// «Категория» для верхней сетки плей-офф: слот k — пара из жеребьёвки
export function playoffView(cat) {
  const q = qualifiers(cat.size);
  const real = resolveDraw(cat);
  return {
    ...cat,
    size: q,
    teams: Array.from({ length: q }, (_, k) => (real ? cat.teams[real[k]] : { a: "", b: "" })),
    nums: real ? real.map((t) => t + 1) : null,
    lo: [],
    lockNames: true,
  };
}

/* ---------- сводка ---------- */

export function groupsProgress(cat) {
  const view = playoffView(cat);
  const groupMatches = cat.gm.reduce((n, g) => n + g.length, 0);
  const groupPlayed = cat.gm.reduce((n, g, gi) => n + g.filter((_, m) => matchDecided(cat, gi, m)).length, 0);
  return {
    played: groupPlayed + (cat.draw ? playedCount(view) : 0),
    total: groupMatches + matchCount(view, "up"),
  };
}

// Чемпион: { t, view } или null
export function groupsChampion(cat) {
  if (!cat.draw) return null;
  const view = playoffView(cat);
  const t = champion(view, "up");
  return t === null || t === BYE ? null : { t, view };
}

export const playoffRoundName = (cat) => ({ 4: "1/2", 8: "1/4", 12: "1/8" })[qualifiers(cat.size)] ?? "плей-офф";
export { bracketSize };

// Сводка для карточки/списка турниров обеих механик
export function summarize(categories) {
  let played = 0;
  let total = 0;
  const champs = [];
  for (const cat of categories) {
    if (isGroups(cat)) {
      const p = groupsProgress(cat);
      played += p.played;
      total += p.total;
      const c = groupsChampion(cat);
      if (c) champs.push(cat.name);
    } else {
      played += playedCount(cat);
      total += matchCount(cat);
      if (champion(cat, "up") !== null) champs.push(cat.name);
    }
  }
  return { played, total, champs: champs.length };
}

/* ---------- общая таблица результатов ---------- */

const range = (from, to) => ({ key: from, label: from >= to ? String(from) : `${from}–${to}` });
const roundName = { 1: "Финал", 2: "1/2", 4: "1/4", 8: "1/8" };

// Матчи, сеты и геймы пары в плей-офф (slot — место в сетке плей-офф)
function playoffStats(view, slot) {
  const st = { w: 0, l: 0, sw: 0, sl: 0, gw: 0, gl: 0 };
  counts(view).up.forEach((n, r) => {
    for (let i = 0; i < n; i++) {
      const p = participants(view, "up", r, i);
      const k = p.indexOf(slot);
      if (k === -1 || p.includes(null) || p.includes(BYE)) continue;
      const w = winner(view, "up", r, i);
      if (w === slot) st.w++;
      else if (w !== null) st.l++;
      const match = view.up[r][i];
      if (isWalkover(match)) continue;
      match.s.forEach((set, si) => {
        const res = setResult(set[0], set[1]);
        if (res.win === null) return;
        if (res.win === k) st.sw++;
        else st.sl++;
        if (!(si === 2 && Math.max(+set[0], +set[1]) >= 10)) {
          st.gw += +set[k];
          st.gl += +set[1 - k];
        }
      });
    }
  });
  return st;
}

const addStats = (a, b) => Object.fromEntries(Object.keys(a).map((x) => [x, a[x] + b[x]]));

// Итоговая таблица: 1–2 — финал, 3–4 / 5–8 — по раунду вылета в плей-офф,
// остальные места — по результатам групп (все третьи места, затем четвёртые).
export function groupsStandings(cat) {
  const G = groupsCount(cat.size);
  const q = qualifiers(cat.size);
  const view = playoffView(cat);
  const real = resolveDraw(cat);
  const rc = counts(view).up;
  const rows = [];

  for (let g = 0; g < G; g++) {
    const table = groupTable(cat, g);
    const done = groupDone(cat, g);
    for (const { t, st, place } of table) {
      const slot = real ? real.indexOf(t) : -1;
      let info;
      if (slot !== -1) {
        // вышла в плей-офф: идём по раундам, пока пара выигрывает
        let r = 0;
        let i = Array.from({ length: rc[0] }, (_, m) => m).find((m) => participants(view, "up", 0, m).includes(slot));
        while (r < rc.length - 1 && winner(view, "up", r, i) === slot) {
          r++;
          i = Math.floor(i / 2);
        }
        const w = winner(view, "up", r, i);
        if (w === slot) info = { key: 1, label: "1", text: "Чемпион", kind: "gold" };
        else if (w === null) info = { key: rc[r] + 0.5, label: "—", text: `Играет ${roundName[rc[r]]}`, kind: "live" };
        else {
          const p = range(rc[r] + 1, Math.min(2 * rc[r], q));
          info = { ...p, text: rc[r] === 1 ? "Финалист" : `Выбыли в ${roundName[rc[r]]}`, kind: "out" };
        }
        info.st = addStats(st, playoffStats(view, slot));
      } else if (!done) {
        info = { key: 100 + place, label: "—", text: `Играет в группе ${groupLetter(g)}`, kind: "live" };
      } else if (cat.size === 12) {
        info = { key: 50 + place, label: "—", text: place === 1 ? "Выходит в 1/4" : "Играет 1/8", kind: "live" };
      } else if (place <= 2) {
        info = { key: 50, label: "—", text: "Выходит в плей-офф", kind: "live" };
      } else {
        const p = range(q + (place - 3) * G + 1, q + (place - 2) * G);
        info = { ...p, text: `Выбыли в группе ${groupLetter(g)}`, kind: "out" };
      }
      rows.push({ t, ...info, st: info.st ?? st });
    }
  }

  return rows.sort(
    (a, b) =>
      a.key - b.key ||
      b.st.w - a.st.w ||
      b.st.sw - b.st.sl - (a.st.sw - a.st.sl) ||
      b.st.gw - b.st.gl - (a.st.gw - a.st.gl) ||
      a.t - b.t
  );
}
