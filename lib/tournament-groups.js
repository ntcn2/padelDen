// Механика «с группами». Админ сам задаёт группы (у каждой своё число пар,
// от 3 до 6) и сколько мест из группы выходят дальше (1 или 1–2). В группе
// каждая пара играет с каждой один матч (до двух сетов, при 1:1 —
// супертай-брейк до 10). В плей-офф должно выйти 2, 4, 8 или 16 пар — тогда он
// начинается с финала, 1/2, 1/4 или 1/8. При выходе двух мест победитель группы
// играет со вторым местом другой группы. Нижней сетки нет.
//
// Участники категории — отдельный список `roster` (его заполняют первым).
// `place` — расстановка участников по местам в группах (перестановка номеров
// из roster, по порядку групп A, B, …) или null, пока не распределены.
// `teams` — производное: кто стоит на каждом месте; его читают таблицы,
// сетка и сайт. Смена схемы не трогает roster.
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
  clearScores,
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
export const MODE_NAMES = { bracket: "С сетками", groups: "С группами" };

export const MAX_GROUPS = 16;
export const GROUP_MIN = 3;
export const GROUP_MAX = 6;
export const MAX_GROUP_TEAMS = MAX_GROUPS * GROUP_MAX;
export const PLAYOFF_SIZES = [2, 4, 8, 16];
const DEFAULT_GROUPS = [3, 3, 3, 3];
const DEFAULT_ADV = 2;

// Порядок матчей в группе. Для 3 и 4 пар — как было, чтобы не сдвинуть уже
// внесённые счета; для 5–6 пар — круговая система по турам.
const SCHEDULE = {
  3: [[0, 1], [0, 2], [1, 2]],
  4: [[0, 1], [2, 3], [0, 2], [1, 3], [0, 3], [1, 2]],
};
function roundRobin(n) {
  const m = n % 2 ? n + 1 : n;
  const pos = Array.from({ length: m }, (_, i) => i);
  const out = [];
  for (let r = 0; r < m - 1; r++) {
    for (let i = 0; i < m / 2; i++) {
      const a = pos[i];
      const b = pos[m - 1 - i];
      if (a < n && b < n) out.push(a < b ? [a, b] : [b, a]);
    }
    pos.splice(1, 0, pos.pop());
  }
  return out;
}
export const schedule = (n) => (SCHEDULE[n] ??= roundRobin(n));

export const groupsCount = (cat) => cat.groups.length;
export const totalPairs = (groups) => groups.reduce((a, b) => a + b, 0);
export const groupOffset = (cat, g) => totalPairs(cat.groups.slice(0, g));
// Сколько первых мест группы выходят в плей-офф
export const topPlaces = (cat) => cat.adv;
// Сколько пар в плей-офф
export const qualifiers = (cat) => cat.groups.length * cat.adv;
// Можно ли так: в плей-офф должно выйти 2, 4, 8 или 16 пар
export const validConfig = (G, adv) => PLAYOFF_SIZES.includes(G * adv);
export const groupLetter = (g) => "ABCDEFGHIJKLMNOP"[g];
export const isGroups = (cat) => cat?.mode === MODE_GROUPS;
export const modeOf = (categories) => (categories.some(isGroups) ? MODE_GROUPS : MODE_BRACKET);

// Раскладывает N пар по G группам поровну: 14 на 4 → 4, 4, 3, 3. null — если
// так не выйдет (в группе должно быть от GROUP_MIN до GROUP_MAX пар).
export function distribute(n, g) {
  const base = Math.floor(n / g);
  const extra = n % g;
  if (base < GROUP_MIN || base + (extra ? 1 : 0) > GROUP_MAX) return null;
  return Array.from({ length: g }, (_, i) => base + (i < extra ? 1 : 0));
}

