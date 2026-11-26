import { useEffect, useState } from "react";
import { ApiError, createApiRequest } from "../../src/apiRequest";
import type { Feed } from "../../src/momentsData";
import { routes } from "./navigation";

export { formatRecordTime, useRealBookmarks } from "../../src/momentsData";
export type { Feed, MomentRecord, Source } from "../../src/momentsData";
type State = { status: "loading" | "unavailable" | "unauthorized" } | { status: "ready"; feed: Feed };

export const realMode = document.documentElement.dataset.momentsMode === "real"
  && location.origin === "http://127.0.0.1:4181";
export const demoUrl = "http://127.0.0.1:4180/mobile-preview/";
const request = createApiRequest("/api", () => {});
const localCharacter = "big_fish";
const pendingAccess = new URLSearchParams(location.hash.slice(1)).get("access");
if (realMode && (pendingAccess || !location.hash)) {
  history.replaceState(null, "", "#" + routes.moments);
}
const authorization = realMode && pendingAccess
  ? fetch("/api/moments-local/session", {
    method: "POST", credentials: "same-origin", cache: "no-store",
    headers: { "X-Soulseed-Moments-Access": pendingAccess },
  }).then(() => undefined, () => undefined)
  : Promise.resolve();

export function useRealMoments() {
  const [state, setState] = useState<State>({ status: "loading" });
  const [revision, setRevision] = useState(0);
  useEffect(() => {
    if (!realMode) return;
    const controller = new AbortController();
    const options = { signal: controller.signal, cache: "no-store" } as const;
    void (async () => {
      try {
        await authorization;
        const session = await request<{ user_id: string; character_id: string }>("/auth/session", options);
        if (session.character_id !== localCharacter) throw new ApiError("会话角色不匹配", 403);
        const feed = await request<Feed>(`/characters/${encodeURIComponent(session.character_id)}/moments`, options);
        if (feed.character_id !== session.character_id || !Array.isArray(feed.moments)) throw new Error("无效记录数据");
        if (!controller.signal.aborted) setState({ status: "ready", feed });
      } catch (error) {
        if (controller.signal.aborted) return;
        setState({ status: error instanceof ApiError && [401, 403].includes(error.status) ? "unauthorized" : "unavailable" });
      }
    })();
    return () => controller.abort();
  }, [revision]);
  return { state, refresh: () => { setState({ status: "loading" }); setRevision((value) => value + 1); } };
}
