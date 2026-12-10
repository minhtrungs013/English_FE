import { useEffect, useState } from 'react';
import { useWB, type Route } from '../state/WordbookContext';
import { getStats } from '../state/selectors';
import { api, type LibraryWord } from '../lib/api';
import type { IconName } from '../lib/icons';
import { SaveButton, TopicBadge } from '../pages/Library';
import { Icon, LevelBadge, NavIcon } from './ui';
import { isDuoStyle } from '../lib/appStyle';
import { askAi } from '../lib/askAi';
import { NotificationBell } from './Notifications';

function useInitial() {
  const { s } = useWB();
  return (s.settings.name || '?').trim().charAt(0).toUpperCase() || '?';
}

const isVocabish = (r: Route) => r === 'vocab' || r === 'new' || r === 'detail' || r === 'edit';
const isCoursish = (r: Route) => r === 'courses' || r === 'course' || r === 'courseEdit' || r === 'courseStudy';
// Pages under Practice (the Practice nav item stays highlighted).
const isDictationish = (r: Route) => r === 'dictation' || r === 'dictationPractice' || r === 'writeSentence' || r === 'translate' || r === 'mistakes';
const isGrammarish = (r: Route) => r === 'grammar' || r === 'grammarLesson' || r === 'grammarPractice';

export function Sidebar() {
  const { s, a } = useWB();
  const initial = useInitial();
  const { due } = getStats(s.words);
  const duo = isDuoStyle(s.settings.style || 'classic');
  const nav: { id: Route; label: string; icon: IconName; go: () => void; sub?: boolean }[] = [
    { id: 'dashboard', label: 'Dashboard', icon: 'grid', go: () => a.go('dashboard') },
    { id: 'library', label: 'Library', icon: 'globe', go: () => a.go('library', { libraryQ: '' }) },
    { id: 'courses', label: 'Courses', icon: 'cap', go: () => a.go('courses') },
    { id: 'vocab', label: 'My Vocabulary', icon: 'book', go: () => a.go('vocab') },
    { id: 'phrases', label: 'Phrases', icon: 'chat', go: () => a.go('phrases', { sel: null }) },
    { id: 'review', label: 'Review', icon: 'refresh', go: a.startDue, sub: due > 0 },
    { id: 'practice', label: 'Practice', icon: 'pen', go: () => a.go('practice') },
    { id: 'grammar', label: 'Grammar', icon: 'type', go: () => a.openGrammar() },
    { id: 'categories', label: 'Categories', icon: 'folder', go: () => a.go('categories') },
    { id: 'tags', label: 'Tags', icon: 'tag', go: () => a.go('tags') },
    ...(s.role === 'admin' ? [{ id: 'admin' as Route, label: 'Admin', icon: 'lock' as IconName, go: () => a.go('admin') }] : [])
  ];
  return (
    <aside className="side">
      <div className="brand">
        <span className="logo"><Icon name="book" /></span>
        <span className="brandname">Wordbook</span>
      </div>
      <nav className="nav" aria-label="Main">
        {nav.map((n) => (
          <div key={n.id} style={{ display: 'contents' }}>
            <button className={'navitem' + (n.id === s.route || (n.id === 'vocab' && isVocabish(s.route)) || (n.id === 'courses' && isCoursish(s.route)) || (n.id === 'grammar' && isGrammarish(s.route)) || (n.id === 'phrases' && (s.route === 'phrasePractice' || s.route === 'roleplay')) || (n.id === 'practice' && isDictationish(s.route)) ? ' on' : '')} onClick={n.go} aria-label={n.label} title={n.label}>
              <NavIcon name={n.icon} duo={duo} />
              <span className="navlabel">{n.label}</span>
            </button>
            {n.sub && (
              <button className="navitem subitem" onClick={n.go}>
                <span className="navlabel">Due today</span>
                <span className="count">{due}</span>
              </button>
            )}
          </div>
        ))}
      </nav>
      <div className="side-foot">
        <button className={'navitem' + (s.route === 'settings' ? ' on' : '')} onClick={() => a.go('settings')} aria-label="Settings" title="Settings">
          <NavIcon name="sliders" duo={duo} /><span className="navlabel">Settings</span>
        </button>
        <button className="navitem" onClick={() => a.logout()} aria-label="Log out" title="Log out">
          <Icon name="logout" /><span className="navlabel">Log out</span>
        </button>
        <div className="me">
          <span className="avatar">{initial}</span>
          <div className="me-info">
            <span className="me-name">{s.settings.name}</span>
            <span className="me-mail">{s.settings.email}</span>
          </div>
        </div>
      </div>
    </aside>
  );
}

