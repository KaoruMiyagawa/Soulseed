import { useState } from "react";
import { clouds, exploreLimit, lifeEntries, plans, research, stars, type ExploreState, type Individual, type LifeEntry, type PlanStatus, type Research } from "./demo";
import { type Navigation } from "./navigation";
import { Avatar, DemoTag, Empty, Icon, Notice, PageHeader, Segments } from "./ui";

const lifeTabs = [
  { id: "timeline", label: "时间线" }, { id: "journal", label: "手帐" }, { id: "plans", label: "计划" },
] as const;
type LifeTab = typeof lifeTabs[number]["id"];

const entryLabels = { journal: "生活手帐", shared: "共同经历", growth: "成长时刻" };
const planLabels: Record<PlanStatus, string> = { planned: "待开始", active: "进行中", done: "已完成", cancelled: "已取消" };

function Timeline({ entries, nav }: { entries: LifeEntry[]; nav: Navigation }) {
  return <ol className="mp-timeline">
    {entries.map((entry) => <li key={entry.id}>
      <p className="mp-timeline-date">{entry.date}</p>
      <button type="button" className="mp-story-card" onClick={() => nav.openSheet(`life:${entry.id}`)}>
        {entry.image ? <img className="mp-story-thumb" src={entry.image} alt="" /> : <span className="mp-story-thumb mp-thumb-icon"><Icon name="leaf" size={25} /></span>}
        <span><small className="mp-story-kind">{entryLabels[entry.kind]}</small><strong>{entry.title}</strong><small>{entry.brief}</small></span>
        <Icon name="next" size={17} />
      </button>
    </li>)}
  </ol>;
}

export function Life({ nav, individual, planStates, changePlan }: {
  nav: Navigation;
  individual: Individual;
  planStates: Record<string, PlanStatus>;
  changePlan: (id: string, status: PlanStatus) => void;
}) {
  const [tab, setTab] = useState<LifeTab>("timeline");
  return <div className="mp-content">
    <PageHeader nav={nav} title="生活" subtitle={`${individual.name} · 一起度过的日常`}
      action={<DemoTag />} />
    <div className="mp-page-stack mp-life">
      <Segments value={tab} options={[...lifeTabs]} onChange={setTab} label="生活分类" />
      {tab !== "plans" ? <>
        <button type="button" className="mp-story-banner" onClick={() => nav.openSheet("story")}>
          <img src={clouds} alt="" />
          <span><small>OUR STORY</small><strong>我们的故事</strong><span>共同经历</span></span><Icon name="next" />
        </button>
        <Timeline nav={nav} entries={tab === "journal" ? lifeEntries.filter((entry) => entry.kind !== "growth") : lifeEntries} />
      </> : <section className="mp-plans" aria-labelledby="mp-plans-heading">
        <header className="mp-section-heading"><div><h2 id="mp-plans-heading">今日安排</h2><p>示例计划，可在本地更新状态</p></div><Icon name="calendar" /></header>
        {plans.map((plan) => {
          const status = planStates[plan.id] ?? "planned";
          return <article className="mp-plan" key={plan.id}>
            <header><time>{plan.time}</time><span className={`mp-plan-status mp-plan-${status}`}>{planLabels[status]}</span></header>
            <h3>{plan.title}</h3><p>{plan.place}</p>
            {(status === "planned" || status === "active") && <div className="mp-plan-actions">
              <button className="mp-button mp-secondary" type="button" onClick={() => changePlan(plan.id, status === "planned" ? "active" : "done")}>
                {status === "planned" ? "开始" : "标记完成"}
              </button>
              <button className="mp-link" type="button" onClick={() => changePlan(plan.id, "cancelled")}>取消计划</button>
            </div>}
          </article>;
        })}
      </section>}
    </div>
  </div>;
}

export function LifeDetail({ entry }: { entry: LifeEntry }) {
  return <>
    {entry.image && <img className="mp-detail-image" src={entry.image} alt="" />}
    <p className="mp-caption">{entry.date} · {entryLabels[entry.kind]} · 示例记录</p>
    <p className="mp-detail-text">{entry.detail}</p>
  </>;
}

export function Growth({ nav, individual }: { nav: Navigation; individual: Individual }) {
  return <div className="mp-content">
    <PageHeader nav={nav} title="成长" subtitle={`${individual.name} · 一点一点成为自己`} action={<DemoTag />} />
    <div className="mp-page-stack">
      <section className="mp-growth-profile">
        <div className="mp-growth-avatar"><Avatar individual={individual} size={78} /></div>
        <h2>{individual.name}</h2><p>{individual.traits}</p>
        <button type="button" className="mp-button mp-secondary" onClick={() => nav.openSheet("profile")}>角色资料</button>
      </section>
      <header className="mp-section-heading"><div><h2>成长记录</h2><p>生活中留下的小小变化</p></div></header>
      <Timeline nav={nav} entries={lifeEntries.filter((entry) => entry.kind === "growth")} />
    </div>
  </div>;
}

