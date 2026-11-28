import { type Individual } from "./demo";
import type { CoreProfile } from "./coreConnection";
import { type Moment } from "./momentSamples";
import { MomentCard, type OpenMoment } from "./Moments";
import { type Navigation } from "./navigation";
import { realMode } from "./realMoments";
import { Back, Icon, IconButton } from "./ui";

export function Space({ nav, individual, moment, saved, open, profile }: {
  nav: Navigation;
  individual: Extract<Individual, { kind: "available" }>;
  moment?: Moment;
  saved: boolean;
  open: OpenMoment;
  profile?: CoreProfile;
}) {
  const isReal = realMode || !!profile;
  return <div className={`lm-world mp-tone-${individual.tone}`}>
    <header className="lm-world-hero" data-individual-space={individual.id}>
      <div className="lm-cover" data-morph-image>
        <img src={individual.room} alt={profile ? "" : `${individual.name}在${individual.setting}`} draggable={false} />
      </div>
      <div className="lm-world-controls">
        <Back nav={nav} />
        <span className="lm-world-status"><i />{isReal ? "个人空间 · 真实记录" : "个人空间 · 情景示例"}</span>
        <IconButton icon="more" label="角色资料" onClick={() => nav.openSheet("profile")} />
      </div>
      <div className="lm-world-title">
        <p className="lm-caption">{profile ? "Soulseed · Personal space" : "Welcome to her world"}</p>
        <h1 tabIndex={-1} data-morph-title aria-label={individual.name}>{isReal ? individual.name : `${individual.name}的今天`}</h1>
        <p>{profile ? individual.setting : isReal ? "数字个体" : `${individual.setting} · ${individual.activity}`}</p>
      </div>
    </header>
    <div className="lm-world-paper">
      {profile && <button className="mp-link core-contact-entry" type="button" onClick={() => nav.openSheet("contact-settings")}>陪伴与通知</button>}
      {!isReal && <>
        <p className="lm-caption">A moment of her own</p>
        <h2>她正在度过自己的生活。</h2>
        <div className="lm-world-note"><span className="mp-row-icon"><Icon name="book" size={19} /></span>
        <div><p>{individual.greeting}</p><small>预置情景 · 非实时活动</small></div>
        </div>
      </>}
      {(moment || isReal) && <section className="lm-world-moments" aria-labelledby="lm-world-moments-title">
        <div className="lm-section-label"><h3 id="lm-world-moments-title">{isReal ? "可回顾的经历" : "今天留下的痕迹"}</h3>
          <a className="mp-link" {...nav.link("moments")}>全部经历 <Icon name="next" size={16} /></a>
        </div>
        {moment && <MomentCard moment={moment} saved={saved} variant="compact" open={open} />}
      </section>}
    </div>
  </div>;
}
