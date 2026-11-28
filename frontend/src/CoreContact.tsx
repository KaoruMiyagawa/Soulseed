import { useEffect, useRef, useState, type FormEvent } from "react";
import type { CoreAccount, CoreConnection } from "./CoreSession";

export type ContactNotice = {
  id: string; character_id: string; name: string; conversation_id: string; delivered_at: string; read_at: string | null;
  content: string;
};
export type ContactInbox = { unread: number; items: Array<ContactNotice & { notify: boolean; native_id: number | null }> };

export function useCoreInbox(account: CoreAccount | null) {
  const [value, setValue] = useState<{ account: CoreAccount; inbox?: ContactInbox; error?: string }>();
  const [revision, setRevision] = useState(0);
  useEffect(() => {
    if (!account) return;
    const controller = new AbortController();
    let timeout: number;
    let running = false;
    const poll = async () => {
      window.clearTimeout(timeout);
      if (running || document.hidden || controller.signal.aborted) return;
      running = true;
      try {
        const inbox = await account.request<ContactInbox>("/account/contact/inbox", { signal: controller.signal });
        if (!controller.signal.aborted) setValue({ account, inbox });
      } catch (failure) {
        if (!controller.signal.aborted) setValue((old) => ({ account, inbox: old?.account === account ? old.inbox : undefined,
          error: (failure as Error).message }));
      } finally {
        running = false;
        if (!document.hidden && !controller.signal.aborted) timeout = window.setTimeout(poll, 5000);
      }
    };
    void poll();
    document.addEventListener("visibilitychange", poll);
    return () => { controller.abort(); window.clearTimeout(timeout); document.removeEventListener("visibilitychange", poll); };
  }, [account, revision]);
  const current = value?.account === account ? value : undefined;
  return { inbox: current?.inbox, error: current?.error, refresh: () => setRevision((old) => old + 1) };
}

const noticePath = (id: string) => `/account/contact/notices/${encodeURIComponent(id)}`;
export const openContactNotice = (account: CoreAccount, id: string) => account.request<ContactNotice>(noticePath(id));
export const readContactNotice = (account: CoreAccount, id: string) =>
  account.request(noticePath(id) + "/read", { method: "POST", body: "{}" });
export const claimContactNotice = (account: CoreAccount, id: string) =>
  account.request<{ native_id: number | null }>(noticePath(id) + "/claim", { method: "POST", body: "{}" });

export function CoreInboxPanel({ inbox, error, open, enableNotifications, localDevice }: {
  inbox?: ContactInbox; error?: string; open: (id: string) => Promise<void>;
  enableNotifications?: () => Promise<void>;
  localDevice?: boolean;
}) {
  const [working, setWorking] = useState(false);
  const [failure, setFailure] = useState("");
  async function act(action: () => Promise<void>) {
    setWorking(true);
    setFailure("");
    try { await action(); } catch (reason) { setFailure((reason as Error).message); } finally { setWorking(false); }
  }
  return <div className="core-inbox-panel">
    <p role="status">{inbox ? `${inbox.unread} 条未读` : error ? "陪伴消息暂不可用" : "正在同步陪伴消息…"}</p>
    {localDevice && <p>应用打开时可显示本机系统通知。</p>}
    {enableNotifications && <button type="button" className="core-button" disabled={working}
      onClick={() => void act(enableNotifications)}>允许此设备接收系统通知</button>}
    {(failure || error) && <p role="alert">{failure || error}</p>}
    {inbox && !inbox.items.length && <p>这里还没有主动陪伴消息。</p>}
    {inbox?.items.map((notice) => <button key={notice.id} type="button" className="core-inbox-item" disabled={working}
      onClick={() => void act(() => open(notice.id))}>
      <span><strong>{notice.name}</strong><small>{notice.read_at ? "已读" : "未读"}</small></span>
      <span>{notice.content}</span>
    </button>)}
  </div>;
}

type Settings = { allowed: boolean; notifications: boolean; quiet_start_minute: number; quiet_end_minute: number;
  interval_hours: 24 | 48 | 72; timezone: string; service_enabled: boolean };
