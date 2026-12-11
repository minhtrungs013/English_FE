import { useEffect, useMemo, useRef, useState, type FormEvent } from 'react';
import { api, type TranslateCard, type TranslateLevel, type TranslateResult, type TranslateTopic } from '../lib/api';
import { speak } from '../lib/speech';
import { EmptyState, Icon, PageHead } from '../components/ui';
import { useWB } from '../state/WordbookContext';
import { MicButton } from '../components/MicButton';
import { AiChecking } from '../components/AiChecking';
import { Dialog } from './Courses';
import { capFirst } from '../lib/practice';
import { TRANSLATE_TOPIC_GROUPS, TRANSLATE_TOPICS, translateTopicLabel } from '../lib/translate';

const LEVELS: [TranslateLevel, string][] = [['easy', 'A1–A2 · easy'], ['mid', 'B1 · everyday work'], ['hard', 'B2+ · harder']];
/** Words (and sentences) in a round. */
const ROUND = 10;
/** The topic and level picked last time. */
const PICK_KEY = 'wb.tr.pick';
const readPick = (): { topic: TranslateTopic; level: TranslateLevel } => {
  try {
    const p = JSON.parse(localStorage.getItem(PICK_KEY) ?? '{}') as { topic?: TranslateTopic; level?: TranslateLevel };
    return { topic: TRANSLATE_TOPICS.some(([id]) => id === p.topic) ? p.topic! : 'it', level: LEVELS.some(([id]) => id === p.level) ? p.level! : 'mid' };
  } catch { return { topic: 'it', level: 'mid' }; }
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
  const { s, a } = useWB();
  const [pick, setPick] = useState(readPick);
  /** random: the app picks my words (weak ones first) · choose: I pick them. */
  const [how, setHow] = useState<'random' | 'choose'>('random');
  const [chosen, setChosen] = useState<string[]>([]);
  const [find, setFind] = useState('');
  /** My weak words (Words to fix), marked in the word list. */
  const [weak, setWeak] = useState<Set<string>>(new Set());
  /** Words that got no sentence this round (AI unavailable). */
  const [missing, setMissing] = useState<string[]>([]);
  const [started, setStarted] = useState(false);
  const [round, setRound] = useState<TranslateCard[] | null>(null);
  const [loadErr, setLoadErr] = useState('');
  const [i, setI] = useState(0);
  const [text, setTextRaw] = useState('');
  const setText = (v: string) => setTextRaw(capFirst(v));
  const [busy, setBusy] = useState(false);
  /** Waiting for the check (shown as "AI is checking…"). */
  const [checking, setChecking] = useState(false);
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
  /** "Try again": write this sentence again, or another sentence for the word? */
  const [again, setAgain] = useState(false);
  /** Getting another sentence for the word. */
  const [swapping, setSwapping] = useState(false);
  const area = useRef<HTMLTextAreaElement>(null);
  const c = round?.[i];
  const done = !!round && round.length > 0 && i >= round.length;

  useEffect(() => { api.translateStatus().then((x) => setQuota(x.quota)).catch(() => setQuota(null)); }, []);
  useEffect(() => { api.practiceStats().then((st) => setWeak(new Set(st.weak.map((x) => x.wordId)))).catch(() => undefined); }, []);
  const list = useMemo(() => {
    const q = find.trim().toLowerCase();
    const all = q ? s.words.filter((w) => w.word.toLowerCase().includes(q) || (w.vi ?? '').toLowerCase().includes(q)) : s.words;
    // Weak words first, then A–Z.
    return [...all].sort((x, y) => Number(weak.has(y.id)) - Number(weak.has(x.id)) || x.word.localeCompare(y.word));
  }, [s.words, find, weak]);
  const toggle = (id: string) => setChosen((c) => (c.includes(id) ? c.filter((x) => x !== id) : c.length >= ROUND ? c : [...c, id]));
  useEffect(() => { if (c && !res && !shown) area.current?.focus(); }, [c, res, shown]);

  const start = () => {
    writePick(pick);
    setStarted(true); setRound(null); setLoadErr(''); setMissing([]); setI(0); setMarks([]); setText(''); setRes(null); setShown(null); setErr(''); setHints([]); setReport(null); setReported(false);
    api.translateRound(pick.topic, pick.level, how === 'choose' ? chosen : []).then((r) => { setRound(r.items); setMissing(r.missing); })
      .catch((ex) => { setLoadErr(ex instanceof Error ? ex.message : 'Couldn’t load sentences.'); setRound([]); });
  };

  const left = quota ? Math.max(0, quota.limit - quota.used) : null;
  const check = async (e?: FormEvent) => {
    e?.preventDefault();
    if (!c || busy) return;
    const t = text.trim();
    if (t.split(/\s+/).length < 3) { setErr('Please write the whole sentence.'); return; }
    setBusy(true); setChecking(true); setErr('');
    try {
      const r = await api.translateCheck(c.id, t, hints.length);
      setRes(r); setQuota(r.quota);
      if (r.how !== 'self') setMarks((m) => [...m, r.ok]);
    } catch (ex) {
      setErr(ex instanceof Error ? ex.message : 'Something went wrong.');
    } finally { setBusy(false); setChecking(false); }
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
  /** Another sentence for this word (same topic and level) in place of this one: one I haven't done, or a new one by AI. */
  const newSentence = async () => {
    if (!c) return;
    setAgain(false); setSwapping(true);
    try {
      const r = await api.translateRound(pick.topic, pick.level, [c.wordId]);
      const x = r.items[0];
      if (!x) { a.showToast('No new sentence for “' + (c.words[0]?.word ?? '') + '” right now — write this one again.', 'bad'); return; }
      setRound((rs) => rs && rs.map((y, k) => (k === i ? x : y)));
      // The new sentence takes this one's place in the round's score (the wrong answer is still kept for Words to fix).
      setMarks((m) => m.slice(0, -1));
      setText(''); setRes(null); setShown(null); setErr(''); setHints([]); setReport(null); setReported(false);
    } catch (ex) {
      a.showToast(ex instanceof Error ? ex.message : 'Couldn’t get a new sentence.', 'bad');
    } finally { setSwapping(false); }
  };
  // Trying again replaces this sentence's mark.
  const retry = () => { setMarks((m) => m.slice(0, -1)); setRes(null); setErr(''); setTimeout(() => area.current?.focus(), 0); };

  const head = (
    <PageHead title="Translate" sub="Go over your words: read a Vietnamese sentence that uses one of them and write it in English.">
      <button className="btn btn-secondary" onClick={() => a.go('practice')}><Icon name="left" size="sm" />Practice</button>
    </PageHead>
  );

  const weakCount = s.words.filter((w) => weak.has(w.id)).length;
  const chosenWords = chosen.map((id) => s.words.find((w) => w.id === id)).filter((w): w is (typeof s.words)[number] => !!w);
  const picker = (
    <div className="card ws-card">
      <div className="field">
        <span className="label" id="tr-topic">Topic</span>
        <div className="tr-topics" role="group" aria-labelledby="tr-topic">
          {TRANSLATE_TOPIC_GROUPS.map((g) => (
            <div key={g.title} className="tr-tgroup">
              <span className="muted xs tr-tgroup-h">{g.title}</span>
              <div className="chips">
                {g.topics.map(([id, label]) => (
                  <button key={id} type="button" className={'chip' + (pick.topic === id ? ' on' : '')} aria-pressed={pick.topic === id} onClick={() => setPick({ ...pick, topic: id })}>{label}</button>
                ))}
              </div>
            </div>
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
      <div className="field">
        <span className="label" id="tr-how">Words to practise</span>
        <div className="tr-how" role="radiogroup" aria-labelledby="tr-how">
          <button type="button" role="radio" aria-checked={how === 'random'} className={'tr-opt' + (how === 'random' ? ' on' : '')} onClick={() => setHow('random')}>
            <span className="tr-opt-ic t-amber"><Icon name="sparkle" /></span>
            <span className="tr-opt-tx">
              <b>Pick for me</b>
              <span className="muted sm">Up to {ROUND} of your words: about 6 you still get wrong, the rest ones you haven’t practised lately.</span>
              <span className="xs tr-opt-meta">{weakCount ? weakCount + ' word' + (weakCount === 1 ? '' : 's') + ' to fix' : 'No words to fix — nice!'} · {s.words.length} saved</span>
            </span>
            <span className="tr-opt-dot" aria-hidden="true">{how === 'random' && <Icon name="check" size="sm" />}</span>
          </button>
          <button type="button" role="radio" aria-checked={how === 'choose'} className={'tr-opt' + (how === 'choose' ? ' on' : '')} onClick={() => setHow('choose')}>
            <span className="tr-opt-ic t-blue"><Icon name="listcheck" /></span>
            <span className="tr-opt-tx">
              <b>Choose my words</b>
              <span className="muted sm">Pick up to {ROUND} words or phrases from My Vocabulary. Each gets one sentence.</span>
              <span className="xs tr-opt-meta">{chosen.length ? chosen.length + ' of ' + ROUND + ' chosen' : 'None chosen yet'}</span>
            </span>
            <span className="tr-opt-dot" aria-hidden="true">{how === 'choose' && <Icon name="check" size="sm" />}</span>
          </button>
        </div>
      </div>
      {how === 'choose' && (
        <div className="tr-pick">
          {chosenWords.length > 0 && (
            <div className="tr-chosen" aria-label="Chosen words">
              {chosenWords.map((w) => (
                <button key={w.id} type="button" className="tr-chosen-w" onClick={() => toggle(w.id)} aria-label={'Remove ' + w.word}>{w.word}<Icon name="x" size="sm" /></button>
              ))}
              <button type="button" className="btn btn-ghost btn-sm" onClick={() => setChosen([])}>Clear all</button>
            </div>
          )}
          <div className="tr-pick-top">
            <div className="adm-search" style={{ flex: 1 }}>
              <span className="inicon"><Icon name="search" size="sm" /></span>
              <input className="input withicon" type="search" value={find} placeholder="Search your words" aria-label="Search your words" onChange={(e) => setFind(e.target.value)} />
            </div>
            <span className={'sm' + (chosen.length >= ROUND ? ' ws-bad' : ' muted')}>{chosen.length}/{ROUND}</span>
          </div>
          <ul className="tr-pick-list" aria-label="Your words">
            {list.map((w) => {
              const on = chosen.includes(w.id);
              return (
                <li key={w.id}>
                  <label className={'tr-pick-w' + (on ? ' on' : '')}>
                    <input type="checkbox" checked={on} disabled={!on && chosen.length >= ROUND} onChange={() => toggle(w.id)} />
                    <b>{w.word}</b>{w.vi && <span className="muted sm" lang="vi">{w.vi}</span>}
                    {weak.has(w.id) && <span className="badge t-amber">to fix</span>}
                  </label>
                </li>
              );
            })}
            {!list.length && <li className="muted sm" style={{ padding: 10 }}>No words match.</li>}
          </ul>
        </div>
      )}
      <div className="ws-actions">
        {left !== null && <span className="muted sm" style={{ marginRight: 'auto', alignSelf: 'center' }}>{left} AI check{left === 1 ? '' : 's'} left today</span>}
        <button className="btn btn-primary" onClick={start} disabled={how === 'choose' && !chosen.length}>
          <Icon name="right" size="sm" />{how === 'choose' ? (chosen.length ? 'Start with ' + chosen.length + ' word' + (chosen.length === 1 ? '' : 's') : 'Choose some words') : 'Start'}
        </button>
      </div>
    </div>
  );

  if (!s.words.length) {
    return <>{head}<EmptyState icon="book" tint="t-indigo" title="No words yet" text="Translate goes over the words in My Vocabulary. Save some words first, then come back." /></>;
  }
  if (!started) return <>{head}{picker}</>;

  if (!round) {
    return (
      <>
        {head}
        <div className="card ws-card" aria-busy="true">
          <p className="muted sm" role="status">Getting your sentences ready… when AI writes new ones this takes a few seconds.</p>
          <div className="sk" style={{ height: 160 }} />
        </div>
      </>
    );
  }

  if (!round.length) {
    return (
      <>
        {head}
        <EmptyState icon="alert" tint="t-amber" title={loadErr ? 'Couldn’t load sentences' : 'No sentences right now'}
          text={loadErr || 'AI couldn’t write sentences for these words right now. Try again in a moment.'}>
          <div className="tact" style={{ justifyContent: 'center' }}>
            <button className="btn btn-secondary" onClick={() => setStarted(false)}>Change words or topic</button>
            <button className="btn btn-primary" onClick={start}><Icon name="refresh" size="sm" />Try again</button>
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
            <button className="btn btn-secondary" onClick={() => setStarted(false)}>Change words or topic</button>
            <button className="btn btn-secondary" onClick={() => a.go('mistakes')}>My mistakes</button>
            <button className="btn btn-primary" onClick={start}>{how === 'choose' ? 'Again with these words' : 'New round'}</button>
          </div>
        </div>
      </>
    );
  }

  const answer = res ?? (shown ? { en: shown.en, accept: shown.accept } : null);
  const topicLabel = translateTopicLabel(pick.topic);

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
        {i === 0 && missing.length > 0 && <p className="muted xs" role="note">No sentence right now for: {missing.join(', ')}.</p>}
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
            {checking ? (
              <AiChecking title="AI is checking your translation" />
            ) : (
            <div className="ws-actions">
              <button type="button" className="btn btn-ghost" onClick={skip} disabled={busy}>Skip</button>
              <button type="button" className="btn btn-ghost" onClick={hint} disabled={busy || hints.length >= 2} title="Each hint takes 1 point off">
                <Icon name="sparkle" size="sm" />{hints.length ? 'Another hint (−1)' : 'Hint (−1)'}
              </button>
              <button type="button" className="btn btn-ghost" onClick={giveUp} disabled={busy}><Icon name="eye" size="sm" />Show answer</button>
              <button type="submit" className="btn btn-primary" disabled={busy || !text.trim()}>
                <Icon name="check" size="sm" />Check
              </button>
            </div>
            )}
          </form>
        ) : swapping ? (
          <AiChecking title="Getting a new sentence" sub={'For “' + (c!.words[0]?.word ?? '') + '” · ' + topicLabel + ' · AI may write one'} />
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
                  {res && !res.ok && <button className="btn btn-secondary" onClick={() => setAgain(true)}><Icon name="refresh" size="sm" />Try again</button>}
                  <button className="btn btn-primary" onClick={next}>{i + 1 < round.length ? 'Next sentence' : 'Finish'}<Icon name="right" size="sm" /></button>
                </>
              )}
            </div>
          </div>
        )}
      </div>
      {again && c && (
        <Dialog label="Try again" onClose={() => setAgain(false)}>
          <h2>Try again</h2>
          <p>Write this sentence again, or practise “{c.words[0]?.word}” with a new sentence ({topicLabel}, same level)?</p>
          <div className="mfoot">
            <button className="btn btn-secondary" onClick={() => { setAgain(false); retry(); }}><Icon name="refresh" size="sm" />Write it again</button>
            <button className="btn btn-primary" onClick={newSentence} autoFocus><Icon name="sparkle" size="sm" />New sentence</button>
          </div>
        </Dialog>
      )}
    </>
  );
}
