import { useEffect, useRef, useState, type FormEvent } from "react";
import { ApiError, createApiRequest } from "../../src/apiRequest";
import type { Feed, MomentsService } from "./realMoments";

export type CoreProfile = {
  character_id: string;
  name: string;
  created_at: string;
  current_activity: string | null;
  updated_at: string | null;
};

export type CoreConnection = MomentsService & { origin: string; profile: CoreProfile };

async function connectCore(address: string, token: string, signal: AbortSignal): Promise<CoreConnection> {
  let url: URL;
  try { url = new URL(address.trim()); } catch { throw new Error("请输入完整的 HTTPS 服务地址。"); }
  if (url.protocol !== "https:" || url.username || url.password || url.search || url.hash || url.pathname !== "/") {
    throw new Error("请输入 HTTPS 服务地址，可包含端口。");
  }
  if (!/^ssm2_[A-Za-z0-9_-]{43}$/.test(token)) throw new Error("请输入管理员签发的 M2 读取凭据。");

  const request = createApiRequest(url.origin + "/api", () => {});
  const options = (abort: AbortSignal): RequestInit => ({
    signal: abort, redirect: "error", credentials: "omit", cache: "no-store",
    referrerPolicy: "no-referrer", headers: { Authorization: "Bearer " + token },
  });
  const session = await request<{ character_id: string }>("/auth/session", options(signal));
  if (session.character_id !== "big_fish") throw new Error("该角色尚无可用的客户端资料页。");
  const role = `/characters/${encodeURIComponent(session.character_id)}`;
  const profile = await request<CoreProfile>(role + "/profile", options(signal));
  if (profile.character_id !== session.character_id || typeof profile.name !== "string" || !profile.name.trim()) {
    throw new Error("服务端返回的角色资料无效。");
  }
  return {
    origin: url.origin,
    profile,
    async load(abort) {
      const feed = await request<Feed>(role + "/moments", options(abort));
      if (feed.character_id !== profile.character_id || !Array.isArray(feed.moments)
        || typeof feed.bookmark_scope !== "string") throw new Error("服务端返回的经历数据无效。");
      return { ...feed, bookmark_scope: url.origin + "/" + feed.bookmark_scope };
    },
  };
}

export function CoreConnectionForm({ connection, onConnect, onDisconnect }: {
  connection: CoreConnection | null;
  onConnect: (connection: CoreConnection) => void;
  onDisconnect: () => void;
}) {
  const [address, setAddress] = useState("");
  const [token, setToken] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const pending = useRef<AbortController | null>(null);
  useEffect(() => () => pending.current?.abort(), []);

  async function submit(event: FormEvent) {
    event.preventDefault();
    if (pending.current) return;
    const controller = new AbortController();
    pending.current = controller;
    setBusy(true);
    setError("");
    try {
      const result = await connectCore(address, token.trim(), controller.signal);
      if (!controller.signal.aborted) onConnect(result);
    } catch (error) {
      if (!controller.signal.aborted) {
        setError(error instanceof ApiError && error.status === 401
          ? "读取凭据无效、已过期或已撤销。"
          : error instanceof ApiError ? "服务端暂时无法提供角色资料。"
          : error instanceof Error ? error.message : "无法连接服务。");
      }
    } finally {
      pending.current = null;
      if (!controller.signal.aborted) setBusy(false);
    }
  }

  if (connection) return <>
    <p className="mp-detail-text">已连接 {connection.origin} · 角色资料和经历为只读。</p>
    <button className="mp-button mp-secondary" type="button" onClick={onDisconnect}>断开并返回离线演示</button>
  </>;
  return <form className="mp-page-stack" onSubmit={submit}>
    <p className="mp-detail-text">连接后可读取同一数字个体的资料和经历。读取凭据只在本次运行中使用。</p>
    <label>HTTPS 服务地址
      <span className="mp-search"><input type="url" required value={address} autoCapitalize="none"
        autoComplete="off" placeholder="https://服务地址" onChange={(event) => setAddress(event.target.value)} /></span>
    </label>
    <label>读取凭据
      <span className="mp-search"><input type="password" required value={token} autoComplete="off"
        onChange={(event) => setToken(event.target.value)} /></span>
    </label>
    {error && <p className="mp-detail-text" role="alert">{error}</p>}
    <button className="mp-button mp-primary" type="submit" disabled={busy}>{busy ? "正在连接…" : "连接服务"}</button>
  </form>;
}
