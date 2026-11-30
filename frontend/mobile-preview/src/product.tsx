import { useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import { createRoot } from "react-dom/client";
import { CoreBirth, CoreProfileFacts, useCoreRoles } from "../../src/CoreRoles";
import { CoreConnectionForm, CoreConversations, useCoreRole, type CoreAccount } from "../../src/CoreSession";
import { CoreContactSettings, CoreInboxPanel, openContactNotice, useCoreInbox, type ContactNotice } from "../../src/CoreContact";
import { seedArt, seedEmblem, traits, type CoreRole } from "../../src/roleSeed";
import release from "../../../backend/app/release.json";
import type { Individual } from "./demo";
import { Space } from "./Space";
import { Moments, MomentDialog } from "./Moments";
import type { Moment } from "./momentSamples";
import { formatRecordTime, useRealBookmarks, useRealMoments } from "./realMoments";
import { useCoreNotifications } from "./coreNotifications";
import { useNavigation } from "./navigation";
import { measureSurface, morphSurface, motionAllowed, type Surface } from "./morph";
import { Icon, PageHeader, Sheet } from "./ui";
import "./mobile.css";
import "./living-moments.css";

function individual(role: CoreRole): Extract<Individual, { kind: "available" }> {
  const art = seedArt(role);
  return { id: role.character_id, name: role.name, english: role.name, kind: "available", tone: art.tone,
    traits: role.seed?.traits.map((key) => traits[key]).join(" · ") ?? art.label, description: "", greeting: "", activity: "",
    cover: art.image, room: art.image, portrait: art.portrait, setting: art.label };
}

function Product() {
  const [account, setAccount] = useState<CoreAccount | null>(null);
  const live = useRef(account);
  live.current = account;
  const [notice, setNotice] = useState<ContactNotice>();
  const [pendingNotice, setPendingNotice] = useState<string>();
  const [error, setError] = useState("");
  const [reduceMotion, setReduceMotion] = useState(() => localStorage.getItem("soulseed.reduceMotion") === "true");
  const screen = useRef<HTMLElement>(null);
  const origin = useRef<HTMLButtonElement>(null);
  const surface = useRef<Surface | undefined>(undefined);
  const morphRole = useRef("");
  const rosterScroll = useRef(0);
  const nav = useNavigation((from, to) => {
    if (from.route === "library") rosterScroll.current = screen.current?.scrollTop ?? 0;
    if (from.route === "library" && to.route === "room" && to.roleId) {
      morphRole.current = to.roleId;
      surface.current = measureSurface(screen.current?.querySelector(`[data-individual-card="${CSS.escape(to.roleId)}"]`));
    } else if (from.route === "room" && to.route === "library" && from.roleId) {
      morphRole.current = from.roleId;
      surface.current = measureSurface(screen.current?.querySelector(`[data-individual-space="${CSS.escape(from.roleId)}"]`));
    }
  });
  const currentNav = useRef(nav);
  currentNav.current = nav;
  useEffect(() => {
    let disposed = false;
    let cleanup: (() => void) | undefined;
    void import("./native").then(({ connectNativeShell }) => {
      if (!disposed) cleanup = connectNativeShell(() => {
        const current = currentNav.current;
        if (!current.sheet && (!live.current || current.route === "library" || current.route === "home")) return false;
        current.back(); return true;
      });
    });
    return () => { disposed = true; cleanup?.(); };
  }, []);
  const roles = useCoreRoles(account, nav.route === "library" || nav.route === "home");
  const selected = useCoreRole(account, nav.roleId);
  const connection = selected.connection;
  const person = connection ? individual(connection.profile) : undefined;
  const contacts = useCoreInbox(account);
  const real = useRealMoments(connection);
  const feed = real.state.status === "ready" ? real.state.feed : undefined;
  const bookmarks = useRealBookmarks(feed?.bookmark_scope);
  const moments = useMemo<Moment[]>(() => feed?.moments.map((record) => ({ id: record.id, title: record.title, record,
    context: `${record.type === "exploration" ? "自主探索" : "共同经历"} · ${formatRecordTime(record.time)}`,
    brief: record.type === "exploration" ? record.claims[0]?.text ?? "" : "已确认的共同经历" })) ?? [], [feed]);
  const enable = useCoreNotifications(account, contacts.error ? undefined : contacts.inbox, setPendingNotice);
  async function open(id: string) {
    if (!account) return;
    const result = await openContactNotice(account, id);
    if (live.current !== account) return;
    setNotice(result); nav.go("chat", false, result.character_id);
  }
  const opener = useRef(open); opener.current = open;
  useEffect(() => {
    if (!pendingNotice || !account) return;
    setPendingNotice(undefined);
    void opener.current(pendingNotice).catch((reason: Error) => setError(reason.message));
  }, [pendingNotice, account]);
  useLayoutEffect(() => {
    document.documentElement.dataset.reduceMotion = String(reduceMotion);
    localStorage.setItem("soulseed.reduceMotion", String(reduceMotion));
  }, [reduceMotion]);
  useLayoutEffect(() => {
    if (nav.route === "library" && screen.current) screen.current.scrollTop = rosterScroll.current;
    if (!surface.current) return;
    const returning = nav.route === "library";
    if (!returning && (!connection || nav.route !== "room")) return;
    const selector = returning ? "data-individual-card" : "data-individual-space";
    const end = measureSurface(screen.current?.querySelector(`[${selector}="${CSS.escape(morphRole.current)}"]`));
    if (!end) return;
    const start = surface.current; surface.current = undefined;
    if (motionAllowed(reduceMotion)) return morphSurface(start, end, document.body, returning);
  }, [connection, roles.roles, nav.route, reduceMotion]);
  const disconnect = () => { setAccount(null); setNotice(undefined); nav.go("library", true); };
  const session = <CoreConnectionForm connection={account} onConnect={(next) => { setAccount(next); nav.go(pendingNotice && nav.roleId ? "room" : "library", true); }}
    onDisconnect={disconnect} onExpired={disconnect} />;
  let content;
  if (!account) content = <div className="mp-content"><header className="lm-library-bar"><img src={seedEmblem} alt="" width="40" /><strong>Soulseed</strong></header>
    <h1>让相遇，拥有自己的世界。</h1><p>连接你的 Soulseed Core。</p>{session}<small>{release.version}</small></div>;
  else if (nav.route === "create") content = <div className="mp-content"><PageHeader nav={nav} title="创建数字个体" />
    <CoreBirth account={account} finish={(role) => nav.go("room", true, role.character_id)} cancel={() => nav.go("library", true)} /></div>;
  else if (["home", "library", "missing"].includes(nav.route)) content = <div className="mp-content lm-library">
    <header className="lm-library-bar"><span>Soulseed</span><button className="mp-link" onClick={() => nav.go("settings")}>设置</button></header>
    <div className="lm-library-heading"><h1>每一段相遇，<br />都是一个世界。</h1></div>
    <button className="mp-link core-contact-entry" onClick={() => nav.openSheet("inbox")}>陪伴消息{contacts.inbox?.unread ? `（${contacts.inbox.unread}）` : ""}</button>
    {roles.error && <p role="alert">{roles.error}<button onClick={roles.retry}>重试</button></p>}
    {!roles.roles && !roles.error && <p role="status">正在读取数字个体…</p>}
    <div className="mp-library-grid">{roles.roles?.map((role) => { const art = seedArt(role); return <button key={role.character_id}
      className={`mp-library-card mp-feature-card lm-film-card mp-tone-${art.tone}`} data-individual-card={role.character_id}
      aria-label={`进入${role.name}的个人空间`} onClick={() => nav.go("room", false, role.character_id)}>
      <span className="lm-cover lm-card-art" data-morph-image><img src={art.image} alt="" /></span>
      <span className="mp-card-label"><span><img className="mp-role-portrait" src={art.portrait} alt="" />
        <strong data-morph-title>{role.name}</strong><small>{art.label}</small></span><Icon name="next" /></span></button>; })}</div>
    {!roles.roles?.length && roles.roles && <p>从一颗种子开始。</p>}
    <a className="lm-more-worlds" {...nav.link("create")}>创建数字个体 <Icon name="plus" /></a></div>;
  else if (nav.route === "settings") content = <div className="mp-content"><PageHeader nav={nav} title="设置" />{session}
    <button className="mp-row" onClick={() => setReduceMotion(!reduceMotion)} role="switch" aria-checked={reduceMotion}>减少动态效果</button><p>Soulseed {release.version}</p></div>;
  else if (!connection || !person) content = <div className="mp-content"><PageHeader nav={nav} title="个人空间" />
    {selected.error ? <p role="alert">{selected.error}<button onClick={selected.retry}>重试</button></p> : <p role="status">正在打开个人空间…</p>}</div>;
  else if (nav.route === "chat") content = <section className="core-mobile"><div className="core-chat-bar">
    <button className="core-button" onClick={() => nav.go("room")}>返回空间</button><strong>{person.name}</strong></div>
    <CoreConversations key={person.id} connection={connection} notice={notice} onRead={() => {setNotice(undefined); contacts.refresh();}} /></section>;
  else if (nav.route === "moments") content = <Moments nav={nav} individual={person} moments={moments} saved={bookmarks.ids}
    open={(id, button) => {origin.current = button; nav.openSheet(`moment:${id}`);}} connected status={real.state.status} refresh={real.refresh} />;
  else if (nav.route === "growth") content = <div className="mp-content"><PageHeader nav={nav} title="成长" subtitle={person.name} /><CoreProfileFacts profile={connection.profile} /></div>;
  else content = <Space nav={nav} individual={person} profile={connection.profile} moment={moments[0]} saved={!!moments[0] && bookmarks.ids.includes(moments[0].id)}
    open={(id, button) => {origin.current = button; nav.openSheet(`moment:${id}`);}} />;
  return <div className={`mp-viewport mp-route-${!account || nav.route === "home" ? "library" : nav.route}`}><div className="mp-app" {...nav.edgeSwipe}>
    {error && <p role="alert">{error}</p>}
    <main className={`mp-screen lm-screen ${nav.route === "chat" ? "mp-immersive" : ""}`} ref={screen}>{content}</main>
    {account && nav.route !== "chat" && <footer className="mp-dock"><nav aria-label="Soulseed 导航">
      {(nav.roleId ? ["room", "moments", "chat", "growth", "library"] as const : ["library", "create", "settings"] as const).map((route) =>
        <a key={route} {...nav.link(route)}>{({room:"空间", moments:"经历", chat:"对话", growth:"成长", library:"数字个体", create:"创建", settings:"设置"})[route]}</a>)}</nav></footer>}
    {nav.sheet === "inbox" && account && <Sheet title="陪伴消息" onClose={nav.back}><CoreInboxPanel inbox={contacts.inbox} error={contacts.error} open={open} enableNotifications={enable} localDevice /></Sheet>}
    {nav.sheet === "contact-settings" && connection && <Sheet title="陪伴与通知" onClose={nav.back}><CoreContactSettings connection={connection} enableNotifications={enable} onSaved={contacts.refresh} /></Sheet>}
    {nav.sheet === "profile" && connection && <Sheet title={connection.profile.name} onClose={nav.back}><CoreProfileFacts profile={connection.profile} /></Sheet>}
    <MomentDialog id={nav.sheet?.startsWith("moment:") ? nav.sheet.slice(7) : null} moments={moments} origin={origin} screen={screen} saved={bookmarks.ids}
      evidence={nav.evidence} openEvidence={nav.openEvidence} reduceMotion={reduceMotion} close={nav.back} next={(id) => nav.openSheet(`moment:${id}`)} toggleSaved={bookmarks.toggle} />
  </div></div>;
}

createRoot(document.getElementById("root")!).render(<Product />);
