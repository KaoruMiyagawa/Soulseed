import { useState } from "react";
import mark from "../media/brand-mark.png";
import { clouds, individuals, type Individual } from "./demo";
import { type Navigation } from "./navigation";
import { nativeBuild } from "./runtime";
import { Avatar, DemoTag, Empty, Icon, IconButton, PageHeader, Segments } from "./ui";

export function SeedArt({ compact = false }: { compact?: boolean }) {
  return <div className={`mp-seed-art ${compact ? "mp-seed-compact" : ""}`} aria-hidden="true">
    <img className="mp-seed-clouds" src={clouds} alt="" draggable={false} />
    <div className="mp-seed-orb">
      <span className="mp-orbit mp-orbit-outer" />
      <span className="mp-orbit mp-orbit-inner" />
      <img className="mp-seed-mark" src={mark} alt="" draggable={false} />
    </div>
    <span className="mp-seed-star mp-star-one"><Icon name="spark" size={20} /></span>
    <span className="mp-seed-star mp-star-two"><Icon name="spark" size={14} /></span>
    <span className="mp-seed-star mp-star-three"><Icon name="spark" size={10} /></span>
  </div>;
}

function openIndividual(nav: Navigation, individual: Individual) {
  if (individual.kind === "available") nav.go("room");
  else nav.openSheet(`concept:${individual.id}`);
}

export function Home({ nav, connected }: { nav: Navigation; connected?: boolean }) {
  return <div className="lm-seed-page">
    <header className="lm-seed-header">
      <div className="lm-seed-brand"><img src={mark} alt="" />Soulseed</div>
      <p>A home for digital individuals</p>
      <IconButton icon="settings" label="打开平台设置" onClick={() => nav.go("settings")} />
    </header>
    <button type="button" className="lm-seed-field" aria-label="触碰数字种子，进入 Soulseed" onClick={() => nav.go("library")}>
      <span className="lm-seed-ring lm-ring-one" /><span className="lm-seed-ring lm-ring-two" />
      <span className="lm-seed-ring lm-ring-three" />
      <span className="lm-seed-pearl"><Icon name="leaf" size={55} /></span>
    </button>
    <div className="lm-seed-copy">
      <p className="lm-caption">Every life begins somewhere</p>
      <h1 tabIndex={-1}>一颗种子，<br /><em>一整个世界。</em></h1>
      <p>在 Soulseed 遇见数字个体。<br />每个个体都有自己的时间、经历与故事。</p>
      <a className="mp-button lm-enter" {...nav.link("library")}>进入 Soulseed <span aria-hidden="true">↗</span></a>
      <p className="lm-caption lm-enter-hint">{connected ? "已连接 Soulseed Core" : nativeBuild ? "离线演示 · 轻触开启" : "Touch to begin · 轻触开启"}</p>
    </div>
  </div>;
}

const filters = [
  { id: "all", label: "全部" }, { id: "available", label: "可体验" }, { id: "concept", label: "概念演示" },
] as const;
type Filter = typeof filters[number]["id"];

export function useLibraryState() {
  const [filter, setFilter] = useState<Filter>("all");
  const [search, setSearch] = useState(false);
  const [query, setQuery] = useState("");
  return { filter, setFilter, search, setSearch, query, setQuery };
}

export function Library({ nav, state, server }: { nav: Navigation; state: ReturnType<typeof useLibraryState>;
  server?: { entries?: Individual[]; error?: string; retry: () => void; unread?: number } }) {
  const { filter, setFilter, search, setSearch, query, setQuery } = state;
  const filtered = (server ? server.entries ?? [] : individuals).filter((individual) => (server || filter === "all" || filter === individual.kind)
    && `${individual.name} ${individual.english} ${individual.traits}`.toLowerCase().includes(query.trim().toLowerCase()));

  return <div className="mp-content lm-library">
    <header className="lm-library-bar">
      <span className="lm-caption"><img src={mark} alt="" />Soulseed / My Universe</span>
      <IconButton icon={search ? "close" : "search"} label={search ? "关闭搜索" : "搜索数字个体"}
        onClick={() => { setSearch(!search); setQuery(""); setFilter("all"); }} />
    </header>
    <div className="lm-library-heading">
      <h1 tabIndex={-1} aria-label="数字个体">每一段相遇，<br />都是一个世界。</h1>
      <p>有些生命，正等着你走近。<br />每一个个体，都有自己的生活。</p>
    </div>
    <div className="mp-page-stack lm-encounters">
      {server && <button className="mp-link core-contact-entry" type="button" onClick={() => nav.openSheet("core-inbox")}>
        陪伴消息{server.unread ? `（${server.unread}）` : ""}
      </button>}
      {search && <label className="mp-search"><Icon name="search" size={19} />
        <input autoFocus type="search" aria-label="搜索姓名或个性" placeholder="搜索姓名或个性" value={query}
          onChange={(event) => setQuery(event.target.value)} />
      </label>}
      <div className="lm-section-label"><span>已相遇的数字个体</span><small>Your individuals</small></div>
      {search && !server && <Segments value={filter} options={[...filters]} onChange={setFilter} label="筛选数字个体" />}
      {server?.error && <p role="alert">{server.error} <button type="button" className="mp-link" onClick={server.retry}>重试</button></p>}
      {filtered.length ? <div className="mp-library-grid">
        {filtered.map((individual) => <button key={individual.id} type="button"
          className={`mp-library-card mp-tone-${individual.tone} ${individual.kind === "available" ? "mp-feature-card lm-film-card" : ""}`}
          data-individual-card={individual.kind === "available" ? individual.id : undefined}
          aria-label={individual.kind === "available" ? `进入${individual.name}的个人空间` : undefined}
          onClick={() => server ? nav.go("room", false, individual.id) : openIndividual(nav, individual)}>
          <span className="lm-cover lm-card-art" data-morph-image><img src={individual.cover} alt="" draggable={false} /></span>
          <span className="mp-cover-badge">{server ? <><i />已连接</> : individual.kind === "available" ? <><i />可体验 · 情景示例</> : "概念演示"}</span>
          {individual.kind === "concept" && <span className="mp-cover-motif"><Icon name={individual.motif} size={31} /></span>}
          <span className="mp-card-label">
            <span>{server && individual.kind === "available" && <img className="mp-role-portrait" src={individual.portrait} alt="" />}
              <strong data-morph-title>{individual.name}</strong><small>{individual.traits}</small></span>
            <span className="mp-circle-next"><Icon name="next" size={20} /></span>
          </span>
        </button>)}
      </div> : server && !server.entries ? !server.error && <p role="status">正在读取数字个体…</p>
        : server && !query.trim() ? <Empty icon="leaf" title="你的世界从这里开始">种下一颗种子，迎接你的第一个数字个体。</Empty>
        : <Empty icon="search" title="没有匹配的数字个体">试试其他名字或重新筛选。</Empty>}
      <a className="lm-more-worlds" {...nav.link("create")}>
        <span className="mp-row-icon"><Icon name="spark" /></span>
        <span><strong>更多世界，等待诞生。</strong><small>{server ? "创建数字个体" : nativeBuild ? "连接 Core 后创建数字个体" : "创建数字个体 · 即将推出"}</small></span>
      </a>
    </div>
  </div>;
}

