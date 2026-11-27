import { useLayoutEffect, useRef, useState, type RefObject } from "react";
import { type Individual } from "./demo";
import { citationKey, MomentEvidence } from "./MomentEvidence";
import { type Moment } from "./momentSamples";
import { measureSurface, morphSurface, motionAllowed } from "./morph";
import { type EvidenceSelection, type Navigation } from "./navigation";
import { demoUrl, formatRecordTime, realMode, type MomentRecord } from "./realMoments";
import { nativeBuild } from "./runtime";
import { Back, DemoTag, Empty, Icon, IconButton } from "./ui";

export type OpenMoment = (id: string, source: HTMLButtonElement) => void;

function Artwork({ moment }: { moment: Moment }) {
  return moment.record
    ? <span className={`lm-record-art lm-record-${moment.record.type}`} data-morph-art aria-hidden="true">
      <Icon name={moment.record.type === "exploration" ? "spark" : "book"} size={34} />
    </span>
    : <img src={moment.image} alt="" draggable={false} />;
}

export function MomentCard({ moment, open, variant = "landscape", saved = false }: {
  moment: Moment;
  open: OpenMoment;
  variant?: "landscape" | "compact";
  saved?: boolean;
}) {
  return <button type="button" className={`lm-moment-card lm-moment-${variant}`} data-moment-card={moment.id}
    onClick={(event) => open(moment.id, event.currentTarget)}>
    <span className="lm-cover lm-moment-art" data-morph-image><Artwork moment={moment} /></span>
    <span className="lm-moment-copy">
      <small>{moment.context}{saved && " · 已收藏"}</small>
      <strong data-morph-title className={moment.record ? "lm-private" : undefined}>{moment.title}</strong>
      <span className={moment.record ? "lm-private" : undefined}>{moment.brief}</span>
    </span>
    <span className="lm-moment-arrow" aria-hidden="true">↗</span>
  </button>;
}

export function Moments({ nav, individual, moments, saved, open, status = "ready", refresh, connected = false }: {
  nav: Navigation; individual: Individual; moments: readonly Moment[]; saved: readonly string[]; open: OpenMoment;
  connected?: boolean;
  status?: "ready" | "loading" | "unauthorized" | "unavailable"; refresh?: () => void;
}) {
  const [favorites, setFavorites] = useState(false);
  const items = favorites ? moments.filter((moment) => saved.includes(moment.id)) : moments;
  return <div className="mp-content lm-moments">
    <header className="lm-moments-bar">
      <Back nav={nav} /><span className="lm-caption">Soulseed / Life</span>
      <DemoTag>{connected ? "真实记录 · 服务端" : realMode ? "真实记录 · 仅本机" : "演示 · 非真实记录"}</DemoTag>
    </header>
    <h1 tabIndex={-1}>生活的<em>痕迹</em><br />会慢慢发光。</h1>
    <p className="lm-moments-deck">{individual.name}在自己世界里度过的一些时刻。</p>
    <div className="lm-section-label lm-moments-label">
      <h2>{favorites ? "收藏的瞬间" : realMode || connected ? "已记录的经历" : "她的今日章节"}</h2>
      <div className="lm-record-controls">
        {refresh && <button type="button" className="mp-link" disabled={status === "loading"} onClick={refresh}>刷新记录</button>}
        <button type="button" className="mp-link" data-moments-filter disabled={!moments.length}
          aria-pressed={favorites} onClick={() => setFavorites(!favorites)}>
          {favorites ? "查看全部" : "只看收藏"}
        </button>
      </div>
    </div>
    <div className="lm-moments-list">
      {items.map((moment, index) => <MomentCard key={moment.id} moment={moment} open={open}
        saved={saved.includes(moment.id)} variant={index === 0 ? "landscape" : "compact"} />)}
      {status === "loading" && <p className="mp-caption" role="status">正在读取经历…</p>}
      {status === "unauthorized" && <Empty icon="shield" title="本地授权不可用">请从电脑终端重新启动真实记录预览。</Empty>}
      {status === "unavailable" && <Empty icon="book" title="暂时无法读取经历">请刷新记录后重试。</Empty>}
      {status === "ready" && !items.length && <Empty icon="book" title={favorites ? "还没有收藏的瞬间"
        : realMode || connected ? "还没有留下可以回顾的经历。" : "这里还没有经历"} />}
    </div>
    {realMode && <a className="mp-link lm-demo-link" href={demoUrl}>打开独立演示预览</a>}
  </div>;
}

