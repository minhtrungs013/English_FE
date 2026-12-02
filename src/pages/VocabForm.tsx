import { useEffect, useRef, useState } from 'react';
import { api, type LibraryWord } from '../lib/api';
import { FAMILY_MAX, FAMILY_POS, LEVELS, POS_LIST, toFamilyPos, type FamilyMember, type FamilyPos, type FormData } from '../lib/data';
import { LOOKUP_STEPS, useWB } from '../state/WordbookContext';
import { Dropdown, Icon, LevelBadge, PageHead } from '../components/ui';
import { TopicBadge } from './Library';

/** How well a library word's Vietnamese matches what was typed: 0 one of its meanings exactly, 1 starts one, 2 contains. */
function viRank(vi: string, key: string): number {
  const parts = vi.toLowerCase().split(/[;,/]/).map((x) => x.trim());
  return parts.includes(key) ? 0 : parts.some((x) => x.startsWith(key)) ? 1 : 2;
}

/**
 * While adding a word: the library's entry for exactly that word (if any), checked as you type; and when there is
 * none, library words whose Vietnamese meaning has what was typed ("nóng" → hot), best matches first.
 */
function useLibraryMatch(word: string, enabled: boolean): { exact: LibraryWord | null; byMeaning: LibraryWord[] } {
  const [match, setMatch] = useState<{ key: string; exact: LibraryWord | null; byMeaning: LibraryWord[] } | null>(null);
  const key = word.trim().toLowerCase();
  useEffect(() => {
    if (!enabled || !key) return;
    let alive = true;
    const t = setTimeout(async () => {
      try {
        const exact = (await api.findInLibrary(key)).word;
        let byMeaning: LibraryWord[] = [];
        if (!exact && key.length >= 2) {
          const r = await api.library({ q: key, limit: 24 });
          byMeaning = r.items.filter((w) => w.vi.toLowerCase().includes(key))
            .sort((x, y) => viRank(x.vi, key) - viRank(y.vi, key) || x.word.length - y.word.length).slice(0, 5);
        }
        if (alive) setMatch({ key, exact, byMeaning });
      } catch { /* offline: just don't suggest */ }
    }, 400);
    return () => { alive = false; clearTimeout(t); };
  }, [key, enabled]);
  return enabled && key && match?.key === key ? match : { exact: null, byMeaning: [] };
}

function ChipInput({ id, field }: { id: string; field: 'syn' | 'ant' }) {
  const { s, a } = useWB();
  const f = s.route === 'edit' ? s.editForm : s.form;
  const inKey = field === 'syn' ? 'synIn' : 'antIn';
  const list = f[field];
  return (
    <div className="taginput">
      {list.map((t, i) => (
        <span key={t + i} className="tchip">
          {t}
          <button onClick={() => a.setF({ [field]: list.filter((_, j) => j !== i) })} aria-label={'Remove ' + t}><Icon name="x" size="sm" /></button>
        </span>
      ))}
      <input
        id={id} placeholder="Type and press Enter" value={f[inKey]}
        onChange={(e) => a.setF({ [inKey]: e.target.value })}
        onKeyDown={(e) => {
          if (e.key === 'Enter' || e.key === ',') { e.preventDefault(); a.addChip(field); }
          else if (e.key === 'Backspace' && !f[inKey] && list.length) a.setF({ [field]: list.slice(0, -1) });
        }}
        onBlur={() => a.addChip(field)}
      />
    </div>
  );
}

