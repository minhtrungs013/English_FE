import type { Category, Data, FamilyMember, Progress, Rating, Settings, Word } from './data';

/** Wordbook API. Defaults to the server on Render; set VITE_API_URL in .env to use another one (e.g. http://localhost:3000/api). */
export const API_BASE = (import.meta.env.VITE_API_URL as string | undefined) || 'https://english-be-xeqr.onrender.com/api';
const BASE = API_BASE;
const TOKEN_KEY = 'wordbook:token';

export class ApiError extends Error {
  /** `body` is the server's JSON error, when there is one. */
  constructor(message: string, readonly status: number, readonly body: Record<string, unknown> | null = null) { super(message); }
}

/* ---------- admin ---------- */
export interface AdminStats { users: number; admins: number; newUsers: number; activeToday: number; courses: number; enrollments: number; pendingQuestions: number; libraryWords: number; bankSentences: number; savedWords: number; questionReports?: number }
export interface Paged<T> { total: number; page: number; pages: number; items: T[] }
export interface AuditEntry {
  id: string; at: number; action: string; email: string; route: string; model: string; ok: boolean; status: number;
  ms: number; inTokens: number; outTokens: number; detail: string; error: string;
}
export interface AuditPage extends Paged<AuditEntry> {
  summary: { calls: number; failed: number; inTokens: number; outTokens: number; avgMs: number; users: number; byAction: { action: string; calls: number; failed: number; tokens: number }[] };
}
export interface AdminUser { id: string; name: string; email: string; role: 'user' | 'admin'; createdAt: number | null; words: number; courses: number; plan: string; tokensToday: number }
export interface AdminPlan { id: string; name: string; isDefault: boolean; chat: number; autofill: number; courseAi: number; sentence: number; usage: number; phraseAi: number; roleplay: number; translate: number; tokens: number; users: number }
type PlanBody = { name: string; chat: number; autofill: number; courseAi: number; sentence: number; usage: number; phraseAi: number; roleplay: number; translate: number; tokens: number };
/**
 * How to use a word (shared by everyone, one per word): structures, collocations, notes (Vietnamese), common mistakes and
 * look-alikes. status: unreviewed (as AI wrote it) · approved (checked by an admin) · stale (the meaning changed).
 */
export interface WordUsage {
  key: string; word: string; basedOn: { pos: string; vi: string };
  patterns: { pattern: string; ex: string; vi: string }[]; collocations: string[]; notes: string[];
  mistakes: { wrong: string; right: string; why: string }[]; related: { word: string; pos: string; vi: string; note: string }[];
  source: 'ai' | 'admin'; status: 'unreviewed' | 'approved' | 'stale'; reports: number; updatedAt: number;
}
/** usage: null when the word has none yet (stale: there is one, written for an older meaning) · ai: AI is set up. */
export interface UsageResult { usage: WordUsage | null; stale?: boolean; ai?: boolean; quota: Quota | null;
  /** AI is writing it right now (e.g. the word was just added): ask again in a moment. */
  writing?: boolean }
export interface AdminUsage extends WordUsage { openReports: { id: string; by: string; note: string; at: number }[] }
export type UsageEdit = Pick<WordUsage, 'patterns' | 'collocations' | 'notes' | 'mistakes' | 'related'>;
export interface MistakeItem { type: string; wrong: string; fix: string; explainVi: string }
export interface MistakeNotebook {
  attempts: number; avg: number | null; withMistakes: number; drillable: number;
  byType: { type: string; count: number; last7: number; prev7: number }[];
  weeks: { week: number; attempts: number; avg: number | null; mistakes: number }[];
  recent: { id: string; at: number; word: string; sentence: string; corrected: string; score: number; source: string; mistakes: MistakeItem[] }[];
}
export interface MistakeDrill { id: string; word: string; type: string; prompt: string; choices: string[]; answer: string; wrong: string; explainVi: string; sentence: string }
/** A Vietnamese meaning a learner suggested for a library word; current = the word's meanings now. */
export interface AdminMeaning { id: string; libraryWordId: string; word: string; vi: string; current: string; meaning: string; by: string; at: number }
export interface AdminSuggestion { id: string; word: string; sentence: string; vi: string; at: number }
export interface AdminInsights {
  attempts: number; users: number; avg: number | null; withMistakes: number; practice: number; homework: number; pendingSuggestions: number;
  byType: { type: string; count: number; users: number }[];
  hardWords: { word: string; attempts: number; avg: number; mistakes: number }[];
}
export interface SentenceResult {
  score: number; usesWord: boolean; meaningOk: boolean; natural: boolean;
  mistakes: { type: string; wrong: string; fix: string; explainVi: string }[];
  corrected: string; better: string; betterVi: string; feedbackVi: string;
  lesson: { id: string; name: string; vi: string } | null;
  quota: { used: number; limit: number };
}
export type TranslateTopic = 'other' | 'meeting' | 'email' | 'call' | 'smalltalk' | 'presentation' | 'it' | 'testing' | 'devops' | 'data'
  | 'customer' | 'sales' | 'negotiation' | 'project' | 'leader' | 'hr' | 'finance' | 'interview' | 'toeic' | 'travel';
export type TranslateLevel = 'easy' | 'mid' | 'hard';
/** A Vietnamese sentence to write in English (the answer comes with the check). */
export interface TranslateCard { id: string; wordId: string; vi: string; words: { word: string; vi: string }[]; topic: string; level: string; tense: string; tenseLabel: string }
/** how: match (same as a known answer, free) · ai (graded by AI) · self (no AI: compare with the answer and mark it). */
export interface TranslateResult {
  how: 'match' | 'ai' | 'self'; ok: boolean | null; score: number | null;
  en: string; accept: string[];
  mistakes: { type: string; wrong: string; fix: string; explainVi: string }[]; corrected: string; feedbackVi: string;
  note: string; hints: number; quota: { used: number; limit: number };
}
export interface AdminTranslateItem {
  id: string; vi: string; en: string; accept: string[]; words: { word: string; vi: string }[]; topic: string; level: string; tense: string;
  source: 'bank' | 'ai' | 'admin'; status: 'new' | 'approved' | 'hidden'; at: number; reports: { note: string; at: number }[];
}
export type AdminTranslatePatch = Partial<Pick<AdminTranslateItem, 'vi' | 'en' | 'accept' | 'status'>> & { clearReports?: boolean };
export interface AdminCourse { id: string; title: string; ownerName: string; visibility: 'private' | 'public'; joinCode: string; totalDays: number; readyDays: number; members: number; pending: number; createdAt: number | null }
export interface AdminSentence {
  id: string; wordId: string; word: string; form: string; sentence: string; context: string; level: string; topic: string; tense: Tense | ''; verb: string; base: string;
  /** The word's meaning changed after it was written: not used until kept, edited or deleted. */
  stale?: boolean;
}
export interface AdminLibraryWord {
  id: string; word: string; ipa: string; pos: string; meaning: string; vi: string; ex: string; level: Word['level']; topic: Topic; authorName: string; saves: number;
  /** After a save: the full word and how many learners' saved words were updated with it. */
  syn?: string[]; ant?: string[]; family?: FamilyMember[]; synced?: number;
  /** True when "How to use" is being written again in the background. */
  usageWriting?: boolean;
  /** The meaning changed: bank sentences and course questions marked "meaning changed" to check again. */
  stale?: { sentences: number; questions: number };
}
/* ---------- phrases ---------- */
export type PhraseKind = 'slot' | 'fixed';
export type PhraseTense = 'perfect' | 'past' | 'continuous' | 'modal' | 'present';
export interface PhraseBrief {
  key: string; phrase: string; kind: PhraseKind; vi: string; level: Word['level']; topic: Topic; register: string; function: string; pattern: string;
  /** In my vocabulary; errors: mistakes still to fix in Practice. */
  saved?: boolean; errors?: number; practised?: boolean;
  /** Phrases with a word: the phrase with that word in it. */
  example?: string;
}
export interface PhraseFiller { en: string; word: string; vi: string; mine: boolean; wordId: string; libraryId: string; /** Found among my words by AI. */ ai?: boolean }
export interface Phrase extends PhraseBrief {
  pos: string; meaning: string; slot: { type: string; hint: string } | null;
  forms: { use: string; en: string }[]; templates: { type: string; vi: string; en: string; alt: string[] }[]; fillers: PhraseFiller[];
  examples: { en: string; vi: string }[]; notes: string[]; mistakes: { wrong: string; right: string; why: string }[];
  situations: string[]; dialogue: { s: string; en: string; vi: string }[]; replies: { good: string[]; bad: string[] }; variants: string[];
  /** My word id when it's in my vocabulary ('' otherwise). */
  savedId: string;
  /** My words AI hasn't looked at yet for this phrase. */
  unchecked: number;
}
export interface PhraseDrill {
  id: string; key: string; phrase: string; kind: PhraseKind; pattern: string;
  type: 'translate' | 'fill' | 'transform' | 'situation' | 'reply' | 'meaning' | 'own';
  prompt: string; sub: string; choices: string[]; answers: string[];
  check: { phrase: string; need: string[]; question: boolean; tense: PhraseTense | ''; base: string; past: string[] } | null;
  filler: PhraseFiller | null; explain: string;
  /** The tense the answer is in (a hint; another tense is wrong). */
  tense: PhraseTense | '';
}
export interface PhraseOwnResult {
  score: number; usesPhrase: boolean; tenseOk: boolean; mistakes: { type: string; wrong: string; fix: string; explainVi: string }[];
  corrected: string; better: string; betterVi: string; feedbackVi: string; quota: Quota;
}
export interface RolePlayLine { from: 'ai' | 'me'; text: string; used: string[]; noteVi: string }
export interface RolePlaySession {
  id: string; scenario: { title: string; titleVi: string; aiRole: string; learnerRole: string; learnerRoleVi: string; settingVi: string };
  lines: RolePlayLine[]; used: string[]; done: boolean; turnsLeft: number;
  feedback: { summaryVi: string; items: { text: string; ok: boolean; corrected: string; noteVi: string }[] } | null;
  phrases: { key: string; phrase: string; vi: string; pattern: string }[];
  quota?: Quota;
}
export interface AdminPhrase extends PhraseBrief { templates: number; fillers: number; source: string }
export interface PhraseImportItem { index: number; phrase: string; status: 'new' | 'replace' | 'exists' | 'repeat' | 'invalid'; errors: string[]; warnings: string[] }

