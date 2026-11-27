import { useEffect, useState } from "react";
import { exploreLimit, initialConversations, initialExplore, plans, type Conversation, type ExploreState, type Message, type PlanStatus } from "./demo";
import { demoStorageKey } from "./runtime";

type PreviewState = {
  conversations: Conversation[];
  active: string;
  planStates: Record<string, PlanStatus>;
  explore: ExploreState;
  reduceMotion: boolean;
  savedMoments: string[];
};

const initial: PreviewState = {
  conversations: initialConversations, active: initialConversations[0].id,
  planStates: {}, explore: initialExplore, reduceMotion: false, savedMoments: [],
};

function isRecord(value: unknown): value is Record<string, unknown> {
  return !!value && typeof value === "object" && !Array.isArray(value);
}

function isMessage(value: unknown): value is Message {
  return isRecord(value) && typeof value.id === "string" && typeof value.text === "string"
    && (value.role === "visitor" || value.role === "individual")
    && typeof value.time === "number" && Math.abs(value.time) <= 8.64e15
    && (value.image === undefined || value.image === "coast");
}

function isConversation(value: unknown): value is Conversation {
  return isRecord(value) && typeof value.id === "string" && typeof value.name === "string"
    && Array.isArray(value.messages) && value.messages.every(isMessage);
}

type StoredPreviewState = Omit<PreviewState, "savedMoments"> & { savedMoments?: string[] };

function isPreviewState(value: unknown): value is StoredPreviewState {
  if (!isRecord(value) || !Array.isArray(value.conversations) || !value.conversations.every(isConversation)
    || !value.conversations.some((thread) => thread.id === value.active) || typeof value.reduceMotion !== "boolean") return false;
  const { planStates, explore, savedMoments } = value;
  return isRecord(planStates) && Object.entries(planStates).every(([id, status]) =>
    plans.some((plan) => plan.id === id) && typeof status === "string" && ["planned", "active", "done", "cancelled"].includes(status))
    && isRecord(explore) && typeof explore.paused === "boolean" && typeof explore.used === "number"
    && Number.isInteger(explore.used) && explore.used >= 0 && explore.used <= exploreLimit
    && (savedMoments === undefined || (Array.isArray(savedMoments) && savedMoments.every((id) => typeof id === "string")))
    && (explore.status === "interrupted" || explore.status === "complete"
      || (explore.status === "running" && typeof explore.finishAt === "number" && Number.isFinite(explore.finishAt)));
}

function load() {
  try {
    const raw = localStorage.getItem(demoStorageKey);
    if (raw === null) return { data: initial, recovered: false };
    const data: unknown = JSON.parse(raw);
    if (isPreviewState(data)) return { data: { ...data, savedMoments: data.savedMoments ?? [] }, recovered: false };
  } catch {
    return { data: initial, recovered: true };
  }
  return { data: initial, recovered: true };
}

export function usePreviewStore() {
  const [loaded] = useState(load);
  const [data, setData] = useState(loaded.data);
  const [storageUnavailable, setStorageUnavailable] = useState(false);

  useEffect(() => {
    try {
      localStorage.setItem(demoStorageKey, JSON.stringify(data));
      setStorageUnavailable(false);
    } catch {
      setStorageUnavailable(true);
    }
  }, [data]);

  const { status, finishAt } = data.explore;
  useEffect(() => {
    if (status !== "running" || finishAt === undefined) return;
    const timer = window.setTimeout(() => {
      setData((current) => current.explore.finishAt !== finishAt ? current : {
        ...current, explore: { ...current.explore, status: "complete", finishAt: undefined },
      });
    }, Math.max(0, finishAt - Date.now()));
    return () => window.clearTimeout(timer);
  }, [status, finishAt]);

  return { data, setData, reset: () => setData(initial), storageUnavailable, recovered: loaded.recovered };
}