/** Collapsible editor for the word's family (other forms: decide → decision, decisive…). */
function FamilyEditor() {
  const { s, a } = useWB();
  const f = s.route === 'edit' ? s.editForm : s.form;
  const list = f.family;
  const [open, setOpen] = useState(list.length > 0);
  const lastWord = useRef<HTMLInputElement>(null);
  const focusNew = useRef(false);
  // Open when auto-fill fills it in.
  const prevLen = useRef(list.length);
  useEffect(() => {
    if (prevLen.current === 0 && list.length > 0) setOpen(true);
    prevLen.current = list.length;
  }, [list.length]);
  useEffect(() => {
    if (focusNew.current) { focusNew.current = false; lastWord.current?.focus(); }
  }, [list.length]);

  const put = (next: FamilyMember[]) => a.setF({ family: next });
  const edit = (i: number, patch: Partial<FamilyMember>) => put(list.map((m, j) => (j === i ? { ...m, ...patch } : m)));
  const add = () => {
    if (list.length >= FAMILY_MAX) return;
    // First row: start with the word itself so the family includes it.
    const w = f.word.trim();
    const seed: FamilyMember[] = !list.length && w ? [{ word: w, pos: toFamilyPos(f.pos), vi: f.vi.trim().slice(0, 80) }] : [];
    focusNew.current = true;
    put([...list, ...seed, { word: '', pos: 'Noun' as FamilyPos, vi: '' }].slice(0, FAMILY_MAX));
  };
  const count = list.filter((m) => m.word.trim()).length;

  return (
    <div className="field span2 fameditor">
      <button type="button" className="famtoggle" onClick={() => setOpen(!open)} aria-expanded={open} aria-controls="f-family">
        <Icon name={open ? 'down' : 'right'} size="sm" />
        <span className="label" style={{ margin: 0 }}>Word family</span>
        <span className="hint">{count ? count + ' ' + (count === 1 ? 'form' : 'forms') : 'Optional — other forms like decide → decision, decisive'}</span>
      </button>
      {open && (
        <div id="f-family" className="famedit">
          {list.length > 0 && (
            <div className="famedit-head" aria-hidden="true"><span>Word</span><span>Part of speech</span><span>Vietnamese</span><span>Example (optional)</span><span /></div>
          )}
          {list.map((m, i) => (
            <div key={i} className="famedit-row" role="group" aria-label={'Family member ' + (i + 1)}>
              <input ref={i === list.length - 1 ? lastWord : undefined} className="input" placeholder="decision" maxLength={40} value={m.word}
                aria-label={'Word ' + (i + 1)} onChange={(e) => edit(i, { word: e.target.value })} />
              <select className="input" value={m.pos} aria-label={'Part of speech ' + (i + 1)} onChange={(e) => edit(i, { pos: e.target.value as FamilyPos })}>
                {FAMILY_POS.map((p) => <option key={p} value={p}>{p}</option>)}
              </select>
              <input className="input" placeholder="sự quyết định" maxLength={80} value={m.vi} lang="vi"
                aria-label={'Vietnamese ' + (i + 1)} onChange={(e) => edit(i, { vi: e.target.value })} />
              <input className="input" placeholder="She made a quick decision." maxLength={160} value={m.ex ?? ''}
                aria-label={'Example ' + (i + 1)} onChange={(e) => edit(i, { ex: e.target.value })} />
              <button type="button" className="iconbtn danger" onClick={() => put(list.filter((_, j) => j !== i))}
                aria-label={'Remove ' + (m.word.trim() || 'family member ' + (i + 1))} title="Remove"><Icon name="trash" size="sm" /></button>
            </div>
          ))}
          <div className="famedit-foot">
            <button type="button" className="btn btn-secondary btn-sm" onClick={add} disabled={list.length >= FAMILY_MAX}>
              <Icon name="plus" size="sm" />Add a form
            </button>
            <span className="hint">{list.length >= FAMILY_MAX ? 'Up to ' + FAMILY_MAX + ' forms.' : 'Include the word itself. Up to ' + FAMILY_MAX + ' forms; Auto-fill can fill this in.'}</span>
          </div>
        </div>
      )}
    </div>
  );
}