/** One word of an import file, as the server checked it. */
export interface LibraryImportItem {
  index: number; word: string; status: 'new' | 'fill' | 'exists' | 'same' | 'repeat' | 'invalid';
  errors: string[]; warnings: string[];
  /** Fill: the fields filled in (and 'usage'). */
  filled: string[];
  /** New: its How to use is added too. */
  usage?: boolean;
  /** Has no How to use (none in the file, none saved): AI can write it after the import. */
  aiUsage?: boolean;
}
export interface LibraryImportSummary { new: number; fill: number; exists: number; same: number; repeat: number; invalid: number }
/** The parts of a library word AI writes again (Admin → regenerate). */
export interface LibraryFields { ipa: string; pos: string; meaning: string; vi: string; ex: string; syn: string[]; ant: string[]; level: Word['level']; topic: Topic; family: FamilyMember[] }

/* ---------- practice sentences ---------- */
/** A sentence for one of my words (from the word sentence bank or the word's own example). */
/** Practice modes whose answers are counted per word. */
export type PracticeWordMode = 'mc' | 'trans' | 'listen' | 'wordform' | 'fill' | 'tense' | 'dictation' | 'translate';
/**
 * What practice knows about my words. records: every word × mode I practised (errors = mistakes still to fix) ·
 * weak: words with mistakes to fix, most first, and the modes they're weak in · byMode: weak words per mode ·
 * week: words fixed and wrong answers in the last 7 days.
 */
export interface PracticeStats {
  records: { wordId: string; mode: PracticeWordMode; errors: number; lastAt: number; lastWrongAt: number }[];
  weak: { wordId: string; word: string; vi: string; errors: number; lastWrongAt: number; modes: { mode: PracticeWordMode; errors: number; wrong: number; spelling: number }[] }[];
  byMode: Partial<Record<PracticeWordMode, number>>;
  week: { fixed: number; wrong: number };
}
export interface PracticeSentence {
  wordId: string; word: string; vi: string; key: string; sentence: string;
  /** fill: the word as written in the sentence (the blank). */
  form?: string;
  /** tense: "___ (base)" prompt, answer, other accepted answers, 4 choices (empty: typed only). */
  question?: { prompt: string; answer: string; accept: string[]; choices: string[]; tense: string; tenseLabel: string };
  grammar: GrammarView | null;
}

/* ---------- session token ---------- */
let token: string | null = null;
try { token = localStorage.getItem(TOKEN_KEY); } catch { /* storage blocked: stay logged out */ }
let onUnauthorized: ((msg: string) => void) | null = null;

export function getToken(): string | null { return token; }
export function setToken(t: string | null): void {
  token = t;
  try {
    if (t) localStorage.setItem(TOKEN_KEY, t);
    else localStorage.removeItem(TOKEN_KEY);
  } catch { /* storage blocked: token lives in memory only */ }
}
/** Called when a signed-in request comes back 401 (expired token, deleted account). */
export function setUnauthorizedHandler(fn: (msg: string) => void): void { onUnauthorized = fn; }

async function req<T>(method: string, path: string, body?: unknown): Promise<T> {
  const headers: Record<string, string> = {};
  if (body !== undefined) headers['Content-Type'] = 'application/json';
  const sentToken = token;
  if (sentToken) headers.Authorization = 'Bearer ' + sentToken;
  let res: Response;
  try {
    res = await fetch(BASE + path, { method, headers, body: body !== undefined ? JSON.stringify(body) : undefined });
  } catch {
    throw new ApiError('Can’t reach the server. Is the API running?', 0);
  }
  if (res.status === 204) return undefined as T;
  const json = await res.json().catch(() => null);
  if (!res.ok) {
    const m = json?.message;
    const msg = Array.isArray(m) ? m.join(' ') : m || 'Request failed (' + res.status + ')';
    // Only a rejected session logs out; a wrong password on login/change-password doesn't.
    if (res.status === 401 && sentToken && sentToken === token && !path.startsWith('/auth/change-password')) onUnauthorized?.(msg);
    throw new ApiError(msg, res.status, json);
  }
  return json as T;
}

export type WordInput = Omit<Word, 'id' | 'status' | 'dueAt' | 'addedAt' | 'hist'>;
export interface Quota { used: number; limit: number }
export interface LookupResult {
  quota?: Quota;
  source: 'collection' | 'library' | 'builtin' | 'ai' | 'online';
  ipa?: string; pos?: string; meaning?: string; vi?: string; ex?: string; syn?: string[]; ant?: string[]; level?: Word['level'];
  family?: FamilyMember[];
}
export interface User { id: string; name: string; email: string; role?: 'user' | 'admin' }

export type Topic = 'it' | 'interview' | 'customer' | 'leader' | 'toeic' | 'other';
export interface LibraryWord {
  id: string; word: string; ipa: string; pos: string; meaning: string; vi: string; ex: string;
  syn: string[]; ant: string[]; level: Word['level']; topic: Topic;
  /** '' for built-in words. */
  authorId: string; authorName: string; saves: number; sharedAt: number;
  family?: FamilyMember[];
}
/** For each family member: its library entry and my own word with that text, if any. */
export interface FamilyStatus { word: string; libraryId: string | null; myWordId: string | null }
export interface LibraryPage { items: LibraryWord[]; total: number; page: number; limit: number; topics: Record<Topic, number>; all: number }
export interface LibraryQuery { q?: string; topic?: Topic; level?: string; source?: 'me' | 'community' | 'builtin'; page?: number; limit?: number }
export interface AuthResponse { accessToken: string; user: User }

/* ---------- courses ---------- */
export interface CourseWord {
  word: string; ipa: string; pos: string; meaning: string; vi: string; ex: string;
  syn: string[]; ant: string[]; level: Word['level'];
  /** '' when the word isn't in the shared library (yet). */
  libraryId: string; source: 'library' | 'ai' | 'manual';
  family?: FamilyMember[];
}
/**
 * currentDay is 1..30: day 1 = the day they joined (or the course's start date), +1 each day (Vietnam time);
 * 0 = the course hasn't started yet. warmedUp: days whose review (warm-up) is done or skipped ·
 * listened: days whose listening practice is done or skipped.
 */