function RecordDetails({ record, openEvidence }: {
  record: MomentRecord; openEvidence: (selection: EvidenceSelection) => void;
}) {
  const exploration = record.type === "exploration";
  const numbers = new Map(exploration ? record.sources.map(({ id }, index) => [id, index + 1]) : []);
  return <>
    <dl className="lm-record-meta">
      <dt>{exploration ? "完成时间" : "确认时间"}</dt><dd><time dateTime={record.time}>{formatRecordTime(record.time)}</time></dd>
      <dt>状态</dt><dd>{exploration ? "自主探索已完成" : "用户已明确确认完成"}</dd>
    </dl>
    {exploration && <section className="lm-record-claims" aria-label="有来源的发现">
      <h3>有来源的发现</h3>
      <ul>{record.claims.map((claim, index) => <li key={index}>
        <span className="lm-private">{claim.text}</span>
        <div className="lm-citations" aria-label={`发现 ${index + 1} 的证据`}>
          {Array.from(new Set(claim.source_ids)).map((sourceId, citationIndex) => {
            const number = numbers.get(sourceId);
            const selection = { sourceId, claimIndex: index };
            const label = number ? `来源 ${number}` : `缺失证据 ${citationIndex + 1}`;
            return <button key={sourceId} type="button" className="lm-citation" data-moment-citation={citationKey(selection)}
              aria-haspopup="dialog" aria-label={`发现 ${index + 1} 的${label}`} onClick={() => openEvidence(selection)}>
              {label}
            </button>;
          })}
          {!claim.source_ids.length && <p className="mp-caption" role="status">这项发现没有关联证据。</p>}
        </div>
      </li>)}</ul>
    </section>}
    {!exploration && <p className="mp-caption">原记录保存的是确认时间，未单独记录发生时间。</p>}
    <details className="lm-record-sources">
      <summary>{exploration ? `原始来源（${record.sources.length}）` : "原始确认与会话引用"}</summary>
      {exploration ? (record.sources.length ? <ol>{record.sources.map((source) => {
        const selection = { sourceId: source.id, claimIndex: null };
        return <li key={source.id}>
          <button type="button" className="lm-evidence-entry" data-moment-citation={citationKey(selection)}
            aria-haspopup="dialog" onClick={() => openEvidence(selection)}><span className="lm-private">{source.title || "原始来源"}</span><Icon name="next" size={16} /></button>
          {source.time && <small>读取时间 <time dateTime={source.time}>{formatRecordTime(source.time)}</time></small>}
        </li>;
      })}</ol> : <p className="mp-caption">该记录没有可查看的原始证据。</p>)
        : <blockquote className="lm-private">{record.confirmation}</blockquote>}
      <dl className="lm-record-meta lm-record-references">
        <dt>{exploration ? "探索记录" : "关系记录"}</dt><dd className="lm-private">{record.record_id}</dd>
        {exploration ? <><dt>生活事件</dt><dd className="lm-private">{record.life_event_id}</dd></>
          : <><dt>会话</dt><dd className="lm-private">{record.conversation_id}</dd><dt>确认消息</dt><dd className="lm-private">{record.message_id}</dd></>}
      </dl>
    </details>
  </>;
}

