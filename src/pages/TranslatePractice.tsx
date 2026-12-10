import { useEffect, useRef, useState, type FormEvent } from 'react';
import { api, type TranslateCard, type TranslateLevel, type TranslateResult, type TranslateTopic } from '../lib/api';
import { speak } from '../lib/speech';
import { EmptyState, Icon, PageHead } from '../components/ui';
import { useWB } from '../state/WordbookContext';
import { MicButton } from '../components/MicButton';

const TOPICS: [TranslateTopic, string][] = [
  ['it', 'IT'], ['toeic', 'TOEIC'], ['interview', 'Interview'], ['customer', 'Customers'], ['leader', 'Leadership'], ['other', 'Daily work'], ['mine', 'My words']
];
const LEVELS: [TranslateLevel, string][] = [['all', 'All levels'], ['easy', 'A1–A2'], ['mid', 'B1'], ['hard', 'B2+']];
/** The topic and level picked last time. */
const PICK_KEY = 'wb.tr.pick';
const readPick = (): { topic: TranslateTopic; level: TranslateLevel } => {
  try { const p = JSON.parse(localStorage.getItem(PICK_KEY) ?? '{}') as { topic?: TranslateTopic; level?: TranslateLevel }; return { topic: p.topic ?? 'it', level: p.level ?? 'all' }; } catch { return { topic: 'it', level: 'all' }; }
};
const writePick = (p: { topic: TranslateTopic; level: TranslateLevel }) => { try { localStorage.setItem(PICK_KEY, JSON.stringify(p)); } catch { /* storage blocked */ } };

const MISTAKE_LABEL: Record<string, string> = {
  tense: 'Tense', agreement: 'Subject–verb', article: 'Article', preposition: 'Preposition', 'word-form': 'Word form',
  'word-meaning': 'Meaning', collocation: 'Collocation', 'word-order': 'Word order', spelling: 'Spelling', punctuation: 'Punctuation', other: 'Other'
};
const tone = (score: number) => (score >= 9 ? 'good' : score >= 7 ? 'ok' : 'bad');

/** What happened to one sentence: right / wrong, or skipped. */
type Mark = boolean | null;

