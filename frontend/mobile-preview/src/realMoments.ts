import { useEffect, useState } from "react";
import { ApiError, createApiRequest } from "../../src/apiRequest";
import type { Feed } from "../../src/momentsData";
import { routes } from "./navigation";
import { nativeBuild } from "./runtime";

export { formatRecordTime, useRealBookmarks } from "../../src/momentsData";
export type { Feed, MomentRecord, Source } from "../../src/momentsData";
type State = { status: "loading" | "unavailable" | "unauthorized" } | { status: "ready"; feed: Feed };

export const realMode = !nativeBuild && document.documentElement.dataset.momentsMode === "real"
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

// A service-backed feed only supplies validated records. The demo has a separate local store.
export interface MomentsService {
  load(signal: AbortSignal): Promise<Feed>;
}

const localMomentsService: MomentsService | undefined = realMode ? {
  async load(signal) {
    const options = { signal, cache: "no-store" } as const;
    await authorization;
    const session = await request<{ user_id: string; character_id: string }>("/auth/session", options);
    if (session.character_id !== localCharacter) throw new ApiError("会话角色不匹配", 403);
    const feed = await request<Feed>(`/characters/${encodeURIComponent(session.character_id)}/moments`, options);
    if (feed.character_id !== session.character_id || !Array.isArray(feed.moments)) throw new Error("无效记录数据");
    return feed;
  },
} : undefined;

export function useRealMoments(service = localMomentsService) {
  const [loaded, setLoaded] = useState<{ service?: MomentsService; state: State }>();
  const [revision, setRevision] = useState(0);
  const state: State = loaded?.service === service && loaded ? loaded.state : { status: "loading" };
  useEffect(() => {
    if (!service) {
      setLoaded(undefined);
      return;
    }
    const controller = new AbortController();
    void (async () => {
      try {
        const feed = await service.load(controller.signal);
        if (!controller.signal.aborted) setLoaded({ service, state: { status: "ready", feed } });
      } catch (error) {
        if (controller.signal.aborted) return;
        setLoaded({ service, state: {
          status: error instanceof ApiError && [401, 403].includes(error.status) ? "unauthorized" : "unavailable",
        } });
      }
    })();
    return () => controller.abort();
  }, [revision, service]);
  return { state, refresh: () => {
    setLoaded({ service, state: { status: "loading" } });
    setRevision((value) => value + 1);
  } };
}
