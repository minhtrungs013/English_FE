import { createContext, useContext, useEffect, useRef, useState, type ReactNode } from 'react';
import {
  DAY, MIN, POS_LIST, cleanFamily, dayKey, emptyForm, familyToSave, isDue, shuffle,
  type Data, type FormData, type Rating, type Settings, type Word
} from '../lib/data';
import type { IconName } from '../lib/icons';
import { api, ApiError, getToken, setToken, setUnauthorizedHandler, type PracticeWordMode, type AuthResponse, type CourseDetail, type CourseSaveResult, type GrammarView, type LibraryWord, type Note, type Topic } from '../lib/api';
import { stopSpeaking } from '../lib/speech';
import { buildWordform, normalizeAnswer } from '../lib/wordform';
import { pathOf, routeOf } from '../lib/routes';
import { normWord, oneOff, orderWords, recordAnswer, recordsFor, sameMeaning } from '../lib/practice';
import { hasMeaning, type ChatCard } from '../lib/chat';
import { cacheStyle, cachedStyle, isAppStyle, type AppStyle } from '../lib/appStyle';

export const LOOKUP_STEPS = ['Checking your word list', 'Looking up the dictionary', 'Translating to Vietnamese', 'Filling in the details'];

export type SettingsTab = 'account' | 'appearance' | 'learning' | 'voice' | 'notifications' | 'data';
export type Route = 'dashboard' | 'library' | 'vocab' | 'new' | 'edit' | 'detail' | 'practice' | 'writeSentence' | 'translate' | 'mistakes' | 'categories' | 'tags' | 'settings' | 'review' | 'courses' | 'course' | 'courseEdit' | 'courseStudy' | 'notifications' | 'grammar' | 'grammarLesson' | 'grammarPractice' | 'dictation' | 'dictationPractice' | 'admin' | 'phrases' | 'phrasePractice' | 'roleplay';
export type CourseTab = 'today' | 'map' | 'board' | 'members';
/** A step of a course day in the study session. */
export type StudyStep = 'review' | 'learn' | 'listen' | 'homework';
export type PracticeMode = 'mc' | 'fill' | 'trans' | 'listen' | 'wordform' | 'tense';

export interface ReviewState {
  sid: number; queue: string[]; i: number; flipped: boolean; done: boolean; title: string; practice: boolean; anim: number;
  res: { again: number; hard: number; good: number; easy: number };
  /** Flashcards: a different example sentence for each card (by word id), from the sentence bank. */
  examples?: Record<string, string>;
}
export interface PracticeQuestion {
  id: string; opts?: string[]; ans?: number; before?: string; after?: string; answer?: string;
  /** Weak-words sessions: the mode this question is asked in, and the one its answer counts for (dictation → asked by listening). */
  mode?: PracticeMode; rec?: PracticeWordMode;
  /** retry: asked again at the end because I got it wrong · shown: the word was shown to me (right meaning, other word). */
  retry?: boolean; shown?: boolean;
  /** Word forms only: the word in brackets after the gap, the asked form's part of speech and meaning, and the family line. */
  hint?: string; pos?: string; vi?: string; family?: string;
  /** Sentence practice (fill / tense): the sentence's key (to mark it practised) and its grammar. */
  key?: string; grammar?: GrammarView | null;
  /** tense: the sentence with "___ (base)", other accepted answers and the tense name. */
  prompt?: string; accept?: string[]; tenseLabel?: string;
}
export interface PracticeState {
  pid: number; mode: PracticeMode | 'weak'; qs: PracticeQuestion[]; i: number; picked: number | null; input: string;
  checked: boolean; correct: boolean; score: number; done: boolean; anim: number;
  /** Retries answered right. */
  fixed: number;
  /** A message about the last answer: almost right (spelling), or right meaning but another word. */
  note: string;
}
export type Modal =
  | { kind: 'delWord' | 'delCat' | 'delTag'; id: string; title: string }
  | { kind: 'delAll' | 'delAccount'; title: string }
  | { kind: 'cat'; id: string | null; name: string; icon: IconName; err?: string }
  | { kind: 'tag'; name: string; err?: string };
export interface Filters { q: string; level: string; status: string; cat: string; tag: string }
export interface Toast { msg: string; kind: 'ok' | 'bad' }

interface UiState {
  /** 'auth' = logged out (login/register screen); otherwise the initial load from the API. */
  status: 'auth' | 'loading' | 'ready' | 'error'; loadError: string; saving: boolean;
  route: Route; prevRoute: Route; sel: string | null; rail: boolean;
  filters: Filters;
  menu: string | null; notif: boolean; account: boolean;
  form: FormData; editForm: FormData; formErr: string; aiBusy: boolean; aiStep: number;
  review: ReviewState | null; practice: PracticeState | null;
  modal: Modal | null; toast: Toast | null; chart: '7' | '30';
  /** Search to start the Library page with (set by the header search). */
  libraryQ: string;
  /** The course open on the 'course' / 'courseEdit' / 'courseStudy' pages. */
  courseId: string;
  /** The tab the course page opens on ('' = its default). */
  courseTab: CourseTab | '';
  /** The open Settings section (deep link: go('settings', { settingsTab: 'notifications' })). */
  settingsTab: SettingsTab;
  /** The day open in the study session, and the step to start on (null = the first unfinished one). */
  study: { day: number; step: StudyStep | null } | null;
  /** Unread notifications (from the server; checked every few minutes). */
  unread: number;
  /** The grammar lesson open on 'grammarLesson' (a lesson id: a tense or a Foundations lesson). */
  grammarId: string;
  /** The irregular verbs lesson: a verb to start its table search with (from a "See V1 – V2 – V3" link); '' for none. */
  grammarVerb: string;
  /** The grammar practice session: a lesson id or a mix mode, the page to go back to, and a counter to start it over. */
  grammarPractice: { mode: string; back: Route; run: number } | null;
  /** The dictation session (full screen): 'mine' (from my words), 'daily', 'mix' or a set id, and a counter to start it over. */
  dictation: { mode: string; run: number } | null;
}
export type State = Data & UiState;

/** How often the unread count is checked while the tab is visible. */
const NOTE_POLL_MS = 3 * 60_000;