/**
 * Header search: shows matches from my words and, below, library words I don't have yet
 * (with a Save button), so a word can be found even before it's in my collection.
 */
function HeaderSearch() {
  const { s, a } = useWB();
  const [q, setQ] = useState('');
  const [res, setRes] = useState<{ term: string; items: LibraryWord[]; total: number } | null>(null);
  const [libLoading, setLibLoading] = useState(false);
  const term = q.trim().toLowerCase();
  const open = s.menu === 'search' && !!term;
  // Only show library results for what's typed now (not the previous search).
  const lib = res && res.term === term ? res : null;
  const searching = libLoading || (!!term && !lib);

  // Search the library once typing pauses.
  useEffect(() => {
    if (!term) return;
    let alive = true;
    const t = setTimeout(() => {
      setLibLoading(true);
      api.library({ q: term, limit: 12 })
        .then((r) => { if (alive) setRes({ term, items: r.items, total: r.total }); })
        .catch(() => { if (alive) setRes({ term, items: [], total: 0 }); })
        .finally(() => { if (alive) setLibLoading(false); });
    }, 300);
    return () => { alive = false; clearTimeout(t); };
  }, [term]);

  const matches = term
    ? s.words.filter((w) => [w.word, w.meaning, w.vi, w.tags.join(' ')].join(' ').toLowerCase().includes(term))
      .sort((x, y) => Number(!x.word.toLowerCase().startsWith(term)) - Number(!y.word.toLowerCase().startsWith(term)) || x.word.localeCompare(y.word))
    : [];
  const mine = new Set(s.words.map((w) => w.word.toLowerCase()));
  const fromLib = (lib?.items ?? []).filter((w) => !mine.has(w.word.toLowerCase())).slice(0, 5);

  const close = () => a.setMenu(null);
  const seeMine = () => { close(); a.showWordsWith({ q: q.trim() }); };
  const seeLibrary = () => { close(); a.go('library', { libraryQ: q.trim() }); };

  return (
    <div className="topsearch">
      <span className="inicon"><Icon name="search" size="sm" /></span>
      <input
        className="input withicon" type="search" placeholder="Search my words and the library…" value={q}
        aria-label="Search my words and the library" aria-expanded={open} aria-controls="header-search-results" autoComplete="off"
        onChange={(e) => { setQ(e.target.value); a.setMenu('search'); }}
        onFocus={() => { if (term) a.setMenu('search'); }}
        onKeyDown={(e) => {
          if (e.key === 'Escape') close();
          else if (e.key === 'Enter' && term) { e.preventDefault(); if (matches.length) seeMine(); else seeLibrary(); }
        }}
      />
      {open && (
        <div className="searchdrop" id="header-search-results" role="region" aria-label="Search results">
          <div className="sd-h"><span>My words</span>{matches.length > 0 && <span>{matches.length}</span>}</div>
          {matches.length ? matches.slice(0, 5).map((w) => (
            <button key={w.id} className="sd-row sd-btn" onClick={() => { close(); a.go('detail', { sel: w.id }); }}>
              <span className="sd-main"><span className="sd-word">{w.word}</span><span className="sd-vi">{w.vi || w.meaning}</span></span>
              <LevelBadge level={w.level} />
            </button>
          )) : <div className="sd-empty">None of your words match “{q.trim()}”.</div>}
          {matches.length > 5 && <button className="sd-more" onClick={seeMine}>See all {matches.length} in My Vocabulary<Icon name="right" size="sm" /></button>}

          <div className="sd-h" style={{ marginTop: 6 }}><span>From the library</span>{searching && <span className="spin" aria-label="Searching" />}</div>
          {fromLib.length ? fromLib.map((w) => (
            <div key={w.id} className="sd-row">
              <button className="sd-main sd-btn" onClick={seeLibrary} title="Open in the library">
                <span className="sd-word">{w.word}</span><span className="sd-vi">{w.vi || w.meaning}</span>
              </button>
              <TopicBadge topic={w.topic} />
              <SaveButton w={w} small />
            </div>
          )) : !searching && <div className="sd-empty">{lib && lib.total > 0 ? 'You already have every library match.' : 'No library words match.'}</div>}
          {!searching && lib && lib.total === 0 && (
            <button className="sd-more sd-ai" onClick={() => { askAi(q); close(); }}><Icon name="sparkle" size="sm" />Hỏi AI về “{q.trim()}”<Icon name="right" size="sm" /></button>
          )}
          {lib && lib.total > 0 && <button className="sd-more" onClick={seeLibrary}>Search the library for “{q.trim()}” ({lib.total})<Icon name="right" size="sm" /></button>}
        </div>
      )}
    </div>
  );
}

