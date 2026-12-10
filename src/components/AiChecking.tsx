import { Icon } from './ui';

/**
 * "AI is checking…" while an answer is graded: a spinning, pulsing sparkle, running dots and a moving bar
 * (still when the learner prefers reduced motion).
 */
export function AiChecking({ title, sub = 'Meaning, grammar and how natural it sounds' }: { title: string; sub?: string }) {
  return (
    <div className="tr-checking" role="status" aria-live="polite">
      <span className="tr-checking-ic" aria-hidden="true"><Icon name="sparkle" /></span>
      <span className="tr-checking-tx">
        <b>{title}<span className="tr-dots" aria-hidden="true"><i>.</i><i>.</i><i>.</i></span></b>
        <span className="muted xs">{sub}</span>
        <span className="tr-checking-bar" aria-hidden="true"><i /></span>
      </span>
    </div>
  );
}
