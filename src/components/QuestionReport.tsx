import { useState } from 'react';
import { api, type ReportReason } from '../lib/api';
import { Dialog, errText } from '../pages/Courses';
import { useWB } from '../state/WordbookContext';
import { Icon } from './ui';

const REASONS: { id: ReportReason; label: string }[] = [
  { id: 'wrong-answer', label: 'The answer is wrong' },
  { id: 'unclear', label: 'The question is unclear' },
  { id: 'other', label: 'Something else' }
];

/**
 * "Report" on a homework or warm-up question I think is wrong (e.g. my answer was right): the admins see it on the
 * course's questions and in Admin, and a fix re-marks handed-in answers.
 */
export function ReportQuestion({ reported, send, label }: { reported?: boolean; send: (reason: ReportReason, note: string) => Promise<unknown>; label: string }) {
  const { a } = useWB();
  const [open, setOpen] = useState(false);
  const [done, setDone] = useState(!!reported);
  const [reason, setReason] = useState<ReportReason>('wrong-answer');
  const [note, setNote] = useState('');
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState('');
  const submit = async () => {
    setBusy(true); setErr('');
    try {
      await send(reason, note.trim());
      setDone(true); setOpen(false);
      a.showToast('Thanks — the admins will check this question.');
    } catch (e) { setErr(errText(e)); } finally { setBusy(false); }
  };
  return (
    <>
      <button className={'linkbtn qreport' + (done ? ' done' : '')} onClick={() => setOpen(true)} aria-label={(done ? 'Reported. Report again: ' : 'Report a problem with: ') + label}>
        <Icon name="flag" size="sm" />{done ? 'Reported' : 'Report'}
      </button>
      {open && (
        <Dialog label="Report this question" onClose={busy ? () => undefined : () => setOpen(false)} className="adm-modal">
          <div className="adm-modal-head">
            <h2>Report this question</h2>
            <p className="muted sm">Tell the admins what’s wrong. When they fix it, answers already handed in are marked again.</p>
          </div>
          <div className="adm-modal-body stack" style={{ gap: 12 }}>
            <fieldset className="qreport-reasons">
              <legend className="label">What’s the problem?</legend>
              {REASONS.map((r) => (
                <label key={r.id} className="qreport-reason">
                  <input type="radio" name="qreport-reason" checked={reason === r.id} onChange={() => setReason(r.id)} />{r.label}
                </label>
              ))}
            </fieldset>
            <div className="field">
              <label className="label" htmlFor="qreport-note">Note <span className="muted xs">(optional)</span></label>
              <textarea id="qreport-note" className="input" rows={3} maxLength={500} value={note} placeholder="e.g. “everyone” takes a singular verb, so “was taking” should be right." onChange={(e) => setNote(e.target.value)} />
            </div>
            {err && <p className="bad sm" role="alert">{err}</p>}
          </div>
          <div className="mfoot">
            <button className="btn btn-secondary" onClick={() => setOpen(false)} disabled={busy}>Cancel</button>
            <button className="btn btn-primary" onClick={submit} disabled={busy}>{busy ? <span className="spin" /> : <Icon name="flag" size="sm" />}Send report</button>
          </div>
        </Dialog>
      )}
    </>
  );
}

/** The question as an admin edits it from homework (the question bank item it came from). */
export interface EditableQuestion { prompt: string; answer: string; accept?: string[]; choices: string[]; explain?: string; type: string }

/**
 * Admin: fix a homework question right where it was seen. Saving changes the course's question bank item; homework
 * already made with it gets the fix, and handed-in answers are marked again.
 */
export function EditQuestion({ courseId, bankId, q, onSaved }: { courseId: string; bankId: string; q: EditableQuestion; onSaved: () => void }) {
  const { a } = useWB();
  const [open, setOpen] = useState(false);
  const choice = q.type === 'tenseChoice' || q.type === 'wordFillChoice';
  const [f, setF] = useState({ prompt: q.prompt, answer: q.answer, accept: (q.accept ?? []).join(', '), choices: q.choices.join('\n'), explain: q.explain ?? '' });
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState('');
  const save = async () => {
    setBusy(true); setErr('');
    try {
      const r = await api.updateQuestion(courseId, bankId, {
        prompt: f.prompt.trim(), answer: f.answer.trim(), explain: f.explain.trim(),
        accept: f.accept.split(',').map((x) => x.trim()).filter(Boolean),
        ...(choice ? { choices: f.choices.split('\n').map((x) => x.trim()).filter(Boolean) } : {})
      });
      const n = r.synced?.regraded ?? 0;
      a.showToast('Question saved' + (n ? ' — ' + n + (n === 1 ? ' handed-in homework' : ' handed-in homeworks') + ' marked again.' : '.'));
      setOpen(false);
      onSaved();
    } catch (e) { setErr(errText(e)); } finally { setBusy(false); }
  };
  return (
    <>
      <button className="linkbtn qreport" onClick={() => { setF({ prompt: q.prompt, answer: q.answer, accept: (q.accept ?? []).join(', '), choices: q.choices.join('\n'), explain: q.explain ?? '' }); setErr(''); setOpen(true); }} aria-label={'Edit this question (admin): ' + q.prompt}>
        <Icon name="edit" size="sm" />Edit
      </button>
      {open && (
        <Dialog label="Edit question" onClose={busy ? () => undefined : () => setOpen(false)} className="adm-modal">
          <div className="adm-modal-head">
            <h2>Edit question</h2>
            <p className="muted sm">Changes the course’s question. Homework already made with it gets the fix, and answers already handed in are marked again.</p>
          </div>
          <div className="adm-modal-body stack" style={{ gap: 12 }}>
            <div className="field">
              <label className="label" htmlFor="qe-prompt">Sentence (one ___)</label>
              <textarea id="qe-prompt" className="input" rows={3} value={f.prompt} onChange={(e) => setF({ ...f, prompt: e.target.value })} />
            </div>
            <div className="adm-grid2">
              <div className="field">
                <label className="label" htmlFor="qe-answer">Answer</label>
                <input id="qe-answer" className="input" value={f.answer} onChange={(e) => setF({ ...f, answer: e.target.value })} />
              </div>
              <div className="field">
                <label className="label" htmlFor="qe-accept">Also right <span className="muted xs">(comma-separated)</span></label>
                <input id="qe-accept" className="input" value={f.accept} placeholder="e.g. wasn't taking" onChange={(e) => setF({ ...f, accept: e.target.value })} />
              </div>
            </div>
            {choice && (
              <div className="field">
                <label className="label" htmlFor="qe-choices">Choices <span className="muted xs">(4, one per line, the answer among them)</span></label>
                <textarea id="qe-choices" className="input" rows={4} value={f.choices} onChange={(e) => setF({ ...f, choices: e.target.value })} />
              </div>
            )}
            <div className="field">
              <label className="label" htmlFor="qe-explain">Why (Vietnamese)</label>
              <textarea id="qe-explain" className="input" rows={2} value={f.explain} onChange={(e) => setF({ ...f, explain: e.target.value })} />
            </div>
            {err && <p className="bad sm" role="alert">{err}</p>}
          </div>
          <div className="mfoot">
            <button className="btn btn-secondary" onClick={() => setOpen(false)} disabled={busy}>Cancel</button>
            <button className="btn btn-primary" onClick={save} disabled={busy}>{busy ? <span className="spin" /> : null}Save</button>
          </div>
        </Dialog>
      )}
    </>
  );
}
