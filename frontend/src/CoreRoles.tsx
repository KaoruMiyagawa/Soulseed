import { useEffect, useRef, useState, type FormEvent } from "react";
import type { CoreAccount, CoreProfile } from "./CoreSession";
import { appearances, interests, seedArt, seedEmblem, spaces, traits, type CoreRole, type RoleSeed } from "./roleSeed";
import "./coreRoles.css";

const steps = ["生命种子", "人格形成", "世界诞生"] as const;
const initial: RoleSeed = { name: "", appearance: "pearl", traits: [], interests: [], space: "shore" };

export function useCoreRoles(account: CoreAccount | null, visible: boolean) {
  const [result, setResult] = useState<{ account: CoreAccount; roles?: CoreRole[]; error?: string }>();
  const [revision, setRevision] = useState(0);
  useEffect(() => {
    if (!account || !visible) return;
    const controller = new AbortController();
    let timer: number;
    const load = async () => {
      try {
        const roles = await account.request<CoreRole[]>("/characters", { signal: controller.signal });
        if (!controller.signal.aborted) setResult({ account, roles });
      } catch (failure) {
        if (!controller.signal.aborted) setResult((old) => ({
          account, roles: old?.account === account ? old.roles : undefined, error: (failure as Error).message,
        }));
      } finally {
        if (!controller.signal.aborted) timer = window.setTimeout(load, 5000);
      }
    };
    void load();
    return () => { controller.abort(); window.clearTimeout(timer); };
  }, [account, visible, revision]);
  const current = account && result?.account === account ? result : undefined;
  return { roles: current?.roles, error: current?.error, retry: () => setRevision((old) => old + 1) };
}

type Art = { label: string; image: string };
function ArtChoices<T extends string>({ options, value, onSelect }: {
  options: Record<T, Art>; value: T; onSelect: (id: T) => void;
}) {
  return <div className="seed-art-choices">{(Object.keys(options) as T[]).map((id) => (
    <button key={id} type="button" aria-pressed={id === value} onClick={() => onSelect(id)}>
      <img src={options[id].image} alt="" /><span>{options[id].label}</span>
    </button>
  ))}</div>;
}

function Tags<T extends string>({ options, value, limit, onChange }: {
  options: Record<T, string>; value: T[]; limit: number; onChange: (items: T[]) => void;
}) {
  return <div className="seed-tags">{(Object.keys(options) as T[]).map((id) => (
    <button key={id} type="button" aria-pressed={value.includes(id)} disabled={!value.includes(id) && value.length >= limit}
      onClick={() => onChange(value.includes(id) ? value.filter((item) => item !== id) : [...value, id])}>{options[id]}</button>
  ))}</div>;
}