/** Practice → Translate: a Vietnamese sentence; the learner writes it in English and it's checked. */
export function TranslatePractice() {
  const { a } = useWB();
  const [pick, setPick] = useState(readPick);
  /** Waiting for AI to write new sentences. */
  const [writing, setWriting] = useState(false);
  const [started, setStarted] = useState(false);
  const [round, setRound] = useState<TranslateCard[] | null>(null);
  const [loadErr, setLoadErr] = useState('');
  const [i, setI] = useState(0);
  const [text, setText] = useState('');
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState('');
  const [res, setRes] = useState<TranslateResult | null>(null);
  /** The answer, after giving up. */
  const [shown, setShown] = useState<{ en: string; accept: string[] } | null>(null);
  const [marks, setMarks] = useState<Mark[]>([]);
  const [quota, setQuota] = useState<{ used: number; limit: number } | null>(null);
  /** Hints shown for this sentence (each takes 1 off the score). */
  const [hints, setHints] = useState<string[]>([]);
  /** The "this sentence is wrong" form: null closed, else the note. */
  const [report, setReport] = useState<string | null>(null);
  const [reported, setReported] = useState(false);
  const area = useRef<HTMLTextAreaElement>(null);
  const c = round?.[i];
  const done = !!round && round.length > 0 && i >= round.length;

  useEffect(() => { api.translateStatus().then((s) => setQuota(s.quota)).catch(() => setQuota(null)); }, []);
  useEffect(() => { if (c && !res && !shown) area.current?.focus(); }, [c, res, shown]);

  /** fresh: AI writes new sentences for the topic first. */
  const start = (p = pick, fresh = false) => {
    writePick(p);
    setStarted(true); setRound(null); setLoadErr(''); setI(0); setMarks([]); setText(''); setRes(null); setShown(null); setErr(''); setHints([]); setReport(null); setReported(false);
    setWriting(fresh);
    api.translateRound(p.topic, p.level, 10, fresh).then((r) => setRound(r.items))
      .catch((ex) => { setLoadErr(ex instanceof Error ? ex.message : 'Couldn’t load sentences.'); setRound([]); });
  };

  const left = quota ? Math.max(0, quota.limit - quota.used) : null;
  const check = async (e?: FormEvent) => {
    e?.preventDefault();
    if (!c || busy) return;
    const t = text.trim();
    if (t.split(/\s+/).length < 3) { setErr('Please write the whole sentence.'); return; }
    setBusy(true); setErr('');
    try {
      const r = await api.translateCheck(c.id, t, hints.length);
      setRes(r); setQuota(r.quota);
      if (r.how !== 'self') setMarks((m) => [...m, r.ok]);
    } catch (ex) {
      setErr(ex instanceof Error ? ex.message : 'Something went wrong.');
    } finally { setBusy(false); }
  };
  const giveUp = async () => {
    if (!c || busy) return;
    setBusy(true); setErr('');
    try { setShown(await api.translateReveal(c.id)); setMarks((m) => [...m, false]); } catch (ex) { setErr(ex instanceof Error ? ex.message : 'Something went wrong.'); } finally { setBusy(false); }
  };
  /** After comparing with the answer myself (no AI). */
  const selfMark = (ok: boolean) => {
    if (!c) return;
    setMarks((m) => [...m, ok]);
    api.translateSelf(c.id, ok).catch(() => undefined);
    next();
  };
  const next = () => { setI((x) => x + 1); setText(''); setRes(null); setShown(null); setErr(''); setHints([]); setReport(null); setReported(false); };
  const hint = async () => {
    if (!c || busy || hints.length >= 2) return;
    try { const h = await api.translateHint(c.id, (hints.length + 1) as 1 | 2); setHints((x) => [...x, h.text]); } catch (ex) { setErr(ex instanceof Error ? ex.message : 'Something went wrong.'); }
    area.current?.focus();
  };
  const sendReport = async () => {
    if (!c || report === null) return;
    try {
      const r = await api.translateReport(c.id, report.trim());
      setReport(null); setReported(true);
      a.showToast(r.hidden ? 'Thanks — this sentence is hidden until an admin checks it.' : 'Thanks — an admin will check this sentence.');
      if (r.hidden && !res && !shown) skip();
    } catch (ex) { a.showToast(ex instanceof Error ? ex.message : 'Couldn’t send the report.', 'bad'); }
  };
  const skip = () => { setMarks((m) => [...m, null]); next(); };
  // Trying again replaces this sentence's mark.
  const retry = () => { setMarks((m) => m.slice(0, -1)); setRes(null); setErr(''); setTimeout(() => area.current?.focus(), 0); };

  const head = (
    <PageHead title="Translate" sub="Read the Vietnamese sentence and write it in English. A known answer is checked at once; otherwise AI checks it.">
      <button className="btn btn-secondary" onClick={() => a.go('practice')}><Icon name="left" size="sm" />Practice</button>
    </PageHead>
  );

  const picker = (
    <div className="card ws-card">
      <div className="field">
        <span className="label" id="tr-topic">Topic</span>
        <div className="chips" role="group" aria-labelledby="tr-topic">
          {TOPICS.map(([id, label]) => (
            <button key={id} type="button" className={'chip' + (pick.topic === id ? ' on' : '')} aria-pressed={pick.topic === id} onClick={() => setPick({ ...pick, topic: id })}>{label}</button>
          ))}
        </div>
      </div>
      <div className="field">
        <span className="label" id="tr-level">Level</span>
        <div className="chips" role="group" aria-labelledby="tr-level">
          {LEVELS.map(([id, label]) => (
            <button key={id} type="button" className={'chip soft' + (pick.level === id ? ' on' : '')} aria-pressed={pick.level === id} onClick={() => setPick({ ...pick, level: id })}>{label}</button>
          ))}
        </div>
      </div>
      <div className="ws-actions">
        {left !== null && <span className="muted sm" style={{ marginRight: 'auto', alignSelf: 'center' }}>{left} AI check{left === 1 ? '' : 's'} left today</span>}
        <button className="btn btn-secondary" onClick={() => start(pick, true)} title="AI writes 10 new sentences for this topic"><Icon name="sparkle" size="sm" />New sentences by AI</button>
        <button className="btn btn-primary" onClick={() => start()}><Icon name="right" size="sm" />Start 10 sentences</button>
      </div>
    </div>
  );

  if (!started) return <>{head}{picker}</>;

  if (!round) {
    return (
      <>
        {head}
        <div className="card ws-card" aria-busy="true">
          <p className="muted sm" role="status">{writing ? 'AI is writing new sentences for this topic… this takes a few seconds.' : 'Getting sentences ready… the first time for a topic can take a few seconds.'}</p>
          <div className="sk" style={{ height: 160 }} />
        </div>
      </>
    );
  }

  if (!round.length) {
    return (
      <>
        {head}
        <EmptyState icon="alert" tint="t-amber" title={loadErr ? 'Couldn’t load sentences' : 'No sentences here yet'}
          text={loadErr || (pick.topic === 'mine' ? 'Save some words first, or pick another topic.' : 'Try another topic or level, or come back later.')}>
          <div className="tact" style={{ justifyContent: 'center' }}>
            <button className="btn btn-secondary" onClick={() => setStarted(false)}>Change topic</button>
            <button className="btn btn-primary" onClick={() => start()}><Icon name="refresh" size="sm" />Try again</button>
          </div>
        </EmptyState>
      </>
    );
  }

  if (done) {
    const right = marks.filter((m) => m === true).length, answered = marks.filter((m) => m !== null).length;
    return (
      <>
        {head}
        <div className="card ws-card ws-done">
          <span className="stat-ic t-green"><Icon name="check" size="lg" /></span>
          <h2>Round finished</h2>
          <p className="muted">{answered ? right + ' of ' + answered + ' right' : 'You skipped every sentence this time.'}</p>
          <div className="ws-actions">
            <button className="btn btn-secondary" onClick={() => setStarted(false)}>Change topic</button>
            <button className="btn btn-secondary" onClick={() => a.go('mistakes')}>My mistakes</button>
            <button className="btn btn-secondary" onClick={() => start(pick, true)}><Icon name="sparkle" size="sm" />New sentences by AI</button>
            <button className="btn btn-primary" onClick={() => start()}>New round</button>
          </div>
        </div>
      </>
    );
  }

  const answer = res ?? (shown ? { en: shown.en, accept: shown.accept } : null);
  const topicLabel = TOPICS.find(([id]) => id === pick.topic)?.[1] ?? '';

  return (
    <>
      {head}
      <div className="card ws-card">
        <div className="ws-top">
          <span className="muted sm">Sentence {i + 1} of {round.length} · {topicLabel}</span>
          <span className="tr-topr">
            {left !== null && <span className={'muted sm' + (left === 0 ? ' ws-bad' : '')}>{left} AI check{left === 1 ? '' : 's'} left today</span>}
            {reported ? <span className="muted xs">Reported</span>
              : report === null && <button className="btn btn-ghost btn-sm" onClick={() => setReport('')} title="Tell an admin this sentence is wrong"><Icon name="alert" size="sm" />Wrong sentence?</button>}
          </span>
        </div>
        <p className="tr-vi" lang="vi">{c!.vi}</p>
        <div className="badges">
          {c!.words.map((w) => <span key={w.word} className="badge t-indigo" title={w.vi}>Use: {w.word}{w.vi ? ' · ' + w.vi : ''}</span>)}
          {c!.level && <span className="badge">{c!.level}</span>}
          {c!.tenseLabel && <span className="badge t-amber">{c!.tenseLabel}</span>}
        </div>
        {report !== null && (
          <div className="tr-report">
            <label className="label" htmlFor="tr-note">What’s wrong with this sentence? (optional)</label>
            <input id="tr-note" className="input" value={report} maxLength={300} autoFocus placeholder="e.g. the Vietnamese doesn’t match the English"
              onChange={(e) => setReport(e.target.value)} onKeyDown={(e) => { if (e.key === 'Enter') sendReport(); if (e.key === 'Escape') setReport(null); }} />
            <div className="ws-actions">
              <button className="btn btn-ghost btn-sm" onClick={() => setReport(null)}>Cancel</button>
              <button className="btn btn-primary btn-sm" onClick={sendReport}>Send report</button>
            </div>
          </div>
        )}
        {hints.length > 0 && !answer && (
          <ul className="tr-hints" aria-label="Hints">{hints.map((h, k) => <li key={k}><span className="muted xs">Hint {k + 1}</span> <span lang="en">{h}</span></li>)}</ul>
        )}

        {!answer ? (
          <form onSubmit={check} noValidate>
            <label className="label" htmlFor="tr-text">Your English sentence</label>
            <div className="mic-wrap">
              <textarea id="tr-text" ref={area} className="input ws-text" rows={3} maxLength={300} value={text} disabled={busy} lang="en"
                placeholder="Write it in English…"
                onChange={(e) => setText(e.target.value)}
                onKeyDown={(e) => { if (e.key === 'Enter' && (e.ctrlKey || e.metaKey)) check(); }} />
              <MicButton value={text} onChange={setText} disabled={busy} onError={setErr} />
            </div>
            <div className="ws-meta muted xs"><span>Ctrl + Enter to check</span><span>{text.length}/300</span></div>
            {err && <div className="formerr" role="alert"><Icon name="alert" size="sm" />{err}</div>}
            <div className="ws-actions">
              <button type="button" className="btn btn-ghost" onClick={skip} disabled={busy}>Skip</button>
              <button type="button" className="btn btn-ghost" onClick={hint} disabled={busy || hints.length >= 2} title="Each hint takes 1 point off">
                <Icon name="sparkle" size="sm" />{hints.length ? 'Another hint (−1)' : 'Hint (−1)'}
              </button>
              <button type="button" className="btn btn-ghost" onClick={giveUp} disabled={busy}><Icon name="eye" size="sm" />Show answer</button>
              <button type="submit" className="btn btn-primary" disabled={busy || !text.trim()}>
                {busy ? <span className="spin" /> : <Icon name="check" size="sm" />}{busy ? 'Checking…' : 'Check'}
              </button>
            </div>
          </form>
        ) : (
          <div className="ws-result" aria-live="polite">
            {res?.how === 'match' && res.score !== null && <div className={'ws-score ' + tone(res.score)}><b>{res.score}</b><span>/10</span></div>}
            {res?.how === 'ai' && res.score !== null && <div className={'ws-score ' + tone(res.score)}><b>{res.score}</b><span>/10</span></div>}
            {res?.how === 'match' && <p className="sm ws-good"><Icon name="check" size="sm" />Exactly right — the same as a known answer.{res.hints ? ' (−' + res.hints + ' for hints)' : ''}</p>}
            {res?.how === 'ai' && res.hints > 0 && <p className="muted xs">−{res.hints} for {res.hints === 1 ? 'the hint' : 'hints'}</p>}
            {res?.how === 'self' && res.note && <p className="ws-fb">{res.note}</p>}
            {res && <p className="ws-mine">“{text.trim()}”</p>}
            {res?.feedbackVi && <p className="ws-fb">{res.feedbackVi}</p>}
            {res && res.mistakes.length > 0 && (
              <ul className="ws-mistakes">
                {res.mistakes.map((m, k) => (
                  <li key={k}>
                    <span className="badge t-red">{MISTAKE_LABEL[m.type] ?? m.type}</span>
                    <span><s>{m.wrong}</s> → <b>{m.fix}</b>{m.explainVi ? <span className="muted"> · {m.explainVi}</span> : null}</span>
                  </li>
                ))}
              </ul>
            )}
            {res?.how === 'ai' && res.corrected && res.corrected !== text.trim() && (
              <div className="ws-line">
                <span className="label">Your sentence, corrected</span>
                <p>{res.corrected}</p>
                <button className="iconbtn sm" onClick={() => speak(res.corrected)} aria-label="Hear the corrected sentence"><Icon name="volume" size="sm" /></button>
              </div>
            )}
            <div className="ws-line">
              <span className="label">Answer</span>
              <p>{answer.en}</p>
              <button className="iconbtn sm" onClick={() => speak(answer.en)} aria-label="Hear the answer"><Icon name="volume" size="sm" /></button>
            </div>
            {answer.accept.length > 0 && (
              <div className="ws-line">
                <span className="label">Also right</span>
                <ul className="tr-alts">{answer.accept.slice(0, 4).map((x) => <li key={x}>{x}</li>)}</ul>
              </div>
            )}
            <div className="ws-actions">
              {res?.how === 'self' ? (
                <>
                  <button className="btn btn-secondary" onClick={() => selfMark(false)}><Icon name="x" size="sm" />I got it wrong</button>
                  <button className="btn btn-primary" onClick={() => selfMark(true)}><Icon name="check" size="sm" />I got it right</button>
                </>
              ) : (
                <>
                  {res && !res.ok && <button className="btn btn-secondary" onClick={retry}><Icon name="refresh" size="sm" />Try again</button>}
                  <button className="btn btn-primary" onClick={next}>{i + 1 < round.length ? 'Next sentence' : 'Finish'}<Icon name="right" size="sm" /></button>
                </>
              )}
            </div>
          </div>
        )}
      </div>
    </>
  );
}
