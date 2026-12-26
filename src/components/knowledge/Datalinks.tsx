/**
 * Datalinks - The Bilateral Autonomy System Database
 *
 * Inspired by Sid Meier's Alpha Centauri Datalinks - an in-game encyclopedia
 * of MillOS field notes: material flow, alarms, maintenance, quality,
 * logistics, and the evidence behind autonomous decisions.
 *
 * Browse all knowledge entries organized by category.
 * Progressive disclosure: list view → card → full article
 */

import { useState, useMemo, useEffect, useRef, type RefObject } from 'react';
import { useShallow } from 'zustand/react/shallow';
import { motion, AnimatePresence } from 'framer-motion';
import {
  X,
  Database,
  Search,
  ChevronRight,
  ChevronDown,
  Handshake,
  HeartHandshake,
  Vote,
  Flower2,
  Sparkles,
  GraduationCap,
  User,
  Sliders,
  BarChart3,
  RefreshCw,
  Network,
  Heart,
  Factory,
  BookOpen,
  Scale,
  Brain,
  Gamepad2,
  Sprout,
  Users,
  Settings,
  Library,
  Wheat,
  Wind,
  Flame,
  Croissant,
  CheckCircle2,
  LucideIcon,
} from 'lucide-react';
import {
  useKnowledgeStore,
  KNOWLEDGE_ENTRIES,
  KnowledgeCategory,
  KnowledgeEntry,
  KnowledgeIcon,
  getCategoryIcon,
  getCategoryLabel,
  getKnowledgeEntries,
} from '../../stores/knowledgeStore';
import { useChronicleStore } from '../../stores/chronicleStore';
import { HISTORY_NOTES } from '../../chronicle/history';
import { useFocusTrap } from '../../hooks/useFocusTrap';
import { useReducedMotion } from '../../hooks/useReducedMotion';
import { formatFixed, useT, useLocale } from '../../i18n';
import { MillSchool, type PracticeBookmark } from './MillSchool';
import { schoolCopy } from './MillSchool.messages';
import { datalinksMessages } from './Datalinks.messages';
import { MILLING_FIELD_CHECK_IDS } from './millingFieldChecks';
import { isSchoolCase, type Case, type SchoolCase } from './caseList';
import { returnToCasePlace } from './caseReturn';
import { searchTexts } from './datalinksSearch';
import { caseOfResult, datalinksTexts } from './datalinksTexts';

// Icon mapping from KnowledgeIcon to Lucide component
const ICON_MAP: Record<KnowledgeIcon, LucideIcon> = {
  handshake: Handshake,
  'heart-handshake': HeartHandshake,
  vote: Vote,
  'flower-2': Flower2,
  sparkles: Sparkles,
  user: User,
  settings: Settings,
  sliders: Sliders,
  'chart-bar': BarChart3,
  'refresh-cw': RefreshCw,
  network: Network,
  heart: Heart,
  factory: Factory,
  'book-open': BookOpen,
  scale: Scale,
  brain: Brain,
  'gamepad-2': Gamepad2,
  sprout: Sprout,
  users: Users,
  cog: Settings,
  library: Library,
  wheat: Wheat,
  wind: Wind,
  flame: Flame,
  croissant: Croissant,
};

import { KnowledgeEntryCard } from './KnowledgeEntryCard';

/** The case a `school:` link asks for. "quality" is the receipts' own name for the bakers' case. */
function requestedCase(requested: string): Case | null {
  if (!requested.startsWith('school:')) return null;
  const id = requested.slice('school:'.length);
  if (id === 'quality') return 'bakers';
  return id === 'dispatch' || isSchoolCase(id) ? id : null;
}

// Render a Lucide icon from its identifier
function KnowledgeIconComponent({ icon, className }: { icon: KnowledgeIcon; className?: string }) {
  const IconComponent = Object.prototype.hasOwnProperty.call(ICON_MAP, icon)
    ? ICON_MAP[icon]
    : undefined;
  if (!IconComponent) return null;
  return <IconComponent className={className} aria-hidden="true" />;
}

interface DatalinksProps {
  isOpen: boolean;
  onClose: () => void;
  requestedEntryId?: string | null;
  onRequestedEntryHandled?: () => void;
}

