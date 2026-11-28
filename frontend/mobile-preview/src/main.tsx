import { useEffect, useLayoutEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { createRoot } from "react-dom/client";
import { Chat, Threads } from "./Chat";
import { CoreBirth, CoreConnectionForm, CoreConversations, CoreProfileFacts, useCoreRole, useCoreRoles, type CoreAccount } from "./coreConnection";
import { CoreContactSettings, CoreInboxPanel, openContactNotice, useCoreInbox, type ContactNotice } from "../../src/CoreContact";
import { useCoreNotifications } from "./coreNotifications";
import { seedArt, traits, type CoreRole } from "../../src/roleSeed";
import { bigFish, exploreLimit, individuals, lifeEntries, research, type Individual, type Message, type PlanStatus } from "./demo";
import { Explore, ExploreStatus, Growth, Life, LifeDetail, ResearchDetail } from "./LifeExplore";
import { MomentDialog, Moments, type OpenMoment } from "./Moments";
import { sampleMoments, type Moment } from "./momentSamples";
import { measureSurface, morphSurface, motionAllowed, revealLibrary, type Surface } from "./morph";
import { useNavigation } from "./navigation";
import { Create, Home, Library, Profile, Settings, useLibraryState } from "./Platform";
import { Space } from "./Space";
import { demoUrl, formatRecordTime, realMode as localRealMode, useRealBookmarks, useRealMoments } from "./realMoments";
import { nativeBuild } from "./runtime";
import { usePreviewStore } from "./store";
import { BottomNav, Empty, Notice, PageHeader, Sheet } from "./ui";
import "./mobile.css";
import "./living-moments.css";

function useVisualViewport() {
  useEffect(() => {
    const viewport = window.visualViewport;
    if (!viewport) return;
    let frame = 0;
    const adjust = () => {
      cancelAnimationFrame(frame);
      frame = requestAnimationFrame(() => {
        const root = document.documentElement;
        root.style.setProperty("--mp-viewport-height", `${viewport.height}px`);
        root.style.setProperty("--mp-viewport-top", `${viewport.offsetTop}px`);
        root.dataset.keyboard = String((window.innerHeight - viewport.height > 100) && viewport.scale === 1);
      });
    };
    adjust();
    viewport.addEventListener("resize", adjust);
    viewport.addEventListener("scroll", adjust);
    window.addEventListener("resize", adjust);
    return () => {
      cancelAnimationFrame(frame);
      viewport.removeEventListener("resize", adjust);
      viewport.removeEventListener("scroll", adjust);
      window.removeEventListener("resize", adjust);
    };
  }, []);
}

const demoMoments = sampleMoments[bigFish.id] ?? [];
const characterCard = (id: string) => `[data-individual-card="${CSS.escape(id)}"]`;
const characterSpace = (id: string) => `[data-individual-space="${CSS.escape(id)}"]`;

function serviceIndividual(role: CoreRole): Extract<Individual, { kind: "available" }> {
  const art = seedArt(role);
  return { id: role.character_id, name: role.name, english: role.name, kind: "available", tone: art.tone,
    traits: role.seed?.traits.map((id) => traits[id]).join(" · ") ?? art.label,
    cover: art.image, room: art.image, portrait: art.portrait, setting: art.label, description: "", activity: "", greeting: "" };
}

function App() {
  useVisualViewport();
  const { data, setData, reset, recovered, storageUnavailable } = usePreviewStore();
  const [account, setAccount] = useState<CoreAccount | null>(null);
  const accountRef = useRef(account);
  accountRef.current = account;
  const [notice, setNotice] = useState<ContactNotice>();
  const [nativeNotice, setNativeNotice] = useState<string>();
  const [contactError, setContactError] = useState("");
  const library = useLibraryState();
  const view = useRef<HTMLElement>(null);
  const libraryScroll = useRef(0);
  const pending = useRef<Surface | undefined>(undefined);
  const morphRole = useRef(bigFish.id);
  const roomMorph = useRef<ReturnType<typeof morphSurface> | undefined>(undefined);
  const momentOrigin = useRef<HTMLButtonElement>(null);
  const nav = useNavigation((from, to) => {
    if (from.route === to.route && from.roleId === to.roleId) return;
    roomMorph.current?.();
    pending.current = undefined;
    if (from.route === "home" && to.route === "library" && view.current && motionAllowed(data.reduceMotion)) {
      roomMorph.current = revealLibrary(view.current);
    }
    if (from.route === "library") libraryScroll.current = view.current?.scrollTop ?? 0;
    if (from.route === "library" && to.route === "room") {
      morphRole.current = to.roleId ?? bigFish.id;
      pending.current = measureSurface(view.current?.querySelector<HTMLElement>(characterCard(morphRole.current)));
    }
    if (from.route === "room" && to.route === "library") {
      morphRole.current = from.roleId ?? bigFish.id;
      pending.current = measureSurface(view.current?.querySelector<HTMLElement>(characterSpace(morphRole.current)));
    }
  });
  const { route, roleId, sheet } = nav;
  const contacts = useCoreInbox(account);
  async function openNotice(id: string) {
    if (!account) return;
    const next = await openContactNotice(account, id);
    if (accountRef.current !== account) return;
    setNotice(next);
    setContactError("");
    nav.go("chat", false, next.character_id);
  }
  const opener = useRef(openNotice);
  opener.current = openNotice;
  const enableNotifications = useCoreNotifications(account, contacts.error ? undefined : contacts.inbox, (id) => {
    setNativeNotice(id);
    if (!account) nav.openSheet("core-connection");
  });
  useEffect(() => {
    if (!account || !nativeNotice) return;
    setNativeNotice(undefined);
    void opener.current(nativeNotice).catch((reason: Error) => setContactError(reason.message));
  }, [account, nativeNotice]);
  const roster = useCoreRoles(account, route === "library");
  const selected = useCoreRole(account, roleId);
  const connection = selected.connection;
  const individual = connection ? serviceIndividual(connection.profile) : bigFish;
  const realMode = localRealMode || !!account || !!roleId;
  const real = useRealMoments(connection);
  const feed = real.state.status === "ready" ? real.state.feed : undefined;
  const bookmarks = useRealBookmarks(feed?.bookmark_scope);
  const moments = useMemo<readonly Moment[]>(() => {
    if (!realMode) return demoMoments;
    return feed?.moments.map((record) => ({
      id: record.id, title: record.title, record,
      context: `${record.type === "exploration" ? "自主探索 · 完成于" : "共同经历 · 确认于"} ${formatRecordTime(record.time)}`,
      brief: record.type === "exploration" ? record.claims[0]?.text ?? "" : "用户已明确确认完成",
    })) ?? [];
  }, [feed, realMode]);
  const saved = realMode ? bookmarks.ids : data.savedMoments;
  const systemBack = useRef<() => boolean>(() => false);
  systemBack.current = () => {
    if (route === "home" && !sheet) return false;
    nav.back();
    return true;
  };
  useEffect(() => {
    if (!nativeBuild) return;
    let mounted = true;
    let disconnect: (() => void) | undefined;
    void import("./native").then(({ connectNativeShell }) => {
      if (mounted) disconnect = connectNativeShell(() => systemBack.current());
    });
    return () => {
      mounted = false;
      disconnect?.();
    };
  }, []);
  const previousRoute = useRef(route);
  const conversation = data.conversations.find(({ id }) => id === data.active) ?? data.conversations[0];

  useLayoutEffect(() => {
    document.documentElement.dataset.reduceMotion = String(data.reduceMotion);
  }, [data.reduceMotion]);

  useLayoutEffect(() => {
    if (previousRoute.current === route) return;
    if (route === "room" && roleId && account && !connection && !selected.error) return;
    const screen = view.current;
    const returning = route === "library" && previousRoute.current === "room";
    if (route === "library" && screen) screen.scrollTop = libraryScroll.current;
    const focus = returning ? screen?.querySelector<HTMLElement>(characterCard(morphRole.current)) : undefined;
    (focus ?? screen?.querySelector<HTMLElement>("h1"))?.focus({ preventScroll: true });
    const start = pending.current;
    pending.current = undefined;
    if (start && screen && motionAllowed(data.reduceMotion)) {
      const end = measureSurface(screen.querySelector<HTMLElement>(returning ? characterCard(morphRole.current) : characterSpace(morphRole.current)));
      if (end && start.rect.bottom > 0 && end.rect.bottom > 0) {
        roomMorph.current = morphSurface(start, end, document.body, returning);
      }
    }
    previousRoute.current = route;
  }, [route, roleId, account, connection, selected.error, data.reduceMotion]);

  useLayoutEffect(() => () => roomMorph.current?.(), []);

  const openMoment: OpenMoment = (id, source) => {
    momentOrigin.current = source;
    nav.openSheet(`moment:${id}`);
  };

  function toggleSaved(id: string) {
    if (realMode) {
      bookmarks.toggle(id);
      return;
    }
    setData((current) => ({
      ...current,
      savedMoments: current.savedMoments.includes(id)
        ? current.savedMoments.filter((saved) => saved !== id)
        : [...current.savedMoments, id],
    }));
  }

  function send(message: Message) {
    setData((current) => ({
      ...current,
      conversations: current.conversations.map((thread) =>
        thread.id === conversation.id ? { ...thread, messages: [...thread.messages, message] } : thread),
    }));
  }

  function selectThread(id: string) {
    setData((current) => ({ ...current, active: id }));
    nav.back();
  }

  function createThread() {
    const id = "thread-" + (globalThis.crypto?.randomUUID?.() ?? `${Date.now()}-${Math.random().toString(36).slice(2, 8)}`);
    setData((current) => ({
      ...current, active: id,
      conversations: [{ id, name: `本地会话 ${current.conversations.length - 1}`, messages: [] }, ...current.conversations],
    }));
    nav.back();
  }

  function changePlan(id: string, status: PlanStatus) {
    setData((current) => ({ ...current, planStates: { ...current.planStates, [id]: status } }));
  }

  function toggleExplore() {
    setData((current) => ({ ...current, explore: { ...current.explore, paused: !current.explore.paused } }));
  }

  function retryExplore() {
    setData((current) => {
      const { explore } = current;
      if (explore.paused || explore.status !== "interrupted" || explore.used >= exploreLimit) return current;
      return { ...current, explore: { ...explore, status: "running", used: explore.used + 1, finishAt: Date.now() + 850 } };
    });
  }

  const screens: Record<typeof route, ReactNode> = {
    home: <Home nav={nav} connected={!!account} />,
    library: <Library nav={nav} state={library} server={account ? { entries: roster.roles?.map(serviceIndividual), error: roster.error,
      retry: roster.retry, unread: contacts.inbox?.unread } : undefined} />,
    create: account ? <div className="mp-content"><PageHeader nav={nav} title="创建数字个体" />
      <CoreBirth account={account} finish={(created) => nav.go("room", true, created.character_id)} cancel={() => nav.go("library", true)} />
    </div> : <Create nav={nav} />,
    settings: <Settings nav={nav} reduceMotion={data.reduceMotion}
      toggleMotion={() => setData((current) => ({ ...current, reduceMotion: !current.reduceMotion }))} />,
    room: <Space nav={nav} individual={individual} moment={moments[0]} profile={connection?.profile}
      saved={!!moments[0] && saved.includes(moments[0].id)} open={openMoment} />,
    chat: connection ? <section className="core-mobile" aria-label="服务端对话">
      <div className="core-chat-bar"><button className="core-button" onClick={() => nav.go("room")}>返回空间</button>
        <strong>{connection.profile.name}</strong></div>
      <CoreConversations key={connection.profile.character_id} connection={connection} notice={notice} onRead={() => {
        setNotice(undefined); contacts.refresh();
      }} />
    </section> : <Chat key={conversation.id} nav={nav} individual={individual} conversation={conversation}
      send={send} storageUnavailable={storageUnavailable} reduceMotion={data.reduceMotion} />,
    life: <Life nav={nav} individual={individual} planStates={data.planStates} changePlan={changePlan} />,
    moments: <Moments nav={nav} individual={individual} moments={moments} saved={saved} open={openMoment} connected={!!connection}
      status={realMode ? real.state.status : "ready"} refresh={realMode ? real.refresh : undefined} />,
    growth: connection ? <div className="mp-content"><PageHeader nav={nav} title="成长" subtitle={individual.name} />
      <CoreProfileFacts profile={connection.profile} /></div> : <Growth nav={nav} individual={individual} />,
    explore: <Explore nav={nav} individual={individual} state={data.explore} />,
    missing: <div className="mp-content mp-missing"><h1 tabIndex={-1}>页面不存在</h1>
      <Empty icon="library" title="找不到这个页面">请从首页进入移动体验。</Empty>
      <a className="mp-button mp-primary" {...nav.link("home")}>回到首页</a>
    </div>,
  };

  let detail: { title: string; body: ReactNode } | undefined;
  if (sheet === "threads") detail = { title: "会话列表", body: <Threads conversations={data.conversations}
    active={data.active} select={selectThread} create={createThread} /> };
  if (sheet === "profile") detail = { title: individual.name, body: connection ? <>
    <div className="mp-profile-cover"><img src={individual.portrait} alt="" /></div>
    <CoreProfileFacts profile={connection.profile} />
    <dl className="lm-record-meta">
      <dt>角色标识</dt><dd>{connection.profile.character_id}</dd>
      <dt>当前活动</dt><dd>{connection.profile.current_activity ? "已记录活动" : "暂无进行中的活动"}</dd>
      {connection.profile.updated_at && <><dt>资料状态更新于</dt><dd>{formatRecordTime(connection.profile.updated_at)}</dd></>}
    </dl>
  </> : <Profile individual={individual} /> };
  if (nativeBuild && sheet === "core-connection") detail = {
    title: "连接 Soulseed Core",
    body: <CoreConnectionForm connection={account} onExpired={() => { setAccount(null); setNotice(undefined); nav.go("settings", true); }}
      onConnect={(service) => { setAccount(service); nav.go(roleId ? "room" : "library", true); }}
      onDisconnect={() => { setAccount(null); setNotice(undefined); nav.go("home", true); }} />,
  };
  if (account && sheet === "core-inbox") detail = { title: "陪伴消息", body: <CoreInboxPanel inbox={contacts.inbox}
    error={contacts.error} open={openNotice} enableNotifications={enableNotifications} localDevice={nativeBuild} /> };
  if (connection && sheet === "contact-settings") detail = { title: "陪伴与通知", body:
    <CoreContactSettings key={connection.profile.character_id} connection={connection}
      enableNotifications={enableNotifications} onSaved={contacts.refresh} /> };
  if (sheet === "story") detail = {
    title: "我们的故事",
    body: <><p className="mp-caption">共同经历 · 示例记录</p>{lifeEntries.filter((entry) => entry.kind === "shared")
      .map((entry) => <LifeDetail key={entry.id} entry={entry} />)}</>,
  };
  if (sheet === "explore-state") detail = { title: "探索状态", body: <ExploreStatus state={data.explore} toggle={toggleExplore} retry={retryExplore} /> };
  if (sheet === "about") detail = { title: "关于移动体验", body: <>
    <p className="mp-detail-text">大肥鱼使用正式形象。会话内容、生活记录和研究条目来自本地演示，Lumen 与 Mira 是概念档案。</p>
    <p className="mp-detail-text">输入的内容和操作状态保存在{nativeBuild ? "此设备" : "当前浏览器"}。这个体验版独立运行，无需连接账户或模型。</p>
    {nativeBuild
      ? <p className="mp-caption">离线演示与服务端记录分别保留。可在设置中连接 Soulseed Core，读取角色资料和经历。</p>
      : <p className="mp-caption">在 HTTPS 地址打开时，可通过浏览器菜单将 Soulseed 添加到主屏幕。</p>}
  </> };
  if (sheet === "reset") detail = { title: "重置体验数据？", body: <>
    <p className="mp-detail-text">将清除{nativeBuild ? "此设备" : "本浏览器"}中新增的消息、会话和预览设置，并恢复示例数据。</p>
    <button className="mp-button mp-danger" type="button" onClick={() => { reset(); nav.back(); }}>重置本地体验</button>
    <button className="mp-button mp-secondary" type="button" onClick={nav.back}>取消</button>
  </> };
  if (sheet?.startsWith("concept:")) {
    const concept = individuals.find(({ id, kind }) => kind === "concept" && sheet === `concept:${id}`);
    if (concept) detail = { title: concept.name, body: <Profile individual={concept} /> };
  }
  if (sheet?.startsWith("life:")) {
    const entry = lifeEntries.find(({ id }) => sheet === `life:${id}`);
    if (entry) detail = { title: entry.title, body: <LifeDetail entry={entry} /> };
  }
  if (sheet?.startsWith("research:") || sheet?.startsWith("evidence:")) {
    const evidence = sheet.startsWith("evidence:");
    const item = research.find(({ id }) => sheet.endsWith(":" + id));
    if (item) detail = { title: evidence ? "来源与证据" : item.title, body: <>
      <ResearchDetail item={item} evidence={evidence} showEvidence={() => nav.openSheet(`evidence:${item.id}`)} />
      {evidence && <button type="button" className="mp-button mp-secondary" onClick={() => nav.openSheet(`research:${item.id}`)}>返回研究详情</button>}
    </> };
  }

  const immersive = route === "chat";
  const individualView = route === "room" || route === "moments" || route === "life" || route === "growth" || route === "explore";
  const living = route === "home" || route === "library" || route === "room" || route === "moments";
  const momentId = sheet?.startsWith("moment:") ? sheet.slice("moment:".length) : null;
  const roleScreen = individualView || immersive;
  const localScreen = route === "room" || route === "moments";
  const coreScreen = !!connection && (localScreen || immersive || route === "growth");
  const showScreen = roleScreen ? (account || roleId ? coreScreen : !localRealMode || localScreen) : !localRealMode;
  return <div className={`mp-viewport mp-route-${route}`}>
    <div className="mp-app" {...nav.edgeSwipe}>
      {storageUnavailable && <Notice error>{nativeBuild ? "设备" : "浏览器"}存储不可用，本次操作将在关闭{nativeBuild ? "应用" : "页面"}后清除。</Notice>}
      {contactError && <Notice error>{contactError}</Notice>}
      {recovered && !storageUnavailable && route === "settings" && <Notice>旧体验数据无法读取，已恢复示例数据。</Notice>}
      <main className={`mp-screen ${immersive ? "mp-immersive" : ""} ${living ? "lm-screen" : ""}`} ref={view} key={`${route}:${roleId ?? ""}`}>
        {showScreen ? screens[route] : <section className="mp-content mp-missing">
          <h1 tabIndex={-1}>{localRealMode ? "真实经历 · 仅本机" : "个人空间"}</h1>
          {localRealMode ? <><a className="mp-button mp-primary" {...nav.link("moments")}>查看真实经历</a>
            <a className="mp-button mp-secondary" href={demoUrl}>打开独立演示预览</a></>
            : !account ? <button className="mp-button mp-primary" onClick={() => nav.openSheet("core-connection")}>连接 Soulseed Core</button>
            : roleId && !connection ? selected.error ? <p role="alert">{selected.error} <button onClick={selected.retry}>重试</button></p>
              : <p role="status">正在打开个人空间…</p>
            : <a className="mp-button mp-primary" {...nav.link("library")}>查看我的数字个体</a>}
        </section>}
      </main>
      {(localRealMode || !!connection) && !immersive ? <footer className="mp-dock"><nav aria-label="个人空间导航">
        <a {...nav.link("room")} aria-current={route === "room" ? "page" : undefined}>空间</a>
        <a {...nav.link("moments")} aria-current={route === "moments" ? "page" : undefined}>经历</a>
        {connection && <a {...nav.link("chat")}>对话</a>}
        {connection && <a {...nav.link("growth")}>成长</a>}
        {connection && <a {...nav.link("library")}>数字个体</a>}
      </nav></footer> : !immersive && route !== "home" && <BottomNav nav={nav} scope={individualView ? "individual" : "platform"} />}
      {detail && (!realMode || sheet === "profile" || sheet === "core-connection" || sheet === "core-inbox" || sheet === "contact-settings")
        && <Sheet key={sheet} title={detail.title} onClose={nav.back}>{detail.body}</Sheet>}
      <MomentDialog id={momentId} moments={moments} origin={momentOrigin} screen={view} saved={saved}
        evidence={nav.evidence} openEvidence={nav.openEvidence}
        reduceMotion={data.reduceMotion} close={nav.back} next={(id) => nav.openSheet(`moment:${id}`)} toggleSaved={toggleSaved} />
    </div>
  </div>;
}

createRoot(document.getElementById("root")!).render(<App />);
if (!nativeBuild && !localRealMode && import.meta.env.PROD && isSecureContext && "serviceWorker" in navigator) {
  void navigator.serviceWorker.register(import.meta.env.BASE_URL + "sw.js").catch((error: unknown) => {
    console.warn("Soulseed 移动体验的离线缓存暂不可用。", error);
  });
}
