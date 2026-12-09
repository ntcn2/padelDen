"use client";

import { useRef, useState } from "react";
import { Avatar, Bracket, TeamRow, cx, matches, pairs, plural } from "@/components/tournament/TournamentBoard";
import { BYE, MAX_TEAMS, counts, formatStart, newRounds, participants, matchResult, parseTeams, shuffle, teamLine, teamNames, toRoman } from "@/lib/tournament";
import {
  GROUP_SIZES,
  allGroupsDone,
  drawLabel,
  groupDone,
  groupLetter,
  groupSize,
  groupTable,
  groupsChampion,
  groupsCount,
  groupsProgress,
  groupsStandings,
  makeDraw,
  matchPair,
  newGroupsCategory,
  playoffRoundName,
  playoffView,
  qualifiers,
  topPlaces,
  resetGroupsResults,
  resizeGroups,
  schedule,
} from "@/lib/tournament-groups";

const signed = (n) => (n > 0 ? `+${n}` : String(n));
const groupsWord = (n) => plural(n, ["группа", "группы", "групп"]);

/**
 * Турнир «с группами»: категории → группы (каждый с каждым) → плей-офф.
 * Интерфейс как у TournamentBoard: `editable` включает ввод в админке.
 */
export default function GroupsBoard({ cats, editable = false, onChange }) {
  const [active, setActive] = useState(null);
  const boardRef = useRef(null);

  function open(ci) {
    const next = active === ci ? null : ci;
    setActive(next);
    if (next !== null) {
      requestAnimationFrame(() => boardRef.current?.scrollIntoView({ behavior: "smooth", block: "start" }));
    }
  }

  const edit = (fn) => {
    if (active === null || !onChange) return;
    const next = structuredClone(cats[active]);
    fn(next);
    onChange(cats.map((c, i) => (i === active ? next : c)));
  };

  function addCategory() {
    onChange([...cats, newGroupsCategory(cats.length)]);
    open(cats.length);
  }

  function removeCategory(ci) {
    if (cats.length <= 1) {
      alert("В турнире «с группами» должна остаться хотя бы одна категория.");
      return;
    }
    if (!confirm(`Удалить категорию «${cats[ci].name}» вместе с парами и счетами?`)) return;
    onChange(cats.filter((_, i) => i !== ci));
    setActive(null);
  }

  return (
    <div className="tb">
      <div className="tb-cats">
        {cats.map((cat, ci) => (
          <div key={ci} className="tb-cat-wrap">
            <GroupsCard cat={cat} ci={ci} active={active === ci} onClick={() => open(ci)} />
            {editable ? (
              <button type="button" className="tb-cat__del" title="Удалить категорию" aria-label="Удалить категорию" onClick={() => removeCategory(ci)}>
                ✕
              </button>
            ) : null}
          </div>
        ))}
        {editable ? (
          <button type="button" className="tb-cat tb-cat--add" onClick={addCategory}>
            <span className="tb-cat__plus">+</span>
            Добавить категорию
          </button>
        ) : null}
      </div>

      {!editable && cats.length === 0 ? <p className="tb-empty">Категории скоро появятся.</p> : null}

      <div ref={boardRef} className="tb-anchor">
        {active !== null ? (
          <GroupsCategory key={active} cat={cats[active]} ci={active} editable={editable} edit={edit} onRemove={() => removeCategory(active)} />
        ) : null}
      </div>
    </div>
  );
}

/* ---------- карточка категории ---------- */

