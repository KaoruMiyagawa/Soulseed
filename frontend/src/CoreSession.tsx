import { useEffect, useRef, useState, type FormEvent } from "react";
import { createApiRequest } from "./apiRequest";
import { AsyncChat } from "./AsyncChat";
import type {} from "./desktopApi";
import type { Feed } from "./momentsData";
import { seedArt, type CoreRole } from "./roleSeed";
import { readContactNotice, type ContactNotice } from "./CoreContact";
import "./coreSession.css";

export type CoreProfile = CoreRole & {
  created_at: string;
  current_activity: string | null; updated_at: string | null;
  growth?: Array<{ activity_name: string; completed_experiences: number }>;
};
type Device = { id: string; label: string; expires_at: string; current: boolean };
export type CoreAccount = { origin: string; user: string; mode: "real" | "isolated_mock" | "off";
  request: <T>(path: string, options?: RequestInit) => Promise<T> };
export type CoreConnection = CoreAccount & {
  profile: CoreProfile;
  roleRequest: CoreAccount["request"];
  load: (signal: AbortSignal) => Promise<Feed>;
};

export async function selectRole(account: CoreAccount, role: string, signal?: AbortSignal): Promise<CoreConnection> {
  const path = `/characters/${encodeURIComponent(role)}`;
  const profile = await account.request<CoreProfile>(path + "/profile", { signal });
  if (profile.character_id !== role || typeof profile.name !== "string") throw new Error("角色资料无效。");
  return {
    ...account, profile,
    roleRequest: (route, opts) => account.request(route === "/health" ? route : path + route, opts),
    async load(abort) {
      const result = await account.request<Feed>(path + "/moments", { signal: abort });
      if (result.character_id !== role || !Array.isArray(result.moments)) throw new Error("经历数据无效。");
      return { ...result, bookmark_scope: account.origin + "/" + result.bookmark_scope };
    },
  };
}

export function useCoreRole(account: CoreAccount | null, role: string | null) {
  const [result, setResult] = useState<{ account: CoreAccount; role: string; connection?: CoreConnection; error?: string }>();
  const [revision, setRevision] = useState(0);
  useEffect(() => {
    if (!account || !role) return;
    const controller = new AbortController();
    void selectRole(account, role, controller.signal).then((connection) => {
      if (!controller.signal.aborted) setResult({ account, role, connection });
    }).catch((failure: Error) => {
      if (!controller.signal.aborted) setResult({ account, role, error: failure.message });
    });
    return () => controller.abort();
  }, [account, role, revision]);
  const selected = result?.account === account && result?.role === role ? result : undefined;
  return { connection: selected?.connection, error: selected?.error, retry: () => {
    setResult(undefined); setRevision((value) => value + 1);
  } };
}

async function connect(address: string, user: string, password: string, device: string, signal: AbortSignal,
  expired: () => void): Promise<CoreAccount> {
  let url: URL;
  try { url = new URL(address.trim()); } catch { throw new Error("请输入完整的 HTTPS 服务地址。"); }
  if (url.protocol !== "https:" || url.username || url.password || url.search || url.hash || url.pathname !== "/") {
    throw new Error("服务地址需要使用 HTTPS，可包含端口。");
  }
  const bridge = window.__TAURI__?.core;
  let transport: typeof fetch | undefined;
  if (bridge && ["https://127.0.0.1:19443", "https://127.0.0.1:19445", "https://127.0.0.1:19446", "https://127.0.0.1:19447"].includes(url.origin)
      && await bridge.invoke<boolean>("core_qa_enabled", {}).catch(() => false)) {
    transport = async (input, init) => {
      init?.signal?.throwIfAborted();
      const result = await bridge.invoke<{ status: number; body: string }>("core_qa_request", {
        address: String(input), method: init?.method ?? "GET", body: init?.body ?? null,
        bearer: new Headers(init?.headers).get("Authorization"),
      });
      init?.signal?.throwIfAborted();
      return new Response(result.body, { status: result.status, headers: { "Content-Type": "application/json" } });
    };
  }
  const base = createApiRequest(url.origin + "/api", () => {}, undefined, transport);
  const common = { credentials: "omit", cache: "no-store", redirect: "error", referrerPolicy: "no-referrer" } as const;
  const session = await base<{ user_id: string; token: string; reply_mode: CoreAccount["mode"] }>("/account/login", {
    ...common, method: "POST", signal, body: JSON.stringify({ user: user.trim(), password, device }),
  });
  const authorized = createApiRequest(url.origin + "/api", expired, undefined, transport);
  const request: CoreAccount["request"] = (path, opts) => {
    const headers = new Headers(opts?.headers);
    headers.set("Authorization", "Bearer " + session.token);
    if (opts?.body) headers.set("Content-Type", "application/json");
    return authorized(path, { ...opts, ...common, headers });
  };
  return { origin: url.origin, user: session.user_id, mode: session.reply_mode, request };
}

