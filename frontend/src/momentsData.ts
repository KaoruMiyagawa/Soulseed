import { useState } from "react";

type RecordBase = { id: string; title: string; time: string; record_id: string };
export type Source = { id: string; title: string; url: string; time: string | null; excerpt: string };
export type MomentRecord = RecordBase & ({
  type: "exploration";
  life_event_id: string;
  claims: { text: string; source_ids: string[] }[];
  sources: Source[];
} | {
  type: "shared";
  conversation_id: string;
  message_id: string;
  confirmation: string;
});

export type Feed = { character_id: string; bookmark_scope: string; moments: MomentRecord[] };

const recordTime = new Intl.DateTimeFormat("zh-CN", {
  year: "numeric", month: "2-digit", day: "2-digit", hour: "2-digit", minute: "2-digit", timeZoneName: "short",
});

export const formatRecordTime = (value: string) => recordTime.format(new Date(value));

function readBookmarks(key: string | undefined) {
  try {
    const parsed: unknown = key && JSON.parse(localStorage.getItem(key) ?? "[]");
    return Array.isArray(parsed) ? parsed.filter((id): id is string => typeof id === "string") : [];
  } catch {
    return [];
  }
}

export function useRealBookmarks(scope: string | undefined) {
  const key = scope ? `soulseed.moments.bookmarks.${scope}` : undefined;
  const [local, setLocal] = useState<{ key: string; ids: string[] }>();
  const ids = local?.key === key && local ? local.ids : readBookmarks(key);
  function toggle(id: string) {
    if (!key) return;
    const next = ids.includes(id) ? ids.filter((saved) => saved !== id) : [...ids, id];
    try { localStorage.setItem(key, JSON.stringify(next)); } catch { /* Browser storage is optional. */ }
    setLocal({ key, ids: next });
  }
  return { ids, toggle };
}