function GroupsCard({ cat, ci, active, onClick }) {
  const { played, total } = groupsProgress(cat);
  const champ = groupsChampion(cat);
  const G = groupsCount(cat.size);
  const groupsDone = Array.from({ length: G }, (_, g) => groupDone(cat, g));
  return (
    <button type="button" onClick={onClick} className={cx("tb-cat", active && "tb-cat--active")}>
      <span className="tb-cat__top">
        <span className="tb-cat__num">{ci + 1}</span>
        <span className="tb-cat__arrow">{active ? "↓" : "↗"}</span>
      </span>

      <span className="tb-cat__meta">
        <span>{[toRoman(ci + 1), cat.group].filter(Boolean).join(" · ")}</span>
        <span className="tb-cat__dashes">
          {groupsDone.map((d, g) => (
            <i key={g} className={d ? "is-on" : ""} />
          ))}
        </span>
      </span>

      <span className="tb-cat__name">{cat.name}</span>

      <span className="tb-cat__rows">
        <span>
          <span>Старт</span>
          <b>{formatStart(cat)}</b>
        </span>
        <span>
          <span>Группы</span>
          <span>{groupsWord(G)} · по {pairs(groupSize(cat.size))}</span>
        </span>
        <span>
          <span>Плей-офф</span>
          <span>с {playoffRoundName(cat)} · {pairs(qualifiers(cat.size))}</span>
        </span>
      </span>

      {cat.info ? <span className="tb-cat__info">{cat.info}</span> : null}

      <span className="tb-cat__bottom">
        {champ ? (
          <>
            <span className="tb-cat__big tb-cat__big--champ">🏆</span>
            <span className="tb-cat__sub">
              <b>{teamNames(champ.view, champ.t).filter(Boolean).join(" / ")}</b>
              <br />
              чемпион
            </span>
          </>
        ) : (
          <>
            <span className="tb-cat__big">
              {played}
              <small>/{total}</small>
            </span>
            <span className="tb-cat__sub">
              матчей
              <br />
              сыграно
            </span>
          </>
        )}
      </span>
    </button>
  );
}

/* ---------- открытая категория ---------- */

function GroupsCategory({ cat, ci, editable, edit, onRemove }) {
  const [bulkOpen, setBulkOpen] = useState(false);
  const { played, total } = groupsProgress(cat);

  function onKeyDown(e) {
    if (e.key !== "Enter" || !e.target.matches("input[data-nav]")) return;
    const inputs = [...e.currentTarget.querySelectorAll("input[data-nav]")];
    const next = inputs[inputs.indexOf(e.target) + 1];
    if (next) {
      next.focus();
      next.select();
    }
  }

  return (
    <div className="tb-board" onKeyDown={onKeyDown}>
      <div className="tb-board__head">
        <div className="tb-board__title-wrap">
          {editable ? (
            <>
              <label className="eyebrow tb-board__group">
                {toRoman(ci + 1)} ·
                <input value={cat.group} placeholder="группа, например Мужская" onChange={(e) => edit((c) => { c.group = e.target.value; })} />
              </label>
              <input
                className="tb-board__title tb-board__title--input"
                value={cat.name}
                placeholder="Название категории"
                onChange={(e) => edit((c) => { c.name = e.target.value; })}
              />
            </>
          ) : (
            <>
              <p className="eyebrow">{[toRoman(ci + 1), cat.group].filter(Boolean).join(" · ")}</p>
              <h2 className="tb-board__title">{cat.name}</h2>
            </>
          )}
        </div>

        <div className="tb-board__actions">
          {editable ? (
            <label className="tb-chip">
              Старт
              <input type="date" value={cat.date} onChange={(e) => edit((c) => { c.date = e.target.value; })} />
              <input type="time" value={cat.time} onChange={(e) => edit((c) => { c.time = e.target.value; })} />
            </label>
          ) : (
            <span className="tb-chip">
              Старт <b>{formatStart(cat)}</b>
            </span>
          )}
          <span className="tb-chip tb-chip--accent">
            {played} / {matches(total)}
          </span>
          {editable ? (
            <>
              <button type="button" className={cx("tb-btn", bulkOpen && "tb-btn--on")} onClick={() => setBulkOpen((v) => !v)}>
                Внести пары списком
              </button>
              <button
                type="button"
                className="tb-btn"
                onClick={() => {
                  if (!confirm("Сбросить все счета и жеребьёвку плей-офф в этой категории? Имена останутся.")) return;
                  edit(resetGroupsResults);
                }}
              >
                Сбросить результаты
              </button>
              <button
                type="button"
                className="tb-btn tb-btn--danger"
                onClick={() => {
                  if (!confirm("Очистить категорию: имена пар, счета, время и жеребьёвку? Название останется.")) return;
                  edit((c) => Object.assign(c, newGroupsCategory(ci, c.size), { name: c.name, group: c.group, info: c.info }));
                }}
              >
                Очистить категорию
              </button>
              <button type="button" className="tb-btn tb-btn--danger" onClick={onRemove}>
                Удалить категорию
              </button>
            </>
          ) : null}
        </div>
      </div>

      {editable ? (
        <label className="tb-desc">
          Описание категории
          <textarea
            rows={3}
            maxLength={1000}
            value={cat.info}
            placeholder="Например: взнос, призы, место проведения. Показывается рядом с датой старта."
            onChange={(e) => edit((c) => { c.info = e.target.value; })}
          />
        </label>
      ) : cat.info ? (
        <p className="tb-desc-text">{cat.info}</p>
      ) : null}

      {editable ? (
        <div className="tb-board__infos">
          <label className="tb-chip">
            Количество пар
            <select
              value={cat.size}
              onChange={(e) => {
                const n = +e.target.value;
                if (groupsProgress(cat).played > 0 && !confirm("Изменение количества пар заново разобьёт пары на группы и сбросит все счета и жеребьёвку. Имена останутся. Продолжить?")) return;
                edit((c) => resizeGroups(c, n));
              }}
            >
              {GROUP_SIZES.map((n) => (
                <option key={n} value={n}>
                  {pairs(n)} · {n * 2} игроков · {groupsWord(groupsCount(n))}
                </option>
              ))}
            </select>
          </label>
          <span className="tb-chip">
            В группе <b>{pairs(groupSize(cat.size))} · {matches(schedule(cat.size).length)}</b>
          </span>
          <span className="tb-chip">
            В плей-офф <b>{pairs(qualifiers(cat.size))} · с {playoffRoundName(cat)}</b>
          </span>
        </div>
      ) : null}

      {editable && bulkOpen ? <BulkPanel cat={cat} edit={edit} onClose={() => setBulkOpen(false)} /> : null}

      {cat.gm.map((_, g) => (
        <GroupPanel key={g} cat={cat} g={g} editable={editable} edit={edit} />
      ))}

      <Playoff cat={cat} editable={editable} edit={edit} />
      <Results cat={cat} />
    </div>
  );
}