export type CourseEnrollment = {
  startDay: string; currentDay: number; learned: number[]; warmedUp: number[]; listened: number[];
  /** Every day learned. */
  completed?: boolean;
  /** My handed-in homework: how many days, and the average score (null before the first). */
  homework?: number; avgScore?: number | null;
} | null;
export interface CourseSummary {
  id: string; title: string; description: string; ownerId: string; ownerName: string; isOwner: boolean;
  visibility: 'private' | 'public'; wordsPerDay: number; totalDays: number; tag: string;
  /** Dictation questions in each day's homework (0–3). */
  dictationPerDay: number;
  readyDays: number; members: number;
  /** '' = self-paced (each learner's day 1 is the day they join) · 'YYYY-MM-DD' = day 1 for everyone. */
  startDate: string;
  /** Only sent to the owner. */
  joinCode?: string;
  enrollment: CourseEnrollment;
}
export interface CourseDay {
  day: number; count: number;
  /** null = locked for this learner (a future day). */
  words: CourseWord[] | null;
  /** My final homework score for the day (0–100) once handed in; null otherwise or when not enrolled. */
  myScore: number | null;
  /** Question bank counts (recap included); only sent to the owner. */
  bank?: { pending: number; approved: number };
}
export interface CourseDetail extends CourseSummary { days: CourseDay[] }
export type CourseScope = 'joined' | 'mine' | 'public';
export interface CourseInput { title: string; description?: string; wordsPerDay?: number; dictationPerDay?: number; visibility?: 'private' | 'public'; startDate?: string }
export interface CourseAiWord { source: 'library' | 'ai' | 'online'; word: CourseWord; quota: Quota }
export interface CourseSaveResult { added: Word[]; skipped: string[]; tag: string }
export interface CourseLearnResult extends CourseSaveResult { course: CourseDetail }

/* ---------- homework & leaderboards ---------- */
/**
 * meaning: pick the Vietnamese meaning of the English prompt · word: pick the English word for the meaning ·
 * type: type the word for the meaning · blank: type the word missing from the sentence ("_____") ·
 * tense: type the verb in brackets in the right tense ("___ (deploy)") · tenseChoice: pick the right verb form ·
 * dictation: listen to a sentence (the device speaks `audio`) and type it ·
 * wordform: type the right form of the word in brackets ("The ___ (decide) was made."); hint = the part of speech ("noun") ·
 * wordFill: type the course word missing from the sentence ("My ___ hurts.", any form: legs) · wordFillChoice: the same with 4 choices.
 */
export type HomeworkType = 'meaning' | 'word' | 'type' | 'blank' | 'tense' | 'tenseChoice' | 'dictation' | 'wordform' | 'sentence' | 'wordFill' | 'wordFillChoice';
/** A homework "Write a sentence" answer graded by AI (score null: AI wasn't available, a basic check was used). */
export interface SentenceFeedback { score: number | null; corrected: string; better: string; feedbackVi: string; mistakes: { type: string; wrong: string; fix: string; explainVi: string }[] }
export interface HomeworkQuestion {
  type: HomeworkType;
  /** A word from an earlier day. */
  review: boolean;
  prompt: string; hint: string;
  /** Four choices for meaning/word questions, empty for typed ones. */
  choices: string[];
  /** Dictation only: the sentence, base64 (UTF-8), for the device to speak. Never shown before handing in. */
  audio?: string;
}
export interface HomeworkReview extends HomeworkQuestion {
  /** "Write a sentence" questions: the AI's grade. */
  ai?: SentenceFeedback | null;
  yourAnswer: string; answer: string; correct: boolean;
  /** Other answers that count as right. */
  accept?: string[];
  /** The question bank item it was made from ('' for questions made from the words): an admin can fix it from here. */
  bankId?: string;
  /** I reported this question. */
  reported?: boolean;
  /** Tense questions only ('' otherwise); explain is in Vietnamese. */
  tense?: string; tenseLabel?: string; explain?: string;
  /** The sentence's grammar (answer in place), or null for questions without a sentence. */
  grammar?: GrammarView | null;
  /** Dictation only: the word-by-word grade (answer = the sentence). */
  grade?: DictationGrade;
}
export interface HomeworkResult {
  /** Final score (raw × penalty), 0–100. */
  score: number; raw: number; correct: number; total: number;
  lateDays: number; penalty: number; durationMs: number; submittedAt: number | null;
  review: HomeworkReview[];
}
export interface Homework {
  day: number; total: number;
  /** Days after the day opened for me; penalty = % of the score kept (100 on time, then 80, 60, 50). */
  lateDays: number; penalty: number;
  questions: HomeworkQuestion[];
  /** Set once I've handed it in. */
  submission: HomeworkResult | null;
}
export type BoardRow<T> = { rank: number; name: string; me: boolean } & T;
/** rows: the top 50 · me: my row, even when it's outside the top · count: everyone on the board. */
export interface Board<T> { rows: BoardRow<T>[]; me: BoardRow<T> | null; count: number }
export interface Leaderboard {
  day: number; maxDay: number; members: number;
  dayBoard: Board<{ score: number; correct: number; total: number; lateDays: number; durationMs: number }>;
  overall: Board<{ score: number; days: number }>;
  streak: Board<{ streak: number; score: number }>;
}

/* ---------- tense question bank & warm-up ---------- */
export type Tense = 'present-simple' | 'present-continuous' | 'present-perfect' | 'past-simple' | 'past-continuous' | 'future-simple' | 'going-to';
/** The tenses in the order the grammar lessons teach them. */
export const TENSES: readonly Tense[] = ['present-simple', 'present-continuous', 'present-perfect', 'past-simple', 'past-continuous', 'future-simple', 'going-to'];
export const isTense = (t: unknown): t is Tense => typeof t === 'string' && (TENSES as readonly string[]).includes(t);
/**
 * tense: typed — the sentence has one "___" and the base verb in brackets ("Yesterday we ___ (deploy) the hotfix.") ·
 * tenseChoice: the same with 4 choices · wordFill: the blank is the word itself, no brackets ("My ___ hurts.", answer "leg") ·
 * wordFillChoice: the same with 4 choices · recap: a short story using earlier days' words (explain = its Vietnamese translation) ·
 * dialogue: a listening dialogue (data; prompt = its title, explain = its scenario).
 */
export type BankKind = 'tense' | 'tenseChoice' | 'wordFill' | 'wordFillChoice' | 'recap' | 'dialogue';
/** Bank kinds that are questions (not the recap story or a dialogue). */
export type QuestionKind = 'tense' | 'tenseChoice' | 'wordFill' | 'wordFillChoice';
export const isChoiceKind = (k: string) => k === 'tenseChoice' || k === 'wordFillChoice';
export const isWordKind = (k: string) => k === 'wordFill' || k === 'wordFillChoice';
export type BankStatus = 'pending' | 'approved' | 'rejected';
export interface BankItem {
  id: string; day: number; kind: BankKind; word: string; tense: Tense | ''; tenseLabel: string;
  prompt: string; choices: string[]; answer: string; accept: string[]; explain: string;
  source: 'ai' | 'template' | 'manual' | 'bank' | 'course'; status: BankStatus;
  /** The word's meaning changed after it was written: back to pending until approved or edited again. */
  stale?: boolean;
  /** Learners' open reports on it (owner's list). */
  reports?: { id: string; reason: ReportReason; note: string; yourAnswer: string }[];
  /** After an edit: homework that got the fix, and handed-in homework marked again. */
  synced?: { homework: number; regraded: number };
  /** Dialogues only. */
  data?: Dialogue;
}
export type ReportReason = 'wrong-answer' | 'unclear' | 'other';
export type ReportStatus = 'open' | 'resolved' | 'dismissed';
/** A learner's report of a wrong homework / warm-up question (Admin). */
export interface QuestionReport {
  id: string; courseId: string; course: string; day: number; source: 'homework' | 'warmup'; bankId: string;
  type: string; word: string; prompt: string; answer: string; yourAnswer: string; reason: ReportReason; note: string;
  status: ReportStatus; by: string; at: number | null;
}
export interface BankInput { kind: BankKind; word?: string; tense?: string; prompt: string; choices?: string[]; answer?: string; accept?: string[]; explain?: string }
export type BankPatch = Partial<Omit<BankInput, 'kind'>> & { status?: BankStatus; data?: Dialogue };
/** source 'template' = built-in questions, used when AI isn't available. items: the day's whole bank. */
export interface BankGenerateResult { source: 'ai' | 'template' | 'course'; aiProblem: 'off' | 'failed' | ''; missing: string[]; reused?: number; added: number; quota: Quota; items: BankItem[] }
/** Other courses' approved tense questions for one of the day's words. */
export interface ReuseWord {
  word: string;
  items: { id: string; kind: QuestionKind; tense: string; tenseLabel: string; prompt: string; answer: string; choices: string[]; explain: string; course: string }[];
}
/**
 * One row of a question import (CSV columns or JSON keys). type: 'typed' | 'multi' · word: one of the day's words ·
 * sentence: one "___" · multi: choice1..choice4 (or choices) · accept: "a|b" or a list · explain: Vietnamese.
 */
