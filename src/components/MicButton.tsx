import { useEffect, useRef, useState } from 'react';
import { api, ApiError, getToken, type SpeechStatus } from '../lib/api';
import { Icon } from './ui';

/** The browser's speech recognition (Chrome, Edge, Safari); undefined where there is none (Firefox). */
type Recognition = {
  lang: string; interimResults: boolean; continuous: boolean; maxAlternatives: number;
  start(): void; stop(): void; abort(): void;
  onresult: ((e: { resultIndex: number; results: ArrayLike<ArrayLike<{ transcript: string }> & { isFinal: boolean }> }) => void) | null;
  onerror: ((e: { error: string }) => void) | null;
  onend: (() => void) | null;
};
const SpeechCtor = (): (new () => Recognition) | undefined => {
  const w = window as unknown as { SpeechRecognition?: new () => Recognition; webkitSpeechRecognition?: new () => Recognition };
  return w.SpeechRecognition ?? w.webkitSpeechRecognition;
};
const canDictate = () => typeof window !== 'undefined' && !!SpeechCtor();
/** Recording in the browser (every current browser, Firefox too). */
const canRecord = () => typeof window !== 'undefined' && typeof MediaRecorder !== 'undefined' && !!navigator.mediaDevices?.getUserMedia;

const ERRORS: Record<string, string> = {
  'not-allowed': 'Allow the microphone for this site to speak your answer.',
  'service-not-allowed': 'Speech recognition isn’t allowed in this browser.',
  'no-speech': 'I didn’t hear anything — try again a bit closer to the microphone.',
  'audio-capture': 'No microphone was found.',
  network: 'Speech recognition needs an internet connection.'
};

/** Whether the server turns recordings into text (OpenAI). Asked once per page load; null = it can't (use the browser). */
let statusAsk: Promise<SpeechStatus | null> | null = null;
function speechStatus(): Promise<SpeechStatus | null> {
  if (!getToken()) return Promise.resolve(null);
  statusAsk ??= api.speechStatus().then((s) => (s.enabled ? s : null), () => { statusAsk = null; return null; });
  return statusAsk;
}

/** A recorder format the browser has, that OpenAI reads: webm/opus (Chrome, Firefox), mp4 (Safari). */
function recorderType(): string {
  for (const t of ['audio/webm;codecs=opus', 'audio/webm', 'audio/mp4', 'audio/ogg;codecs=opus']) {
    try { if (MediaRecorder.isTypeSupported(t)) return t; } catch { /* old browsers */ }
  }
  return '';
}

const joinSaid = (base: string, said: string) => (base ? base + ' ' : '') + said.charAt(0).toUpperCase() + said.slice(1);

/**
 * 🎤 Speak instead of typing: what you say (English) is written into the box after what's already there.
 * When the server has speech to text on, it records you and sends the recording (press again to stop, or it stops at the
 * time limit); otherwise the browser's speech recognition writes as you speak. Hidden when the browser can do neither.
 * `hint`: words you're likely to say (e.g. the word being practised), so they're spelled right.
 */