/* ---------- ввод пар списком ---------- */

function BulkPanel({ cat, edit, onClose }) {
  const [text, setText] = useState(() => cat.teams.map(teamLine).filter(Boolean).join("\n"));

  function apply(random) {
    let list = parseTeams(text);
    if (!list.length) return;
    if (groupsProgress(cat).played > 0 && !confirm("В категории уже есть счета. Расстановка пар сбросит все результаты. Продолжить?")) return;
    if (random) list = shuffle(list);
    edit((c) => {
      c.teams = Array.from({ length: MAX_TEAMS }, (_, i) => list[i] || { a: "", b: "" });
      resizeGroups(c, GROUP_SIZES.find((s) => s >= list.length) ?? 16);
    });
    onClose();
  }

  return (
    <div className="tb-panel tb-bulk">
      <p>
        Одна пара в строке, игроки через «/». В турнире может быть {GROUP_SIZES.join(", ")} пар — если строк другое число, возьмём ближайший больший размер.
        Пары попадают в группы по порядку: первые в группу A, следующие в B и так далее.
      </p>
      <textarea autoFocus rows={8} value={text} onChange={(e) => setText(e.target.value)} placeholder={"Макс / Никита\nОлег / Игорь\nЖеня / Вася\n…"} />
      <div className="tb-bulk__actions">
        <button type="button" className="tb-btn tb-btn--accent" onClick={() => apply(false)}>
          Расставить по порядку
        </button>
        <button type="button" className="tb-btn tb-btn--dark" onClick={() => apply(true)}>
          🎲 Жеребьёвка групп (случайно)
        </button>
        <button type="button" className="tb-btn" onClick={onClose}>
          Закрыть
        </button>
      </div>
    </div>
  );
}

/* ---------- группа ---------- */

