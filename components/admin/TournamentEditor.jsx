"use client";

import { useEffect, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import TournamentBoard from "@/components/tournament/TournamentBoard";
import GroupsBoard from "@/components/tournament/GroupsBoard";
import { MODE_NAMES } from "@/lib/tournament-groups";
import { TrashIcon } from "@/components/Icons";
import { deleteTournament, saveTournament, setTournamentPublished } from "@/lib/repositories/tournament";

const SAVE_DELAY = 700;

const STATUS_TEXT = {
  pending: "Есть несохранённые изменения…",
  saving: "Сохраняем…",
  saved: "Сохранено — на сайте уже видно",
};

// Название, описание, архив и категории турнира. Сохраняется весь турнир
// целиком с небольшой задержкой после последней правки.
export default function TournamentEditor({ tournament }) {
  const router = useRouter();
  const [deleting, setDeleting] = useState(false);
  const [published, setPublished] = useState(tournament.published);
  const [publishing, setPublishing] = useState(false);
  const [data, setData] = useState({
    title: tournament.title,
    subtitle: tournament.subtitle,
    archived: tournament.archived,
    categories: tournament.categories,
    mode: tournament.mode,
  });
  const [status, setStatus] = useState("idle");
  const [error, setError] = useState("");
  const timer = useRef(null);
  const latest = useRef(data);
  const dirty = useRef(false);
  // Копия несохранённых правок в браузере: если сохранение не прошло (сайт
  // обновился, пропал интернет), после перезагрузки их можно восстановить.
  const backupKey = `tb-unsaved-${tournament.id}`;
  const [backup, setBackup] = useState(null);

  useEffect(() => {
    try {
      const raw = localStorage.getItem(backupKey);
      // eslint-disable-next-line react-hooks/set-state-in-effect -- читаем localStorage один раз после загрузки
      if (raw) setBackup(JSON.parse(raw));
    } catch {
      localStorage.removeItem(backupKey);
    }
    const warn = (e) => {
      if (dirty.current) e.preventDefault();
    };
    window.addEventListener("beforeunload", warn);
    return () => window.removeEventListener("beforeunload", warn);
  }, [backupKey]);

  function update(patch) {
    const next = { ...latest.current, ...patch };
    latest.current = next;
    dirty.current = true;
    setData(next);
    setStatus("pending");
    try {
      localStorage.setItem(backupKey, JSON.stringify({ at: Date.now(), data: next }));
    } catch {
      // нет места в браузере — сохраняем как обычно
    }
    clearTimeout(timer.current);
    timer.current = setTimeout(async () => {
      timer.current = null;
      const sending = latest.current;
      setStatus("saving");
      try {
        await saveTournament(tournament.id, sending);
        if (!timer.current && latest.current === sending) {
          dirty.current = false;
          localStorage.removeItem(backupKey);
          setStatus("saved");
        }
      } catch (err) {
        setStatus("error");
        const msg = err instanceof Error ? err.message : "";
        setError(
          /server action|deployment/i.test(msg)
            ? "сайт обновился, пока страница была открыта. Обновите страницу (F5) и нажмите «Восстановить» — ваши правки сохранены в этом браузере."
            : msg || "не удалось сохранить. Проверьте интернет и нажмите «Повторить»."
        );
      }
    }, SAVE_DELAY);
  }

  function restoreBackup() {
    const saved = backup;
    setBackup(null);
    update({ ...saved.data, mode: latest.current.mode });
  }

  function dropBackup() {
    localStorage.removeItem(backupKey);
    setBackup(null);
  }

  async function handlePublish() {
    const next = !published;
    if (!next && !confirm("Снять турнир с публикации? Он пропадёт с сайта, пока вы снова не нажмёте «Опубликовать».")) return;
    setPublishing(true);
    try {
      await setTournamentPublished(tournament.id, next);
      setPublished(next);
    } catch (err) {
      setStatus("error");
      setError(err instanceof Error ? err.message : "Не удалось изменить публикацию");
    } finally {
      setPublishing(false);
    }
  }

  async function handleDelete() {
    const name = latest.current.title || "Без названия";
    if (!confirm(`Удалить турнир «${name}» со всеми сетками и счетами? Это нельзя отменить.`)) return;
    clearTimeout(timer.current);
    timer.current = null;
    setDeleting(true);
    try {
      await deleteTournament(tournament.id);
      router.push("/admin/tournament");
    } catch (err) {
      setDeleting(false);
      setStatus("error");
      setError(err instanceof Error ? err.message : "Не удалось удалить");
    }
  }

  return (
    <>
      {backup ? (
        <div className="tb-alert tb-alert--info">
          <b>Есть несохранённые правки</b> от {new Date(backup.at).toLocaleString("ru-RU")}. Они не дошли до сайта — можно
          восстановить их и сохранить.
          <div className="tb-alert__actions">
            <button type="button" className="admin-btn admin-btn--accent admin-btn--sm" onClick={restoreBackup}>
              Восстановить
            </button>
            <button type="button" className="admin-btn admin-btn--secondary admin-btn--sm" onClick={dropBackup}>
              Не нужно
            </button>
          </div>
        </div>
      ) : null}

      {status === "error" ? (
        <div className="tb-alert tb-alert--error">
          <b>Изменения НЕ сохранены:</b> {error}
          <div className="tb-alert__actions">
            <button type="button" className="admin-btn admin-btn--secondary admin-btn--sm" onClick={() => update({})}>
              Повторить
            </button>
          </div>
        </div>
      ) : status !== "idle" ? (
        <p className="tb-save-status">{STATUS_TEXT[status]}</p>
      ) : null}

      <div className="admin-card tb-editor-card">
        <div className="admin-form">
          <div className="admin-field">
            <label htmlFor="tb-title">Название турнира</label>
            <input
              id="tb-title"
              className="admin-input"
              value={data.title}
              onChange={(e) => update({ title: e.target.value })}
            />
          </div>
          <div className="admin-field">
            <label htmlFor="tb-subtitle">Описание</label>
            <textarea
              id="tb-subtitle"
              className="admin-textarea"
              rows={2}
              value={data.subtitle}
              placeholder="Например: Осенний турнир клуба, 31 октября — 10 ноября"
              onChange={(e) => update({ subtitle: e.target.value })}
            />
            <span className="admin-field__hint">Показывается под названием на сайте.</span>
          </div>
          <p className="admin-field__hint">Механика турнира: <b>{MODE_NAMES[data.mode]}</b> (выбирается при создании и не меняется).</p>
          <div className="admin-field">
            <label>Статус на сайте</label>
            <p className="admin-field__hint">
              <b>{!published ? "Черновик — на сайте не виден" : data.archived ? "Опубликован, в архиве" : "Опубликован"}</b>
            </p>
            <div className="admin-row__actions">
              <button
                type="button"
                className={`admin-btn admin-btn--sm ${published ? "admin-btn--secondary" : "admin-btn--accent"}`}
                onClick={handlePublish}
                disabled={publishing}
              >
                {publishing ? "…" : published ? "Снять с публикации" : "Опубликовать"}
              </button>
              <button
                type="button"
                className="admin-btn admin-btn--secondary admin-btn--sm"
                onClick={() => update({ archived: !data.archived })}
              >
                {data.archived ? "Вернуть из архива" : "В архив"}
              </button>
            </div>
          </div>
          <div>
            <button
              type="button"
              className="admin-btn admin-btn--danger admin-btn--sm"
              onClick={handleDelete}
              disabled={deleting}
            >
              <TrashIcon width={14} height={14} /> {deleting ? "Удаляем…" : "Удалить турнир"}
            </button>
          </div>
        </div>
      </div>

      {data.mode === "groups" ? (
        <GroupsBoard cats={data.categories} editable onChange={(categories) => update({ categories })} />
      ) : (
        <TournamentBoard cats={data.categories} editable onChange={(categories) => update({ categories })} />
      )}
    </>
  );
}