export type ImportRow = Record<string, unknown>;
/** A sentence of the word sentence bank, as the owner sees it when picking questions. */
export interface BankSentence {
  id: string; sentence: string; verb: string; tense: Tense | ''; tenseLabel: string; context: string; level: string;
  /** Already one of this course's questions. */
  used: boolean;
  /** Can become a tense question (typed); canChoose: also multiple choice. */
  canAsk: boolean; canChoose: boolean;
}
/** has: tenses this word already has questions in, in this course. */
export interface BankWord { word: string; has: Tense[]; sentences: BankSentence[] }
/** errors[].index points into the sent items; good rows are saved as approved. items: the day's whole bank. */
export interface ImportResult { added: number; errors: { index: number; message: string }[]; items: BankItem[] }
/** A sentence's grammar: tense, formula and lesson from the grammar lessons; parts/explain from storage when analysed ('full'). */
export interface GrammarView {
  text: string; tense: string;
  lesson: { id: string; name: string; vi: string } | null;
  /** The structure's name (Vietnamese) when there's no lesson for it: passive, modal… */
  label?: string;
  formula: string; signals: string[];
  parts: { text: string; role: 'S' | 'V' | 'O' | 'C' | 'time' | 'place' | 'adv' | 'clause' | 'other' }[];
  explain: string; notes: { on: string; text: string }[];
  level: 'full' | 'basic';
}
/** missed: mistakes still to fix (0 once answered right twice in a row) · wrong / right: all my answers about it (homework and warm-ups). */
export interface WarmupWord { word: string; ipa: string; vi: string; meaning: string; missed: number; wrong?: number; right?: number }
/** One warm-up answer: the question's word, right or wrong. */
export interface WarmupAnswer { word: string; ok: boolean }
/** Not graded, so the answers come with the questions. */
export interface WarmupQuestion {
  type: HomeworkType; word: string; prompt: string; hint: string; choices: string[];
  answer: string; accept: string[]; tense: string; tenseLabel: string; explain: string;
  grammar?: GrammarView | null;
}

/* ---------- listening dialogues ---------- */
export interface DialogueSpeaker { name: string; gender: 'female' | 'male' }
/**
 * s: the speaker (0 or 1) · text: the English line; blanks are written [[word]] or [[said form|word]]
 * (said form = what's spoken and the right fill, word = the base word in the word bank) · vi: its Vietnamese translation.
 */
export interface DialogueLine { s: 0 | 1; text: string; vi: string }
/** Four different choices, one of them the answer; explain is in Vietnamese. */
export interface DialogueQuestion { question: string; choices: string[]; answer: string; explain: string }
/** A short two-person conversation for a course day: 2 speakers, 4–16 lines, 2–10 blanks, up to 5 questions. */
export interface Dialogue { title: string; scenario: string; speakers: DialogueSpeaker[]; lines: DialogueLine[]; questions: DialogueQuestion[] }
/** The day's approved dialogue for practice (answers included), with the blanks' base words shuffled. */
export interface ListeningDialogue extends Dialogue { id: string; wordBank: string[] }
export interface Listening { day: number; dialogue: ListeningDialogue | null }
export interface DialogueGenerateResult { skipped?: boolean; quota: Quota; items: BankItem[] }

export interface Warmup { day: number; recap: { text: string; vi: string } | null; words: WarmupWord[]; questions: WarmupQuestion[] }

/* ---------- members (owner) ---------- */
/**
 * A learner's progress, for the course owner. learned / warmedUp / listened / homework: days done · missing: open days
 * with words but no homework handed in · late: homework handed in late · joinedAt / lastActive: ms.
 */
export interface CourseMember {
  userId: string; name: string; isOwner: boolean; joinedAt: number | null; startDay: string; currentDay: number;
  learned: number; warmedUp: number; listened: number; homework: number; missing: number; late: number;
  totalScore: number; avgScore: number | null; streak: number; lastActive: number | null;
}
/** members: sorted by last activity. */
export interface CourseMembers { members: CourseMember[]; totalDays: number; daysWithWords: number }
/** homework: null = not opened · { opened } = opened, not handed in · else the result. warmup / listening: null when skipped or not done. */
export interface MemberDay {
  day: number; date: string; open: boolean; words: number;
  learnedAt: number | null; warmedUpAt: number | null; listenedAt: number | null;
  warmup: { correct: number; total: number } | null;
  listening: { correct: number; total: number } | null;
  homework: null | { opened: true } | { score: number; raw: number; correct: number; total: number; lateDays: number; durationMs: number; submittedAt: number };
}
export interface CourseMemberDetail {
  userId: string; name: string; isOwner: boolean; joinedAt: number | null; startDay: string; currentDay: number; days: MemberDay[];
}

/* ---------- notifications ---------- */
export type NoteType =
  | 'day_open' | 'homework_due' | 'homework_late' | 'streak_risk' | 'course_start' | 'words_due'
  | 'member_joined' | 'member_removed' | 'owner_pending' | 'owner_empty_day' | 'library_saved';
/** Where a notification takes the user: a course (optionally a day / tab / study step), the due review, or the library. */
export interface NoteLink {
  to: 'course' | 'review' | 'library';
  courseId?: string; day?: number;
  tab?: 'today' | 'map' | 'board' | 'members';
  step?: 'review' | 'learn' | 'listen' | 'homework';
}
/** count: repeats grouped into one (e.g. "3 people joined") · at: ms of the latest change. */
export interface Note { id: string; type: NoteType; title: string; body: string; link: NoteLink | null; count: number; read: boolean; at: number }
/** Newest first; hasMore: older ones exist (page back with `before` = the last item's `at`). */
export interface NotePage { items: Note[]; hasMore: boolean; unread: number }

/* ---------- grammar (foundations & tense lessons, practice) ---------- */
/**
 * The Foundations lessons (helping verbs, then irregular verbs V1–V2–V3) in the order they're taught; the cheat sheet is a
 * reference page (no practice).
 */
export type Foundation = 'be' | 'do' | 'have' | 'agreement' | 'irregular-verbs' | 'word-formation' | 'aux-cheatsheet';
export const FOUNDATIONS: readonly Foundation[] = ['be', 'do', 'have', 'agreement', 'irregular-verbs', 'word-formation', 'aux-cheatsheet'];
/** The irregular verbs lesson: its tables (one per pattern) get search, pattern filters and 🔊; results link to it with `verb`. */
export const IRREGULAR_LESSON = 'irregular-verbs' satisfies Foundation;
/** Mixed practice with real-world texts (name the tense, fix the mistake, fill in a text): in the tenses group, but not a tense. */
export type MixedLesson = 'mixed';
export const MIXED_LESSON: MixedLesson = 'mixed';
/** Any grammar lesson: Foundations first, then the tenses, then mixed practice (the API's order). */
export type LessonId = Foundation | Tense | MixedLesson;
export const LESSON_IDS: readonly LessonId[] = [...FOUNDATIONS, ...TENSES, MIXED_LESSON];
export const isLesson = (t: unknown): t is LessonId => typeof t === 'string' && (LESSON_IDS as readonly string[]).includes(t);
export type GrammarGroup = 'foundations' | 'tenses';

/** A lesson in the list · mastery: 0–100 from the recent answers · lastAt: ms of the last practice, null when never practised · drills: 0 for the cheat sheet. */
export interface GrammarTense {
  id: LessonId; group: GrammarGroup; name: string; vi: string; summary: string; drills: number; mastery: number; attempts: number; lastAt: number | null;
}
export interface GrammarExample { en: string; vi: string }
export type GrammarForm = 'affirmative' | 'negative' | 'question';
/** The helping verb by subject in one tense (e.g. "he / she / it": works · doesn't work · Does she work?). */
export interface GrammarPerson { subject: string; affirmative: string; negative: string; question: string }
/** A conjugation / reference table: cells has one entry per column (the first is the row's subject); link opens another lesson. */
export interface GrammarTable {
  title: string; columns: string[];
  rows: { label: string; cells: string[]; link?: string }[];
  note?: string;
}
/**
 * Theory (summary, explain, vi, notes) is in Vietnamese; patterns and examples are in English.
 * Tenses have formula, signals and compare; Foundations have tables instead (and compareName is '').
 */