export function Profile({ individual }: { individual: Individual }) {
  return <>
    <div className={`mp-profile-cover mp-tone-${individual.tone}`}>
      <img src={individual.cover} alt="" />
      {individual.kind === "concept" && <Avatar individual={individual} size={64} />}
    </div>
    <div className="mp-profile-identity">
      <div><strong>{individual.english}</strong><p>{individual.traits}</p></div>
      <DemoTag>{individual.kind === "concept" ? "概念演示" : "形象资料"}</DemoTag>
    </div>
    <p className="mp-detail-text">{individual.description}</p>
    {individual.kind === "concept" && <p className="mp-caption">这是概念档案，互动空间即将推出。</p>}
  </>;
}

export function Create({ nav }: { nav: Navigation }) {
  return <div className="mp-content">
    <PageHeader nav={nav} title="创建数字个体" />
    <div className="mp-page-stack">
      <section className="mp-create-hero">
        <SeedArt compact />
        <div><DemoTag>{nativeBuild ? "连接后创建" : "即将推出"}</DemoTag><h2>从一颗种子开始</h2><p>为一个数字个体选择最初的性格、兴趣和生活空间。</p></div>
      </section>
      <div className="mp-group">
        <div className="mp-row"><span className="mp-row-icon"><Icon name="leaf" /></span><span><strong>个性与兴趣</strong><small>为个体设定初始特质</small></span></div>
        <div className="mp-row"><span className="mp-row-icon"><Icon name="home" /></span><span><strong>她的生活空间</strong><small>给日常故事一个起点</small></span></div>
      </div>
      {nativeBuild ? <button className="mp-button mp-primary" type="button" onClick={() => nav.openSheet("core-connection")}>连接 Soulseed Core</button>
        : <a className="mp-button mp-primary" {...nav.link("library")}>浏览数字个体</a>}
    </div>
  </div>;
}

export function Settings({ nav, reduceMotion, toggleMotion }: {
  nav: Navigation; reduceMotion: boolean; toggleMotion: () => void;
}) {
  return <div className="mp-content">
    <PageHeader nav={nav} title="设置" subtitle="Soulseed 平台" />
    <div className="mp-page-stack mp-settings">
      <section className="mp-settings-brand">
        <img src={mark} alt="" /><div><h2>Soulseed</h2><p>{nativeBuild ? "离线演示" : "移动体验版"}</p></div>
      </section>
      <section aria-labelledby="mp-preferences">
        <h2 className="mp-section-label" id="mp-preferences">体验偏好</h2>
        <div className="mp-group">
          <button className="mp-row" type="button" role="switch" aria-checked={reduceMotion} onClick={toggleMotion}>
            <span className="mp-row-icon"><Icon name="spark" /></span>
            <span><strong>减少动态效果</strong><small>简化转场与消息动画</small></span>
            <span className="mp-switch" aria-hidden="true" />
          </button>
        </div>
      </section>
      <section aria-labelledby="mp-data">
        <h2 className="mp-section-label" id="mp-data">预览与数据</h2>
        <div className="mp-group">
          {nativeBuild && <button type="button" className="mp-row" onClick={() => nav.openSheet("core-connection")}>
            <span className="mp-row-icon"><Icon name="link" /></span>
            <span><strong>连接 Soulseed Core</strong><small>使用服务端角色资料与经历</small></span><Icon name="next" size={17} />
          </button>}
          <button type="button" className="mp-row" onClick={() => nav.openSheet("about")}>
            <span className="mp-row-icon"><Icon name="shield" /></span><span><strong>关于移动体验</strong><small>查看存储与演示说明</small></span><Icon name="next" size={17} />
          </button>
          <button type="button" className="mp-row" onClick={() => nav.openSheet("reset")}>
            <span className="mp-row-icon"><Icon name="retry" /></span><span><strong>重置体验数据</strong><small>恢复{nativeBuild ? "此设备" : "本浏览器"}的示例会话和状态</small></span><Icon name="next" size={17} />
          </button>
        </div>
      </section>
    </div>
  </div>;
}
