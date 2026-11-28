import { useState } from "react";
import { CoreBirth, CoreProfileFacts, CoreRoomCover, useCoreRoles } from "./CoreRoles";
import { CoreConnectionForm, CoreConversations, useCoreRole, type CoreAccount } from "./CoreSession";
import { DesktopMoments } from "./DesktopMoments";
import { seedArt } from "./roleSeed";

export function DesktopCore() {
  const [account, setAccount] = useState<CoreAccount | null>(null);
  const [role, setRole] = useState<string | null>(null);
  const [view, setView] = useState<"library" | "create" | "profile" | "chat" | "moments" | "devices">("library");
  const [expired, setExpired] = useState(false);
  const roster = useCoreRoles(account, view === "library");
  const selected = useCoreRole(account, role);
  const connection = selected.connection;
  const connect = (current: CoreAccount) => { setAccount(current); setExpired(false); setView("library"); };
  const disconnect = () => { setAccount(null); setRole(null); setView("library"); };
  const enter = (id: string) => { setRole(id); setView("profile"); };
  const session = <CoreConnectionForm device="Windows" connection={account}
    onConnect={connect} onDisconnect={disconnect} onExpired={() => { setExpired(true); disconnect(); }} />;
  return <main className="core-desktop">
    <header><strong>Soulseed Core</strong>
      {account && <>
        <button className="core-button" onClick={() => setView("library")}>我的数字个体</button>
        {connection && <>
          <button className="core-button" onClick={() => setView("profile")}>个人空间</button>
          <button className="core-button" onClick={() => setView("chat")}>对话</button>
          <button className="core-button" onClick={() => setView("moments")}>经历</button>
        </>}
        <button className="core-button" onClick={() => setView("devices")}>设备</button>
      </>}
    </header>
    {expired && <p className="core-banner" role="alert">设备会话已过期或撤销，请重新登录。</p>}
    <section>
      {!account || view === "devices" ? session : view === "create" ?
        <CoreBirth account={account} finish={(created) => enter(created.character_id)} cancel={() => setView("library")} />
        : view === "library" ? <div className="core-roster">
          <h1>我的数字个体</h1>
          <div><button className="core-button seed-primary" onClick={() => setView("create")}>创建数字个体</button></div>
          {roster.error && <p role="alert">{roster.error} <button onClick={roster.retry}>重试</button></p>}
          {roster.roles ? (roster.roles.length ? <div className="core-roster-cards">{roster.roles.map((item) => {
            const art = seedArt(item);
            return <button className="core-roster-card" key={item.character_id} onClick={() => enter(item.character_id)}
              aria-label={`进入${item.name}的个人空间`}>
              <img className="seed-card-image" src={art.image} alt="" /><strong>{item.name}</strong><small>{art.label}</small>
            </button>;
          })}</div> : <p>你可以从一颗种子开始。</p>) : !roster.error && <p role="status">正在读取数字个体…</p>}
        </div> : !connection ? (selected.error ? <p role="alert">{selected.error} <button onClick={selected.retry}>重试</button></p>
          : <p role="status">正在打开个人空间…</p>)
        : view === "chat" ? <CoreConversations key={connection.profile.character_id} connection={connection} />
        : view === "moments" ? <DesktopMoments characterId={connection.profile.character_id} request={connection.request} />
        : <><CoreRoomCover role={connection.profile} />
          <div className="seed-room-actions">
            <button className="core-button" onClick={() => setView("chat")}>开始对话</button>
            <button className="core-button" onClick={() => setView("moments")}>查看经历</button>
          </div>
          <CoreProfileFacts profile={connection.profile} /></>}
    </section>
  </main>;
}
