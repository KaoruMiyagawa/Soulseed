import { useEffect, useRef, useState, type MouseEvent, type PointerEvent } from "react";

export const routes = {
  home: "/",
  library: "/individuals",
  create: "/create",
  settings: "/settings",
  room: "/space/big-fish",
  chat: "/space/big-fish/chat",
  life: "/space/big-fish/life",
  moments: "/space/big-fish/moments",
  growth: "/space/big-fish/growth",
  explore: "/space/big-fish/explore",
} as const;

export type Route = keyof typeof routes;
type Screen = Route | "missing";
export type EvidenceSelection = { sourceId: string; claimIndex: number | null };
type Location = { route: Screen; sheet: string | null; evidence: EvidenceSelection | null };
const parents: Partial<Record<Route, Route>> = {
  library: "home", create: "home", settings: "home", room: "library",
  chat: "room", life: "room", moments: "room", growth: "room", explore: "room",
};
const readRoute = (): Route | "missing" =>
  (Object.keys(routes) as Route[]).find((page) => "#" + routes[page] === location.hash)
  ?? (location.hash ? "missing" : "home");

export function useNavigation(beforeChange?: (from: Location, to: Location) => void) {
  const [location, setLocation] = useState<Location>(() => ({ route: readRoute(), sheet: null, evidence: null }));
  const currentLocation = useRef(location);
  const listener = useRef(beforeChange);
  listener.current = beforeChange;
  const goingBack = useRef(false);
  const gesture = useRef<{ x: number; y: number; id: number } | null>(null);
  const key = "soulseedPreview";

  function apply(next: Location) {
    const current = currentLocation.current;
    if (current.route === next.route && current.sheet === next.sheet
      && current.evidence?.sourceId === next.evidence?.sourceId
      && current.evidence?.claimIndex === next.evidence?.claimIndex) return;
    listener.current?.(current, next);
    currentLocation.current = next;
    setLocation(next);
  }

  useEffect(() => {
    // A sheet from a previous full load is transient. The current page remains addressable.
    if (history.state?.[key]?.sheet) {
      const { depth, from } = history.state[key];
      history.replaceState({ [key]: { depth, from } }, "");
    }
    const update = () => {
      goingBack.current = false;
      const current = history.state?.[key];
      const sheet = current?.sheet ?? null;
      apply({ route: readRoute(), sheet, evidence: sheet?.startsWith("moment:") ? current?.evidence ?? null : null });
    };
    window.addEventListener("popstate", update);
    window.addEventListener("hashchange", update);
    return () => {
      window.removeEventListener("popstate", update);
      window.removeEventListener("hashchange", update);
    };
  }, []);

  function go(target: Route, replace = false) {
    const { route, sheet } = currentLocation.current;
    if (goingBack.current) return;
    if (route === target && !sheet) return;
    const current = history.state?.[key];
    const depth = current?.depth ?? 0;
    const state = { [key]: { depth: depth + (replace ? 0 : 1), from: replace ? current?.from : route } };
    const hash = "#" + routes[target];
    if (replace || sheet) history.replaceState(state, "", hash);
    else history.pushState(state, "", hash);
    apply({ route: target, sheet: null, evidence: null });
  }

  function openSheet(id: string) {
    const { route, sheet } = currentLocation.current;
    if (goingBack.current || sheet === id) return;
    const current = history.state?.[key];
    const state = { [key]: { depth: current?.depth ?? 0, from: current?.from, sheet: id } };
    if (sheet) history.replaceState(state, "");
    else history.pushState(state, "");
    apply({ route, sheet: id, evidence: null });
  }

  function openEvidence(selection: EvidenceSelection) {
    const { route, sheet, evidence } = currentLocation.current;
    if (goingBack.current || !sheet?.startsWith("moment:") || evidence) return;
    history.pushState({ [key]: { ...history.state?.[key], evidence: selection } }, "");
    apply({ route, sheet, evidence: selection });
  }

  function back() {
    if (goingBack.current) return;
    const { route, sheet } = currentLocation.current;
    if (sheet || history.state?.[key]?.depth > 0) {
      goingBack.current = true;
      history.back();
    }
    else go(route === "missing" ? "home" : parents[route] ?? "home", true);
  }

  function returnToSpace() {
    if (history.state?.[key]?.from === "room") back();
    else go("room", true);
  }

  function link(target: Route) {
    return {
      href: "#" + routes[target],
      onClick: (event: MouseEvent<HTMLAnchorElement>) => {
        if (event.button || event.metaKey || event.ctrlKey || event.altKey || event.shiftKey) return;
        event.preventDefault();
        go(target);
      },
    };
  }

  const { route, sheet, evidence } = location;
  const edgeSwipe = {
    onPointerDown(event: PointerEvent) {
      if (document.documentElement.dataset.nativeBack) return;
      if (event.pointerType !== "touch" || event.clientX > 32 || route === "home" || sheet) return;
      if (event.target instanceof Element && event.target.closest("input, textarea, button, a")) return;
      gesture.current = { x: event.clientX, y: event.clientY, id: event.pointerId };
    },
    onPointerUp(event: PointerEvent) {
      const start = gesture.current;
      gesture.current = null;
      if (start?.id === event.pointerId && event.clientX - start.x > 75 && Math.abs(event.clientY - start.y) < 45) back();
    },
    onPointerCancel() { gesture.current = null; },
  };

  return { route, sheet, evidence, go, back, returnToSpace, link, openSheet, openEvidence, edgeSwipe };
}

export type Navigation = ReturnType<typeof useNavigation>;
