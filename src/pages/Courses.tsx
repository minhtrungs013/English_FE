import { useEffect, useState, type ReactNode } from 'react';
import { api, ApiError, type CourseSummary } from '../lib/api';
import { useWB } from '../state/WordbookContext';
import { EmptyState, Icon, PageHead } from '../components/ui';
import type { Topic } from '../lib/api';
import type { Level } from '../lib/data';
import { AutoFillOptions, autoFill, autoFillToast } from './CourseAutoFill';

export const WPD_CHOICES = [3, 4, 5, 6, 7, 8, 9, 10];

export function errText(e: unknown, fallback = 'Something went wrong.'): string {
  return e instanceof ApiError || e instanceof Error ? e.message || fallback : fallback;
}

/** Today in Vietnam time as 'YYYY-MM-DD' (course days turn over at midnight there). */
export const vnToday = () => new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Ho_Chi_Minh' }).format(new Date());

/** '2026-10-10' → '10 Oct 2026'. */
export function fmtDate(d: string): string {
  const [y, m, day] = d.split('-').map(Number);
  if (!y || !m || !day) return d;
  return new Intl.DateTimeFormat('en-GB', { day: 'numeric', month: 'short', year: 'numeric', timeZone: 'UTC' }).format(Date.UTC(y, m - 1, day));
}

/** "Starts 10 Oct 2026" / "Starts today" / "Started 1 Oct 2026"; '' for self-paced courses. */
export function startText(startDate: string): string {
  if (!startDate) return '';
  const today = vnToday();
  return startDate === today ? 'Starts today' : (startDate > today ? 'Starts ' : 'Started ') + fmtDate(startDate);
}

/** Toast after joining: which day the learner starts on. */
export function joinedText(c: CourseSummary): string {
  const d = c.enrollment?.currentDay ?? 1;
  return 'Joined “' + c.title + '”. ' + (d < 1 && c.startDate ? 'It starts on ' + fmtDate(c.startDate) + '.'
    : d <= 1 ? 'Day 1 starts today.' : 'You start on day ' + Math.min(d, c.totalDays) + ' with everyone else.');
}

/** fixed = everyone's day 1 is `date`; otherwise each learner starts the day they join. */
export interface StartPick { fixed: boolean; date: string }
export const startPickOf = (startDate: string): StartPick => ({ fixed: !!startDate, date: startDate });
/** The startDate to send, or an error message. */
export function startDateOf(p: StartPick): { startDate: string } | { error: string } {
  if (!p.fixed) return { startDate: '' };
  return /^\d{4}-\d{2}-\d{2}$/.test(p.date) ? { startDate: p.date } : { error: 'Pick the start date, or let each learner start when they join.' };
}

/** "Each learner starts when they join" / "Everyone starts on <date>". */
export function StartDatePicker({ value, onChange, idBase, note }: { value: StartPick; onChange: (p: StartPick) => void; idBase: string; note?: string }) {
  const set = (p: Partial<StartPick>) => onChange({ ...value, ...p });
  const today = vnToday();
  const past = value.fixed && !!value.date && value.date < today;
  return (
    <fieldset className="startpick">
      <legend className="label">Start date</legend>
      <label className={'radio startopt' + (!value.fixed ? ' on' : '')}>
        <input type="radio" name={idBase} checked={!value.fixed} onChange={() => set({ fixed: false })} aria-describedby={idBase + '-self'} />
        <span className="startopt-t">
          Each learner starts when they join
          <span className="hint" id={idBase + '-self'}>Day 1 is the day someone joins, so everyone goes at their own pace.</span>
        </span>
      </label>
      <label className={'radio startopt' + (value.fixed ? ' on' : '')}>
        <input type="radio" name={idBase} checked={value.fixed} onChange={() => set({ fixed: true, date: value.date || today })} aria-describedby={idBase + '-fixed'} />
        <span className="startopt-t">
          Everyone starts on a set date
          <span className="hint" id={idBase + '-fixed'}>
            Everyone is on the same day. People who join later start on the course’s current day, and the days they missed count as late homework.
          </span>
        </span>
      </label>
      {value.fixed && (
        <div className="field startdate">
          <label className="label" htmlFor={idBase + '-date'}>Day 1 for everyone</label>
          <input id={idBase + '-date'} type="date" className="input" value={value.date} required aria-describedby={idBase + '-dh'}
            onChange={(e) => set({ date: e.target.value })} />
          <span className="hint" id={idBase + '-dh'} aria-live="polite">
            {!value.date ? 'Pick a date.'
              : past ? 'This date is in the past, so days up to today open at once.'
              : value.date === today ? 'Day 1 opens today.'
              : 'Learners can join now; day 1 opens on ' + fmtDate(value.date) + '.'}
          </span>
        </div>
      )}
      {note && <span className="hint">{note}</span>}
    </fieldset>
  );
}

