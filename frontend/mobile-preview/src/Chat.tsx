import { useEffect, useLayoutEffect, useRef, useState, type FormEvent } from "react";
import { ChatTranscript, type SendMotion } from "../../src/ChatTranscript";
import { coast, formatTime, type Conversation, type Individual, type Message } from "./demo";
import { type Navigation } from "./navigation";
import { Avatar, Empty, Icon, IconButton } from "./ui";

function bubbleTime(message: Message) {
  return message.role === "individual" || message.id === "m2" ? "示例" : "本地已保存";
}

export function Chat({ nav, individual, conversation, send, storageUnavailable, reduceMotion }: {
  nav: Navigation;
  individual: Individual;
  conversation: Conversation;
  send: (message: Message) => void;
  storageUnavailable: boolean;
  reduceMotion: boolean;
}) {
  const [value, setValue] = useState("");
  const [motion, setMotion] = useState<SendMotion>();
  const draft = useRef<HTMLTextAreaElement>(null);
  const transcript = useRef<HTMLDivElement>(null);
  const { messages } = conversation;

  useLayoutEffect(() => {
    const field = draft.current;
    const list = transcript.current?.querySelector<HTMLElement>(".messages");
    if (!field) return;
    const stick = list && list.scrollHeight - list.scrollTop - list.clientHeight < 80;
    field.style.height = "0px";
    field.style.height = `${Math.min(112, field.scrollHeight)}px`;
    if (list && stick) list.scrollTop = list.scrollHeight;
  }, [value]);

  useEffect(() => {
    const list = transcript.current?.querySelector<HTMLElement>(".messages");
    if (!list) return;
    let lastHeight = list.clientHeight;
    let following = true;
    const onScroll = () => { following = list.scrollHeight - list.scrollTop - list.clientHeight < 80; };
    list.addEventListener("scroll", onScroll, { passive: true });
    const observer = new ResizeObserver(() => {
      if (lastHeight !== list.clientHeight && following) list.scrollTop = list.scrollHeight;
      lastHeight = list.clientHeight;
    });
    observer.observe(list);
    return () => {
      observer.disconnect();
      list.removeEventListener("scroll", onScroll);
    };
  }, []);

  function submit(event: FormEvent) {
    event.preventDefault();
    const text = value.trim();
    if (!text) return;
    const time = Date.now();
    const id = `message-${time}-${Math.random().toString(36).slice(2, 8)}`;
    if (draft.current) setMotion({ key: id, origin: draft.current.getBoundingClientRect() });
    send({ id, role: "visitor", text, time });
    setValue("");
  }

  return <div className="mp-chat">
    <header className="mp-chat-header">
      <IconButton icon="back" label="返回角色空间" onClick={nav.returnToSpace} />
      <button className="mp-chat-identity" type="button" onClick={() => nav.openSheet("profile")} aria-label="查看角色资料">
        <Avatar individual={individual} size={41} />
        <span><strong>{individual.name}</strong><small>{conversation.name}</small></span>
      </button>
      <h1 className="mp-sr-only" tabIndex={-1}>与{individual.name}对话</h1>
      <IconButton icon="threads" label="打开会话列表" onClick={() => nav.openSheet("threads")} />
    </header>
    <p className="mp-chat-banner"><Icon name="shield" size={15} />本地演示 · 无模型回复</p>
    <div className="mp-transcript" ref={transcript}>
      <ChatTranscript conversationId={conversation.id} messageCount={messages.length} motion={reduceMotion ? undefined : motion}>
        {messages.length ? <>
          <p className="mp-chat-date">{messages.some((message) => message.role === "individual") ? "示例会话" : "本地会话"}</p>
          <div role="log" aria-label="消息" aria-relevant="additions">
            {messages.map((message) => <article key={message.id} data-chat-key={message.id}
              className={`mp-message mp-message-${message.role}`}>
              {message.role === "individual" && <Avatar individual={individual} size={30} />}
              <div className="mp-message-content">
                <p className="mp-message-meta">{formatTime(message.time)} <span>· {storageUnavailable && message.id.startsWith("message-") ? "本次会话" : bubbleTime(message)}</span></p>
                <div className="chat-bubble">{message.text}</div>
                {message.image === "coast" && <img className="mp-message-photo" src={coast} alt="示例照片 · 海岸的晚霞" />}
              </div>
            </article>)}
          </div>
        </> : <Empty icon="chat" title="新的对话">输入一条消息，体验本地会话。</Empty>}
      </ChatTranscript>
    </div>
    <form className="mp-composer" onSubmit={submit} aria-label="发送本地消息">
      <label className="mp-compose-field">
        <span className="mp-sr-only">消息</span>
        <textarea ref={draft} rows={1} maxLength={2000} value={value} onChange={(event) => setValue(event.target.value)}
          placeholder={`发消息给${individual.name}…`} />
      </label>
      <button type="submit" className="mp-send" disabled={!value.trim()} aria-label="发送消息"
        onPointerDown={(event) => { if (document.activeElement === draft.current) event.preventDefault(); }}><Icon name="send" size={23} /></button>
    </form>
  </div>;
}

export function Threads({ conversations, active, select, create }: {
  conversations: Conversation[]; active: string; select: (id: string) => void; create: () => void;
}) {
  return <div className="mp-thread-list">
    <div className="mp-group">
      {conversations.map((thread) => {
        const last = thread.messages.at(-1);
        return <button className="mp-row mp-thread-row" type="button" key={thread.id} onClick={() => select(thread.id)}
          aria-current={thread.id === active ? "true" : undefined}>
          <span className="mp-row-icon"><Icon name="chat" /></span>
          <span><strong>{thread.name}</strong><small>{last?.text ?? "暂无消息"}</small></span>
          {thread.id === active ? <Icon name="check" size={20} /> : last && <time>{formatTime(last.time)}</time>}
        </button>;
      })}
    </div>
    <button type="button" className="mp-button mp-primary" onClick={create}><Icon name="plus" size={19} />新建本地会话</button>
  </div>;
}