// Все рабочие схемы для N пар: группы и сколько мест выходит
export function schemesFor(n) {
  const out = [];
  for (let g = 1; g <= MAX_GROUPS; g++) {
    const groups = distribute(n, g);
    if (!groups) continue;
    for (const adv of [1, 2]) if (validConfig(g, adv)) out.push({ groups, adv, key: `${g}-${adv}` });
  }
  return out;
}

const newGroupMatches = (groups) => groups.map((n) => schedule(n).map(newMatch));
const newPlayoffTimes = (q) => roundCounts(q).up.map(() => "");
const emptyTeams = () => Array.from({ length: MAX_GROUP_TEAMS }, () => ({ a: "", b: "" }));

/* ---------- создание и нормализация ---------- */

export function newGroupsCategory(i, groups = DEFAULT_GROUPS, adv = DEFAULT_ADV) {
  const base = newCategory(i);
  const q = groups.length * adv;
  return {
    mode: MODE_GROUPS,
    name: base.name,
    group: base.group,
    date: "",
    time: base.time,
    info: "",
    venue: "",
    groups: [...groups],
    adv,
    size: totalPairs(groups),
    roster: [],
    place: null,
    teams: emptyTeams(),
    gm: newGroupMatches(groups),
    up: newRounds("up", q),
    lo: [],
    rt: { up: newPlayoffTimes(q), lo: [] },
    draw: null,
  };
}

export const newGroupsCategories = () =>
  ["1ª Masculina", "2ª Masculina", "3ª Masculina", "4ª Masculina", "1ª Femenina", "2ª Femenina", "4ª Femenina"].map(
    (_, i) => newGroupsCategory(i)
  );

const str = (v) => (typeof v === "string" ? v : "");

// Старые категории хранили только число пар (8, 12 или 16)
const LEGACY = { 8: [[4, 4], 2], 12: [[3, 3, 3, 3], 1], 16: [[4, 4, 4, 4], 2] };

function readConfig(raw) {
  const ok =
    Array.isArray(raw.groups) &&
    raw.groups.length >= 1 &&
    raw.groups.length <= MAX_GROUPS &&
    raw.groups.every((n) => Number.isInteger(n) && n >= GROUP_MIN && n <= GROUP_MAX) &&
    (raw.adv === 1 || raw.adv === 2) &&
    validConfig(raw.groups.length, raw.adv);
  if (ok) return [raw.groups, raw.adv];
  return LEGACY[Number(raw.size)] ?? [DEFAULT_GROUPS, DEFAULT_ADV];
}

const pairOf = (x) => ({ a: str(x?.a).slice(0, 80), b: str(x?.b).slice(0, 80) });

// Участники и расстановка. Старые категории списка не имели: участники — это
// пары, стоявшие в группах, расставленные по порядку.
function readRoster(raw, total) {
  let roster;
  let place;
  if (Array.isArray(raw.roster)) {
    roster = raw.roster.slice(0, MAX_GROUP_TEAMS).map(pairOf);
    const p = raw.place;
    const ok =
      Array.isArray(p) &&
      p.length === roster.length &&
      roster.length === total &&
      new Set(p).size === p.length &&
      p.every((x) => Number.isInteger(x) && x >= 0 && x < roster.length);
    place = ok ? [...p] : null;
  } else {
    roster = Array.from({ length: total }, (_, t) => pairOf(raw.teams?.[t]));
    place = roster.map((_, k) => k);
  }
  return { roster, place, teams: teamsFrom(roster, place) };
}

function teamsFrom(roster, place) {
  const teams = emptyTeams();
  if (place) place.forEach((ri, k) => (teams[k] = { ...roster[ri] }));
  return teams;
}

export const syncTeams = (cat) => {
  cat.teams = teamsFrom(cat.roster, cat.place);
};