/** Copies a join code to the clipboard (with a toast either way). */
export function useCopyCode() {
  const { a } = useWB();
  return async (code: string) => {
    try {
      await navigator.clipboard.writeText(code);
      a.showToast('Join code ' + code + ' copied.');
    } catch {
      a.showToast('Couldn’t copy — the code is ' + code + '.', 'bad');
    }
  };
}

export const VisibilityBadge = ({ v }: { v: CourseSummary['visibility'] }) => (
  <span className={'badge ' + (v === 'public' ? 't-green' : 'pos')}>
    <Icon name={v === 'public' ? 'globe' : 'lock'} size="sm" />{v === 'public' ? 'Public' : 'Private'}
  </span>
);

/** The join code with a copy button (owners only). */
export function JoinCode({ code }: { code: string }) {
  const copy = useCopyCode();
  return (
    <div className="codebox">
      <span className="muted sm">Join code</span>
      <b className="code">{code}</b>
      <button className="iconbtn sm" onClick={() => copy(code)} aria-label={'Copy join code ' + code} title="Copy"><Icon name="copy" size="sm" /></button>
    </div>
  );
}

/** A local modal: backdrop + Escape close it. */
export function Dialog({ label, onClose, children, wide, className }: { label: string; onClose: () => void; children: ReactNode; wide?: boolean; className?: string }) {
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => { if (e.key === 'Escape') onClose(); };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [onClose]);
  return (
    <div className="overlay">
      <button className="backdrop" onClick={onClose} aria-label="Close" tabIndex={-1} />
      <div className={'modal' + (wide ? ' libmodal' : '') + (className ? ' ' + className : '')} role="dialog" aria-modal="true" aria-label={label}>{children}</div>
    </div>
  );
}

export function ConfirmDialog({ title, text, confirm, danger, busy, onConfirm, onClose }: {
  title: string; text: string; confirm: string; danger?: boolean; busy?: boolean; onConfirm: () => void; onClose: () => void;
}) {
  return (
    <Dialog label={title} onClose={onClose}>
      <h2>{title}</h2>
      <p>{text}</p>
      <div className="mfoot">
        <button className="btn btn-secondary" onClick={onClose}>Cancel</button>
        <button className={'btn ' + (danger ? 'btn-danger' : 'btn-primary')} onClick={onConfirm} disabled={busy} autoFocus>{busy ? 'Please wait…' : confirm}</button>
      </div>
    </Dialog>
  );
}

/** Private / Public picker. */
export function VisibilityPicker({ value, onChange }: { value: CourseSummary['visibility']; onChange: (v: CourseSummary['visibility']) => void }) {
  return (
    <div className="seg visseg" role="group" aria-label="Visibility">
      <button className={value === 'private' ? 'on' : ''} aria-pressed={value === 'private'} onClick={() => onChange('private')}><Icon name="lock" size="sm" />Private</button>
      <button className={value === 'public' ? 'on' : ''} aria-pressed={value === 'public'} onClick={() => onChange('public')}><Icon name="globe" size="sm" />Public</button>
    </div>
  );
}

export function WordsPerDayPicker({ value, onChange, id }: { value: number; onChange: (n: number) => void; id: string }) {
  return (
    <div className="chips" role="group" aria-labelledby={id}>
      {WPD_CHOICES.map((n) => (
        <button key={n} className={'chip' + (value === n ? ' on' : '')} aria-pressed={value === n} onClick={() => onChange(n)}>{n}</button>
      ))}
    </div>
  );
}

/** "Dictation sentences per day" (0–3) with its help text; `id` labels the group, `id + '-h'` is the help text. */
export function DictationPerDayPicker({ value, onChange, id }: { value: number; onChange: (n: number) => void; id: string }) {
  return (
    <>
      <div className="seg" role="group" aria-labelledby={id} aria-describedby={id + '-h'}>
        {[0, 1, 2, 3].map((n) => (
          <button key={n} className={value === n ? 'on' : ''} aria-pressed={value === n} onClick={() => onChange(n)}>{n === 0 ? 'None' : n}</button>
        ))}
      </div>
      <span className="hint" id={id + '-h'}>Learners hear an example sentence of an earlier word and type it. Counted in the homework score.</span>
    </>
  );
}