export function Datalinks({
  isOpen,
  onClose,
  requestedEntryId = null,
  onRequestedEntryHandled,
}: DatalinksProps) {
  const t = useT(datalinksMessages);
  const schoolT = useT(schoolCopy);
  const [school, setSchool] = useState<boolean | Case>(false);
  const [bookmark, setBookmark] = useState<PracticeBookmark | null>(null);
  const locale = useLocale();
  const reducedMotion = useReducedMotion();
  const [audience, setAudience] = useState<'player' | 'developer'>('player');
  const [searchQuery, setSearchQuery] = useState('');
  const [selectedCategory, setSelectedCategory] = useState<KnowledgeCategory | 'all'>('all');
  const [selectedEntry, setSelectedEntry] = useState<KnowledgeEntry | null>(null);
  const [expandedCategories, setExpandedCategories] = useState<Set<KnowledgeCategory>>(
    new Set(['milling', 'principles', 'pioneers', 'systems', 'case-studies'])
  );

  const searchInputRef = useRef<HTMLInputElement>(null);
  const dialogRef = useRef<HTMLDivElement>(null);

  const { isNew, clearNewBadge, markAsRead, readEntries, completedLessons, completedChecks } =
    useKnowledgeStore(
      useShallow((s) => ({
        isNew: s.isNew,
        clearNewBadge: s.clearNewBadge,
        markAsRead: s.markAsRead,
        newEntries: s.newEntries,
        readEntries: s.readEntries,
        completedLessons: s.completedLessons,
        completedChecks: s.completedChecks,
      }))
    );

  // Keep Tab inside the dialog and restore focus on close. Called before the
  // search-focus effect below so that effect runs last and wins initial focus.
  useFocusTrap(dialogRef as RefObject<HTMLElement>, isOpen, onClose);
  // After the trap has handed focus back: a case opened from an alarm or a
  // record returns to that row even when its button was drawn again meanwhile.
  useEffect(() => {
    if (!isOpen) returnToCasePlace();
  }, [isOpen]);

  // Move focus into the dialog when it OPENS. Keyed on isOpen ONLY — keying on
  // onClose (an unmemoized inline arrow from the parent) would re-run this on
  // every parent re-render and steal focus back to the search box mid-interaction.
  useEffect(() => {
    if (!isOpen || requestedEntryId) {
      if (!isOpen || !requestedEntryId?.startsWith('school:')) setSchool(false);
      return;
    }
    if (!school) searchInputRef.current?.focus();
  }, [isOpen, requestedEntryId, school]);

  useEffect(() => {
    if (!isOpen || !requestedEntryId) return;
    const requested = requestedCase(requestedEntryId);
    if (requested) {
      setSchool(requested);
      onRequestedEntryHandled?.();
      return;
    }
    const entry = KNOWLEDGE_ENTRIES.find((candidate) => candidate.id === requestedEntryId);
    const allowed =
      entry &&
      (entry.unlockCondition.type === 'always' ||
        useKnowledgeStore.getState().unlockedEntries.has(entry.id));
    if (entry && allowed) {
      focusAfterSelection.current = { card: true };
      setAudience(entry.audience ?? 'player');
      setSelectedCategory('all');
      setSearchQuery('');
      setSelectedEntry(entry);
      markAsRead(entry.id);
      clearNewBadge(entry.id);
      useChronicleStore.getState().readNote(entry.id);
    } else {
      searchInputRef.current?.focus();
    }
    onRequestedEntryHandled?.();
  }, [isOpen, requestedEntryId, markAsRead, clearNewBadge, onRequestedEntryHandled]);

  // Close on Escape even when focus has left the dialog (e.g. after a click on
  // a non-focusable area). Inside the dialog useFocusTrap handles Escape and
  // marks the event handled, so this does not close twice.
  useEffect(() => {
    if (!isOpen) return;
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && !e.defaultPrevented && !e.isComposing && e.keyCode !== 229) {
        // Marked handled, or the phone sheet underneath would close as well.
        e.preventDefault();
        onClose();
      }
    };
    document.addEventListener('keydown', handleKeyDown);
    return () => {
      document.removeEventListener('keydown', handleKeyDown);
    };
  }, [isOpen, onClose]);

  // Chronicle history notes stay hidden until a live event unlocks them.
  const unlockedEntries = useKnowledgeStore((state) => state.unlockedEntries);
  const visibleEntries = useMemo(
    () =>
      getKnowledgeEntries(audience).filter(
        (entry) => entry.unlockCondition.type === 'always' || unlockedEntries.has(entry.id)
      ),
    [audience, unlockedEntries]
  );

  const filteredEntries = useMemo(
    () =>
      visibleEntries.filter(
        (entry) => selectedCategory === 'all' || entry.category === selectedCategory
      ),
    [visibleEntries, selectedCategory]
  );

  // Best first, across categories. Only what the list may show is searched, so
  // a locked note is neither found nor counted. Mill School's cases belong to
  // the operating guide and to no category.
  const searching = searchQuery.trim() !== '';
  const results = useMemo(() => {
    if (!searching) return [];
    const entries = new Map(filteredEntries.map((entry) => [entry.id, entry]));
    const withCases = audience === 'player' && selectedCategory === 'all';
    return searchTexts(
      datalinksTexts(locale),
      searchQuery,
      locale,
      (id) => entries.has(id) || (withCases && caseOfResult(id) !== null)
    ).map((id): KnowledgeEntry | SchoolCase => entries.get(id) ?? caseOfResult(id)!);
  }, [searching, searchQuery, filteredEntries, audience, selectedCategory, locale]);

  // Group entries by category
  const entriesByCategory = useMemo(() => {
    const groups: Record<KnowledgeCategory, KnowledgeEntry[]> = {
      milling: [],
      principles: [],
      pioneers: [],
      systems: [],
      'case-studies': [],
    };

    filteredEntries.forEach((entry) => {
      if (Object.prototype.hasOwnProperty.call(groups, entry.category)) {
        groups[entry.category].push(entry);
      }
    });

    return groups;
  }, [filteredEntries]);

  const toggleCategory = (category: KnowledgeCategory) => {
    setExpandedCategories((prev) => {
      const next = new Set(prev);
      if (next.has(category)) {
        next.delete(category);
      } else {
        next.add(category);
      }
      return next;
    });
  };

  const handleEntryClick = (entry: KnowledgeEntry) => {
    focusAfterSelection.current = { picked: entry.id };
    setSelectedEntry(entry);
    markAsRead(entry.id);
    clearNewBadge(entry.id);
    useChronicleStore.getState().readNote(entry.id);
  };

  // Back and a related link each unmount the button pressed. The focus trap
  // listens on the dialog, so focus left on <body> let Tab walk out of it.
  // Back lands on the entry in the list; a related link on the new article.
  // Picking an entry keeps focus in the list unless the list has hidden (a
  // phone shows the article in its place), when the article takes it.
  const focusAfterSelection = useRef<
    { card: true } | { entryId: string } | { picked: string } | null
  >(null);
  useEffect(() => {
    const target = focusAfterSelection.current;
    focusAfterSelection.current = null;
    const dialog = dialogRef.current;
    if (!target || !dialog) return;
    const backButton = () => dialog.querySelector<HTMLElement>('[data-entry-card-back]');
    if ('card' in target) {
      backButton()?.focus();
      return;
    }
    const wanted = 'picked' in target ? target.picked : target.entryId;
    const entryButton = [...dialog.querySelectorAll<HTMLElement>('[data-entry-id]')].find(
      (button) => button.dataset.entryId === wanted
    );
    if ('picked' in target) {
      if (!entryButton || entryButton.getClientRects().length === 0) backButton()?.focus();
      return;
    }
    (entryButton ?? searchInputRef.current)?.focus();
  }, [selectedEntry]);

  const categories: KnowledgeCategory[] = [
    'milling',
    'principles',
    'pioneers',
    'systems',
    'case-studies',
  ];
  const openNotes = HISTORY_NOTES.filter((note) => unlockedEntries.has(note.id)).length;

  const entryRow = (entry: KnowledgeEntry) => {
    const isNewEntry = isNew(entry.id);
    const isReadEntry = readEntries.has(entry.id);
    const isSelected = selectedEntry?.id === entry.id;

    return (
      <button
        type="button"
        key={entry.id}
        data-entry-id={entry.id}
        onClick={() => handleEntryClick(entry)}
        aria-current={isSelected ? 'true' : undefined}
        className={`w-full min-h-11 flex items-center gap-3 px-6 py-2.5 text-left transition-colors motion-reduce:transition-none focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-cyan-400 ${
          isSelected
            ? 'bg-cyan-400/14 border-l-2 border-cyan-300'
            : 'hover:bg-white/[0.05] border-l-2 border-transparent'
        }`}
      >
        <KnowledgeIconComponent icon={entry.icon} className="w-4 h-4 text-slate-400" />
        <div className="flex-1 min-w-0">
          <div className="flex items-center gap-2">
            {/* Wraps: truncated, the Portuguese "O que um padeiro precisa da
                farinha" lost its end. */}
            <span className="min-w-0 break-words text-sm text-slate-200">{entry.title}</span>
            {isNewEntry && (
              <span className="px-1.5 py-0.5 text-[0.6875rem] font-semibold bg-white/20 text-white rounded">
                {t('newBadge')}
              </span>
            )}
            {!isNewEntry && isReadEntry && (
              <CheckCircle2
                className="ml-auto h-3.5 w-3.5 shrink-0 text-emerald-400"
                aria-hidden="true"
              />
            )}
          </div>
        </div>
      </button>
    );
  };

  const caseRow = (id: SchoolCase) => (
    <button
      type="button"
      key={id}
      data-case-id={id}
      aria-label={`${schoolT('school')}: ${schoolT(id)}`}
      onClick={() => setSchool(id)}
      className="w-full min-h-11 flex items-center gap-3 border-l-2 border-transparent px-6 py-2.5 text-left transition-colors hover:bg-white/[0.05] motion-reduce:transition-none focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-cyan-400"
    >
      <GraduationCap className="h-4 w-4 shrink-0 text-cyan-300" aria-hidden="true" />
      <span className="min-w-0 flex-1 break-words text-sm text-slate-200">{schoolT(id)}</span>
      {completedChecks.has('school:' + id) && (
        <CheckCircle2 className="h-3.5 w-3.5 shrink-0 text-emerald-400" aria-hidden="true" />
      )}
    </button>
  );

  const audienceEntryCount = visibleEntries.length;
  const readCount = visibleEntries.filter((entry) => readEntries.has(entry.id)).length;
  const totalCutaways = 6;
  const completedCutaways = Math.min(totalCutaways, completedLessons.size);
  const totalChecks = MILLING_FIELD_CHECK_IDS.length;
  const passedChecks = MILLING_FIELD_CHECK_IDS.filter((id) => completedChecks.has(id)).length;

  return (
    <AnimatePresence>
      {isOpen && (
        <motion.div
          key="datalinks-backdrop"
          initial={reducedMotion ? false : { opacity: 0 }}
          animate={{ opacity: 1 }}
          exit={{ opacity: 0 }}
          transition={{ duration: reducedMotion ? 0 : 0.15 }}
          // z-[1000], as the app's other modals: at z-50 the stop banner and
          // guidance (z-[60]) drew over the dialog's header and entry list.
          className="fixed inset-0 z-[1000] flex items-center justify-center bg-[#030b14]/70 backdrop-blur-sm pointer-events-auto"
          onClick={onClose}
        >
          <motion.div
            key="datalinks-modal"
            ref={dialogRef}
            role="dialog"
            aria-modal="true"
            aria-labelledby="datalinks-title"
            initial={reducedMotion ? false : { scale: 0.9, opacity: 0, y: 20 }}
            animate={{ scale: 1, opacity: 1, y: 0 }}
            exit={reducedMotion ? { opacity: 0 } : { scale: 0.9, opacity: 0, y: 20 }}
            transition={
              reducedMotion ? { duration: 0 } : { type: 'spring', damping: 25, stiffness: 300 }
            }
            className="relative flex min-h-0 w-[900px] max-w-[95vw] h-[700px] max-h-[90dvh] flex-col millos-glass millos-glass-thick rounded-2xl border-cyan-300/25 shadow-2xl overflow-hidden"
            onClick={(e) => e.stopPropagation()}
          >
            {/* Header */}
            <div className="flex shrink-0 items-center justify-between gap-2 px-3 py-3 sm:px-6 sm:py-4 border-b border-cyan-200/15 bg-gradient-to-r from-cyan-400/[0.06] to-transparent">
              <div className="flex min-w-0 items-center gap-3">
                <span className="rounded-xl border border-cyan-300/25 bg-cyan-400/12 p-2">
                  <Database className="w-5 h-5 text-cyan-300" aria-hidden="true" />
                </span>
                <h2
                  id="datalinks-title"
                  className="text-xl font-semibold tracking-[-0.02em] text-white"
                >
                  {t('title')}
                </h2>
                <span className="millos-well hidden shrink-0 px-2.5 py-0.5 text-xs rounded-full text-slate-200 tabular-nums sm:inline">
                  {t('entryCount', {
                    count: formatFixed(audienceEntryCount, 0),
                    n: audienceEntryCount,
                  })}
                </span>
                {audience === 'player' && (
                  <>
                    <span
                      data-testid="datalinks-read-progress"
                      className="hidden shrink-0 rounded-full bg-cyan-950/70 border border-cyan-500/30 px-2 py-0.5 text-xs text-cyan-200 tabular-nums sm:inline"
                    >
                      {t('readProgress', {
                        read: formatFixed(readCount, 0),
                        total: formatFixed(audienceEntryCount, 0),
                      })}
                    </span>
                    <span
                      data-testid="datalinks-cutaway-progress"
                      className="hidden shrink-0 rounded-full bg-emerald-950/70 border border-emerald-500/30 px-2 py-0.5 text-xs text-emerald-200 tabular-nums md:inline"
                    >
                      {t('cutawayProgress', {
                        done: formatFixed(completedCutaways, 0),
                        total: formatFixed(totalCutaways, 0),
                      })}
                    </span>
                    <span
                      data-testid="datalinks-checks-progress"
                      className="hidden shrink-0 rounded-full bg-amber-950/70 border border-amber-500/30 px-2 py-0.5 text-xs text-amber-200 tabular-nums lg:inline"
                    >
                      {t('checksProgress', {
                        done: formatFixed(passedChecks, 0),
                        total: formatFixed(totalChecks, 0),
                      })}
                    </span>
                  </>
                )}
              </div>
              <button
                type="button"
                onClick={onClose}
                aria-label={t('close')}
                className="shrink-0 min-h-11 min-w-11 flex items-center justify-center rounded-xl hover:bg-white/10 transition-colors motion-reduce:transition-none focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-cyan-400"
              >
                <X className="w-5 h-5 text-slate-300" aria-hidden="true" />
              </button>
            </div>

            <div
              role="group"
              aria-label={t('guideSection')}
              className="flex shrink-0 flex-wrap gap-2 border-b border-cyan-200/15 bg-[#040e17]/40 px-3 py-2 sm:px-4"
            >
              {(['player', 'developer'] as const).map((section) => (
                <button
                  key={section}
                  type="button"
                  aria-pressed={!school && audience === section}
                  className={`min-h-11 rounded-xl px-3.5 py-2 text-xs font-semibold transition-colors motion-reduce:transition-none focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-cyan-400 ${
                    !school && audience === section
                      ? 'border border-cyan-300/35 bg-cyan-400/18 text-cyan-100'
                      : 'border border-transparent text-slate-300 hover:bg-white/[0.06] hover:text-white'
                  }`}
                  onClick={() => {
                    setSchool(false);
                    setAudience(section);
                    setSelectedEntry(null);
                    setSelectedCategory('all');
                  }}
                >
                  {section === 'player' ? t('operatingGuide') : t('developerReference')}
                </button>
              ))}
              <button
                type="button"
                aria-pressed={Boolean(school)}
                onClick={() => setSchool(true)}
                className="min-h-11 rounded-xl px-3 py-2 text-xs font-semibold text-cyan-200 hover:bg-cyan-400/10 focus-visible:ring-2 focus-visible:ring-cyan-400 aria-pressed:bg-cyan-400/20"
              >
                {schoolT('school')}
              </button>
            </div>
            {school && (
              <MillSchool
                key={String(school)}
                initialCase={school === true ? undefined : school}
                bookmark={bookmark}
                onBookmark={setBookmark}
                onReturn={onClose}
                openNote={(id) => {
                  const entry = KNOWLEDGE_ENTRIES.find(
                    (e) => e.id === id && e.unlockCondition.type === 'always'
                  );
                  if (!entry) return;
                  setSchool(false);
                  setAudience('player');
                  setSelectedCategory('all');
                  setSearchQuery('');
                  handleEntryClick(entry);
                  focusAfterSelection.current = { card: true };
                }}
              />
            )}
            <div className={school ? 'hidden' : 'flex min-h-0 flex-1'}>
              {/* Sidebar - Entry List. On a short screen (a landscape phone)
                  the whole column scrolls: the wrapped chips left the list no
                  room for a single entry. */}
              <div
                className={`${selectedEntry ? 'hidden sm:flex' : 'flex'} min-h-0 w-full shrink-0 border-r border-cyan-200/15 flex-col sm:w-80 overscroll-contain [@media(max-height:480px)]:overflow-y-auto`}
              >
                {/* Search */}
                <div className="p-4 border-b border-cyan-200/15">
                  <div className="relative">
                    <Search
                      aria-hidden="true"
                      className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-slate-400"
                    />
                    <input
                      ref={searchInputRef}
                      type="text"
                      placeholder={t('searchPlaceholder')}
                      aria-label={t('searchLabel')}
                      value={searchQuery}
                      onChange={(e) => setSearchQuery(e.target.value)}
                      className="millos-well min-h-11 w-full pl-10 pr-4 py-2 rounded-xl text-sm text-white placeholder-slate-400 focus:outline-none focus:border-cyan-400 focus-visible:ring-2 focus-visible:ring-cyan-400"
                    />
                  </div>
                </div>

                {/* Category filters. They wrap: as a scrolling row the sixth
                    category cut the third chip mid-word ("Operatin"). */}
                <div className="flex flex-wrap gap-1.5 px-4 py-2.5 border-b border-cyan-200/15">
                  <button
                    type="button"
                    onClick={() => setSelectedCategory('all')}
                    aria-pressed={selectedCategory === 'all'}
                    className={`min-h-11 min-w-11 px-3 py-1 text-xs rounded-full whitespace-nowrap transition-colors motion-reduce:transition-none focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-cyan-400 ${
                      selectedCategory === 'all'
                        ? 'border border-cyan-300/35 bg-cyan-400/18 text-cyan-100 font-semibold'
                        : 'millos-well text-slate-300 hover:border-cyan-200/25 hover:text-white'
                    }`}
                  >
                    {t('all')}
                  </button>
                  {categories.map((cat) => (
                    <button
                      key={cat}
                      type="button"
                      onClick={() => setSelectedCategory(cat)}
                      aria-pressed={selectedCategory === cat}
                      className={`min-h-11 min-w-11 flex items-center justify-center gap-1.5 px-3 py-1 text-xs rounded-full whitespace-nowrap transition-colors motion-reduce:transition-none focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-cyan-400 ${
                        selectedCategory === cat
                          ? 'border border-cyan-300/35 bg-cyan-400/18 text-cyan-100 font-semibold'
                          : 'millos-well text-slate-300 hover:border-cyan-200/25 hover:text-white'
                      }`}
                    >
                      <KnowledgeIconComponent icon={getCategoryIcon(cat)} className="w-3 h-3" />
                      {getCategoryLabel(cat)}
                    </button>
                  ))}
                </div>

                {/* Entry List */}
                <div className="flex-1 overflow-y-auto overscroll-contain [@media(max-height:480px)]:flex-none [@media(max-height:480px)]:overflow-visible">
                  {searching && results.length > 0 && (
                    <p role="status" className="sr-only">
                      {t('results', { count: formatFixed(results.length, 0), n: results.length })}
                    </p>
                  )}
                  {results.map((hit) => (typeof hit === 'string' ? caseRow(hit) : entryRow(hit)))}
                  {!searching && audience === 'player' && (
                    <p
                      data-testid="datalinks-chronicle-notes"
                      className="border-b border-cyan-200/10 px-4 py-2 text-xs tabular-nums text-slate-300"
                    >
                      {t('chronicleNotes', {
                        open: formatFixed(openNotes, 0),
                        total: formatFixed(HISTORY_NOTES.length, 0),
                      })}
                    </p>
                  )}
                  {(searching ? [] : categories).map((category) => {
                    const entries = entriesByCategory[category];
                    if (entries.length === 0) return null;

                    const isExpanded = expandedCategories.has(category);

                    return (
                      <div key={category} className="border-b border-cyan-200/10">
                        <button
                          type="button"
                          onClick={() => toggleCategory(category)}
                          aria-expanded={isExpanded}
                          className="w-full min-h-11 flex items-center gap-2 px-4 py-3 hover:bg-white/[0.05] transition-colors motion-reduce:transition-none focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-cyan-400"
                        >
                          {isExpanded ? (
                            <ChevronDown className="w-4 h-4 text-slate-400" aria-hidden="true" />
                          ) : (
                            <ChevronRight className="w-4 h-4 text-slate-400" aria-hidden="true" />
                          )}
                          <KnowledgeIconComponent
                            icon={getCategoryIcon(category)}
                            className="w-4 h-4 text-slate-400"
                          />
                          <span className="font-medium text-slate-200">
                            {getCategoryLabel(category)}
                          </span>
                          <span className="ml-auto text-xs text-slate-300 tabular-nums">
                            {entries.length}
                          </span>
                        </button>

                        {isExpanded && <div>{entries.map(entryRow)}</div>}
                      </div>
                    );
                  })}

                  {(searching ? results : filteredEntries).length === 0 && (
                    <div
                      role="status"
                      className="flex flex-col items-center justify-center text-center px-6 py-12"
                    >
                      <Search className="w-10 h-10 text-slate-700 mb-4" aria-hidden="true" />
                      <p className="text-sm text-slate-300 mb-1">
                        {searching
                          ? t('noMatch', { query: searchQuery })
                          : t('noEntriesInCategory')}
                      </p>
                      {searching && (
                        <button
                          type="button"
                          onClick={() => {
                            setSearchQuery('');
                            // This button unmounts with the message it clears;
                            // keep focus in the dialog, where typing resumes.
                            searchInputRef.current?.focus();
                          }}
                          className="mt-3 min-h-11 px-3 py-1.5 text-xs rounded-full bg-slate-700 text-slate-200 hover:bg-slate-600 transition-colors motion-reduce:transition-none focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-cyan-400"
                        >
                          {t('clearSearch')}
                        </button>
                      )}
                    </div>
                  )}
                </div>
              </div>

              {/* Main Content - Entry Detail */}
              <div
                className={`${selectedEntry ? 'block' : 'hidden sm:block'} min-w-0 flex-1 overflow-y-auto overscroll-contain`}
              >
                {selectedEntry ? (
                  <KnowledgeEntryCard
                    key={selectedEntry.id}
                    entry={selectedEntry}
                    onClose={() => {
                      focusAfterSelection.current = { entryId: selectedEntry.id };
                      setSelectedEntry(null);
                    }}
                    onCloseModal={onClose}
                    onNavigate={(entryId) => {
                      const entry = KNOWLEDGE_ENTRIES.find((e) => e.id === entryId);
                      if (entry) {
                        focusAfterSelection.current = { card: true };
                        setAudience(entry.audience ?? 'player');
                        setSelectedEntry(entry);
                        markAsRead(entry.id);
                        clearNewBadge(entry.id);
                        useChronicleStore.getState().readNote(entry.id);
                      }
                    }}
                  />
                ) : (
                  <div className="h-full flex flex-col items-center justify-center text-center p-8">
                    <Database className="w-16 h-16 text-slate-700 mb-6" aria-hidden="true" />
                    <h3 className="text-lg font-medium text-slate-300 tracking-wide">
                      {t('welcome')}
                    </h3>
                  </div>
                )}
              </div>
            </div>
          </motion.div>
        </motion.div>
      )}
    </AnimatePresence>
  );
}
