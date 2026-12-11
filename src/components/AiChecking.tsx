import { Icon } from './ui';

/**
 * "AI is checking…" while an answer is graded: a breathing sparkle with two twinkling stars and a light sweeping
 * across its tile, and running dots
 * (still when the learner prefers reduced motion).
 */
export function AiChecking({ title, sub = 'Meaning, grammar and how natural it sounds' }: { title: string; sub?: string }) {
  return (
    <div className="tr-checking" role="status" aria-live="polite">
      <span className="tr-checking-ic" aria-hidden="true"><Icon name="sparkle" /><i className="tr-tw a" /><i className="tr-tw b" /></span>
      <span className="tr-checking-tx">
        <b>{title}<span className="tr-dots" aria-hidden="true"><i>.</i><i>.</i><i>.</i></span></b>
        <span className="muted xs">{sub}</span>
      </span>
    </div>
  );
}