/** New course (admins only — see the Admin page). */
export function CreateCourse({ onClose }: { onClose: () => void }) {
  const { a } = useWB();
  const [title, setTitle] = useState('');
  const [description, setDescription] = useState('');
  const [wpd, setWpd] = useState(5);
  const [dpd, setDpd] = useState(2);
  const [visibility, setVisibility] = useState<CourseSummary['visibility']>('private');
  const [start, setStart] = useState<StartPick>({ fixed: false, date: '' });
  const [err, setErr] = useState('');
  const [busy, setBusy] = useState(false);
  const [fill, setFill] = useState(false);
  const [levels, setLevels] = useState<Level[]>([]);
  const [topics, setTopics] = useState<Topic[]>([]);
  const [skipMine, setSkipMine] = useState(true);
  const create = async () => {
    if (busy) return;
    if (!title.trim()) { setErr('Please give the course a title.'); return; }
    const sd = startDateOf(start);
    if ('error' in sd) { setErr(sd.error); return; }
    setBusy(true);
    try {
      const c = await api.createCourse({ title: title.trim(), description: description.trim(), wordsPerDay: wpd, dictationPerDay: dpd, visibility, startDate: sd.startDate });
      let msg = 'Course “' + c.title + '” created. Now add words to each day.';
      if (fill) {
        try { msg = 'Course “' + c.title + '” created. ' + autoFillToast(await autoFill(c.id, levels, topics, 'empty', skipMine)); }
        catch (e) { a.showToast('Course created, but auto-fill failed: ' + errText(e), 'bad'); a.openCourse(c.id, true); return; }
      }
      a.showToast(msg);
      a.openCourse(c.id, true);
    } catch (e) {
      setErr(errText(e));
      setBusy(false);
    }
  };
  return (
    <Dialog label="New course" onClose={busy ? () => undefined : onClose} className="adm-modal nc-modal">
      <div className="adm-modal-form">
        <div className="adm-modal-head">
          <h2>New course</h2>
          <p className="muted sm">30 days of words. You can change everything later.</p>
          <button type="button" className="iconbtn sm adm-modal-x" onClick={onClose} disabled={busy} aria-label="Close"><Icon name="x" size="sm" /></button>
        </div>
        <div className="adm-modal-body">
          <div className="nc-grid">
            <div className="nc-col">
              <div className="field">
                <label className="label" htmlFor="nc-title">Title <span className="req">*</span></label>
                <input id="nc-title" className={'input' + (err && !title.trim() ? ' err' : '')} placeholder="e.g. 30 days of IT English" value={title} maxLength={120} autoFocus
                  onChange={(e) => { setTitle(e.target.value); setErr(''); }}
                  onKeyDown={(e) => { if (e.key === 'Enter') { e.preventDefault(); void create(); } }} />
              </div>
              <div className="field">
                <label className="label" htmlFor="nc-desc">Description</label>
                <textarea id="nc-desc" className="input" style={{ minHeight: 96 }} placeholder="What will learners get from it?" value={description} maxLength={500} onChange={(e) => setDescription(e.target.value)} />
              </div>
              <div className="field">
                <span className="label">Who can join</span>
                <VisibilityPicker value={visibility} onChange={setVisibility} />
                <span className="hint">{visibility === 'public' ? 'Anyone can find it in Explore. You can also share the join code.' : 'Only people with the join code can join.'}</span>
              </div>
            </div>
            <div className="nc-col">
              <div className="field">
                <span className="label" id="nc-wpd">Words per day</span>
                <WordsPerDayPicker id="nc-wpd" value={wpd} onChange={setWpd} />
              </div>
              <div className="field">
                <span className="label" id="nc-dpd">Dictation sentences per day</span>
                <DictationPerDayPicker id="nc-dpd" value={dpd} onChange={setDpd} />
              </div>
            </div>
          </div>
          <StartDatePicker idBase="nc-start" value={start} onChange={(p) => { setStart(p); setErr(''); }} />
          <div className="field nc-fill">
            <label className="checkrow"><input type="checkbox" checked={fill} onChange={(e) => setFill(e.target.checked)} />Fill the 30 days with library words now</label>
            {fill && <AutoFillOptions levels={levels} setLevels={setLevels} topics={topics} setTopics={setTopics} skipMine={skipMine} setSkipMine={setSkipMine} />}
            {fill && <span className="hint">Up to {wpd * 30} words ({wpd} words × 30 days). You can change any day afterwards.</span>}
          </div>
        </div>
        <div className="mfoot">
          {err && <span className="errtxt" role="alert" style={{ marginRight: 'auto' }}><Icon name="alert" size="sm" />{err}</span>}
          <button className="btn btn-secondary" onClick={onClose} disabled={busy}>Cancel</button>
          <button className="btn btn-primary" onClick={create} disabled={busy}>{busy ? 'Creating…' : 'Create & add words'}</button>
        </div>
      </div>
    </Dialog>
  );
}