export function Topbar() {
  const { s, a } = useWB();
  const initial = useInitial();
  return (
    <header className="top">
      <button className="iconbtn railtoggle desk-only" onClick={() => a.set({ rail: !s.rail })} aria-label="Toggle sidebar">
        <Icon name="menu" />
      </button>
      <div className="top-brand">
        <span className="logo"><Icon name="book" /></span>
        <span className="brandname">Wordbook</span>
      </div>
      <HeaderSearch />
      <div className="spacer" />
      <NotificationBell />
      <div style={{ position: 'relative' }}>
        <button className="avbtn" onClick={() => a.set({ account: !s.account, notif: false, menu: null })} aria-label="Account menu" aria-expanded={s.account}>
          <span className="avatar">{initial}</span>
        </button>
        {s.account && (
          <div className="menu right" style={{ minWidth: 230 }}>
            <div className="me" style={{ padding: '8px 10px 10px' }}>
              <span className="avatar">{initial}</span>
              <div className="me-info"><span className="me-name">{s.settings.name}</span><span className="me-mail">{s.settings.email}</span></div>
            </div>
            <div className="msep" />
            <button className="mitem mob-only" onClick={() => a.go('library', { libraryQ: '' })}><Icon name="globe" size="sm" />Library</button>
            <button className="mitem mob-only" onClick={() => a.go('courses')}><Icon name="cap" size="sm" />Courses</button>
            <button className={'mitem mob-only' + (s.route === 'phrases' || s.route === 'phrasePractice' || s.route === 'roleplay' ? ' on' : '')} onClick={() => a.go('phrases', { sel: null })}><Icon name="chat" size="sm" />Phrases</button>
            <button className={'mitem mob-only' + (isGrammarish(s.route) ? ' on' : '')} onClick={() => a.openGrammar()}><Icon name="type" size="sm" />Grammar</button>
            <button className="mitem mob-only" onClick={() => a.go('categories')}><Icon name="folder" size="sm" />Categories</button>
            <button className="mitem mob-only" onClick={() => a.go('tags')}><Icon name="tag" size="sm" />Tags</button>
            {s.role === 'admin' && <button className={'mitem' + (s.route === 'admin' ? ' on' : '')} onClick={() => a.go('admin')}><Icon name="lock" size="sm" />Admin</button>}
            <button className={'mitem' + (s.route === 'notifications' ? ' on' : '')} onClick={() => a.go('notifications')}>
              <Icon name="bell" size="sm" /><span className="grow">Notifications</span>{s.unread > 0 && <span className="count">{s.unread > 9 ? '9+' : s.unread}</span>}
            </button>
            <button className="mitem" onClick={() => a.go('settings', { settingsTab: 'account' })}><Icon name="sliders" size="sm" />Settings</button>
            <div className="msep" />
            <button className="mitem danger" onClick={() => a.logout()}>
              <Icon name="logout" size="sm" />Log out
            </button>
          </div>
        )}
      </div>
    </header>
  );
}

export function BottomNav() {
  const { s, a } = useWB();
  const duo = isDuoStyle(s.settings.style || 'classic');
  const cls = (id: Route) => 'bitem' + (id === s.route || (id === 'vocab' && isVocabish(s.route)) || (id === 'practice' && isDictationish(s.route)) ? ' on' : '');
  return (
    <nav className="bnav" aria-label="Mobile">
      <button className={cls('dashboard')} onClick={() => a.go('dashboard')}><NavIcon name="grid" duo={duo} />Home</button>
      <button className={cls('vocab')} onClick={() => a.go('vocab')}><NavIcon name="book" duo={duo} />Words</button>
      <button className="badd" onClick={a.goNew} aria-label="Add vocabulary"><Icon name="plus" size="lg" /></button>
      <button className={cls('review')} onClick={a.startDue}><NavIcon name="refresh" duo={duo} />Review</button>
      <button className={cls('practice')} onClick={() => a.go('practice')}><NavIcon name="pen" duo={duo} />Practice</button>
    </nav>
  );
}