const NO_FILTERS: Filters = { q: '', level: 'all', status: 'all', cat: 'all', tag: 'all' };
const EMPTY_DATA: Data = {
  words: [], cats: [], tags: [], shared: [], userId: '', role: 'user', autofill: { used: 0, limit: 3 },
  settings: { name: '', email: '', goal: '20', dir: 'en-vi', autoplay: true, showEx: true, theme: 'light', accent: 'indigo', style: cachedStyle(), voice: '', rate: 0.9, pitch: 1, mute: [] },
  progress: { streak: 0, lastStreakDay: '', reviewedDay: '', reviewedToday: 0 }
};

function errMsg(e: unknown): string {
  return e instanceof ApiError || e instanceof Error ? e.message : 'Something went wrong.';
}

function initialState(): State {
  // Open the page in the URL (reload, shared link).
  const fromUrl = typeof window !== 'undefined' ? routeOf(window.location.pathname, window.location.search) : {};
  return {
    ...EMPTY_DATA, status: getToken() ? 'loading' : 'auth', loadError: '', saving: false,
    route: 'dashboard', prevRoute: 'dashboard', sel: null, rail: false,
    filters: NO_FILTERS, menu: null, notif: false, account: false,
    form: emptyForm(), editForm: emptyForm(), formErr: '', aiBusy: false, aiStep: 0,
    review: null, practice: null, modal: null, toast: null, chart: '7', libraryQ: '', courseId: '', courseTab: '', settingsTab: 'account', study: null, unread: 0, grammarId: '', grammarVerb: '', grammarPractice: null, dictation: null,
    ...fromUrl
  };
}