function CourseCard({ c, onJoin }: { c: CourseSummary; onJoin?: () => void }) {
  const { a } = useWB();
  const e = c.enrollment;
  const pct = e ? Math.round((e.learned.length / c.totalDays) * 100) : 0;
  // Every day learned: the card says so, in green, with my average homework score.
  const done = !!e?.completed;
  return (
    <div className={'card ccard' + (done ? ' ccard-done' : '')}>
      {done ? (
        // One pill: trophy · Completed · who can join.
        <div className="ccard-pills">
          <span className="ccard-pill-ic" aria-hidden="true"><Icon name="trophy" size="sm" /></span>
          <span className="ccard-pill ccard-pill-done"><Icon name="checkc" size="sm" />Completed</span>
          {c.isOwner && <span className="ccard-pill"><Icon name={c.visibility === 'public' ? 'globe' : 'lock'} size="sm" />{c.visibility === 'public' ? 'Public' : 'Private'}</span>}
        </div>
      ) : (
        <div className="rowb" style={{ alignItems: 'flex-start' }}>
          <span className="cat-ic t-indigo" style={{ width: 42, height: 42, borderRadius: 'var(--r-md)' }}><Icon name="cap" /></span>
          {c.isOwner && <VisibilityBadge v={c.visibility} />}
        </div>
      )}
      <button className="wordlink ccard-title" onClick={() => a.openCourse(c.id)}>{c.title}</button>
      {c.description && <p className="muted sm ccard-desc">{c.description}</p>}
      <div className="cmeta">
        <span>by <b>{c.ownerName || 'Wordbook'}</b></span>
        <span><Icon name="layers" size="sm" />{c.readyDays}/{c.totalDays} days ready</span>
        <span><Icon name="users" size="sm" />{c.members} {c.members === 1 ? 'learner' : 'learners'}</span>
        {c.startDate && <span><Icon name="calendar" size="sm" />{startText(c.startDate)}</span>}
      </div>
      {e && (done ? (
        <div className="ccard-doneprog">
          <span className="ccard-doneline sm">
            <span className="ccard-donecheck" aria-hidden="true"><Icon name="check" size="sm" /></span>
            <span><b>Course completed</b><span className="muted"> · {e.learned.length}/{c.totalDays} days learned{e.avgScore != null && <> · avg homework <b className="ccard-score">{e.avgScore}</b></>}</span></span>
          </span>
          <span className="ccard-barrow">
            <span className="mini" role="progressbar" aria-label="Days learned" aria-valuemin={0} aria-valuemax={c.totalDays} aria-valuenow={e.learned.length}><div style={{ width: '100%' }} /></span>
            <span className="ccard-pct">100%</span>
          </span>
        </div>
      ) : e.currentDay < 1 ? (
        <span className="sm" style={{ fontWeight: 700 }}>Not started yet — day 1 opens on {fmtDate(c.startDate)}</span>
      ) : (
        <div className="stack" style={{ gap: 6 }}>
          <span className="sm" style={{ fontWeight: 700 }}>Day {Math.min(e.currentDay, c.totalDays)} of {c.totalDays} · {e.learned.length} learned</span>
          <span className="mini indigo" role="progressbar" aria-label="Days learned" aria-valuemin={0} aria-valuemax={c.totalDays} aria-valuenow={e.learned.length}><div style={{ width: pct + '%' }} /></span>
        </div>
      ))}
      <div className="ccard-foot">
        {onJoin
          ? <button className="btn btn-primary btn-sm" onClick={onJoin}><Icon name="plus" size="sm" />Join</button>
          : <button className="btn btn-secondary btn-sm" onClick={() => a.openCourse(c.id)}>{done ? <><Icon name="eye" size="sm" />Review</> : <>{e ? 'Continue' : 'Open'}<Icon name="right" size="sm" /></>}</button>}
      </div>
    </div>
  );
}

function Section({ title, count, children }: { title: string; count?: number; children: ReactNode }) {
  return (
    <section className="csec" aria-label={title}>
      <div className="rowb" style={{ marginBottom: 12 }}>
        <h2 className="h2">{title}</h2>
        {count !== undefined && count > 0 && <span className="muted sm">{count}</span>}
      </div>
      {children}
    </section>
  );
}