export function MicButton({ value, onChange, disabled, onError, hint, className = '' }: {
  value: string; onChange: (v: string) => void; disabled?: boolean; onError?: (message: string) => void; hint?: string; className?: string;
}) {
  const [on, setOn] = useState(false);
  const [busy, setBusy] = useState(false);
  const [server, setServer] = useState<SpeechStatus | null>(null);
  const rec = useRef<Recognition | null>(null);
  const media = useRef<{ recorder: MediaRecorder; stream: MediaStream; timer: number } | null>(null);
  const alive = useRef(true);
  const valueRef = useRef(value);
  valueRef.current = value;

  useEffect(() => {
    alive.current = true;
    if (canRecord()) void speechStatus().then((s) => { if (alive.current) setServer(s); });
    return () => {
      alive.current = false;
      rec.current?.abort();
      const m = media.current;
      if (m) { window.clearTimeout(m.timer); m.recorder.ondataavailable = null; m.recorder.onstop = null; try { m.recorder.stop(); } catch { /* stopped */ } m.stream.getTracks().forEach((t) => t.stop()); }
    };
  }, []);

  const useServer = !!server && canRecord();
  if (!useServer && !canDictate()) return null;

  /** The browser writes the words as you speak. */
  const dictate = () => {
    const Ctor = SpeechCtor()!;
    const r = new Ctor();
    r.lang = 'en-US'; r.interimResults = true; r.continuous = false; r.maxAlternatives = 1;
    // What was typed before stays; the speech goes after it.
    const base = valueRef.current.trim();
    r.onresult = (e) => {
      let said = '';
      for (let i = 0; i < e.results.length; i++) said += e.results[i][0].transcript;
      said = said.trim();
      if (said) onChange(joinSaid(base, said));
    };
    r.onerror = (e) => { if (e.error !== 'aborted') onError?.(ERRORS[e.error] ?? 'Couldn’t hear you (' + e.error + ').'); };
    r.onend = () => { setOn(false); rec.current = null; };
    rec.current = r;
    try { r.start(); setOn(true); } catch { setOn(false); }
  };

  /** Records until pressed again (or the time limit), then the server turns it into text. */
  const record = async (limit: SpeechStatus) => {
    let stream: MediaStream;
    try { stream = await navigator.mediaDevices.getUserMedia({ audio: { echoCancellation: true, noiseSuppression: true } }); }
    catch (e) {
      const name = e instanceof DOMException ? e.name : '';
      onError?.(name === 'NotAllowedError' ? ERRORS['not-allowed'] : name === 'NotFoundError' ? ERRORS['audio-capture'] : 'Couldn’t start the microphone.');
      return;
    }
    if (!alive.current) { stream.getTracks().forEach((t) => t.stop()); return; }
    const type = recorderType();
    let recorder: MediaRecorder;
    try { recorder = type ? new MediaRecorder(stream, { mimeType: type }) : new MediaRecorder(stream); }
    catch { stream.getTracks().forEach((t) => t.stop()); onError?.('This browser can’t record audio.'); return; }
    const parts: Blob[] = [];
    const started = Date.now();
    recorder.ondataavailable = (e) => { if (e.data.size) parts.push(e.data); };
    recorder.onstop = async () => {
      window.clearTimeout(media.current?.timer);
      media.current = null;
      stream.getTracks().forEach((t) => t.stop());
      setOn(false);
      const audio = new Blob(parts, { type: (recorder.mimeType || type || 'audio/webm').split(';')[0] });
      if (Date.now() - started < 600 || audio.size < 1000) { onError?.(ERRORS['no-speech']); return; }
      const base = valueRef.current.trim();
      setBusy(true);
      try {
        const r = await api.speechTranscribe(audio, hint);
        if (!alive.current) return;
        const said = r.text.trim();
        if (said) onChange(joinSaid(base, said));
        else onError?.(ERRORS['no-speech']);
      } catch (e) {
        if (!alive.current) return;
        // Speech to text was turned off on the server: the browser's recognition from now on.
        if (e instanceof ApiError && e.status === 503) { statusAsk = Promise.resolve(null); setServer(null); }
        onError?.(e instanceof ApiError && e.message ? e.message : 'Couldn’t turn the recording into text. Try again.');
      } finally {
        if (alive.current) setBusy(false);
      }
    };
    const timer = window.setTimeout(() => { if (recorder.state === 'recording') recorder.stop(); }, Math.max(5, limit.maxSeconds) * 1000);
    media.current = { recorder, stream, timer };
    recorder.start();
    setOn(true);
  };

  const toggle = () => {
    if (busy) return;
    if (on) {
      if (media.current?.recorder.state === 'recording') media.current.recorder.stop();
      else rec.current?.stop();
      return;
    }
    if (useServer) void record(server!);
    else dictate();
  };

  const label = busy ? 'Turning your speech into text…' : on ? (useServer ? 'Recording… press to stop' : 'Listening… press to stop') : 'Speak your answer (English)';
  return (
    <button type="button" className={'iconbtn mic-btn' + (on ? ' on' : '') + (className ? ' ' + className : '')} onClick={toggle} disabled={disabled || busy}
      aria-pressed={on} aria-busy={busy} aria-label={busy ? label : on ? 'Stop' : 'Speak your answer'} title={label}>
      {busy ? <span className="spin" aria-hidden="true" /> : <Icon name={on ? 'stop' : 'mic'} size="sm" />}
    </button>
  );
}
