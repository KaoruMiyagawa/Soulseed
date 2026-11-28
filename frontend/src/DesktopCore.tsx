import { useState } from "react";
import { CoreConnectionForm, CoreConversations, type CoreConnection } from "./CoreSession";
import { DesktopMoments } from "./DesktopMoments";

export function DesktopCore() {
  const [connection, setConnection] = useState<CoreConnection | null>(null);
  const [view, setView] = useState<"profile" | "chat" | "moments" | "devices">("chat");
  const [expired, setExpired] = useState(false);
  const profile = connection?.profile;
  const connect = (account: CoreConnection) => { setConnection(account); setExpired(false); setView("chat"); };
  const disconnect = () => setConnection(null);
  const session = <CoreConnectionForm device="Windows" connection={connection}
    onConnect={connect} onDisconnect={disconnect} onExpired={() => { setExpired(true); disconnect(); }} />;
  return <main className="core-desktop">
    <header><strong>Soulseed Core</strong>
      {profile && connection && <>
        <span>{profile.name} · {connection.user}</span>
        <button className="core-button" onClick={() => setView("chat")}>对话</button>
        <button className="core-button" onClick={() => setView("profile")}>角色资料</button>
        <button className="core-button" onClick={() => setView("moments")}>经历</button>
        <button className="core-button" onClick={() => setView("devices")}>设备</button>
      </>}
    </header>
    {expired && <p className="core-banner" role="alert">设备会话已过期或撤销，请重新登录。</p>}
    <section>
      {!connection || view === "devices" ? session
        : view === "chat" ? <CoreConversations key={connection.profile.character_id} connection={connection} />
        : view === "moments" ? <DesktopMoments characterId={connection.profile.character_id} request={connection.request} />
        : <><h1>{profile?.name}</h1><p>角色资料 · Soulseed Core</p>
          <p>角色标识 {profile?.character_id}</p>
          <p>{profile?.current_activity ? "已有进行中的活动" : "暂无进行中的活动"}</p></>}
    </section>
  </main>;
}