export function Explore({ nav, individual, state }: { nav: Navigation; individual: Individual; state: ExploreState }) {
  const [question, setQuestion] = useState(0);
  const current = research[question];
  return <div className="mp-content">
    <PageHeader nav={nav} title="探索" subtitle={`${individual.name} · 沿着好奇心往前走`} action={<DemoTag />} />
    <div className="mp-page-stack mp-explore">
      <section className="mp-question">
        <img src={stars} alt="" />
        <div className="mp-question-text">
          <span><Icon name="spark" size={17} />今日问题</span>
          <button type="button" onClick={() => nav.openSheet(`research:${current.id}`)}><strong>{current.question}</strong><Icon name="next" /></button>
        </div>
        <div className="mp-question-controls" aria-label="选择探索问题">
          {research.map((item, index) => <button type="button" key={item.id} aria-label={`问题 ${index + 1}`} aria-pressed={question === index}
            onClick={() => setQuestion(index)}><span /></button>)}
        </div>
      </section>
      <button type="button" className="mp-explore-state" onClick={() => nav.openSheet("explore-state")}>
        <span className="mp-row-icon"><Icon name={state.paused ? "pause" : "library"} /></span>
        <span><strong>探索状态</strong><small>{state.paused ? "自主探索已暂停" : "自主探索已开启"} · 额度 {state.used}/{exploreLimit}</small></span>
        <Icon name="next" size={18} />
      </button>
      <section className="mp-discoveries" aria-labelledby="mp-discoveries-heading">
        <header className="mp-section-heading"><div><h2 id="mp-discoveries-heading">最近的发现</h2><p>研究笔记与证据</p></div></header>
        {research.map((item) => <button type="button" className="mp-story-card" key={item.id} onClick={() => nav.openSheet(`research:${item.id}`)}>
          <img className="mp-story-thumb" src={item.image} alt="" />
          <span><strong>{item.title}</strong><small>{item.question}</small></span><Icon name="next" size={17} />
        </button>)}
      </section>
    </div>
  </div>;
}

export function ResearchDetail({ item, evidence, showEvidence }: { item: Research; evidence: boolean; showEvidence: () => void }) {
  if (evidence) return <>
    <p className="mp-caption">示例证据 · 来自预置手帐与观察记录</p>
    <ul className="mp-evidence">
      {item.evidence.map((source) => <li key={source.title}><strong>{source.title}</strong><p>{source.note}</p></li>)}
    </ul>
  </>;
  return <>
    <img className="mp-detail-image" src={item.image} alt="" />
    <p className="mp-caption">探索问题 · 示例研究</p>
    <h3 className="mp-detail-heading">{item.question}</h3>
    <p className="mp-detail-text">{item.summary}</p>
    <button className="mp-button mp-secondary" type="button" onClick={showEvidence}>
      <Icon name="book" size={18} />查看来源与证据
    </button>
  </>;
}

export function ExploreStatus({ state, toggle, retry }: { state: ExploreState; toggle: () => void; retry: () => void }) {
  return <div className="mp-status-content">
    <p className="mp-caption">示例额度 · 本地操作演示</p>
    <section className="mp-quota">
      <div><strong>探索额度</strong><span>{state.used} / {exploreLimit}</span></div>
      <progress aria-label="示例探索额度" value={state.used} max={exploreLimit} />
    </section>
    <div className="mp-group">
      <button className="mp-row" type="button" onClick={toggle}>
        <span className="mp-row-icon"><Icon name={state.paused ? "play" : "pause"} /></span>
        <span><strong>{state.paused ? "恢复自主探索" : "暂停自主探索"}</strong><small>{state.paused ? "当前已暂停" : "当前已开启"}</small></span>
        <Icon name="next" size={17} />
      </button>
    </div>
    {state.status === "interrupted" && <>
      <Notice error>示例任务已中断。可以重试载入预置研究结果。</Notice>
      {state.used >= exploreLimit ? <Empty icon="clock" title="示例额度已用完" /> :
        <button className="mp-button mp-primary" type="button" disabled={state.paused} onClick={retry}><Icon name="retry" size={19} />重试示例任务</button>}
    </>}
    {state.status === "running" && <p className="mp-loading" role="status"><span />正在载入示例研究…</p>}
    {state.status === "complete" && <Notice>示例任务已完成。可在最近的发现中查看研究详情。</Notice>}
  </div>;
}