export interface GrammarLesson {
  id: LessonId; group: GrammarGroup; name: string; vi: string; summary: string;
  formula?: Record<GrammarForm, { pattern: string; example: string; vi: string }> & {
    persons?: GrammarPerson[];
    /** The Foundations lesson about this tense's helping verb (none for future simple). */
    foundation?: 'be' | 'do' | 'have';
  };
  tables?: GrammarTable[];
  uses: { title: string; explain: string; examples: GrammarExample[] }[];
  signals?: string[];
  mistakes: { wrong: string; right: string; explain: string }[];
  compare?: { with: Tense; explain: string; examples: (GrammarExample & { tense: Tense })[] };
  compareName: string; drillCount: number; mastery: number; attempts: number;
}
/** A latest placement test: lesson id → right / asked, and the 3 lessons to start with (weakest first). */
export interface GrammarPlacementInfo { at: number | null; recommended: string[]; scores: Record<string, { correct: number; total: number }> }
/** practisedToday: any lesson practised today · placement: my latest placement test, null when never taken (missing on an older API). */
export interface GrammarList { tenses: GrammarTense[]; practisedToday?: boolean; placement?: GrammarPlacementInfo | null }
export type GrammarKind = 'tense' | 'tenseChoice' | 'identify' | 'fixError' | 'cloze';
/**
 * No answers — they're graded on submit.
 * tense: prompt has one "___" and the base verb in brackets (typed) · tenseChoice: the same with choices ·
 * identify: name the tense of the [[highlighted]] verb phrase — choices are tense ids, labels their names (same order) ·
 * fixError: tap the wrong word in `tokens` (the prompt split on spaces) and type the correction ·
 * cloze: a short text (`title`) with `blanks` "___ (verb)" gaps.
 */
export interface GrammarQuestion {
  id: string; kind: GrammarKind; level: 'easy' | 'medium' | 'hard'; prompt: string; choices: string[];
  labels?: string[]; tokens?: string[]; title?: string; blanks?: number;
}
/** One answer: typed / picked text (identify: a tense id; fixError: the correction), the word picked (fixError), one text per blank (cloze). */
export interface GrammarAnswer { id: string; answer?: string; pick?: number; answers?: string[] }
/** One blank of a graded cloze text · verb: the base form when the answer is a form of an irregular verb (never be/have/do). */
export interface GrammarBlankResult { yourAnswer: string; answer: string; correct: boolean; tense: string; tenseLabel: string; explain: string; verb?: string }
/** mode: a lesson id, 'mix' / 'mix-tenses' / 'mix-foundations' (weaker lessons come up more often) or 'daily' (recent mistakes first, then weak lessons). */
export interface GrammarPractice { mode: string; questions: GrammarQuestion[] }
/**
 * lesson: the lesson the question belongs to (its mastery changes) · tense: the lesson to review for it (a tense id, or a
 * Foundations id like 'do') · tenseLabel: what to show (a tense name, or a topic like "Be · past") · explain: Vietnamese.
 */
export interface GrammarResult {
  id: string; kind?: GrammarKind; lesson: LessonId; tense: string; tenseLabel: string; prompt: string;
  yourAnswer: string; answer: string; correct: boolean; explain: string;
  /** tense / tenseChoice / fixError: the base form (e.g. "write") when the answer is a form of an irregular verb (never be/have/do). */
  verb?: string;
  /** identify: the prompt with its [[highlight]], and the names of the tenses picked / right. */
  highlight?: string; yourLabel?: string; answerLabel?: string;
  /** fixError: the words, the indexes of the wrong one(s), the word picked (null: none) and whether it was one of them. */
  tokens?: string[]; wrongTokens?: number[]; wrong?: string; pick?: number | null; pickRight?: boolean;
  /** fixError: whether the typed correction is right (the server knows the accepted alternatives). */
  fixRight?: boolean;
  /** cloze: the text's title, right blanks / blanks, and each blank (correct is true only when every blank is). */
  title?: string; score?: { correct: number; total: number }; blanks?: GrammarBlankResult[];
}
/** mastery: each practised lesson's mastery after this set. */
export interface GrammarGraded { results: GrammarResult[]; correct: number; total: number; mastery: Partial<Record<LessonId, number>> }
/** The placement test graded: per-lesson scores and the 3 lessons to start with. */
export interface GrammarPlacementGraded extends GrammarGraded { scores: Record<string, { correct: number; total: number }>; recommended: string[] }

/* ---------- dictation ("Nghe – chép"): graded on the server ---------- */
export type DictationGroup = 'basics' | 'sentences' | 'passages';
export type DictationLevel = 'easy' | 'medium' | 'hard';
export type DictationTokenStatus = 'ok' | 'near' | 'wrong' | 'missing' | 'extra';
/** One word of the alignment: expected / typed keep the original spelling (after contractions are expanded). */
export interface DictationToken { status: DictationTokenStatus; expected?: string; typed?: string }
/** score = round(100 · correct / total); passed = every expected word right and nothing extra. */
export interface DictationGrade { tokens: DictationToken[]; correct: number; total: number; score: number; passed: boolean }
export interface DictationSetInfo { id: string; group: DictationGroup; name: string; vi: string; summary: string; items: number; mastery: number; attempts: number; lastAt: number | null }
export interface DictationList { practisedToday: boolean; sets: DictationSetInfo[] }
export interface DictationSetDetail { id: string; group: DictationGroup; name: string; vi: string; summary: string; tips: string[]; itemCount: number; mastery: number; attempts: number }
export interface DictationSentence { text: string; vi: string }
export type DictationQuestion =
  | { id: string; kind: 'line'; level: DictationLevel; text: string; vi: string; focus?: string }
  | { id: string; kind: 'passage'; level: DictationLevel; title: string; sentences: DictationSentence[] };
export interface DictationPracticeSet { mode: string; items: DictationQuestion[] }
export interface DictationAnswer { id: string; typed?: string; typedSentences?: string[]; plays?: number; hints?: number }
export interface DictationResult {
  id: string; set: string; kind: 'line' | 'passage'; passed: boolean; score: number;
  text?: string; vi?: string; title?: string; grade?: DictationGrade;
  sentences?: (DictationSentence & { grade: DictationGrade })[];
  plays: number; hints: number;
}
export interface DictationGraded { results: DictationResult[]; passed: number; total: number; mastery: Record<string, number> }

const query = (o: Record<string, string | number | undefined>) => Object.entries(o).filter(([, v]) => v !== undefined && v !== '').map(([k, v]) => k + '=' + encodeURIComponent(String(v))).join('&');