export function normalizeGroupsCategory(raw, i) {
  if (!raw || typeof raw !== "object") return newGroupsCategory(i);
  const [groups, adv] = readConfig(raw);
  const base = newGroupsCategory(i, groups, adv);
  const q = groups.length * adv;
  const rc = roundCounts(q);
  const draw =
    Array.isArray(raw.draw) &&
    raw.draw.length === q &&
    raw.draw.every((d) => d && Number.isInteger(d.g) && d.g >= 0 && d.g < groups.length && Number.isInteger(d.p) && d.p >= 0 && d.p < adv)
      ? raw.draw.map((d) => ({ g: d.g, p: d.p }))
      : null;
  return {
    ...base,
    name: typeof raw.name === "string" ? raw.name : base.name,
    group: typeof raw.group === "string" ? raw.group : base.group,
    date: str(raw.date),
    time: str(raw.time),
    info: str(raw.info).slice(0, 1000),
    venue: str(raw.venue).slice(0, 80),
    ...readRoster(raw, totalPairs(groups)),
    gm: groups.map((n, g) => schedule(n).map((_, m) => normalizeMatch(raw.gm?.[g]?.[m]))),
    up: rc.up.map((n, r) => Array.from({ length: n }, (_, k) => normalizeMatch(raw.up?.[r]?.[k]))),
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

// Новые группы и выход: матчи, жеребьёвка и плей-офф сбрасываются, имена пар
// остаются на своих номерах. Недопустимое сочетание не применяется.
export function setGroupsConfig(cat, groups, adv) {
  if (!validConfig(groups.length, adv)) return false;
  const q = groups.length * adv;
  cat.groups = [...groups];
  cat.adv = adv;
  cat.size = totalPairs(groups);
  cat.gm = newGroupMatches(groups);
  cat.up = newRounds("up", q);
  cat.rt = { up: newPlayoffTimes(q), lo: [] };
  cat.draw = null;
  if (cat.place && cat.place.length !== cat.size) cat.place = null;
  syncTeams(cat);
  return true;
}

// Есть ли что терять при перестройке групп: счета, корты, время, жеребьёвка
export function hasProgress(cat) {
  const used = (m) => m.s.some(([a, b]) => a || b) || m.court || m.time || m.wo === 0 || m.wo === 1;
  return Boolean(cat.draw) || cat.gm.some((g) => g.some(used)) || cat.up.some((r) => r.some(used));
}

// Новый список участников. Число не изменилось — только имена, результаты
// остаются. Изменилось — расстановка снимается, схема подбирается под новое
// число пар (та же, если подходит, иначе ближайшая по числу групп).
export function setRoster(cat, roster) {
  const sameSize = roster.length === cat.roster.length;
  cat.roster = roster.slice(0, MAX_GROUP_TEAMS).map(pairOf);
  if (sameSize) return syncTeams(cat);
  cat.place = null;
  const n = cat.roster.length;
  const list = schemesFor(n);
  const G = cat.groups.length;
  const pick =
    list.find((sc) => sc.groups.length === G && sc.adv === cat.adv) ??
    [...list].sort((a, b) => Math.abs(a.groups.length - G) - Math.abs(b.groups.length - G) || (a.adv === cat.adv ? -1 : 1))[0];
  if (pick) setGroupsConfig(cat, pick.groups, pick.adv);
  else syncTeams(cat);
}

// Расставить участников по группам: по порядку или случайно (жеребьёвка)
export function placeRoster(cat, random) {
  if (cat.roster.length !== cat.size) return false;
  const order = cat.roster.map((_, k) => k);
  cat.place = random ? shuffle(order) : order;
  resetGroupsResults(cat);
  syncTeams(cat);
  return true;
}

// Ручная расстановка: поставить участника ri на место slot. Тот, кто стоял на
// этом месте, переходит на прежнее место участника ri (обмен). Счёт матчей
// с участием этих двух мест стирается (корты и время остаются), жеребьёвка
// плей-офф сбрасывается.
function moveSlots(cat, slot, ri) {
  const place = cat.place ?? cat.roster.map((_, k) => k);
  return { place, from: place.indexOf(ri) };
}

export function moveAffects(cat, slot, ri) {
  const { from } = moveSlots(cat, slot, ri);
  if (from < 0 || from === slot) return { scores: false, playoff: false };
  let scores = false;
  cat.gm.forEach((list, g) =>
    list.forEach((m, i) => {
      const [x, y] = matchPair(cat, g, i);
      if ([x, y].some((t) => t === slot || t === from) && (matchResult(m).w !== null || m.s.some(([a, b]) => a !== "" || b !== "") || m.wo))
        scores = true;
    })
  );
  return { scores, playoff: Boolean(cat.draw) };
}

export function movePair(cat, slot, ri) {
  if (cat.roster.length !== cat.size || slot < 0 || slot >= cat.size) return false;
  const { place, from } = moveSlots(cat, slot, ri);
  if (from < 0 || from === slot) return false;
  [place[slot], place[from]] = [place[from], place[slot]];
  cat.place = [...place];
  cat.gm.forEach((list, g) =>
    list.forEach((m, i) => {
      if (matchPair(cat, g, i).some((t) => t === slot || t === from)) {
        m.s = newMatch().s;
        delete m.wo;
      }
    })
  );
  if (cat.draw) {
    cat.up = newRounds("up", qualifiers(cat));
    cat.draw = null;
  }
  syncTeams(cat);
  return true;
}

// Сбросить счёт групп и плей-офф. Корты и время матчей остаются.
export function resetGroupsResults(cat) {
  const keep = (fresh, old) => fresh.map((list, i) => list.map((_, k) => clearScores(old?.[i]?.[k])));
  cat.gm = keep(newGroupMatches(cat.groups), cat.gm);
  cat.up = keep(newRounds("up", qualifiers(cat)), cat.up);
  cat.draw = null;
}

/* ---------- группы ---------- */

export const groupTeams = (cat, g) => {
  const off = groupOffset(cat, g);
  return Array.from({ length: cat.groups[g] }, (_, k) => off + k);
};
// Индексы двух пар в матче m группы g
export function matchPair(cat, g, m) {
  const off = groupOffset(cat, g);
  const [a, b] = schedule(cat.groups[g])[m];
  return [off + a, off + b];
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
export function makeDraw(cat) {
  const G = groupsCount(cat);
  if (cat.adv === 1) return shuffle(Array.from({ length: G }, (_, g) => ({ g, p: 0 })));
  if (G === 1) return [{ g: 0, p: 0 }, { g: 0, p: 1 }];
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
  const q = qualifiers(cat);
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

export const playoffRoundName = (cat) => ({ 2: "финала", 4: "1/2", 8: "1/4", 16: "1/8" })[qualifiers(cat)] ?? "плей-офф";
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
  const G = groupsCount(cat);
  const q = qualifiers(cat);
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
      } else if (place <= cat.adv) {
        info = { key: 50, label: "—", text: "Выходит в плей-офф", kind: "live" };
      } else {
        const top = cat.adv;
        const p = range(q + (place - top - 1) * G + 1, q + (place - top) * G);
        info = { ...p, text: `Выбыли в группе ${groupLetter(g)}`, kind: "out" };
      }
      rows.push({ t, ...info, st: info.st ?? st });
    }
  }

  // Круг вылета задаёт порядок, внутри круга места делятся по очкам: победы,
  // затем разница сетов и геймов. Каждой паре — своё место (1, 2, 3, 4, …).
  return rows
    .sort(
      (a, b) =>
        a.key - b.key ||
        b.st.w - a.st.w ||
        b.st.sw - b.st.sl - (a.st.sw - a.st.sl) ||
        b.st.gw - b.st.gl - (a.st.gw - a.st.gl) ||
        a.t - b.t
    )
    .map((r, i) => (r.kind === "live" ? r : { ...r, key: i + 1, label: String(i + 1) }));
}