const time = (minute: number) => `${String(Math.floor(minute / 60)).padStart(2, "0")}:${String(minute % 60).padStart(2, "0")}`;
function minutes(value: string) { const [hours, minute] = value.split(":").map(Number); return hours * 60 + minute; }

export function CoreContactSettings({ connection, enableNotifications, onSaved }: {
  connection: CoreConnection; enableNotifications?: () => Promise<void>; onSaved: () => void;
}) {
  const [value, setValue] = useState<Settings>();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [feedback, setFeedback] = useState("");
  const pending = useRef<AbortController | null>(null);
  useEffect(() => {
    const controller = new AbortController();
    void connection.roleRequest<Settings>("/contact/preferences", { signal: controller.signal }).then((loaded) => {
      if (!controller.signal.aborted) setValue(loaded);
    }).catch((reason: Error) => { if (!controller.signal.aborted) setError(reason.message); });
    return () => { controller.abort(); pending.current?.abort(); };
  }, [connection]);
  async function save(event: FormEvent) {
    event.preventDefault();
    if (!value || pending.current) return;
    const controller = new AbortController();
    pending.current = controller;
    setBusy(true);
    setFeedback("");
    setError("");
    const { allowed, notifications, quiet_start_minute, quiet_end_minute, interval_hours } = value;
    try {
      const result = await connection.roleRequest<Settings>("/contact/preferences", { method: "POST", signal: controller.signal,
        body: JSON.stringify({ allowed, notifications, quiet_start_minute, quiet_end_minute, interval_hours }) });
      if (!controller.signal.aborted) { setValue(result); setFeedback("陪伴设置已保存"); onSaved(); }
    } catch (reason) { if (!controller.signal.aborted) setError((reason as Error).message); }
    finally { pending.current = null; if (!controller.signal.aborted) setBusy(false); }
  }

  if (!value) return <p role={error ? "alert" : "status"}>{error || "正在读取陪伴设置…"}</p>;
  return <form className="core-contact-settings" onSubmit={(event) => void save(event)}>
    <p>{connection.profile.name} · {value.timezone}</p>
    {!value.service_enabled && <p>当前 Core 暂停主动联系，设置会保留。</p>}
    <label><input type="checkbox" checked={value.allowed} disabled={busy}
      onChange={(event) => setValue({ ...value, allowed: event.target.checked })} />允许主动联系</label>
    <label><input type="checkbox" checked={value.notifications} disabled={busy}
      onChange={(event) => setValue({ ...value, notifications: event.target.checked })} />该角色的系统通知</label>
    <fieldset disabled={busy}><legend>安静时段</legend>
      <label>开始<input type="time" required value={time(value.quiet_start_minute)}
        onChange={(event) => { if (event.target.value) setValue({ ...value, quiet_start_minute: minutes(event.target.value) }); }} /></label>
      <label>结束<input type="time" required value={time(value.quiet_end_minute)}
        onChange={(event) => { if (event.target.value) setValue({ ...value, quiet_end_minute: minutes(event.target.value) }); }} /></label>
    </fieldset>
    <small>开始与结束相同时，安静时段关闭。</small>
    <label>联系频率<select disabled={busy} value={value.interval_hours}
      onChange={(event) => setValue({ ...value, interval_hours: Number(event.target.value) as Settings["interval_hours"] })}>
      <option value={24}>相隔至少 1 天</option><option value={48}>相隔至少 2 天</option><option value={72}>相隔至少 3 天</option>
    </select></label>
    <button className="core-button" type="submit" disabled={busy}>{busy ? "正在保存…" : "保存陪伴设置"}</button>
    {enableNotifications && <button type="button" className="core-button" disabled={busy} onClick={() => {
      setError(""); void enableNotifications().then(() => setFeedback("此设备通知权限已开启")).catch((reason: Error) => setError(reason.message));
    }}>允许此设备接收系统通知</button>}
    {feedback && <p role="status">{feedback}</p>}
    {error && <p role="alert">{error}</p>}
  </form>;
}