function JoinWithCode() {
  const { a } = useWB();
  const [code, setCode] = useState('');
  const [busy, setBusy] = useState(false);
  const clean = code.trim().toUpperCase();
  const ok = /^[A-Z0-9]{6}$/.test(clean);
  const join = async () => {
    if (!ok || busy) return;
    setBusy(true);
    try {
      const c = await api.joinCourseByCode(clean);
      a.showToast(joinedText(c));
      a.openCourse(c.id);
    } catch (e) {
      a.showToast(errText(e, 'Couldn’t join with that code.'), 'bad');
      setBusy(false);
    }
  };
  return (
    <div className="card joinbox">
      <div className="stack" style={{ gap: 2, minWidth: 0 }}>
        <label className="label" htmlFor="join-code">Join with a code</label>
        <span className="hint">Got a 6-character code from a friend or teacher? Enter it here.</span>
      </div>
      <div className="joinrow">
        <input id="join-code" className="input codeinput" placeholder="ABC123" value={code} maxLength={6} autoComplete="off" spellCheck={false}
          onChange={(e) => setCode(e.target.value.replace(/[^a-zA-Z0-9]/g, '').toUpperCase())}
          onKeyDown={(e) => { if (e.key === 'Enter') { e.preventDefault(); void join(); } }} />
        <button className="btn btn-primary" onClick={join} disabled={!ok || busy}>{busy ? 'Joining…' : 'Join'}</button>
      </div>
    </div>
  );
}

export function Courses() {
  const { a } = useWB();
  const [lists, setLists] = useState<{ joined: CourseSummary[]; mine: CourseSummary[]; pub: CourseSummary[] } | null>(null);
  const [failed, setFailed] = useState('');

  const load = async () => {
    setFailed('');
    try {
      // Courses are made and managed in the Admin page; learners only follow them.
      const [joined, pub] = await Promise.all([api.listCourses('joined'), api.listCourses('public')]);
      setLists({ joined, mine: [], pub });
    } catch (e) {
      setFailed(errText(e, 'Couldn’t load courses.'));
    }
  };
  useEffect(() => { void load(); }, []);

  const join = async (c: CourseSummary) => {
    try {
      a.showToast(joinedText(await api.joinCourse(c.id)));
      a.openCourse(c.id);
    } catch (e) {
      a.showToast(errText(e, 'Couldn’t join this course.'), 'bad');
    }
  };

  const head = (
    <PageHead title="Courses" sub="Learn a few words every day for 30 days." />
  );

  let body: ReactNode;
  if (failed) {
    body = (
      <EmptyState icon="alert" tint="t-red" title="Can’t load courses" text={failed}>
        <button className="btn btn-primary" onClick={load}><Icon name="refresh" size="sm" />Try again</button>
      </EmptyState>
    );
  } else if (!lists) {
    body = (
      <div className="cgrid" aria-busy="true" aria-label="Loading courses">
        {[1, 2, 3].map((i) => <div key={i} className="sk" style={{ height: 220, borderRadius: 'var(--r-lg)' }} />)}
      </div>
    );
  } else {
    const taken = new Set([...lists.joined, ...lists.mine].map((c) => c.id));
    // isOwner is true for admins on every course, so it can't hide courses here (admins manage them in the Admin page).
    const explore = lists.pub.filter((c) => !taken.has(c.id) && !c.enrollment);
    const mine = lists.mine;
    if (!lists.joined.length && !mine.length && !explore.length) {
      body = (
        <EmptyState icon="cap" title="No courses yet" text="Join a course with the code you were given, or check back when new ones are published." />
      );
    } else {
      body = (
        <>
          <Section title="Learning" count={lists.joined.length}>
            {lists.joined.length
              ? <div className="cgrid">{lists.joined.map((c) => <CourseCard key={c.id} c={c} />)}</div>
              : <p className="muted sm csec-empty">You’re not taking a course yet. Join one below or with a code.</p>}
          </Section>
          <Section title="Explore" count={explore.length}>
            {explore.length
              ? <div className="cgrid">{explore.map((c) => <CourseCard key={c.id} c={c} onJoin={() => join(c)} />)}</div>
              : <p className="muted sm csec-empty">No other public courses to explore right now.</p>}
          </Section>
        </>
      );
    }
  }

  return (
    <>
      {head}
      <JoinWithCode />
      {body}
    </>
  );
}