function GroupPanel({ cat, g, editable, edit }) {
  const rows = groupTable(cat, g);
  const done = groupDone(cat, g);
  return (
    <section className="tb-panel tb-group">
      <div className="tb-panel__head">
        <h3>Группа {groupLetter(g)}</h3>
        <p>
          {pairs(groupSize(cat.size))}, каждая играет с каждой.{" "}
          {cat.size === 12
            ? "Победитель группы сразу выходит в 1/4, второе и третье места играют 1/8."
            : "Первые два места выходят в плей-офф."}
          {done ? "" : " Очная встреча при равенстве побед учитывается, когда сыграны все матчи группы."}
        </p>
      </div>

      <div className="tb-table-wrap">
        <table className="tb-table tb-table--group">
          <thead>
            <tr>
              <th>Место</th>
              <th>Пара</th>
              <th className="tb-num">Матчи В–П</th>
              <th className="tb-num">Сеты</th>
              <th className="tb-num">Геймы</th>
            </tr>
          </thead>
          <tbody>
            {rows.map(({ t, st, place }) => (
              <tr key={t} className={done && place <= topPlaces(cat.size) ? "is-top" : ""}>
                <td className="tb-place">{done && place <= topPlaces(cat.size) ? `✓ ${place}` : place}</td>
                <td>
                  <div className="tb-pair-cell">
                    <Avatar cat={cat} t={t} />
                    <span className="tb-row__names">
                      {editable
                        ? ["a", "b"].map((f) => (
                            <input
                              key={f}
                              data-nav
                              className="tb-name"
                              value={cat.teams[t][f]}
                              placeholder="+ имя игрока"
                              onChange={(e) => edit((c) => { c.teams[t][f] = e.target.value; })}
                            />
                          ))
                        : teamNames(cat, t).filter(Boolean).map((n, j) => <span key={j}>{n}</span>)}
                    </span>
                  </div>
                </td>
                <td className="tb-num">{st.w}–{st.l}</td>
                <td className="tb-num">
                  {st.sw}–{st.sl}
                  <span className="tb-diff">{signed(st.sw - st.sl)}</span>
                </td>
                <td className="tb-num">
                  {st.gw}–{st.gl}
                  <span className="tb-diff">{signed(st.gw - st.gl)}</span>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>

      <div className="tb-gmatches">
        {cat.gm[g].map((_, m) => (
          <GroupMatch key={m} cat={cat} g={g} m={m} editable={editable} edit={edit} />
        ))}
      </div>
    </section>
  );
}

function GroupMatch({ cat, g, m, editable, edit }) {
  const p = matchPair(cat, g, m);
  const match = cat.gm[g][m];
  const { w: side, errors } = matchResult(match);
  const w = side === null ? null : p[side];
  const badSets = new Set(errors.map((e) => e.si));
  const editMatch = (fn) => edit((c) => fn(c.gm[g][m]));

  return (
    <div className={cx("tb-match", w !== null && "tb-match--done", errors.length > 0 && "tb-match--error")}>
      <span className="tb-match__num">#{m + 1}</span>

      {editable || match.court || match.time ? (
        <div className="tb-match__meta">
          {editable || match.time ? (
            <label className="tb-chip tb-chip--xs">
              Время
              {editable ? (
                <input type="time" value={match.time ?? ""} onChange={(e) => editMatch((x) => { x.time = e.target.value; })} />
              ) : (
                <b>{match.time}</b>
              )}
            </label>
          ) : null}
          {editable || match.court ? (
            <label className="tb-chip tb-chip--xs">
              Корт
              {editable ? (
                <input
                  className="tb-court"
                  inputMode="numeric"
                  maxLength={3}
                  placeholder="—"
                  value={match.court ?? ""}
                  onChange={(e) => editMatch((x) => { x.court = e.target.value; })}
                />
              ) : (
                <b>{match.court}</b>
              )}
            </label>
          ) : null}
        </div>
      ) : null}

      {p.map((t, k) => (
        <TeamRow
          key={k}
          cat={cat}
          br="gm"
          r={0}
          i={m}
          k={k}
          t={t}
          match={match}
          w={w}
          ready
          bye={false}
          badSets={badSets}
          editable={editable}
          edit={edit}
          editMatch={editMatch}
        />
      ))}

      {errors.length ? (
        <div className="tb-match__note">
          {errors.map((e) => (
            <span key={e.si}>
              <b>Сет {e.si + 1}:</b> {e.text}
            </span>
          ))}
        </div>
      ) : null}
    </div>
  );
}

/* ---------- плей-офф ---------- */

function Playoff({ cat, editable, edit }) {
  const view = playoffView(cat);
  const ready = allGroupsDone(cat);
  const playedInPlayoff = cat.up.some((round) => round.some((m) => matchResult(m).w !== null));

  const editPlayoff = (fn) =>
    edit((c) => {
      const v = playoffView(c);
      fn(v); // v.up и v.rt — те же массивы, что в c
    });

  function draw() {
    if (cat.draw && playedInPlayoff && !confirm("В плей-офф уже есть счета. Новая жеребьёвка сбросит их. Продолжить?")) return;
    edit((c) => {
      c.draw = makeDraw(c);
      c.up = newRounds("up", qualifiers(c.size));
    });
  }

  // Матчи первого круга по жеребьёвке; у победителя группы при 12 парах — проход
  const firstRound = cat.draw
    ? Array.from({ length: counts(view).up[0] }, (_, i) => participants(view, "up", 0, i)).map((p) =>
        p.map((slot) => (slot === BYE ? null : cat.draw[slot]))
      )
    : [];

  return (
    <>
      <section className="tb-panel tb-draw">
        <div className="tb-panel__head">
          <h3>Плей-офф</h3>
          <p>
            {cat.size === 12
              ? "Победители групп сразу выходят в 1/4. Вторые и третьи места играют 1/8 (второе место против третьего места другой группы), победители 1/8 играют в 1/4 с победителями групп."
              : "Победитель группы играет со вторым местом другой группы."}{" "}
            Пары определяет жеребьёвка после того, как сыграны все группы.
          </p>
        </div>
        {cat.draw ? (
          <div className="tb-draw__list">
            {firstRound.map(([a, b], i) => (
              <span key={i} className="tb-chip">
                {playoffRoundName(cat)} #{i + 1}{" "}
                <b>{b ? `${drawLabel(a)} — ${drawLabel(b)}` : `${drawLabel(a)} — сразу в 1/4`}</b>
              </span>
            ))}
          </div>
        ) : (
          <p className="tb-draw__empty">
            {ready ? "Все группы сыграны — осталось провести жеребьёвку." : "Жеребьёвка появится, когда будут сыграны все матчи в группах."}
          </p>
        )}
        {editable ? (
          <div className="tb-bulk__actions">
            <button type="button" className="tb-btn tb-btn--accent" disabled={!ready} onClick={draw}>
              🎲 {cat.draw ? "Перебросить жеребьёвку" : `Жеребьёвка ${playoffRoundName(cat)}`}
            </button>
          </div>
        ) : null}
      </section>

      {cat.draw ? <Bracket cat={view} br="up" editable={editable} edit={editPlayoff} /> : null}
    </>
  );
}

/* ---------- общая таблица результатов ---------- */

const MEDAL = { 1: "🥇", 2: "🥈", 3: "🥉" };

function Results({ cat }) {
  const rows = groupsStandings(cat);
  const q = qualifiers(cat.size);
  return (
    <section className="tb-panel tb-results">
      <div className="tb-panel__head">
        <h3>Таблица результатов</h3>
        <p>
          {q === cat.size
            ? "Все места разыгрываются в плей-офф."
            : `Места 1–${q} разыгрываются в плей-офф, остальные определяются по результатам групп.`}{" "}
          Обновляется по мере ввода счёта.
        </p>
      </div>
      <div className="tb-table-wrap">
        <table className="tb-table">
          <thead>
            <tr>
              <th>Место</th>
              <th>Пара</th>
              <th>Статус</th>
              <th className="tb-num">Матчи В–П</th>
              <th className="tb-num">Сеты</th>
              <th className="tb-num">Геймы</th>
            </tr>
          </thead>
          <tbody>
            {rows.map(({ t, st, ...row }) => (
              <tr key={t} className={row.key <= 3 ? "is-top" : ""}>
                <td className="tb-place">
                  {row.label === "—" ? <span className="tb-place--dash">—</span> : `${MEDAL[row.key] ?? ""} ${row.label}`}
                </td>
                <td>
                  <div className="tb-pair-cell">
                    <Avatar cat={cat} t={t} />
                    <span className="tb-row__names">
                      {teamNames(cat, t).filter(Boolean).map((n, j) => <span key={j}>{n}</span>)}
                    </span>
                  </div>
                </td>
                <td>
                  <span className={`tb-status tb-status--${row.kind}`}>{row.text}</span>
                </td>
                <td className="tb-num">{st.w}–{st.l}</td>
                <td className="tb-num">
                  {st.sw}–{st.sl}
                  <span className="tb-diff">{signed(st.sw - st.sl)}</span>
                </td>
                <td className="tb-num">
                  {st.gw}–{st.gl}
                  <span className="tb-diff">{signed(st.gw - st.gl)}</span>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </section>
  );
}
