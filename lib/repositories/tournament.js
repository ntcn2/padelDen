"use server";

import { revalidatePath } from "next/cache";
import { createClient } from "@/lib/supabase/server";
import { createServiceRoleClient } from "@/lib/supabase/serviceRole";
import { requireAdmin } from "@/lib/admin/requireAdmin";
import { newCategories, normalizeCategories } from "@/lib/tournament";
import {
  MODE_GROUPS,
  modeOf,
  newGroupsCategories,
  normalizeTournamentCategories,
} from "@/lib/tournament-groups";

// Один турнир — одна строка; все его категории с сетками лежат в jsonb
// `categories`. Админ сохраняет турнир целиком, поэтому правки разных
// категорий не перезаписывают друг друга.
//
// Отдельной колонки «опубликован» нет, поэтому jsonb хранится как
// { published, list: [категории] }. Старые турниры (просто массив) считаются
// опубликованными, новые создаются черновиками.

const COLUMNS = "id, title, subtitle, archived, categories, created_at";
const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

function unwrap(raw) {
  if (raw && !Array.isArray(raw) && typeof raw === "object" && "list" in raw) {
    return { published: raw.published !== false, list: raw.list };
  }
  return { published: true, list: raw };
}

const wrap = (published, list) => ({ published: Boolean(published), list });

function toApp(row) {
  const { published, list } = unwrap(row.categories);
  // Механика хранится в самих категориях (поле mode), отдельной колонки нет
  const categories = normalizeTournamentCategories(list) ?? normalizeCategories(list);
  return {
    id: row.id,
    title: row.title || "",
    subtitle: row.subtitle || "",
    archived: row.archived,
    published,
    categories,
    mode: modeOf(categories),
    createdAt: row.created_at,
  };
}

function revalidate(id) {
  revalidatePath("/tournament");
  revalidatePath("/admin/tournament");
  if (id) revalidatePath(`/tournament/${id}`);
}

// Public — anon key, на сайте видны только опубликованные турниры.
export async function getTournaments() {
  const supabase = createClient();
  const { data, error } = await supabase
    .from("tournaments")
    .select(COLUMNS)
    .order("created_at", { ascending: false });
  if (error) throw error;
  return data.map(toApp).filter((t) => t.published);
}

export async function getTournament(id) {
  if (!UUID_RE.test(id)) return null;
  const supabase = createClient();
  const { data, error } = await supabase.from("tournaments").select(COLUMNS).eq("id", id).maybeSingle();
  if (error) throw error;
  const t = data ? toApp(data) : null;
  return t?.published ? t : null;
}

// Админка — включая черновики
export async function getTournamentsAdmin() {
  await requireAdmin();
  const supabase = createServiceRoleClient();
  const { data, error } = await supabase
    .from("tournaments")
    .select(COLUMNS)
    .order("created_at", { ascending: false });
  if (error) throw error;
  return data.map(toApp);
}

export async function getTournamentAdmin(id) {
  await requireAdmin();
  if (!UUID_RE.test(id)) return null;
  const supabase = createServiceRoleClient();
  const { data, error } = await supabase.from("tournaments").select(COLUMNS).eq("id", id).maybeSingle();
  if (error) throw error;
  return data ? toApp(data) : null;
}

export async function createTournament(mode = "bracket") {
  await requireAdmin();
  const supabase = createServiceRoleClient();
  const list = mode === MODE_GROUPS ? newGroupsCategories() : newCategories();
  const { data, error } = await supabase
    .from("tournaments")
    .insert({ title: "Новый турнир", categories: wrap(false, list) })
    .select("id")
    .single();
  if (error) throw error;
  revalidate();
  return data.id;
}

async function currentPublished(supabase, id) {
  const { data, error } = await supabase.from("tournaments").select("categories").eq("id", id).maybeSingle();
  if (error) throw error;
  if (!data) throw new Error("Турнир не найден");
  return unwrap(data.categories);
}

export async function saveTournament(id, { title, subtitle, archived, categories, mode }) {
  await requireAdmin();
  const supabase = createServiceRoleClient();
  // публикацию автосохранение не трогает — её меняют только кнопки
  const { published } = await currentPublished(supabase, id);
  const list =
    normalizeTournamentCategories(categories, mode === MODE_GROUPS ? MODE_GROUPS : undefined) ??
    normalizeCategories(categories);
  const { error } = await supabase
    .from("tournaments")
    .update({
      title: String(title ?? ""),
      subtitle: String(subtitle ?? ""),
      archived: Boolean(archived),
      categories: wrap(published, list),
      updated_at: new Date().toISOString(),
    })
    .eq("id", id);
  if (error) throw error;
  revalidate(id);
}

export async function setTournamentPublished(id, published) {
  await requireAdmin();
  const supabase = createServiceRoleClient();
  const { list } = await currentPublished(supabase, id);
  const { error } = await supabase
    .from("tournaments")
    .update({ categories: wrap(published, list), updated_at: new Date().toISOString() })
    .eq("id", id);
  if (error) throw error;
  revalidate(id);
}

export async function setTournamentArchived(id, archived) {
  await requireAdmin();
  const supabase = createServiceRoleClient();
  const { error } = await supabase.from("tournaments").update({ archived: Boolean(archived) }).eq("id", id);
  if (error) throw error;
  revalidate(id);
}

export async function deleteTournament(id) {
  await requireAdmin();
  const supabase = createServiceRoleClient();
  const { error } = await supabase.from("tournaments").delete().eq("id", id);
  if (error) throw error;
  revalidate(id);
}