function useWordbookState() {
  const [s, setS] = useState<State>(initialState);
  const ref = useRef(s);
  ref.current = s;
  const toastTimer = useRef<number | undefined>(undefined);

  const set = (p: Partial<State> | ((prev: State) => Partial<State>)) =>
    setS((prev) => ({ ...prev, ...(typeof p === 'function' ? p(prev) : p) }));

  // Keep the URL in step with the page (a new history entry per page), and follow Back / Forward.
  const path = pathOf(s);
  useEffect(() => {
    const now = window.location.pathname + window.location.search;
    if (now !== path) window.history.pushState(null, '', path);
  }, [path]);
  useEffect(() => {
    const onPop = () => setS((prev) => ({
      ...prev, review: null, practice: null, study: null, grammarPractice: null, dictation: null, menu: null, modal: null,
      courseTab: '', sel: null, ...routeOf(window.location.pathname, window.location.search)
    }));
    window.addEventListener('popstate', onPop);
    return () => window.removeEventListener('popstate', onPop);
  }, []);

  const load = async () => {
    set({ status: 'loading', loadError: '' });
    try {
      const d = await api.bootstrap();
      // An older server may not send autofill or mute yet; keep the defaults then.
      set({ ...d, role: d.role ?? 'user', autofill: d.autofill ?? EMPTY_DATA.autofill, settings: { ...d.settings, mute: d.settings.mute ?? [], style: isAppStyle(d.settings.style) ? d.settings.style : 'classic' }, status: 'ready' });
    } catch (e) {
      // A rejected session has already logged out (see setUnauthorizedHandler); keep the login screen.
      if (e instanceof ApiError && e.status === 401) return;
      set({ status: 'error', loadError: errMsg(e) });
    }
  };

  useEffect(() => {
    setUnauthorizedHandler((msg) => logout(msg));
    if (getToken()) void load();
    return () => { window.clearTimeout(toastTimer.current); window.clearTimeout(settingsTimer.current); };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // Unread notifications: check once loaded, when the tab becomes visible again, and every few minutes while it's visible.
  const ready = s.status === 'ready';
  useEffect(() => {
    if (!ready) return undefined;
    let timer: number | undefined;
    const check = () => {
      const sent = getToken();
      api.unreadNotifications()
        .then((r) => { if (getToken() === sent) set({ unread: r.unread }); })
        .catch(() => { /* try again next time */ });
    };
    const start = () => { window.clearInterval(timer); check(); timer = window.setInterval(check, NOTE_POLL_MS); };
    const onVisible = () => { if (document.visibilityState === 'visible') start(); else window.clearInterval(timer); };
    if (document.visibilityState === 'visible') start();
    document.addEventListener('visibilitychange', onVisible);
    return () => { window.clearInterval(timer); document.removeEventListener('visibilitychange', onVisible); };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [ready]);

  const showToast = (msg: string, kind: Toast['kind'] = 'ok') => {
    window.clearTimeout(toastTimer.current);
    set({ toast: { msg, kind } });
    toastTimer.current = window.setTimeout(() => set({ toast: null }), 2800);
  };

  /** Runs an API call; on failure shows the error as a toast and returns undefined. */
  const call = async <T,>(p: Promise<T>): Promise<T | undefined> => {
    try {
      return await p;
    } catch (e) {
      showToast(errMsg(e), 'bad');
      return undefined;
    }
  };

  /* ---------- auth ---------- */
  const startSession = async (res: AuthResponse) => {
    setToken(res.accessToken);
    await load();
  };
  const login = async (email: string, password: string) => startSession(await api.login(email, password));
  /** Sign-up sends a code by email; verifyRegister signs in once the code is right. */
  const register = async (name: string, email: string, password: string) => { await api.register(name, email, password); };
  const verifyRegister = async (email: string, code: string) => startSession(await api.registerVerify(email, code));
  const resetPassword = async (email: string, code: string, password: string) => startSession(await api.resetPassword(email, code, password));
  const logout = (msg?: string) => {
    setToken(null);
    stopSpeaking();
    window.clearTimeout(settingsTimer.current);
    pendingSettings.current = {};
    setS(initialState());
    if (msg) showToast(msg, 'bad');
  };

  // Settings are saved as the user types, so batch changes for half a second.
  const settingsTimer = useRef<number | undefined>(undefined);
  const pendingSettings = useRef<Partial<Settings>>({});

  const go = (route: Route, extra?: Partial<State>) => {
    set({ route, menu: null, notif: false, account: false, ...extra });
    try { window.scrollTo(0, 0); } catch { /* ignore */ }
  };

  const inSession = () => {
    const c = ref.current;
    return (c.route === 'review' && !!c.review) || (c.route === 'practice' && !!c.practice) || (c.route === 'courseStudy' && !!c.study) || (c.route === 'grammarPractice' && !!c.grammarPractice) || (c.route === 'dictationPractice' && !!c.dictation);
  };

  /* ---------- review ---------- */
  const startReview = (ids: string[], title = 'Review', practice = false) => {
    const c = ref.current;
    const from: Route = c.route === 'review' ? c.prevRoute : c.route;
    set({
      route: 'review', prevRoute: from === 'review' ? 'dashboard' : from, menu: null, notif: false, account: false, modal: null, practice: null,
      review: { sid: Date.now(), queue: ids, i: 0, flipped: false, res: { again: 0, hard: 0, good: 0, easy: 0 }, done: false, title, practice, anim: 0 }
    });
  };
  const startDue = () => {
    const c = ref.current;
    const goal = Number(c.settings.goal) || 20;
    const now = Date.now();
    const ids = c.words.filter((w) => isDue(w, now)).sort((a, b) => a.dueAt - b.dueAt).slice(0, goal).map((w) => w.id);
    startReview(ids, 'Review', false);
  };
  const exitSession = () => {
    const c = ref.current;
    stopSpeaking();
    if (c.route === 'practice') { set({ practice: null }); return; }
    const back = c.prevRoute && c.prevRoute !== 'review' ? c.prevRoute : 'dashboard';
    set({ review: null });
    go(back);
  };
  const flip = () => {
    const rv = ref.current.review;
    if (!rv || rv.flipped || rv.done) return;
    set({ review: { ...rv, flipped: true } });
  };
  const rate = (r: Rating) => {
    const c = ref.current, rv = c.review;
    if (!rv || !rv.flipped || rv.done) return;
    const id = rv.queue[rv.i];
    const now = Date.now();
    const words = c.words.map((w): Word => {
      if (w.id !== id) return w;
      const goods = w.hist.filter((h) => h.r === 'Good' || h.r === 'Easy').length;
      let status = w.status, dueAt = w.dueAt;
      if (r === 'Again') { status = 'learning'; dueAt = now + 10 * MIN; }
      else if (r === 'Hard') { status = 'learning'; dueAt = now + DAY; }
      else if (r === 'Good') { status = goods >= 2 ? 'mastered' : 'learning'; dueAt = now + 3 * DAY; }
      else { status = goods >= 1 ? 'mastered' : 'learning'; dueAt = now + 7 * DAY; }
      return { ...w, status, dueAt, hist: [{ at: now, r }, ...w.hist] };
    });
    const key = r.toLowerCase() as keyof ReviewState['res'];
    const res = { ...rv.res, [key]: rv.res[key] + 1 };
    const i = rv.i + 1;
    const done = i >= rv.queue.length;
    const patch: Partial<State> = { words, review: { ...rv, i: done ? rv.i : i, flipped: false, res, done, anim: rv.anim + 1 } };
    const today = dayKey(now);
    if (!rv.practice) {
      // Same rule as the API: the first review of a day extends the streak.
      const p = c.progress;
      const progress = { ...p, reviewedDay: today, reviewedToday: (p.reviewedDay === today ? p.reviewedToday : 0) + 1 };
      if (p.lastStreakDay !== today) {
        const y = new Date(); y.setDate(y.getDate() - 1);
        progress.streak = p.lastStreakDay === dayKey(y) ? p.streak + 1 : 1;
        progress.lastStreakDay = today;
        progress.bestStreak = Math.max(p.bestStreak ?? 0, progress.streak);
      }
      patch.progress = progress;
    }
    // Update the screen right away, then sync with the server's result.
    set(patch);
    void call(api.reviewWord(id, r, rv.practice, today)).then((res) => {
      if (!res) return;
      set((prev) => ({
        words: prev.words.map((w) => (w.id === res.word.id ? res.word : w)),
        ...(res.progress ? { progress: res.progress } : {})
      }));
    });
  };

  /* ---------- practice ---------- */
  /** Tells the server a bank sentence was practised, so the next session prefers others (best effort). */
  const markSentence = (q: PracticeQuestion, ok: boolean) => { if (q.key) void api.practiceSeen([{ key: q.key, ok }]).catch(() => undefined); };
  const newPractice = (mode: PracticeMode | 'weak', qs: PracticeQuestion[]): PracticeState =>
    ({ pid: Date.now(), mode, qs, i: 0, picked: null, input: '', checked: false, correct: false, score: 0, fixed: 0, done: false, anim: 0, note: '' });
  /** A question about word w in a mode built here (not from the server), or null when w can't be asked that way. */
  const localQuestion = (mode: PracticeMode, w: Word, ws: Word[]): PracticeQuestion | null => {
    if (mode === 'mc') {
      const others = shuffle(ws.filter((o) => o.id !== w.id && o.meaning && o.meaning !== w.meaning)).slice(0, 3).map((o) => o.meaning);
      if (!w.meaning || others.length < 3) return null;
      const opts = shuffle([w.meaning, ...others]);
      return { id: w.id, opts, ans: opts.indexOf(w.meaning) };
    }
    if (mode === 'fill') {
      const k = w.ex ? w.ex.toLowerCase().indexOf(w.word.toLowerCase()) : -1;
      return k < 0 ? null : { id: w.id, before: w.ex.slice(0, k), after: w.ex.slice(k + w.word.length), answer: w.word };
    }
    if (mode === 'wordform') {
      // Only forms in my vocabulary are asked (not a form of the family I never learned).
      const q = buildWordform(w.family, new Set(s.words.map((x) => x.word.trim().toLowerCase())));
      return q ? { id: w.id, before: q.before, after: q.after, answer: q.answer, hint: q.hint, pos: q.pos, vi: q.vi, family: q.family } : null;
    }
    if (mode === 'trans') return w.vi ? { id: w.id, answer: w.word } : null;
    if (mode === 'listen') return { id: w.id, answer: w.word };
    return null;
  };
  /** Bank sentences (fill / tense) as questions. */
  const sentenceQuestions = (mode: 'fill' | 'tense', items: Awaited<ReturnType<typeof api.practiceSentences>>['items']): PracticeQuestion[] => (mode === 'fill'
    ? items.flatMap((x) => {
      const k = x.form ? x.sentence.toLowerCase().indexOf(x.form.toLowerCase()) : -1;
      return k < 0 ? [] : [{ id: x.wordId, before: x.sentence.slice(0, k), after: x.sentence.slice(k + x.form!.length), answer: x.sentence.slice(k, k + x.form!.length), key: x.key, grammar: x.grammar }];
    })
    : items.flatMap((x, i) => {
      const q = x.question;
      if (!q) return [];
      // About half multiple choice (where the verb has choices), the rest typed.
      const choice = q.choices.length === 4 && i % 2 === 1;
      return [{ id: x.wordId, prompt: choice ? q.prompt.replace(/\s*\([^)]*\)/, '') : q.prompt, answer: q.answer, accept: q.accept, tenseLabel: q.tenseLabel, key: x.key, grammar: x.grammar,
        ...(choice ? { opts: q.choices, ans: q.choices.indexOf(q.answer) } : {}) }];
    }));
  /**
   * The words I keep getting wrong, each asked again the way I got it wrong (dictation as listening).
   * At most one question per word, most mistakes first.
   */
  const weakQuestions = async (n: number): Promise<PracticeQuestion[]> => {
    const st = await api.practiceStats().catch(() => null);
    if (!st) { showToast('Can’t reach the server right now.', 'bad'); return []; }
    const ws = ref.current.words;
    const plan = st.weak.slice(0, n).map((x) => ({ w: ws.find((y) => y.id === x.wordId), mode: x.modes[0].mode })).filter((x): x is { w: Word; mode: PracticeWordMode } => !!x.w);
    const out: PracticeQuestion[] = [];
    for (const m of ['fill', 'tense'] as const) {
      const ids = plan.filter((x) => x.mode === m).map((x) => x.w.id);
      if (!ids.length) continue;
      const r = await api.practiceSentences(m, ids.length, ids).catch(() => null);
      const got = sentenceQuestions(m, r?.items ?? []).map((q) => ({ ...q, mode: m }));
      out.push(...got);
      // No sentence for some of them: ask by listening instead (still counted for the mode they're weak in).
      for (const id of ids.filter((x) => !got.some((q) => q.id === x))) out.push({ id, answer: ws.find((y) => y.id === id)!.word, mode: 'listen', rec: m });
    }
    for (const { w, mode } of plan) {
      if (mode === 'fill' || mode === 'tense') continue;
      // Dictation is asked by listening, sentence translation by the word's translation.
      const asked: PracticeMode = mode === 'dictation' ? 'listen' : mode === 'translate' ? 'trans' : mode;
      const q = localQuestion(asked, w, ws);
      // Can't be asked that way any more (e.g. the meaning was removed): by listening.
      out.push(q ? { ...q, mode: asked, rec: mode } : { id: w.id, answer: w.word, mode: 'listen', rec: mode });
    }
    return shuffle(out);
  };
  const startPractice = async (mode: PracticeMode | 'flash' | 'weak') => {
    const ws = ref.current.words;
    /** Words per session: the same setting as review (Settings → Learning). */
    const n = Number(ref.current.settings.goal) || 20;
    if (mode === 'flash') {
      if (!ws.length) { showToast('Add some words first to practice.', 'bad'); return; }
      const ids = shuffle(ws.map((w) => w.id)).slice(0, n);
      startReview(ids, 'Flashcards', true);
      // A different example for each card when the sentence bank has one (optional).
      api.practiceSentences('flash', ids.length, ids).then((r) => set((prev) => (prev.review?.queue === ids
        ? { review: { ...prev.review, examples: Object.fromEntries(r.items.map((x) => [x.wordId, x.sentence])) } } : {}))).catch(() => { /* keep the saved examples */ });
      return;
    }
    if (mode === 'weak') {
      const qs = await weakQuestions(n);
      if (!qs.length) { showToast('No weak words right now — nice work!'); return; }
      set({ route: 'practice', menu: null, review: null, practice: newPractice('weak', qs) });
      return;
    }
    if (mode === 'fill' || mode === 'tense') {
      // Sentences from the sentence bank (my weak words first, then the ones practised longest ago); fill falls back to my own examples.
      const r = await api.practiceSentences(mode, n).catch(() => null);
      const qs = r ? sentenceQuestions(mode, r.items) : [];
      if (mode === 'tense' && !qs.length) { showToast(r ? 'Save some words from the library first — their sentences make the tense questions.' : 'Can’t reach the server right now.', 'bad'); return; }
      if (qs.length) { set({ route: 'practice', menu: null, review: null, practice: newPractice(mode, qs) }); return; }
    }
    if (mode === 'mc' && ws.filter((w) => w.meaning).length < 4) { showToast('You need at least 4 words with meanings for multiple choice.', 'bad'); return; }
    // My weak words in this mode first (up to 40%), then the ones I haven't practised for the longest time.
    const recs = recordsFor(await api.practiceStats().catch(() => null), mode);
    const qs = orderWords(ws, (w) => w.id, recs, n).flatMap((w) => { const q = localQuestion(mode, w, ws); return q ? [q] : []; }).slice(0, n);
    if (mode === 'wordform' && qs.length < 3) { showToast('Save words that have a word family first (look for “+N forms”).', 'bad'); return; }
    if (!qs.length) { showToast('Not enough words with the needed details yet.', 'bad'); return; }
    set({ route: 'practice', menu: null, review: null, practice: newPractice(mode, qs) });
  };
  const pUpdate = (patch: Partial<PracticeState>) => set((prev) => (prev.practice ? { practice: { ...prev.practice, ...patch } } : {}));
  /** The mode a question is asked in, and the one its answer counts for. */
  const qMode = (p: PracticeState, q: PracticeQuestion): PracticeMode => q.mode ?? (p.mode as PracticeMode);
  const recMode = (p: PracticeState, q: PracticeQuestion): PracticeWordMode => q.rec ?? qMode(p, q);
  /** Counts an answer: score on the first try only (a retry or a revealed word doesn't add to it); stats every time. */
  const answered = (p: PracticeState, q: PracticeQuestion, ok: boolean, spelling = false) => {
    if (!q.shown) recordAnswer(q.id, recMode(p, q), ok, spelling);
    markSentence(q, ok);
    return { score: p.score + (ok && !q.retry && !q.shown ? 1 : 0), fixed: p.fixed + (ok && q.retry ? 1 : 0) };
  };
  const pPick = (idx: number) => {
    const p = ref.current.practice;
    if (!p || p.checked) return;
    const q = p.qs[p.i];
    const ok = idx === q.ans;
    pUpdate({ picked: idx, checked: true, correct: ok, ...answered(p, q, ok) });
  };
  const pCheck = (skip: boolean) => {
    const p = ref.current.practice;
    if (!p || p.checked) return;
    if (!skip && !p.input.trim()) return;
    const q = p.qs[p.i];
    const m = qMode(p, q);
    const ok = !skip && (m === 'wordform'
      ? !!normalizeAnswer(p.input) && normalizeAnswer(p.input) === normalizeAnswer(q.answer ?? '')
      : m === 'tense' ? [q.answer ?? '', ...(q.accept ?? [])].some((x) => normalizeAnswer(x) === normalizeAnswer(p.input))
      : normWord(p.input) === normWord(q.answer ?? ''));
    // Translation: another of my words with the same meaning isn't wrong — show the one we want and let me type it.
    if (!ok && !skip && m === 'trans' && !q.shown) {
      const target = ref.current.words.find((w) => w.id === q.id);
      const other = ref.current.words.find((w) => w.id !== q.id && normWord(w.word) === normWord(p.input));
      if (target && other && sameMeaning(other.vi, target.vi)) {
        const qs = p.qs.map((x, k) => (k === p.i ? { ...x, shown: true } : x));
        pUpdate({ qs, input: '', note: 'Right meaning — “' + other.word + '” means “' + other.vi + '” too. The word we want here is “' + target.word + '”: type it to go on.' });
        return;
      }
    }
    const spelling = !ok && !skip && (m === 'trans' || m === 'listen' || m === 'fill') && oneOff(p.input, q.answer ?? '');
    pUpdate({ checked: true, correct: ok, ...answered(p, q, ok, spelling), note: spelling ? 'Almost — check the spelling.' : '' });
  };
  const pNext = () => {
    const p = ref.current.practice;
    if (!p || !p.checked) return;
    const q = p.qs[p.i];
    // A question I got wrong comes back once at the end of the session.
    const qs = !p.correct && !q.retry ? [...p.qs, { ...q, retry: true, shown: false, ...(q.opts ? retryOpts(q) : {}) }] : p.qs;
    const i = p.i + 1;
    if (i >= qs.length) { pUpdate({ qs, done: true, note: '' }); return; }
    pUpdate({ qs, i, picked: null, input: '', checked: false, correct: false, anim: p.anim + 1, note: '' });
  };
  /** The same choices in a new order, for a retry. */
  const retryOpts = (q: PracticeQuestion) => {
    const opts = shuffle(q.opts ?? []);
    return { opts, ans: opts.indexOf(q.opts![q.ans!]) };
  };

  /* ---------- add / edit form ---------- */
  const fk = (): 'form' | 'editForm' => (ref.current.route === 'edit' ? 'editForm' : 'form');
  const setF = (patch: Partial<FormData>) => {
    const k = fk();
    set((prev) => ({ [k]: { ...prev[k], ...patch }, ...(patch.word !== undefined ? { formErr: '' } : {}) }));
  };
  const addChip = (field: 'syn' | 'ant') => {
    const f = ref.current[fk()];
    const inKey = field === 'syn' ? 'synIn' : 'antIn';
    const parts = f[inKey].split(',').map((x) => x.trim()).filter(Boolean);
    if (!parts.length) return;
    const list = f[field].slice();
    parts.forEach((p) => { if (!list.some((x) => x.toLowerCase() === p.toLowerCase())) list.push(p); });
    setF({ [field]: list, [inKey]: '' });
  };
  const generate = async () => {
    const c = ref.current;
    const k = fk();
    const word = c[k].word.trim();
    if (!word) { set({ formErr: 'Type a word first, then auto-fill its details.' }); return; }
    if (c.aiBusy) return;
    set({ aiBusy: true, aiStep: 0, formErr: '' });
    // The lookup is a single request; step through the labels while it runs.
    const stepper = window.setInterval(() => set((prev) => ({ aiStep: Math.min(prev.aiStep + 1, LOOKUP_STEPS.length - 1) })), 600);
    let data: Awaited<ReturnType<typeof api.lookup>> | null = null;
    let failed = '';
    try {
      data = await api.lookup(word);
      if (data.quota) set({ autofill: data.quota });
    } catch (e) {
      const quota = e instanceof ApiError ? (e.body?.quota as { used: number; limit: number } | undefined) : undefined;
      if (quota) set({ autofill: quota });
      // Daily limit reached (429): show the server's message and mark today's auto-fills as used up.
      if (e instanceof ApiError && e.status === 429) set((prev) => ({ autofill: { ...prev.autofill, used: prev.autofill.limit } }));
      if (!(e instanceof ApiError && e.status === 404)) failed = errMsg(e);
    } finally {
      window.clearInterval(stepper);
    }
    set({ aiBusy: false, aiStep: 0 });
    if (ref.current.route !== (k === 'form' ? 'new' : 'edit')) return;
    if (data) {
      // Fill only what was found; keep anything the user typed for missing fields.
      const patch: Partial<FormData> = {};
      for (const key of ['ipa', 'pos', 'meaning', 'vi', 'ex', 'syn', 'ant', 'level'] as const) {
        const v = data[key];
        if (Array.isArray(v) ? v.length : v) Object.assign(patch, { [key]: v });
      }
      const fam = cleanFamily(data.family ?? []);
      if (fam.length >= 2) patch.family = fam;
      setF(patch);
      showToast('Details filled in — review and edit before saving.');
    } else {
      showToast(failed || 'No details found for “' + word + '”. You can fill them in yourself.', 'bad');
    }
  };
  const save = async () => {
    const c = ref.current, k = fk();
    if (c.saving) return;
    const f = { ...c[k] };
    const word = f.word.trim();
    if (!word) { set({ formErr: 'Please enter a word.' }); return; }
    const dup = c.words.find((w) => w.word.toLowerCase() === word.toLowerCase() && (k === 'form' || w.id !== c.sel));
    if (dup) { set({ formErr: '“' + word + '” is already in your collection.' }); return; }
    (['syn', 'ant'] as const).forEach((fld) => {
      const extra = f[fld === 'syn' ? 'synIn' : 'antIn'].split(',').map((x) => x.trim()).filter(Boolean);
      f[fld] = f[fld].concat(extra.filter((x) => !f[fld].includes(x)));
    });
    const data = { word, ipa: f.ipa.trim(), pos: f.pos, meaning: f.meaning.trim(), vi: f.vi.trim(), ex: f.ex.trim(), syn: f.syn, ant: f.ant, level: f.level, cat: f.cat, tags: f.tags, notes: f.notes.trim(), family: familyToSave(f.family, word, f.pos, f.vi.trim()) };
    set({ saving: true });
    try {
      if (k === 'form') {
        const nw = await api.createWord(data);
        set((prev) => ({ words: [nw, ...prev.words], form: emptyForm(), formErr: '' }));
        go('detail', { sel: nw.id });
        showToast('Saved “' + word + '” to your vocabulary.');
      } else {
        const id = c.sel!;
        const uw = await api.updateWord(id, data);
        set((prev) => ({ words: prev.words.map((w) => (w.id === id ? uw : w)), formErr: '' }));
        go('detail', { sel: id });
        showToast('Changes saved.');
      }
    } catch (e) {
      set({ formErr: errMsg(e) });
    } finally {
      set({ saving: false });
    }
  };
  /** Saves a sentence as the word's example (Write a sentence). */
  const setWordExample = async (id: string, ex: string) => {
    const uw = await api.updateWord(id, { ex });
    set((prev) => ({ words: prev.words.map((w) => (w.id === id ? uw : w)) }));
  };
  const openEdit = (id: string) => {
    const w = ref.current.words.find((x) => x.id === id);
    if (!w) return;
    go('edit', {
      sel: id, formErr: '',
      editForm: { word: w.word, ipa: w.ipa, pos: w.pos, meaning: w.meaning, vi: w.vi, ex: w.ex, syn: w.syn.slice(), ant: w.ant.slice(), level: w.level, cat: w.cat, tags: w.tags.slice(), notes: w.notes, synIn: '', antIn: '', family: (w.family ?? []).map((m) => ({ ...m })) }
    });
  };
  const goNew = () => {
    const c = ref.current;
    go('new', { prevRoute: c.route === 'new' ? c.prevRoute : c.route, formErr: '' });
  };
  const formCancel = () => {
    const c = ref.current;
    if (c.route === 'edit') { go('detail', { sel: c.sel, formErr: '' }); return; }
    set({ form: emptyForm(), formErr: '' });
    go(c.prevRoute && c.prevRoute !== 'new' && c.prevRoute !== 'edit' ? c.prevRoute : 'vocab');
  };

  /* ---------- modals ---------- */
  const askDeleteWord = (id: string) => {
    const w = ref.current.words.find((x) => x.id === id);
    if (w) set({ modal: { kind: 'delWord', id, title: 'Delete “' + w.word + '”?' } });
  };
  const confirmModal = async () => {
    const c = ref.current, m = c.modal;
    if (!m || c.saving) return;
    set({ saving: true });
    try {
      if (m.kind === 'delWord') {
        await api.deleteWord(m.id);
        const w = c.words.find((x) => x.id === m.id);
        set((prev) => ({ modal: null, words: prev.words.filter((x) => x.id !== m.id) }));
        if (c.route === 'detail' || c.route === 'edit') go('vocab');
        showToast('Deleted “' + (w ? w.word : '') + '”.');
      } else if (m.kind === 'delCat') {
        await api.deleteCategory(m.id);
        set((prev) => ({
          modal: null, cats: prev.cats.filter((x) => x.id !== m.id),
          words: prev.words.map((w) => (w.cat === m.id ? { ...w, cat: '' } : w)),
          filters: { ...prev.filters, cat: prev.filters.cat === m.id ? 'all' : prev.filters.cat }
        }));
        showToast('Category deleted. Its words are now uncategorized.');
      } else if (m.kind === 'delTag') {
        await api.deleteTag(m.id);
        set((prev) => ({
          modal: null, tags: prev.tags.filter((t) => t !== m.id),
          words: prev.words.map((w) => (w.tags.includes(m.id) ? { ...w, tags: w.tags.filter((t) => t !== m.id) } : w)),
          filters: { ...prev.filters, tag: prev.filters.tag === m.id ? 'all' : prev.filters.tag }
        }));
        showToast('Tag #' + m.id + ' deleted.');
      } else if (m.kind === 'delAll') {
        await api.clearAll();
        set({ modal: null, words: [], cats: [], tags: [], filters: NO_FILTERS, progress: EMPTY_DATA.progress });
        go('dashboard');
        showToast('All data deleted.');
      } else if (m.kind === 'delAccount') {
        await api.deleteAccount();
        logout();
        showToast('Your account has been deleted.');
      }
    } catch (e) {
      set({ modal: null });
      showToast(errMsg(e), 'bad');
    } finally {
      set({ saving: false });
    }
  };
  const submitModal = async () => {
    const c = ref.current, m = c.modal;
    if (!m || c.saving) return;
    const k = fk();
    const inForm = c.route === 'new' || c.route === 'edit';
    if (m.kind === 'cat') {
      const name = m.name.trim();
      if (!name) { set({ modal: { ...m, err: 'Please enter a category name.' } }); return; }
      if (c.cats.some((x) => x.name.toLowerCase() === name.toLowerCase() && x.id !== m.id)) { set({ modal: { ...m, err: 'A category with this name already exists.' } }); return; }
      set({ saving: true });
      try {
        if (m.id) {
          const id = m.id;
          const cat = await api.updateCategory(id, { name, icon: m.icon });
          set((prev) => ({ modal: null, cats: prev.cats.map((x) => (x.id === id ? cat : x)) }));
          showToast('Category updated.');
        } else {
          const cat = await api.createCategory({ name, icon: m.icon });
          set((prev) => ({ modal: null, menu: null, cats: [...prev.cats, cat], ...(inForm ? { [k]: { ...prev[k], cat: cat.id } } : {}) }));
          showToast('Category “' + name + '” created.');
        }
      } catch (e) {
        set({ modal: { ...m, err: errMsg(e) } });
      } finally {
        set({ saving: false });
      }
    } else if (m.kind === 'tag') {
      const name = m.name.trim().toLowerCase().replace(/^#+/, '').replace(/\s+/g, '-').replace(/[^a-z0-9-]/g, '');
      if (!name) { set({ modal: { ...m, err: 'Please enter a tag name.' } }); return; }
      if (c.tags.includes(name)) { set({ modal: { ...m, err: '#' + name + ' already exists.' } }); return; }
      set({ saving: true });
      try {
        const res = await api.createTag(name);
        set((prev) => ({ modal: null, tags: [...prev.tags, res.name], ...(inForm ? { [k]: { ...prev[k], tags: [...prev[k].tags, res.name] } } : {}) }));
        showToast('Tag #' + res.name + ' created.');
      } catch (e) {
        set({ modal: { ...m, err: errMsg(e) } });
      } finally {
        set({ saving: false });
      }
    }
  };
  const patchModal = (patch: Record<string, unknown>) => set((prev) => (prev.modal ? { modal: { ...prev.modal, ...patch } as Modal } : {}));

  /* ---------- misc ---------- */
  const exportData = () => {
    const c = ref.current;
    try {
      const data = c.words.map((w) => ({
        word: w.word, pronunciation: w.ipa, partOfSpeech: w.pos, meaning: w.meaning, translation: w.vi, example: w.ex,
        synonyms: w.syn, antonyms: w.ant, level: w.level, status: w.status, tags: w.tags, notes: w.notes,
        category: c.cats.find((x) => x.id === w.cat)?.name ?? ''
      }));
      const url = URL.createObjectURL(new Blob([JSON.stringify(data, null, 2)], { type: 'application/json' }));
      const a = document.createElement('a');
      a.href = url; a.download = 'vocabulary.json'; a.click();
      setTimeout(() => URL.revokeObjectURL(url), 2000);
      showToast('Exported ' + c.words.length + ' words.');
    } catch {
      showToast('Export is not available here.', 'bad');
    }
  };
  const setSettings = (patch: Partial<Settings>) => {
    set((prev) => ({ settings: { ...prev.settings, ...patch } }));
    pendingSettings.current = { ...pendingSettings.current, ...patch };
    window.clearTimeout(settingsTimer.current);
    settingsTimer.current = window.setTimeout(() => {
      const { name, ...prefs } = pendingSettings.current;
      delete prefs.email;
      pendingSettings.current = {};
      // The name belongs to the account; the email is the login and can't be changed here.
      if (name !== undefined && name.trim()) void call(api.updateMe(name.trim()));
      if (Object.keys(prefs).length) void call(api.updateSettings(prefs));
    }, 500);
  };
  /** Applies a style at once and saves it; on failure goes back to the previous one. */
  const setStyle = async (style: AppStyle) => {
    const prevStyle = s.settings.style;
    if (style === prevStyle) return;
    set((prev) => ({ settings: { ...prev.settings, style } }));
    cacheStyle(style);
    const ok = await call(api.updateSettings({ style }));
    if (!ok) {
      set((prev) => (prev.settings.style === style ? { settings: { ...prev.settings, style: prevStyle } } : {}));
      cacheStyle(prevStyle);
    }
  };
  /* ---------- library ---------- */
  /** Copies a library word into my vocabulary. Returns the new word, or undefined on failure. */
  const saveFromLibrary = async (lw: Pick<LibraryWord, 'id' | 'word'>): Promise<Word | undefined> => {
    const res = await call(api.saveFromLibrary(lw.id));
    if (!res) return undefined;
    set((prev) => ({
      words: [res.word, ...prev.words],
      tags: prev.tags.includes(res.tag) ? prev.tags : [...prev.tags, res.tag],
      shared: prev.shared.includes(lw.word.toLowerCase()) ? prev.shared : [...prev.shared, lw.word.toLowerCase()]
    }));
    showToast('Saved “' + lw.word + '” to your vocabulary.');
    return res.word;
  };
  /**
   * Chat → a new word's card: saves it with everything the card has (as the New word form would, without leaving the chat)
   * and shares it to the library (only checked AI data, not the free dictionaries'). A word already in the library is just saved.
   * The meaning the chat was about goes first.
   */
  const addChatWord = async (card: ChatCard): Promise<Word | undefined> => {
    const word = card.word.trim();
    const have = ref.current.words.find((w) => w.word.toLowerCase() === word.toLowerCase());
    if (have) return have;
    const pos0 = card.pos ? card.pos.charAt(0).toUpperCase() + card.pos.slice(1).toLowerCase() : '';
    const pos = POS_LIST.includes(pos0) ? pos0 : 'Other';
    const vi = card.sense && !hasMeaning(card.vi, card.sense) ? [card.sense, card.vi.trim()].filter(Boolean).join(', ') : card.vi.trim();
    const nw = await call(api.createWord({
      word, ipa: card.ipa.trim(), pos, meaning: card.meaning.trim(), vi, ex: card.ex.trim(), syn: card.syn ?? [], ant: card.ant ?? [],
      level: card.level || 'B1', cat: '', tags: [], notes: '', family: familyToSave(cleanFamily(card.family ?? []), word, pos, vi)
    }));
    if (!nw) return undefined;
    set((prev) => ({ words: [nw, ...prev.words] }));
    let shared = false;
    if ((nw.meaning || nw.vi) && card.source !== 'online') {
      const topic = (['it', 'interview', 'customer', 'leader', 'toeic', 'other'].includes(card.topic ?? '') ? card.topic : 'other') as Topic;
      shared = await api.shareToLibrary(nw.id, topic).then(() => true, () => false);
      if (shared) set((prev) => ({ shared: prev.shared.includes(word.toLowerCase()) ? prev.shared : [...prev.shared, word.toLowerCase()] }));
    }
    showToast(shared ? 'Saved “' + word + '” and shared it to the library.' : 'Saved “' + word + '” to your vocabulary.');
    return nw;
  };
  /** Adds a Vietnamese meaning in front of my word's (the chat's "In this question" meaning). */
  const addWordMeaning = async (id: string, sense: string): Promise<boolean> => {
    const w = ref.current.words.find((x) => x.id === id);
    if (!w || hasMeaning(w.vi, sense)) return true;
    const uw = await call(api.updateWord(id, { vi: [sense.trim(), w.vi.trim()].filter(Boolean).join(', ') }));
    if (!uw) return false;
    set((prev) => ({ words: prev.words.map((x) => (x.id === id ? uw : x)) }));
    showToast('Added “' + sense.trim() + '” to “' + w.word + '”.');
    return true;
  };
  const shareWord = async (w: Word, topic: Topic): Promise<boolean> => {
    const res = await call(api.shareToLibrary(w.id, topic));
    if (!res) return false;
    set((prev) => ({ shared: [...prev.shared, w.word.toLowerCase()] }));
    showToast('Shared “' + w.word + '” to the library. Everyone can see it now.');
    return true;
  };

  /* ---------- courses ---------- */
  /** Adds course words the server saved to my vocabulary (and the course tag, if it's new). */
  const mergeCourseWords = (res: CourseSaveResult) =>
    set((prev) => {
      const have = new Set(prev.words.map((w) => w.id));
      return {
        words: [...res.added.filter((w) => !have.has(w.id)), ...prev.words],
        tags: !res.tag || prev.tags.includes(res.tag) ? prev.tags : [...prev.tags, res.tag]
      };
    });
  /**
   * Marks a course day learned. save: which of its words to also save into my vocabulary ([] = none, omitted = all).
   * Returns the updated course, or undefined on failure.
   */
  const learnCourseDay = async (courseId: string, day: number, save?: string[]): Promise<CourseDetail | undefined> => {
    const res = await call(api.learnCourseDay(courseId, day, save));
    if (!res) return undefined;
    mergeCourseWords(res);
    const n = res.added.length, k = res.skipped.length;
    showToast(n
      ? 'Saved ' + n + (n === 1 ? ' word' : ' words') + (k ? ' · ' + k + ' already in your words' : '')
      : k ? 'All ' + k + (k === 1 ? ' word is' : ' words are') + ' already in your words.' : 'Day ' + day + ' learned.');
    return res.course;
  };
  /** Saves some of a course day's words into my vocabulary without marking the day learned. Returns false on failure. */
  const saveCourseWords = async (courseId: string, day: number, words: string[]): Promise<boolean> => {
    const res = await call(api.saveCourseWords(courseId, day, words));
    if (!res) return false;
    mergeCourseWords(res);
    const n = res.added.length, k = res.skipped.length;
    showToast(n === 1 && !k ? 'Saved “' + res.added[0].word + '” to My Vocabulary.'
      : n ? 'Saved ' + n + (n === 1 ? ' word' : ' words') + ' to My Vocabulary' + (k ? ' · ' + k + ' already there.' : '.')
        : k === 1 ? '“' + res.skipped[0] + '” is already in My Vocabulary.' : 'All ' + k + ' words are already in My Vocabulary.');
    return true;
  };
  const openCourse = (id: string, edit = false, tab: CourseTab | '' = '') => go(edit ? 'courseEdit' : 'course', { courseId: id, courseTab: tab, study: null });
  /** Opens a course day in the full-screen study session. */
  const openStudy = (id: string, day: number, step: StudyStep | null = null) => {
    stopSpeaking();
    go('courseStudy', { courseId: id, study: { day, step } });
  };

  /* ---------- grammar ---------- */
  /** Opens a grammar lesson (or the Grammar page with no id); `verb` starts the irregular verbs table search with that verb. */
  const openGrammar = (id?: string, verb = '') => {
    stopSpeaking();
    if (id) go('grammarLesson', { grammarId: id, grammarVerb: verb, study: null, grammarPractice: null });
    else go('grammar', { grammarPractice: null });
  };
  /**
   * Starts a full-screen practice set: one lesson, 'mix' / 'mix-tenses' / 'mix-foundations', 'daily' (today's practice) or
   * 'placement' (the placement test). Leaving it goes back to the page it was started from (a lesson, the Dashboard or Grammar).
   */
  const startGrammarPractice = (mode: string) => {
    stopSpeaking();
    const c = ref.current;
    const back: Route = c.route === 'grammarPractice' ? c.grammarPractice?.back ?? 'grammar'
      : c.route === 'grammarLesson' || c.route === 'dashboard' ? c.route : 'grammar';
    go('grammarPractice', { grammarPractice: { mode, back, run: (c.grammarPractice?.run ?? 0) + 1 } });
  };
  /** Leaves the practice session for the page it was started from. */
  const exitGrammarPractice = () => {
    stopSpeaking();
    go(ref.current.grammarPractice?.back ?? 'grammar', { grammarPractice: null });
  };

  /* ---------- dictation ---------- */
  /** Starts a full-screen dictation set ('mine', 'daily', 'mix' or a set id). Leaving it goes back to the Dictation hub. */
  const startDictation = (mode: string) => {
    stopSpeaking();
    go('dictationPractice', { dictation: { mode, run: (ref.current.dictation?.run ?? 0) + 1 } });
  };
  /** Leaves the dictation session for the Dictation hub. */
  const exitDictation = () => {
    stopSpeaking();
    go('dictation', { dictation: null });
  };

  /* ---------- notifications ---------- */
  /** Marks notifications read ('all' = every one). Returns false on failure. */
  const markNotesRead = async (ids: string[] | 'all'): Promise<boolean> => {
    if (ids !== 'all' && !ids.length) return true;
    const res = await call(api.markNotificationsRead(ids));
    if (res) set({ unread: res.unread });
    return !!res;
  };
  const deleteNote = async (n: Note): Promise<boolean> => {
    const ok = await call(api.deleteNotification(n.id).then(() => true));
    if (ok && !n.read) set((prev) => ({ unread: Math.max(0, prev.unread - 1) }));
    return !!ok;
  };
  /** Marks a notification read and goes where it points (if anywhere). */
  const openNote = (n: Note) => {
    if (!n.read) void markNotesRead([n.id]);
    const l = n.link;
    if (!l) return;
    if (l.to === 'review') startDue();
    else if (l.to === 'library') go('library', { libraryQ: '' });
    else if (l.courseId && l.day && l.step) openStudy(l.courseId, l.day, l.step);
    else if (l.courseId) openCourse(l.courseId, false, l.tab ?? '');
  };

  const setFilters = (patch: Partial<Filters>) => set((prev) => ({ filters: { ...prev.filters, ...patch } }));
  const showWordsWith = (patch: Partial<Filters>) => go('vocab', { filters: { ...NO_FILTERS, ...patch } });

  const actions = {
    set, go, showToast, inSession,
    startReview, startDue, exitSession, flip, rate,
    startPractice, pUpdate, pPick, pCheck, pNext,
    setF, addChip, generate, save, openEdit, goNew, formCancel, setWordExample,
    askDeleteWord, confirmModal, submitModal, patchModal,
    exportData, setSettings, setStyle, setFilters, showWordsWith, reload: load, login, register, verifyRegister, resetPassword, logout, saveFromLibrary, addChatWord, addWordMeaning, shareWord, learnCourseDay, saveCourseWords, openCourse, openStudy,
    openGrammar, startGrammarPractice, exitGrammarPractice,
    startDictation, exitDictation,
    markNotesRead, deleteNote, openNote,
    setUnread: (unread: number) => set({ unread }),
    clearFilters: () => set({ filters: NO_FILTERS }),
    setMenu: (menu: string | null) => set({ menu, notif: false, account: false }),
    closeMenus: () => set({ menu: null, notif: false, account: false }),
    closeModal: () => set({ modal: null }),
    openNewCat: () => set({ menu: null, modal: { kind: 'cat', id: null, name: '', icon: 'briefcase' } }),
    openNewTag: () => set({ menu: null, modal: { kind: 'tag', name: '' } })
  };
  return { s, a: actions };
}

type Ctx = ReturnType<typeof useWordbookState>;
const WordbookContext = createContext<Ctx | null>(null);

export function WordbookProvider({ children }: { children: ReactNode }) {
  const value = useWordbookState();
  return <WordbookContext.Provider value={value}>{children}</WordbookContext.Provider>;
}

export function useWB(): Ctx {
  const ctx = useContext(WordbookContext);
  if (!ctx) throw new Error('useWB must be used inside <WordbookProvider>');
  return ctx;
}
