import { useLayoutEffect, useRef, type RefObject } from "react";
import { type EvidenceSelection } from "./navigation";
import { formatRecordTime, type MomentRecord } from "./realMoments";
import { DemoTag, Icon, Sheet } from "./ui";

type ExplorationRecord = Extract<MomentRecord, { type: "exploration" }>;

export function citationKey({ sourceId, claimIndex }: EvidenceSelection) {
  return JSON.stringify([claimIndex, sourceId]);
}

function externalSourceUrl(value: string) {
  try {
    const url = new URL(value);
    if ((url.protocol === "https:" || url.protocol === "http:") && !url.username && !url.password
      && url.hostname !== location.hostname) return url.href;
  } catch {
    // A malformed URL cannot be opened, even when its archived excerpt is intact.
  }
  return null;
}

export function MomentEvidence({ record, selection, reading, onClose }: {
  record: ExplorationRecord; selection: EvidenceSelection; reading: RefObject<HTMLDivElement | null>;
  onClose: () => void;
}) {
  const claim = selection.claimIndex === null ? null : record.claims[selection.claimIndex];
  const inScope = selection.claimIndex === null || claim?.source_ids.includes(selection.sourceId);
  const sourceIndex = inScope ? record.sources.findIndex(({ id }) => id === selection.sourceId) : -1;
  const source = record.sources[sourceIndex];
  const excerpt = source?.excerpt?.trim() ? source.excerpt : null;
  const url = source ? externalSourceUrl(source.url) : null;
  const key = citationKey(selection);
  const returnPoint = useRef<{ story: HTMLDivElement; opener: HTMLElement | null; top: number }>(null);

  useLayoutEffect(() => {
    const story = reading.current;
    if (story) returnPoint.current = {
      story, top: story.scrollTop, opener: story.querySelector<HTMLElement>(`[data-moment-citation="${CSS.escape(key)}"]`),
    };
  }, [key, reading]);

  function restoreReading() {
    const point = returnPoint.current;
    if (!point?.story.isConnected || !point.story.closest("dialog")?.open) return;
    point.opener?.focus({ preventScroll: true });
    point.story.scrollTop = point.top;
  }

  return <Sheet title="证据详情" closeLabel="关闭证据并返回故事" onClose={onClose} restoreFocus={restoreReading}>
    <div className="lm-evidence">
      <div className="lm-evidence-labels">
        <DemoTag>真实证据</DemoTag>
        {source && <span>来源 {sourceIndex + 1}</span>}
        {claim && selection.claimIndex !== null && <span>发现 {selection.claimIndex + 1} 的引用</span>}
      </div>
      {source ? <>
        <div className="lm-evidence-source">
          <h3 className="lm-private">{source.title || "原始来源"}</h3>
          {source.time && <p className="mp-caption">读取于 <time dateTime={source.time}>{formatRecordTime(source.time)}</time></p>}
          {url ? <>
            <a className="mp-link" href={url} target="_blank" rel="noopener noreferrer" referrerPolicy="no-referrer">
              打开来源网页 <Icon name="link" size={16} />
            </a>
            <p className="mp-caption">网页可用性未核验。下方是探索时保存的摘录。</p>
          </> : <p className="mp-caption" role="status">来源链接无效或已不可用。</p>}
        </div>
        <section className="lm-evidence-excerpt" aria-label="原始摘录">
          <h3>原始摘录</h3>
          {excerpt ? <blockquote><span className="lm-private">{excerpt}</span></blockquote>
            : <p role="status">这条证据未保存原始摘录。</p>}
        </section>
      </> : <p className="lm-evidence-unavailable" role="status">此引用对应的证据已缺失或不可用。</p>}
    </div>
  </Sheet>;
}
