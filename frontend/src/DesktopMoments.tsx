import { useEffect, useLayoutEffect, useRef, useState } from "react";
import { formatRecordTime, useRealBookmarks, type Feed, type MomentRecord, type Source } from "./momentsData";
import { openDesktopMomentSource } from "./desktopApi";
import "./desktopMoments.css";

type Request = <T>(path: string, options?: RequestInit) => Promise<T>;
type Selection = { source: Source; number: number; claim: number | null };

function publicLink(value: string) {
  try {
    const url = new URL(value);
    const host = url.hostname.replace(/\.$/, "");
    return ["http:", "https:"].includes(url.protocol) && !url.username && !url.password
      && host.includes(".") && !/^[\d.]+$|\.(localhost|local)$/.test(host);
  } catch {
    return false;
  }
}

function EvidenceDialog({ selection, onClose }: { selection: Selection; onClose: () => void }) {
  const dialog = useRef<HTMLDialogElement>(null);
  const [openError, setOpenError] = useState(false);
  const { source, number, claim } = selection;
  useLayoutEffect(() => {
    const element = dialog.current!;
    const opener = document.activeElement;
    element.showModal();
    return () => {
      element.close();
      if (opener instanceof HTMLElement && opener.isConnected) opener.focus({ preventScroll: true });
    };
  }, []);

  return <dialog ref={dialog} className="dm-dialog" aria-labelledby="dm-evidence-title"
    onCancel={event => { event.preventDefault(); onClose(); }} onClick={event => { if (event.target === event.currentTarget) onClose(); }}>
    <div className="dm-dialog-body">
      <div className="dm-detail-bar"><span>来源 {number}{claim === null ? "" : ` · 结论 ${claim + 1}`}</span>
        <button type="button" className="button-secondary" onClick={onClose} autoFocus>关闭证据</button></div>
      <h2 id="dm-evidence-title">证据详情</h2>
      <h3>{source.title || "原始来源"}</h3>
      {source.time && <p className="dm-note">读取于 <time dateTime={source.time}>{formatRecordTime(source.time)}</time></p>}
      {publicLink(source.url) ? <button type="button" className="text-button dm-link" onClick={() => {
        setOpenError(false);
        void openDesktopMomentSource(source.url).catch(() => setOpenError(true));
      }}>在浏览器打开来源 ↗</button> : <p role="status" className="dm-note">来源链接不可用。</p>}
      {openError && <p role="alert" className="dm-note">无法打开来源网页。</p>}
      <section className="dm-excerpt" aria-label="原始摘录"><h3>原始摘录</h3>
        {source.excerpt.trim() ? <blockquote>{source.excerpt}</blockquote> : <p>没有保存摘录。</p>}
      </section>
    </div>
  </dialog>;
}

function Story({ record, saved, toggle, cite }: {
  record: MomentRecord; saved: boolean; toggle: () => void; cite: (selection: Selection) => void;
}) {
  return <section className="dm-story" aria-labelledby="dm-story-title">
    <div className={`dm-cover dm-cover-${record.type}`}>
      <div className="dm-detail-bar"><span>{record.type === "exploration" ? "探索记录" : "共同经历"}</span>
        <button type="button" className="button-secondary" aria-pressed={saved} onClick={toggle}>{saved ? "已收藏" : "收藏"}</button></div>
      <h2 id="dm-story-title">{record.title}</h2>
      <time dateTime={record.time}>{formatRecordTime(record.time)}</time>
    </div>
    {record.type === "exploration" ? <div className="dm-reading">
      <h3>探索结论</h3>
      <p className="dm-note">可以通过引用核对当时保存的摘录。结论是否得到支持，仍需结合原文判断。</p>
      <ol className="dm-claims">{record.claims.map((claim, index) => <li key={index}>
        <p>{claim.text}</p>
        <div className="dm-citations">{claim.source_ids.map(id => {
          const position = record.sources.findIndex(source => source.id === id);
          if (position < 0) return <span className="dm-note" key={id}>引用不可用</span>;
          return <button type="button" key={id} className="button-secondary"
            aria-label={`结论 ${index + 1} 的来源 ${position + 1}`}
            onClick={() => cite({ source: record.sources[position], number: position + 1, claim: index })}>来源 {position + 1}</button>;
        })}</div>
      </li>)}</ol>
      <h3>保存的来源</h3>
      <ul className="dm-sources">{record.sources.map((source, index) => <li key={source.id}>
        <button type="button" className="text-button dm-link" onClick={() => cite({ source, number: index + 1, claim: null })}>
          <span>来源 {index + 1}</span>{source.title || "原始来源"}
        </button>
      </li>)}</ul>
    </div> : <div className="dm-reading"><h3>用户确认</h3><blockquote>{record.confirmation}</blockquote></div>}
  </section>;
}

