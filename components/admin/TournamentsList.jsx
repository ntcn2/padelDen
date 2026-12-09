"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { EditIcon, TrashIcon } from "@/components/Icons";
import {
  createTournament,
  deleteTournament,
  setTournamentArchived,
  setTournamentPublished,
} from "@/lib/repositories/tournament";
import { MODE_NAMES, modeOf, summarize } from "@/lib/tournament-groups";

export default function TournamentsList({ tournaments }) {
  const router = useRouter();
  const [creating, setCreating] = useState(false);

  async function handleCreate(mode) {
    setCreating(true);
    try {
      const id = await createTournament(mode);
      router.push(`/admin/tournament/${id}`);
    } finally {
      setCreating(false);
    }
  }

  async function handlePublish(t) {
    await setTournamentPublished(t.id, !t.published);
    router.refresh();
  }

  async function handleArchive(t) {
    await setTournamentArchived(t.id, !t.archived);
    router.refresh();
  }

  async function handleDelete(t) {
    if (!confirm(`Удалить турнир «${t.title}» со всеми сетками и счетами? Это нельзя отменить.`)) return;
    await deleteTournament(t.id);
    router.refresh();
  }

  return (
    <>
      <div className="admin-topbar">
        <div>
          <h1 className="admin-title">Турниры</h1>
          <p className="admin-subtitle">
            Текущие турниры показываются на сайте первыми, архивные — ниже, в блоке «Архив». Ненужный турнир можно удалить совсем.
          </p>
        </div>
        <div className="admin-row__actions">
          <button type="button" className="admin-btn admin-btn--accent" onClick={() => handleCreate("bracket")} disabled={creating}>
            {creating ? "Создаём…" : "+ Турнир с сетками"}
          </button>
          <button type="button" className="admin-btn admin-btn--accent" onClick={() => handleCreate("groups")} disabled={creating}>
            {creating ? "Создаём…" : "+ Турнир с группами"}
          </button>
        </div>
      </div>

      {tournaments.length === 0 ? (
        <div className="admin-empty">Пока нет ни одного турнира. Создайте первый.</div>
      ) : (
        <div className="admin-list">
          {tournaments.map((t) => {
            const { played, total } = summarize(t.categories);
            return (
              <div key={t.id} className="admin-row">
                <div className="admin-row__body">
                  <div className="admin-row__title">{t.title || "Без названия"}</div>
                  <div className="admin-row__meta">
                    {MODE_NAMES[modeOf(t.categories)]} · {t.categories.length} категорий · {played} из {total} матчей сыграно · создан{" "}
                    {new Date(t.createdAt).toLocaleDateString("ru-RU")}
                  </div>
                </div>
                <span className={`admin-badge ${t.published && !t.archived ? "admin-badge--on" : "admin-badge--off"}`}>
                  {!t.published ? "Черновик" : t.archived ? "В архиве" : "Опубликован"}
                </span>
                <div className="admin-row__actions">
                  <button type="button" className="admin-btn admin-btn--secondary admin-btn--sm" onClick={() => handlePublish(t)}>
                    {t.published ? "Снять с публикации" : "Опубликовать"}
                  </button>
                  <button type="button" className="admin-btn admin-btn--secondary admin-btn--sm" onClick={() => handleArchive(t)}>
                    {t.archived ? "Из архива" : "В архив"}
                  </button>
                  <Link href={`/admin/tournament/${t.id}`} className="admin-btn admin-btn--secondary admin-btn--sm">
                    <EditIcon width={14} height={14} /> Открыть
                  </Link>
                  <button
                    type="button"
                    className="admin-btn admin-btn--danger admin-btn--sm"
                    onClick={() => handleDelete(t)}
                  >
                    <TrashIcon width={14} height={14} /> Удалить
                  </button>
                </div>
              </div>
            );
          })}
        </div>
      )}
    </>
  );
}