export function VocabForm() {
  const { s, a } = useWB();
  const isEdit = s.route === 'edit';
  const autofillLeft = Math.max(0, s.autofill.limit - s.autofill.used);
  const typed = (isEdit ? s.editForm : s.form).word.trim().toLowerCase();
  const { exact: libMatch, byMeaning } = useLibraryMatch(typed, !isEdit);
  // Already in my words? (the server would also refuse it on save)
  const mineMatch = !isEdit && typed ? s.words.find((w) => w.word.toLowerCase() === typed) : undefined;
  const [usingLib, setUsingLib] = useState('');
  const useLibraryWord = async (lw: LibraryWord) => {
    if (usingLib) return;
    setUsingLib(lw.id);
    const w = await a.saveFromLibrary(lw);
    setUsingLib('');
    if (w) { a.setF({ word: '' }); a.go('detail', { sel: w.id }); }
  };
  /** One library word: its details on the left, Save (or "In my words") on the right. */
  const libRow = (lw: LibraryWord, big = false) => {
    const have = s.words.find((w) => w.word.toLowerCase() === lw.word.toLowerCase());
    return (
      <div key={lw.id} className={'matchrow' + (big ? ' big' : '')}>
        <div className="matchinfo">
          <div><b>{lw.word}</b> {lw.ipa && <span className="ipa">{lw.ipa}</span>}</div>
          <div className="vi" lang="vi">{lw.vi}</div>
          {big && lw.meaning && <div className="muted sm">{lw.meaning}</div>}
          <div className="badges"><TopicBadge topic={lw.topic} /><LevelBadge level={lw.level} /></div>
        </div>
        {have
          ? <button className="btn btn-secondary btn-sm" onClick={() => a.go('detail', { sel: have.id })}><Icon name="check" size="sm" />In my words</button>
          : (
            <button className={'btn btn-sm ' + (big ? 'btn-primary' : 'btn-secondary')} onClick={() => void useLibraryWord(lw)} disabled={!!usingLib}>
              <Icon name="plus" size="sm" />{usingLib === lw.id ? 'Saving…' : big ? 'Save from library' : 'Save'}
            </button>
          )}
      </div>
    );
  };
  const f = isEdit ? s.editForm : s.form;
  const text = (field: keyof FormData) => ({
    value: f[field] as string,
    onChange: (e: React.ChangeEvent<HTMLInputElement | HTMLTextAreaElement | HTMLSelectElement>) => a.setF({ [field]: e.target.value })
  });
  const formCat = s.cats.find((c) => c.id === f.cat);

  return (
    <>
      <button className="back" onClick={a.formCancel}><Icon name="left" size="sm" />{isEdit ? 'Back to word' : 'Back'}</button>
      <PageHead title={isEdit ? 'Edit Vocabulary' : 'Add Vocabulary'} sub={isEdit ? 'Update the details for “' + f.word + '”.' : 'Save a new word to your collection.'} />
      <div className="card" onKeyDown={(e) => { if ((e.ctrlKey || e.metaKey) && e.key === 'Enter') { e.preventDefault(); a.save(); } }}>
        <div className="formcard">
          <div className="quick">
            <div className="field">
              <label className="label" htmlFor="f-word">Word <span className="req">*</span></label>
              <input id="f-word" className={'input input-xl' + (s.formErr ? ' err' : '')} placeholder="e.g. maintain" autoComplete="off" autoFocus={!isEdit}
                {...text('word')}
                onKeyDown={(e) => { if (e.key === 'Enter' && !(e.ctrlKey || e.metaKey)) { e.preventDefault(); a.generate(); } }} />
              {s.formErr && <span className="errtxt"><Icon name="alert" size="sm" />{s.formErr}</span>}
            </div>
            <div className="field" style={{ flexGrow: 0, justifyContent: 'flex-end' }}>
              <span className="label desk-only" style={{ visibility: 'hidden' }}>Auto</span>
              <button className="btn btn-primary btn-lg" style={{ minHeight: 60 }} onClick={a.generate} disabled={s.aiBusy || autofillLeft <= 0}
                title={autofillLeft <= 0 ? 'No auto-fills left today' : undefined}>
                <Icon name="sparkle" />{s.aiBusy ? 'Looking up…' : autofillLeft <= 0 ? 'No auto-fills left' : 'Auto-fill details'}
              </button>
            </div>
          </div>

          {/* What the library already has, under the word row (full width). */}
          {mineMatch ? (
            <div className="matchbox mine">
              <div className="matchhead"><Icon name="checkc" size="sm" />You already have “{mineMatch.word}” in your vocabulary.</div>
              <button className="btn btn-secondary btn-sm" onClick={() => a.go('detail', { sel: mineMatch.id })}>Open it<Icon name="right" size="sm" /></button>
            </div>
          ) : libMatch ? (
            <div className="matchbox" role="status">
              <div className="matchhead"><Icon name="globe" size="sm" />“{libMatch.word}” is already in the library — save it instead of typing it again.</div>
              {libRow(libMatch, true)}
            </div>
          ) : byMeaning.length ? (
            <div className="matchbox" role="status">
              <div className="matchhead"><Icon name="globe" size="sm" />Library words that mean “{f.word.trim()}”</div>
              <div className="matchlist">{byMeaning.map((w) => libRow(w))}</div>
            </div>
          ) : null}

          {s.aiBusy ? (
            <div className="aipanel" aria-live="polite">
              <div className="aihead"><span className="spin" />Finding vocabulary information…</div>
              <div className="steps">
                {LOOKUP_STEPS.map((label, i) => (
                  <div key={label} className={'step' + (s.aiStep > i ? ' done' : s.aiStep === i ? ' active' : '')}>
                    {s.aiStep > i ? <Icon name="check" size="sm" /> : s.aiStep === i ? <span className="spin" /> : <span className="ring" />}
                    {label}
                  </div>
                ))}
              </div>
            </div>
          ) : (
            <div className="hint" style={{ display: 'flex', alignItems: 'flex-start', gap: 8 }}>
              <Icon name="sparkle" size="sm" style={{ color: 'var(--primary)' }} />
              {autofillLeft > 0
                ? <span>Auto-fill is optional — <b>{autofillLeft} of {s.autofill.limit}</b> left today. Every field below can be filled in or edited by hand.</span>
                : <span>You’ve used today’s {s.autofill.limit} auto-fills — fill in the details by hand, or try again tomorrow.</span>}
            </div>
          )}

          <div className="form2">
            <div className="field">
              <label className="label" htmlFor="f-ipa">Pronunciation</label>
              <input id="f-ipa" className="input ipa" style={{ color: 'var(--text)' }} placeholder="/mənˈteɪn/" {...text('ipa')} />
            </div>
            <div className="field">
              <label className="label" htmlFor="f-pos">Part of speech</label>
              <select id="f-pos" className="input" {...text('pos')}>
                {POS_LIST.map((p) => <option key={p} value={p}>{p}</option>)}
              </select>
            </div>
            <div className="field">
              <label className="label" htmlFor="f-meaning">Meaning</label>
              <textarea id="f-meaning" className="input" placeholder="To keep something in good condition…" {...text('meaning')} />
            </div>
            <div className="field">
              <label className="label" htmlFor="f-vi">Vietnamese translation</label>
              <textarea id="f-vi" className="input" placeholder="duy trì, bảo trì" {...text('vi')} />
            </div>
            <div className="field span2">
              <label className="label" htmlFor="f-ex">Example sentence</label>
              <textarea id="f-ex" className="input" placeholder="We need to maintain the system regularly." {...text('ex')} />
            </div>
            <div className="field">
              <label className="label" htmlFor="f-syn">Synonyms</label>
              <ChipInput id="f-syn" field="syn" />
            </div>
            <div className="field">
              <label className="label" htmlFor="f-ant">Antonyms</label>
              <ChipInput id="f-ant" field="ant" />
            </div>
            <FamilyEditor />
            <div className="field">
              <span className="label">Level</span>
              <div className="chips levelchips">
                {LEVELS.map((l) => (
                  <button key={l} className={'chip' + (f.level === l ? ' on' : '')} onClick={() => a.setF({ level: l })} aria-pressed={f.level === l}>{l}</button>
                ))}
              </div>
            </div>
            <div className="field">
              <span className="label">Category</span>
              <Dropdown id="formcat" full icon={formCat ? formCat.icon : 'folder'} label={formCat ? formCat.name : 'No category'} value={f.cat}
                items={[{ value: '', label: 'No category', icon: 'x' }, ...s.cats.map((c) => ({ value: c.id, label: c.name, icon: c.icon }))]}
                onPick={(v) => a.setF({ cat: v })}
                footer={<>
                  <div className="msep" />
                  <button className="mitem" style={{ color: 'var(--primary-ink)' }} onClick={a.openNewCat}><Icon name="plus" size="sm" />New category</button>
                </>} />
            </div>
            <div className="field span2">
              <span className="label">Tags</span>
              <div className="chips">
                {s.tags.map((t) => {
                  const on = f.tags.includes(t);
                  return (
                    <button key={t} className={'chip soft' + (on ? ' on' : '')} aria-pressed={on}
                      onClick={() => a.setF({ tags: on ? f.tags.filter((x) => x !== t) : [...f.tags, t] })}>#{t}</button>
                  );
                })}
                <button className="chip" style={{ borderStyle: 'dashed' }} onClick={a.openNewTag}><Icon name="plus" size="sm" />New tag</button>
              </div>
            </div>
            <div className="field span2">
              <label className="label" htmlFor="f-notes">Personal notes</label>
              <textarea id="f-notes" className="input" placeholder="Why do I want to remember this word?" {...text('notes')} />
            </div>
          </div>
        </div>
        <div className="formfoot">
          <button className="btn btn-secondary" onClick={a.formCancel}>Cancel</button>
          <div className="actions">
            <span className="hint kbdhint"><span className="kbd">Ctrl</span> + <span className="kbd">Enter</span> to save</span>
            {libMatch && !mineMatch
              ? <button className="btn btn-primary" onClick={() => void useLibraryWord(libMatch)} disabled={!!usingLib}><Icon name="plus" size="sm" />Save from library</button>
              : <button className="btn btn-primary" onClick={a.save} disabled={s.saving}><Icon name="check" size="sm" />{isEdit ? 'Save Changes' : 'Save Vocabulary'}</button>}
          </div>
        </div>
      </div>
    </>
  );
}