export function CoreConnectionForm({ connection, onConnect, onDisconnect, onExpired, device = "Android" }: {
  connection: CoreAccount | null; onConnect: (connection: CoreAccount) => void;
  onDisconnect: () => void; onExpired: () => void; device?: string;
}) {
  const [address, setAddress] = useState("");
  const [user, setUser] = useState("");
  const [password, setPassword] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const pending = useRef<AbortController | null>(null);
  useEffect(() => () => pending.current?.abort(), []);

  async function run(work: (signal: AbortSignal) => Promise<void>) {
    if (pending.current) return;
    const controller = new AbortController();
    pending.current = controller;
    setBusy(true);
    setError("");
    try { await work(controller.signal); }
    catch (failure) {
      if (!controller.signal.aborted) setError((failure as Error).message);
    } finally {
      pending.current = null;
      if (!controller.signal.aborted) setBusy(false);
    }
  }

  function submit(event: FormEvent) {
    event.preventDefault();
    void run(async (signal) => {
      const result = await connect(address, user, password, device, signal, onExpired);
      if (signal.aborted) return;
      setPassword("");
      onConnect(result);
    });
  }

  if (connection) return <div className="core-form">
    <p>{connection.user} · {connection.origin}</p>
    <CoreDevices connection={connection} onLogout={onDisconnect} />
    {error && <p role="alert">{error}</p>}
  </div>;
  return <form className="core-form" onSubmit={submit}>
    <label>HTTPS 服务地址<input required type="url" autoCapitalize="none" autoComplete="off"
      value={address} onChange={(event) => setAddress(event.target.value)} /></label>
    <label>账号<input required autoCapitalize="none" autoComplete="username"
      value={user} onChange={(event) => setUser(event.target.value)} /></label>
    <label>密码<input required type="password" autoComplete="current-password"
      value={password} onChange={(event) => setPassword(event.target.value)} /></label>
    {error && <p role="alert">{error}</p>}
    <button className="core-button" type="submit" disabled={busy}>{busy ? "正在登录…" : "登录独立服务"}</button>
  </form>;
}

function CoreDevices({ connection, onLogout }: { connection: CoreAccount; onLogout: () => void }) {
  const [devices, setDevices] = useState<Device[]>([]);
  const [error, setError] = useState("");
  const refresh = () => connection.request<Device[]>("/account/devices")
    .then(setDevices).catch((failure: Error) => setError(failure.message));
  useEffect(() => { void refresh(); }, [connection]);
  return <div className="core-form">
    <h3>设备会话</h3>
    {devices.map((device) => <div className="core-device" key={device.id}>
      <span>{device.label}{device.current ? " · 本机" : ""}</span>
      <button type="button" onClick={async () => {
        try {
          await connection.request("/account/devices/" + encodeURIComponent(device.id), { method: "DELETE" });
          if (device.current) onLogout();
          else await refresh();
        } catch (failure) { setError((failure as Error).message); }
      }}>{device.current ? "退出登录" : "撤销"}</button>
    </div>)}
    {error && <p role="alert">{error}</p>}
  </div>;
}

type Conversation = { id: string; title: string };
export function CoreConversations({ connection, notice, onRead }: {
  connection: CoreConnection; notice?: ContactNotice; onRead?: () => void;
}) {
  const [items, setItems] = useState<Conversation[]>([]);
  const [active, setActive] = useState("");
  const [error, setError] = useState("");
  const creating = useRef(false);
  const target = notice?.character_id === connection.profile.character_id ? notice : undefined;
  useEffect(() => { if (target) setActive(target.conversation_id); }, [target]);
  useEffect(() => {
    const controller = new AbortController();
    let timer: number;
    const refresh = async () => {
      try {
        const result = await connection.roleRequest<Conversation[]>("/conversations", { signal: controller.signal });
        if (!controller.signal.aborted) {
          setItems(result);
          setActive((previous) => result.some(({ id }) => id === previous) ? previous : result[0]?.id ?? "");
          setError("");
        }
      } catch {
        if (!controller.signal.aborted) setError("会话暂时无法同步，连接恢复后会自动重试。");
      } finally {
        if (!controller.signal.aborted) timer = window.setTimeout(refresh, 3000);
      }
    };
    void refresh();
    return () => { controller.abort(); clearTimeout(timer); };
  }, [connection]);
  const role = connection.profile;
  return <div className="core-chat">
    <header className="core-chat-bar">
      <label>会话<select value={active} onChange={(event) => setActive(event.target.value)}>
        {!active && <option value="">暂无会话</option>}
        {items.map((item) => <option key={item.id} value={item.id}>{item.title}</option>)}
      </select></label>
      <button className="core-button" type="button" onClick={async () => {
        if (creating.current) return;
        creating.current = true;
        try {
          const item = await connection.roleRequest<Conversation>("/conversations", {
            method: "POST", body: JSON.stringify({ title: "新会话" }),
          });
          setItems((previous) => [item, ...previous.filter(({ id }) => id !== item.id)]);
          setActive(item.id);
        } catch (failure) { setError((failure as Error).message); }
        finally { creating.current = false; }
      }}>新建会话</button>
    </header>
    {connection.mode !== "real" && (
      <p className="core-banner">{connection.mode === "isolated_mock" ? "隔离模型替身 · 仅用于跨端验收" : "服务端对话 · 模型回复未启用"}</p>
    )}
    {error && <p className="core-banner" role="alert">{error}</p>}
    {active && items.some(({ id }) => id === active) ? <AsyncChat key={active}
      api={connection.origin} user={connection.user} character={role.character_id}
      conversation={active} request={connection.roleRequest} characterName={role.name} characterPortrait={seedArt(role).portrait}
      openedNotice={target && target.conversation_id === active && !target.read_at ? { id: target.id, read: () => {
        void readContactNotice(connection, target.id).then(onRead).catch((reason: Error) => setError(reason.message));
      } } : undefined}
      extraCount={0} error="" isDelivered={() => false} markRead={() => {}} />
      : <p className="core-banner">创建会话后，可在其他已登录设备继续。</p>}
  </div>;
}