export function DesktopMoments({ characterId, request }: { characterId: string; request: Request }) {
  const [feed, setFeed] = useState<Feed | null>(null);
  const [failed, setFailed] = useState(false);
  const [revision, setRevision] = useState(0);
  const [activeId, setActiveId] = useState<string>();
  const [onlySaved, setOnlySaved] = useState(false);
  const [evidence, setEvidence] = useState<Selection | null>(null);
  const bookmarks = useRealBookmarks(feed?.bookmark_scope);
  useEffect(() => {
    const controller = new AbortController();
    void request<Feed>(`/characters/${encodeURIComponent(characterId)}/moments`, { signal: controller.signal })
      .then(result => {
        if (controller.signal.aborted) return;
        if (result.character_id !== characterId || !Array.isArray(result.moments)) throw new Error("Invalid moments feed");
        setFeed(result);
      })
      .catch(() => { if (!controller.signal.aborted) setFailed(true); });
    return () => controller.abort();
  }, [characterId, request, revision]);

  const records = feed?.moments.filter(record => !onlySaved || bookmarks.ids.includes(record.id)) ?? [];
  const record = records.find(item => item.id === activeId) ?? records[0];
  function refresh() {
    setFeed(null);
    setFailed(false);
    setRevision(value => value + 1);
  }

  return <section className="content-page dm-page" aria-labelledby="dm-title">
    <header className="view-heading dm-heading"><div><p className="eyebrow">MOMENTS</p><h1 id="dm-title">经历</h1></div>
      <button type="button" className="button-secondary" disabled={!failed && !feed} onClick={refresh}>刷新记录</button></header>
    {failed ? <p className="dm-state" role="alert">暂时无法读取经历。请刷新重试。</p>
      : !feed ? <p className="dm-state" role="status">正在读取本机经历…</p>
      : <div className="dm-layout">
        <section className="dm-list" aria-label="经历列表"><div className="dm-detail-bar"><h2>已记录的经历</h2>
          <button type="button" className="button-secondary" aria-pressed={onlySaved} onClick={() => setOnlySaved(value => !value)}>只看收藏</button></div>
          {records.map(item => <button type="button" className="dm-card" key={item.id} aria-current={record?.id === item.id ? "true" : undefined} onClick={() => setActiveId(item.id)}>
            <span>{item.type === "exploration" ? "探索" : "共同经历"}{bookmarks.ids.includes(item.id) ? " · 已收藏" : ""}</span>
            <strong>{item.title}</strong><time dateTime={item.time}>{formatRecordTime(item.time)}</time>
          </button>)}
        </section>
        {record ? <Story key={record.id} record={record} saved={bookmarks.ids.includes(record.id)} toggle={() => bookmarks.toggle(record.id)} cite={setEvidence} />
          : <p className="dm-state">{onlySaved ? "还没有收藏的经历。" : "还没有留下可以回顾的经历。"}</p>}
      </div>}
    {evidence && <EvidenceDialog selection={evidence} onClose={() => setEvidence(null)} />}
  </section>;
}