export function MomentDialog({ id, moments, origin, screen, saved, reduceMotion, close, next, toggleSaved, evidence, openEvidence }: {
  id: string | null;
  moments: readonly Moment[];
  origin: RefObject<HTMLButtonElement | null>;
  screen: RefObject<HTMLElement | null>;
  saved: readonly string[];
  reduceMotion: boolean;
  close: () => void;
  next: (id: string) => void;
  toggleSaved: (id: string) => void;
  evidence: EvidenceSelection | null;
  openEvidence: (selection: EvidenceSelection) => void;
}) {
  const [retained, setRetained] = useState(id);
  if (id && id !== retained) setRetained(id);
  const moment = moments.find((item) => item.id === (id ?? retained));
  const dialog = useRef<HTMLDialogElement>(null);
  const panel = useRef<HTMLElement>(null);
  const scroll = useRef<HTMLDivElement>(null);
  const hero = useRef<HTMLElement>(null);
  const heading = useRef<HTMLHeadingElement>(null);
  const morph = useRef<ReturnType<typeof morphSurface> | undefined>(undefined);
  const info = useRef<HTMLDetailsElement>(null);

  useLayoutEffect(() => {
    const modal = dialog.current;
    if (!modal || !moment) return;
    const source = origin.current?.isConnected ? origin.current : screen.current?.querySelector<HTMLButtonElement>(
      `[data-moment-card="${CSS.escape(moment.id)}"]`,
    );
    morph.current?.();
    morph.current = undefined;
    if (id) {
      const opening = !modal.open;
      const start = opening ? measureSurface(source) : undefined;
      if (opening) modal.showModal();
      if (scroll.current) scroll.current.scrollTop = 0;
      if (info.current) info.current.open = false;
      heading.current?.focus({ preventScroll: true });
      const target = measureSurface(hero.current);
      if (start && target && motionAllowed(reduceMotion)) {
        panel.current?.animate([{ opacity: .28 }, { opacity: 1 }], { duration: 360, easing: "ease-out" });
        morph.current = morphSurface(start, target, modal);
      } else if (!opening && target && motionAllowed(reduceMotion)) {
        target.node.animate([{ opacity: .6 }, { opacity: 1 }], { duration: 230, easing: "ease-out" });
      }
    } else if (modal.open) {
      const finish = () => {
        modal.close();
        const focus = source?.isConnected ? source : screen.current?.querySelector<HTMLElement>("[data-moments-filter], h1");
        focus?.focus({ preventScroll: true });
      };
      const start = measureSurface(hero.current);
      const target = measureSurface(source);
      if (start && target && motionAllowed(reduceMotion)) {
        panel.current?.animate([{ opacity: 1 }, { opacity: 0 }], { duration: 340, fill: "both" });
        morph.current = morphSurface(start, target, modal, true, () => {
          panel.current?.getAnimations().forEach((animation) => animation.cancel());
          finish();
        });
      } else finish();
    }
  }, [id, moment, origin, reduceMotion, screen]);

  useLayoutEffect(() => () => morph.current?.(), []);

  if (!moment) return null;
  const index = moments.indexOf(moment);
  const following = moments[(index + 1) % moments.length];
  const favorite = saved.includes(moment.id);
  return <><dialog ref={dialog} className="lm-dialog" aria-labelledby="lm-story-title"
    onCancel={(event) => { event.preventDefault(); if (id) close(); }}
    onClick={(event) => { if (id && event.target === event.currentTarget) close(); }}>
    <section ref={panel} className="lm-dialog-panel">
      <div className="lm-story-actions">
        <IconButton icon="back" label="收起故事并返回原卡片" onClick={() => { if (id) close(); }} />
        {!moment.record && <IconButton icon="info" label="演示说明" onClick={() => {
          if (info.current) { info.current.open = !info.current.open; if (info.current.open) info.current.focus(); }
        }} />}
      </div>
      <div className="lm-dialog-scroll" ref={scroll}>
        <header className="lm-story-hero" ref={hero}>
          <div className="lm-cover" data-morph-image><Artwork moment={moment} /></div>
          <div className="lm-story-heading">
            <p className="lm-caption">Soulseed / Moments</p>
            <h2 id="lm-story-title" ref={heading} tabIndex={-1} data-morph-title
              className={moment.record ? "lm-private" : undefined}>{moment.title}</h2>
            <p>{moment.context}</p>
          </div>
        </header>
        <div className="lm-story-body">
          <div className="lm-section-label"><span>●　{moment.record ? "真实记录" : "示例故事 · 非真实记录"}</span><small>{index + 1} / {moments.length}</small></div>
          {moment.record ? <RecordDetails key={moment.id} record={moment.record} openEvidence={openEvidence} /> : <>
            <details className="lm-story-info" ref={info} tabIndex={-1}>
              <summary>关于这段经历</summary><p>这是预置的演示故事。收藏记录保存在{nativeBuild ? "此设备" : "当前浏览器"}。</p>
            </details>
            {moment.paragraphs.map((paragraph) => <p key={paragraph}>{paragraph}</p>)}
            <blockquote>{moment.note}</blockquote>
          </>}
        </div>
      </div>
      <footer className="lm-story-footer">
        <button type="button" className="mp-button mp-secondary" aria-pressed={favorite}
          onClick={() => { if (id) toggleSaved(moment.id); }}>
          <span aria-hidden="true">{favorite ? "♥" : "♡"}</span>{favorite ? "已收藏" : "收藏这个瞬间"}
        </button>
        {moments.length > 1 && following && <button type="button" className="mp-button mp-primary"
          onClick={() => { if (id) next(following.id); }}>{index === moments.length - 1 ? "回到第一段" : "下一段"} <Icon name="next" size={16} /></button>}
      </footer>
    </section>
  </dialog>
    {id && evidence && moment.record?.type === "exploration"
      && <MomentEvidence key={citationKey(evidence)} record={moment.record} selection={evidence} reading={scroll} onClose={close} />}
  </>;
}