export function CoreBirth({ account, finish, cancel }: {
  account: CoreAccount; finish: (role: CoreRole) => void; cancel: () => void;
}) {
  const [seed, setSeed] = useState(initial);
  const [step, setStep] = useState(0);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const pending = useRef<AbortController | null>(null);
  const requestId = useRef<string>("");
  const heading = useRef<HTMLHeadingElement>(null);
  useEffect(() => () => pending.current?.abort(), []);
  useEffect(() => { heading.current?.focus({ preventScroll: true }); }, [step]);

  function change<K extends keyof RoleSeed>(key: K, value: RoleSeed[K]) {
    requestId.current = "";
    setError("");
    setSeed((old) => ({ ...old, [key]: value }));
  }

  function advance(event: FormEvent) {
    event.preventDefault();
    if (pending.current) return;
    if (step < steps.length - 1) { setStep(step + 1); return; }
    const controller = new AbortController();
    pending.current = controller;
    requestId.current ||= crypto.randomUUID();
    setBusy(true);
    setError("");
    void account.request<CoreProfile>("/characters", {
      method: "POST", signal: controller.signal, body: JSON.stringify({ ...seed, name: seed.name.trim(), request_id: requestId.current }),
    }).then((role) => { if (!controller.signal.aborted) finish(role); }).catch((failure: Error) => {
      if (!controller.signal.aborted) setError(failure.message);
    }).finally(() => {
      pending.current = null;
      if (!controller.signal.aborted) setBusy(false);
    });
  }

  const valid = step === 0 ? !!seed.name.trim() : step === 1 ? !!(seed.traits.length && seed.interests.length) : true;
  const art = step === 2 ? spaces[seed.space].image : appearances[seed.appearance].image;
  return <section className="seed-birth" aria-label="创建数字个体">
    <div className="seed-birth-scene" key={art}>
      <img className="seed-birth-cover" src={art} alt="" />
      <div className="seed-birth-orb"><img src={step === 2 ? appearances[seed.appearance].image : seedEmblem} alt="" /></div>
      <p>{step === 2 ? spaces[seed.space].label : seed.name.trim() || "一颗新的种子"}</p>
    </div>
    <form className="seed-birth-form" onSubmit={advance}>
      <ol className="seed-steps" aria-label="创建进度">{steps.map((label, index) =>
        <li key={label} aria-current={index === step ? "step" : undefined}>{label}</li>)}</ol>
      <h2 ref={heading} tabIndex={-1}>{["给种子一个名字", "选择最初的性格与兴趣", "打开属于它的世界"][step]}</h2>
      {step === 0 && <>
        <label className="seed-name">名字<input required value={seed.name} maxLength={32} autoComplete="off"
          placeholder="为新的数字个体命名" onChange={(event) => change("name", event.target.value)} /></label>
        <fieldset><legend>角色形象</legend><ArtChoices options={appearances} value={seed.appearance}
          onSelect={(id) => change("appearance", id)} /></fieldset>
      </>}
      {step === 1 && <>
        <p className="seed-help">性格和兴趣会随着真实经历慢慢变化。</p>
        <fieldset><legend>初始性格 · 选 1–3 项</legend><Tags options={traits} value={seed.traits} limit={3}
          onChange={(items) => change("traits", items)} /></fieldset>
        <fieldset><legend>初始兴趣 · 选 1–5 项</legend><Tags options={interests} value={seed.interests} limit={5}
          onChange={(items) => change("interests", items)} /></fieldset>
      </>}
      {step === 2 && <fieldset disabled={busy}><legend>个人空间</legend><ArtChoices options={spaces} value={seed.space}
        onSelect={(id) => change("space", id)} /></fieldset>}
      {error && <p className="seed-error" role="alert">{error}</p>}
      <div className="seed-actions">
        <button type="button" disabled={busy} onClick={() => step ? setStep(step - 1) : cancel()}>{step ? "上一步" : "取消"}</button>
        <button className="seed-primary" type="submit" disabled={!valid || busy}>{busy ? "正在创建…" : step < 2 ? "继续" : "让世界诞生"}</button>
      </div>
    </form>
  </section>;
}

export function CoreProfileFacts({ profile }: { profile: CoreProfile }) {
  const seed = profile.seed;
  return <div className="seed-profile-facts">
    {seed && <dl>
      <dt>初始性格</dt><dd>{seed.traits.map((trait) => traits[trait]).join(" · ")}</dd>
      <dt>初始兴趣</dt><dd>{seed.interests.map((interest) => interests[interest]).join(" · ")}</dd>
      <dt>个人空间</dt><dd>{spaces[seed.space].label}</dd>
    </dl>}
    <h3>成长记录</h3>
    {profile.growth?.length ? <ul>{profile.growth.map((entry) => <li key={entry.activity_name}>
      {entry.activity_name} · {entry.completed_experiences} 次完成经历
    </li>)}</ul> : <p>还没有形成可回顾的成长记录。</p>}
  </div>;
}

export function CoreRoomCover({ role }: { role: CoreRole }) {
  const art = seedArt(role);
  return <div className="seed-room-cover" style={{ backgroundImage: `linear-gradient(175deg, transparent 15%, #11202ddd 100%), url(${art.image})` }}>
    <img src={art.portrait} alt="" /><div><h1>{role.name}</h1><p>{art.label}</p></div>
  </div>;
}