export const api = {
  /** Sentences for practising my words; fresh ones first, never ones from my courses' homework. */
  practiceSentences: (mode: 'fill' | 'tense' | 'dictation' | 'flash', n = 10, words?: string[]) =>
    req<{ items: PracticeSentence[] }>('GET', '/practice/sentences?' + query({ mode, n, words: words?.join(',') })),
  /** Marks practised sentences (ok = answered right), so the next session prefers others. */
  practiceSeen: (items: { key: string; ok?: boolean }[]) => req<void>('POST', '/practice/sentences/seen', { items }),
  practiceStats: () => req<PracticeStats>('GET', '/practice/words/stats'),
  /** How to use a word; generate writes it with AI when missing (one of today's Usage allowance). */
  usage: (word: string, generate = false) => req<UsageResult>('GET', '/usage/' + encodeURIComponent(word.trim().toLowerCase()) + (generate ? '?generate=1' : '')),
  reportUsage: (word: string, note: string) => req<{ ok: boolean }>('POST', '/usage/' + encodeURIComponent(word.trim().toLowerCase()) + '/report', { note }),
  adminUsages: (q: string, status: string, page: number) => req<Paged<AdminUsage> & { counts: Record<string, number> }>('GET', '/admin/usage?' + query({ q, status, page })),
  adminPatchUsage: (key: string, body: UsageEdit) => req<WordUsage>('PATCH', '/admin/usage/' + encodeURIComponent(key), body),
  adminApproveUsage: (key: string) => req<WordUsage>('POST', '/admin/usage/' + encodeURIComponent(key) + '/approve'),
  adminRegenerateUsage: (key: string) => req<WordUsage>('POST', '/admin/usage/' + encodeURIComponent(key) + '/regenerate'),
  adminDeleteUsage: (key: string) => req<void>('DELETE', '/admin/usage/' + encodeURIComponent(key)),
  adminUsageLibrary: (limit = 50) => req<{ started: number; remaining: number }>('POST', '/admin/usage/generate-library', { limit }),
  /** Records practice answers (spelling: wrong but one letter off). */
  practiceResults: (items: { wordId: string; mode: PracticeWordMode; ok: boolean; spelling?: boolean }[]) => req<void>('POST', '/practice/words/results', { items }),
  /* admin (403 for everyone else) */
  adminStats: () => req<AdminStats>('GET', '/admin/stats'),
  adminAudit: (f: { q: string; action: string; status: string; days: number; page: number }) => req<AuditPage>('GET', '/admin/audit?' + query(f)),
  adminUsers: (q: string, page: number) => req<Paged<AdminUser>>('GET', '/admin/users?' + query({ q, page })),
  adminSetRole: (id: string, role: 'user' | 'admin') => req<{ id: string; role: string }>('PATCH', '/admin/users/' + id, { role }),
  adminDeleteUser: (id: string) => req<void>('DELETE', '/admin/users/' + id),
  adminSetUserPlan: (id: string, plan: string) => req<void>('PATCH', '/admin/users/' + id + '/plan', { plan }),
  adminPlans: () => req<AdminPlan[]>('GET', '/admin/plans'),
  adminCreatePlan: (p: PlanBody) => req<AdminPlan[]>('POST', '/admin/plans', p),
  adminPatchPlan: (id: string, p: Partial<PlanBody> & { isDefault?: boolean }) => req<AdminPlan[]>('PATCH', '/admin/plans/' + id, p),
  adminDeletePlan: (id: string) => req<AdminPlan[]>('DELETE', '/admin/plans/' + id),
  adminCourses: () => req<AdminCourse[]>('GET', '/admin/courses'),
  /** tense 'stale': only sentences whose word's meaning changed. */
  adminSentences: (q: string, tense: string, page: number) => req<Paged<AdminSentence>>('GET', '/admin/sentences?' + query({ q, tense: tense === 'stale' ? '' : tense, stale: tense === 'stale' ? '1' : '', page })),
  adminPatchSentence: (id: string, patch: Partial<Pick<AdminSentence, 'sentence' | 'tense' | 'verb' | 'base' | 'context'>>) => req<AdminSentence>('PATCH', '/admin/sentences/' + id, patch),
  adminDeleteSentence: (id: string) => req<void>('DELETE', '/admin/sentences/' + id),
  adminLibrary: (q: string, page: number) => req<Paged<AdminLibraryWord>>('GET', '/admin/library?' + query({ q, page })),
  adminPatchLibrary: (id: string, patch: Partial<LibraryFields & { word: string; usage: boolean }>) => req<AdminLibraryWord>('PATCH', '/admin/library/' + id, patch),
  adminImportLibrary: (items: unknown[], dryRun: boolean, duplicates: 'skip' | 'fill', aiUsage: boolean) =>
    req<{ items: LibraryImportItem[]; summary: LibraryImportSummary; aiUsage: { words: number; started: boolean } }>('POST', '/admin/library/import', { items, dryRun, duplicates, aiUsage }),
  /** AI writes the word again; nothing is saved until adminPatchLibrary. */
  /** pos: write it as this part of speech (default: the one it has now). */
  adminRegenLibrary: (id: string, pos?: string) => req<{ word: string; current: LibraryFields; proposal: LibraryFields }>('POST', '/admin/library/' + id + '/regenerate', pos ? { pos } : {}),
  adminDeleteLibrary: (id: string) => req<void>('DELETE', '/admin/library/' + id),
  adminMeanings: (q: string, page: number) => req<Paged<AdminMeaning>>('GET', '/admin/meanings?' + query({ q, page })),
  /** vi: the library word's whole Vietnamese field after approving. */
  adminApproveMeaning: (id: string, vi: string) => req<void>('POST', '/admin/meanings/' + id + '/approve', { vi }),
  adminRejectMeaning: (id: string) => req<void>('POST', '/admin/meanings/' + id + '/reject'),
  /** Starts sign-up: the server emails a 6-digit code; registerVerify creates the account. */
  register: (name: string, email: string, password: string) => req<{ email: string }>('POST', '/auth/register', { name, email, password }),
  registerVerify: (email: string, code: string) => req<AuthResponse>('POST', '/auth/register/verify', { email, code }),
  registerResend: (email: string) => req<void>('POST', '/auth/register/resend', { email }),
  forgotPassword: (email: string) => req<void>('POST', '/auth/password/forgot', { email }),
  resetPassword: (email: string, code: string, password: string) => req<AuthResponse>('POST', '/auth/password/reset', { email, code, password }),
  login: (email: string, password: string) => req<AuthResponse>('POST', '/auth/login', { email, password }),
  updateMe: (name: string) => req<User>('PATCH', '/auth/me', { name }),
  /** The server ends every older session on a password change and sends a new token for this one. */
  changePassword: (currentPassword: string, newPassword: string) =>
    req<AuthResponse | undefined>('POST', '/auth/change-password', { currentPassword, newPassword }).then((r) => { if (r?.accessToken) setToken(r.accessToken); }),
  deleteAccount: () => req<void>('DELETE', '/auth/me'),

  bootstrap: () => req<Data>('GET', '/bootstrap'),

  createWord: (w: WordInput) => req<Word>('POST', '/words', w),
  updateWord: (id: string, w: Partial<WordInput>) => req<Word>('PATCH', '/words/' + id, w),
  /** Practice → Write a sentence: AI grades a sentence with one of my words. */
  checkSentence: (wordId: string, sentence: string) => req<SentenceResult>('POST', '/practice/sentence-check', { wordId, sentence }),
  phrases: (p: { q?: string; kind?: PhraseKind; topic?: Topic } = {}) => req<{ items: PhraseBrief[] }>('GET', '/phrases?' + query(p)),
  phrase: (key: string) => req<Phrase>('GET', '/phrases/' + encodeURIComponent(key)),
  phrasesForWord: (word: string) => req<{ items: PhraseBrief[] }>('GET', '/phrases/for-word?' + query({ word })),
  /** Saves a phrase to My Vocabulary (tag "phrase"). */
  savePhrase: (key: string) => req<{ word: Word; tag: string }>('POST', '/phrases/' + encodeURIComponent(key) + '/save'),
  phraseSession: (n: number, key?: string) => req<{ items: PhraseDrill[] }>('GET', '/practice/phrases?' + query({ n, key })),
  /** My own sentence with a phrase, graded by AI (one of today's Phrase AI uses). */
  phraseOwn: (key: string, sentence: string, tense: string) => req<PhraseOwnResult>('POST', '/practice/phrases/own', { key, sentence, tense }),
  /** AI finds my words that fit a slot phrase (one Phrase AI use; only words it hasn't looked at). */
  phraseMyWords: (key: string) => req<{ fillers: { en: string; word: string; vi: string }[]; added: number; checked: number; quota: Quota }>('POST', '/practice/phrases/' + encodeURIComponent(key) + '/my-words'),
  roleplayStart: (keys: string[]) => req<RolePlaySession>('POST', '/practice/roleplay', keys.length ? { keys } : {}),
  roleplaySay: (id: string, text: string) => req<RolePlaySession>('POST', '/practice/roleplay/' + id + '/say', { text }),
  roleplayFinish: (id: string) => req<RolePlaySession>('POST', '/practice/roleplay/' + id + '/finish'),
  phraseResults: (items: { key: string; ok: boolean }[]) => req<void>('POST', '/practice/phrases/results', { items }),
  adminPhrases: (q: string) => req<{ total: number; items: AdminPhrase[] }>('GET', '/admin/phrases?' + query({ q })),
  adminImportPhrases: (items: unknown[], dryRun: boolean, duplicates: 'skip' | 'replace') =>
    req<{ items: PhraseImportItem[]; summary: Record<PhraseImportItem['status'], number> }>('POST', '/admin/phrases/import', { items, dryRun, duplicates }),
  adminDeletePhrase: (key: string) => req<void>('DELETE', '/admin/phrases/' + encodeURIComponent(key)),
  sentenceQuota: () => req<{ used: number; limit: number }>('GET', '/practice/sentence-check'),
  /** Word ids for a round of Write a sentence, picked from what I wrote before; `exclude`: the last round's. */
  sentenceRound: (n: number, exclude: string[]) => req<{ ids: string[] }>('GET', '/practice/sentence-round?' + query({ n, exclude: exclude.join(',') })),
  /**
   * A round: one sentence for each of my words (these ids, up to 10; none: picked for me, weak ones first) in the topic
   * and level. Takes a few seconds when AI writes new sentences. missing: words that got none (AI unavailable).
   */
  translateRound: (topic: TranslateTopic, level: TranslateLevel, words: string[] = []) =>
    req<{ items: TranslateCard[]; missing: string[] }>('GET', '/practice/translate?' + query({ topic, level, words: words.join(',') })),
  translateStatus: () => req<{ quota: { used: number; limit: number }; ai: boolean }>('GET', '/practice/translate/status'),
  translateCheck: (id: string, answer: string, hints = 0) => req<TranslateResult>('POST', '/practice/translate/check', { id, answer, hints }),
  translateHint: (id: string, step: 1 | 2) => req<{ step: number; text: string }>('POST', '/practice/translate/hint', { id, step }),
  translateReport: (id: string, note: string) => req<{ hidden: boolean }>('POST', '/practice/translate/report', { id, note }),
  adminTranslate: (p: { q?: string; status?: string; source?: string; topic?: string; page?: number }) =>
    req<Paged<AdminTranslateItem> & { counts: Record<string, number> }>('GET', '/admin/translate?' + query(p)),
  adminPatchTranslate: (id: string, body: AdminTranslatePatch) => req<void>('PATCH', '/admin/translate/' + id, body),
  adminDeleteTranslate: (id: string) => req<void>('DELETE', '/admin/translate/' + id),
  translateReveal: (id: string) => req<{ en: string; accept: string[] }>('POST', '/practice/translate/reveal', { id }),
  translateSelf: (id: string, ok: boolean) => req<void>('POST', '/practice/translate/self', { id, ok }),
  mistakes: (type = '') => req<MistakeNotebook>('GET', '/practice/mistakes?' + query({ type })),
  mistakeDrill: (type = '') => req<{ items: MistakeDrill[] }>('GET', '/practice/mistakes/drill?' + query({ type, n: 10 })),
  adminSuggestions: (q: string, page: number) => req<Paged<AdminSuggestion>>('GET', '/admin/suggestions?' + query({ q, page })),
  adminApproveSuggestion: (id: string, sentence?: string) => req<void>('POST', '/admin/suggestions/' + id + '/approve', sentence ? { sentence } : {}),
  adminRejectSuggestion: (id: string) => req<void>('POST', '/admin/suggestions/' + id + '/reject'),
  adminInsights: (days: number) => req<AdminInsights>('GET', '/admin/insights?' + query({ days })),
  deleteWord: (id: string) => req<void>('DELETE', '/words/' + id),
  reviewWord: (id: string, rating: Rating, practice: boolean, day: string) =>
    req<{ word: Word; progress?: Progress }>('POST', '/words/' + id + '/review', { rating, practice, day }),

  createCategory: (c: Omit<Category, 'id'>) => req<Category>('POST', '/categories', c),
  updateCategory: (id: string, c: Partial<Omit<Category, 'id'>>) => req<Category>('PATCH', '/categories/' + id, c),
  deleteCategory: (id: string) => req<void>('DELETE', '/categories/' + id),

  createTag: (name: string) => req<{ name: string }>('POST', '/tags', { name }),
  deleteTag: (name: string) => req<void>('DELETE', '/tags/' + encodeURIComponent(name)),

  updateSettings: (s: Partial<Omit<Settings, 'name' | 'email'>>) => req<Settings>('PATCH', '/profile/settings', s),
  lookup: (word: string) => req<LookupResult>('GET', '/lookup?word=' + encodeURIComponent(word)),
  clearAll: () => req<void>('DELETE', '/data'),

  library: (q: LibraryQuery) => {
    const qs = Object.entries(q).filter(([, v]) => v !== undefined && v !== '').map(([k, v]) => k + '=' + encodeURIComponent(String(v))).join('&');
    return req<LibraryPage>('GET', '/library' + (qs ? '?' + qs : ''));
  },
  /** Exact library entry for a word (case-insensitive), or null. */
  findInLibrary: (word: string) => req<{ word: LibraryWord | null }>('GET', '/library/find?word=' + encodeURIComponent(word)),
  saveFromLibrary: (id: string) => req<{ word: Word; tag: string }>('POST', '/library/' + id + '/save'),
  /** Suggest another Vietnamese meaning for a library word (an admin approves it). */
  suggestMeaning: (id: string, vi: string) => req<{ status: 'exists' | 'pending' }>('POST', '/library/' + id + '/meanings', { vi }),
  shareToLibrary: (wordId: string, topic: Topic) => req<LibraryWord>('POST', '/library/share', { wordId, topic }),
  unshare: (id: string) => req<void>('DELETE', '/library/' + id),
  /** Library id / my word id for 1–10 family member words. */
  familyStatus: (words: string[]) => req<{ items: FamilyStatus[] }>('POST', '/library/family-status', { words }),

  listCourses: (scope: CourseScope) => req<CourseSummary[]>('GET', '/courses?scope=' + scope),
  createCourse: (c: CourseInput) => req<CourseDetail>('POST', '/courses', c),
  getCourse: (id: string) => req<CourseDetail>('GET', '/courses/' + id),
  updateCourse: (id: string, c: Partial<CourseInput>) => req<CourseDetail>('PATCH', '/courses/' + id, c),
  deleteCourse: (id: string) => req<void>('DELETE', '/courses/' + id),
  /** Fills days with random library words (no AI). 'replace' fails with 409 once anyone has joined. */
  autoFillCourse: (id: string, body: { levels?: ('A1' | 'A2' | 'B1' | 'B2' | 'C1' | 'C2')[]; topics?: Topic[]; mode?: 'empty' | 'replace'; skipMine?: boolean }) =>
    req<{ added: number; missing: number; course: CourseDetail }>('POST', '/courses/' + id + '/auto-fill', body),
  /** Replaces one day's words (at most wordsPerDay, no duplicates). */
  setCourseDay: (id: string, day: number, words: CourseWord[]) => req<CourseDetail>('PUT', '/courses/' + id + '/days/' + day, { words }),
  /** Library entry for the word, or a generated one (daily limit). Not saved: add it to a day and PUT the day. */
  courseAiWord: (word: string) => req<CourseAiWord>('POST', '/courses/ai-word', { word }),
  addCourseWordToLibrary: (id: string, day: number, index: number, topic?: Topic) =>
    req<CourseDetail>('POST', '/courses/' + id + '/days/' + day + '/words/' + index + '/library', topic ? { topic } : {}),
  joinCourseByCode: (code: string) => req<CourseDetail>('POST', '/courses/join', { code }),
  joinCourse: (id: string) => req<CourseDetail>('POST', '/courses/' + id + '/join'),
  leaveCourse: (id: string) => req<void>('DELETE', '/courses/' + id + '/enrollment'),
  /**
   * Marks the day learned. save: which of its words to also save into my vocabulary (tagged with the course tag) —
   * [] saves none, omitted saves them all.
   */
  learnCourseDay: (id: string, day: number, save?: string[]) =>
    req<CourseLearnResult>('POST', '/courses/' + id + '/days/' + day + '/learn', save ? { save } : {}),
  /** Saves some of an open day's words into my vocabulary (tagged with the course tag); doesn't mark the day learned. */
  saveCourseWords: (id: string, day: number, words: string[]) =>
    req<CourseSaveResult>('POST', '/courses/' + id + '/days/' + day + '/words/save', { words }),
  /** Opening the homework starts its timer, so only call this when the learner starts (or reviews) it. */
  getHomework: (id: string, day: number) => req<Homework>('GET', '/courses/' + id + '/days/' + day + '/homework'),
  /** One answer per question, in order ('' for none). Each day can be handed in once. */
  submitHomework: (id: string, day: number, answers: string[]) => req<HomeworkResult>('POST', '/courses/' + id + '/days/' + day + '/homework', { answers }),
  getLeaderboard: (id: string, day?: number) => req<Leaderboard>('GET', '/courses/' + id + '/leaderboard' + (day ? '?day=' + day : '')),
  /** Earlier words to practise (missed ones first) and the day's recap story. Not graded. */
  getWarmup: (id: string, day: number) => req<Warmup>('GET', '/courses/' + id + '/days/' + day + '/warmup'),
  /** Marks the day's warm-up as done: after the practice (with its result) or when the learner skips it (no result). */
  /** The grammar of a day's example sentences (Learn step). */
  courseGrammar: (id: string, day: number) => req<{ items: { word: string; ex: string; grammar: GrammarView }[] }>('GET', '/courses/' + id + '/days/' + day + '/grammar'),
  warmupDone: (id: string, day: number, correct?: number, total?: number, results?: WarmupAnswer[]) =>
    req<{ warmedUp: number[] }>('POST', '/courses/' + id + '/days/' + day + '/warmup/done', correct !== undefined ? { correct, total, ...(results?.length ? { results } : {}) } : {}),
  /** The day's approved listening dialogue, or { dialogue: null } when there's none. 403 when the day isn't open for me. */
  getListening: (id: string, day: number) => req<Listening>('GET', '/courses/' + id + '/days/' + day + '/listening'),
  /** Marks the day's listening as done: after the practice (with its result) or when the learner skips it (no result). */
  listeningDone: (id: string, day: number, correct?: number, total?: number) =>
    req<{ listened: number[] }>('POST', '/courses/' + id + '/days/' + day + '/listening/done', correct !== undefined ? { correct, total } : {}),

  /* Owner: who's taking the course and how they're doing. 403 for everyone else. */
  listMembers: (id: string) => req<CourseMembers>('GET', '/courses/' + id + '/members'),
  getMember: (id: string, userId: string) => req<CourseMemberDetail>('GET', '/courses/' + id + '/members/' + userId),
  /** Removes a learner; their homework is deleted too. 400 for the owner themself. */
  removeMember: (id: string, userId: string) => req<void>('DELETE', '/courses/' + id + '/members/' + userId),

  /* Owner: the tense question bank. Homework uses approved items and is frozen once someone hands that day in. */
  listQuestions: (id: string, day: number) => req<BankItem[]>('GET', '/courses/' + id + '/questions?day=' + day),
  /** Adds pending questions (AI, or built-in templates when AI is unavailable). Can take a while. */
  generateQuestions: (id: string, day: number, opts: { tenses?: Tense[]; perWord?: number; reuse?: boolean }) =>
    req<BankGenerateResult>('POST', '/courses/' + id + '/days/' + day + '/questions/generate', opts),
  /** A question (or recap) written by hand; approved straight away. A new recap replaces the day's old one. */
  addQuestion: (id: string, day: number, q: BankInput) => req<BankItem>('POST', '/courses/' + id + '/days/' + day + '/questions', q),
  updateQuestion: (id: string, qid: string, q: BankPatch) => req<BankItem>('PATCH', '/courses/' + id + '/questions/' + qid, q),
  /** Report a homework question (by its number) or a warm-up question (as shown). */
  reportQuestion: (r: { courseId: string; day: number; source: 'homework' | 'warmup'; index?: number; prompt?: string; answer?: string; type?: string; word?: string; yourAnswer?: string; reason: ReportReason; note?: string }) =>
    req<{ id: string; status: ReportStatus }>('POST', '/question-reports', r),
  /** Admin: reports (open ones unless a status is given). */
  questionReports: (courseId?: string, status?: ReportStatus) => req<QuestionReport[]>('GET', '/question-reports?' + query({ courseId, status })),
  setReportStatus: (id: string, status: ReportStatus) => req<{ id: string; status: ReportStatus }>('PATCH', '/question-reports/' + id, { status }),
  /** A listening dialogue written by hand or imported; approved straight away (replaces the day's approved one). */
  addDialogue: (id: string, day: number, data: Dialogue) => req<BankItem>('POST', '/courses/' + id + '/days/' + day + '/questions', { kind: 'dialogue', data }),
  /** AI writes a pending dialogue with the day's words (one daily AI generation). 422 when AI isn't available. */
  generateDialogue: (id: string, day: number, skipIfExists = false) => req<DialogueGenerateResult>('POST', '/courses/' + id + '/days/' + day + '/dialogue/generate' + (skipIfExists ? '?skip=1' : '')),
  /** AI writes only the day's recap story (pending). 400 on day 1 (no earlier words). */
  generateRecap: (id: string, day: number) => req<{ review: string[]; items: BankItem[] }>('POST', '/courses/' + id + '/days/' + day + '/recap/generate'),
  setQuestionsStatus: (id: string, ids: string[], status: BankStatus) => req<{ updated: number }>('POST', '/courses/' + id + '/questions/status', { ids, status }),
  deleteQuestion: (id: string, qid: string) => req<void>('DELETE', '/courses/' + id + '/questions/' + qid),
  /** Imports up to 100 rows; good ones are approved straight away, bad ones come back in errors. */
  /** The word sentence bank's sentences for a day's words (owner). */
  bankSentences: (id: string, day: number) => req<{ words: BankWord[] }>('GET', '/courses/' + id + '/days/' + day + '/sentence-bank'),
  /** Turn picked bank sentences into the day's questions (approved). items: the day's whole bank. */
  addFromBank: (id: string, day: number, items: { id: string; kind: 'tense' | 'tenseChoice' }[]) =>
    req<{ added: number; skipped: number; items: BankItem[] }>('POST', '/courses/' + id + '/days/' + day + '/sentence-bank', { items }),
  /** Other courses' approved questions for the day's words; copying them approves them. */
  reuseQuestions: (id: string, day: number) => req<{ words: ReuseWord[] }>('GET', '/courses/' + id + '/days/' + day + '/reuse'),
  reuseAdd: (id: string, day: number, ids: string[]) => req<{ added: number; skipped: number; items: BankItem[] }>('POST', '/courses/' + id + '/days/' + day + '/reuse', { ids }),
  importQuestions: (id: string, day: number, items: ImportRow[]) =>
    req<ImportResult>('POST', '/courses/' + id + '/days/' + day + '/questions/import', { items }),

  /* Notifications. Both GETs also make the server check for new ones (at most once a minute per user). */
  notifications: (limit = 30, before?: number) => req<NotePage>('GET', '/notifications?limit=' + limit + (before ? '&before=' + before : '')),
  unreadNotifications: () => req<{ unread: number }>('GET', '/notifications/unread'),
  /** Marks the given notifications read, or every one with 'all'. */
  markNotificationsRead: (ids: string[] | 'all') => req<{ unread: number }>('POST', '/notifications/read', ids === 'all' ? { all: true } : { ids }),
  deleteNotification: (id: string) => req<void>('DELETE', '/notifications/' + id),

  /* Grammar: the lessons (Foundations, then tenses), my mastery of each, and practice sets (graded on the server). */
  grammar: () => req<GrammarList>('GET', '/grammar'),
  grammarLesson: (tense: string) => req<GrammarLesson>('GET', '/grammar/' + encodeURIComponent(tense)),
  grammarPractice: (mode: string, n = 10) => req<GrammarPractice>('GET', '/grammar/practice?mode=' + encodeURIComponent(mode) + '&n=' + n),
  /** 1–30 answers ('' for none). Updates my mastery of each lesson in the set. */
  submitGrammar: (answers: GrammarAnswer[]) => req<GrammarGraded>('POST', '/grammar/practice', { answers }),
  /** The placement test (fixed questions, about 19) and my last result. */
  grammarPlacement: () => req<{ questions: GrammarQuestion[]; last: GrammarPlacementInfo | null }>('GET', '/grammar/placement'),
  /** Grades the placement test and starts each lesson's mastery from it (throttled: 10 a minute). */
  submitPlacement: (answers: GrammarAnswer[]) => req<GrammarPlacementGraded>('POST', '/grammar/placement', { answers }),

  /* Dictation: the sets with my mastery, a set's tips, practice items (the text is sent because the device speaks it). */
  dictation: () => req<DictationList>('GET', '/dictation'),
  dictationSet: (id: string) => req<DictationSetDetail>('GET', '/dictation/' + encodeURIComponent(id)),
  /** mode: a set id, 'mix' or 'daily'; n 5–20 (for passages it counts passages, at most 3). */
  dictationPractice: (mode: string, n = 10) => req<DictationPracticeSet>('GET', '/dictation/practice?mode=' + encodeURIComponent(mode) + '&n=' + n),
  /** Grades answers (1–20) and records them in my mastery. */
  submitDictation: (answers: DictationAnswer[]) => req<DictationGraded>('POST', '/dictation/practice', { answers }),
  /** Stateless grading (1–20 pairs) — sentences from my own words. */
  gradeDictation: (items: { text: string; typed: string }[]) => req<{ results: DictationGrade[] }>('POST', '/dictation/grade', { items })
};
