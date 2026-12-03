/**
 * KnowledgeEntryCard - Full entry display with progressive disclosure
 *
 * Shows: icon, title, quote, brief, full article
 * Lists where to see each topic in the simulation, and links to related entries
 */

import { useShallow } from 'zustand/react/shallow';
import {
  Quote,
  Link2,
  ArrowLeft,
  Handshake,
  HeartHandshake,
  Vote,
  Flower2,
  Sparkles,
  User,
  Settings,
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
  Library,
  Wheat,
  Wind,
  Flame,
  Croissant,
  Eye,
  LucideIcon,
} from 'lucide-react';
import {
  KnowledgeEntry,
  KnowledgeIcon,
  getCategoryLabel,
  useKnowledgeStore,
} from '../../stores/knowledgeStore';
import { useT } from '../../i18n';
import { knowledgeEntryCardMessages } from './KnowledgeEntryCard.messages';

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

// Render a Lucide icon from its identifier
function KnowledgeIconComponent({ icon, className }: { icon: KnowledgeIcon; className?: string }) {
  const IconComponent = Object.prototype.hasOwnProperty.call(ICON_MAP, icon)
    ? ICON_MAP[icon]
    : undefined;
  if (!IconComponent) return null;
  return <IconComponent className={className} aria-hidden="true" />;
}

interface KnowledgeEntryCardProps {
  entry: KnowledgeEntry;
  onClose: () => void;
  onNavigate?: (entryId: string) => void;
}

export function KnowledgeEntryCard({ entry, onClose, onNavigate }: KnowledgeEntryCardProps) {
  const t = useT(knowledgeEntryCardMessages);
  const { getEntry, isUnlocked } = useKnowledgeStore(
    useShallow((s) => ({
      getEntry: s.getEntry,
      isUnlocked: s.isUnlocked,
      unlockedEntries: s.unlockedEntries,
    }))
  );

  // Convert markdown-like formatting to JSX
  const formatArticle = (text: string) => {
    const lines = text.split('\n');
    const elements: React.ReactNode[] = [];
    let inTable = false;
    let tableRows: string[][] = [];
    // Buffer for consecutive list items so each run gets a proper <ul>/<ol> parent
    let listType: 'ul' | 'ol' | null = null;
    let listItems: React.ReactNode[] = [];

    // Wrap any buffered list items in their list parent before emitting other content
    const flushList = (keyHint: string | number) => {
      if (listType === null || listItems.length === 0) {
        listType = null;
        listItems = [];
        return;
      }
      if (listType === 'ol') {
        elements.push(
          <ol key={`list-${keyHint}`} className="list-decimal ml-8 mb-3 space-y-1">
            {listItems}
          </ol>
        );
      } else {
        elements.push(
          <ul key={`list-${keyHint}`} className="list-disc ml-8 mb-3 space-y-1">
            {listItems}
          </ul>
        );
      }
      listType = null;
      listItems = [];
    };

    // Emit the buffered table (used both when a non-table line ends a table AND
    // at end-of-article, so a table that is the final block isn't dropped).
    const flushTable = (keyHint: string | number) => {
      if (!inTable || tableRows.length === 0) {
        inTable = false;
        tableRows = [];
        return;
      }
      elements.push(
        <div key={`table-${keyHint}`} className="my-4 overflow-x-auto">
          <table className="w-full text-sm border-collapse" aria-label={entry.title}>
            <thead>
              <tr className="border-b border-slate-700">
                {tableRows[0]?.map((cell, i) => (
                  <th
                    key={i}
                    scope="col"
                    className="text-left py-2 px-3 text-slate-300 font-medium"
                  >
                    {cell.replace(/\*\*/g, '')}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              {tableRows.slice(1).map((row, rowIndex) => (
                <tr key={rowIndex} className="border-b border-slate-700/50">
                  {row.map((cell, cellIndex) => (
                    <td key={cellIndex} className="py-2 px-3 text-slate-300">
                      {cell.replace(/\*\*/g, '')}
                    </td>
                  ))}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      );
      inTable = false;
      tableRows = [];
    };

    lines.forEach((line, index) => {
      // Markdown headings (every article opens with '## Subtitle')
      const markdownHeading = line.match(/^#{1,3}\s+(.*)$/);
      if (markdownHeading) {
        flushList(index);
        flushTable(index);
        elements.push(
          <h4 key={index} className="text-amber-400 font-semibold mt-4 mb-2">
            {markdownHeading[1]}
          </h4>
        );
        return;
      }

      // Headers
      if (line.startsWith('**') && line.endsWith('**') && !line.includes('|')) {
        flushList(index);
        flushTable(index);
        elements.push(
          <h4 key={index} className="text-amber-400 font-semibold mt-4 mb-2">
            {line.replace(/\*\*/g, '')}
          </h4>
        );
        return;
      }

      // Table handling
      if (line.includes('|') && line.trim().startsWith('|')) {
        flushList(index);
        if (!inTable) {
          inTable = true;
          tableRows = [];
        }
        const cells = line
          .split('|')
          .filter((c) => c.trim())
          .map((c) => c.trim());
        if (!cells.every((c) => c.match(/^[-:]+$/))) {
          tableRows.push(cells);
        }
        return;
      } else if (inTable) {
        // A non-table line ends the current table
        flushTable(index);
      }

      // List items
      if (line.trim().startsWith('- ')) {
        // Switch list parent if the run type changes
        if (listType !== 'ul') flushList(index);
        listType = 'ul';
        listItems.push(
          <li key={index} className="text-slate-300 mb-1">
            {formatInlineText(line.trim().replace(/^-\s*/, ''))}
          </li>
        );
        return;
      }

      // Numbered list items
      const numberedMatch = line.trim().match(/^(\d+)\.\s+/);
      if (numberedMatch) {
        // Switch list parent if the run type changes
        if (listType !== 'ol') flushList(index);
        listType = 'ol';
        listItems.push(
          <li key={index} className="text-slate-300 mb-1">
            {formatInlineText(line.trim().replace(/^\d+\.\s*/, ''))}
          </li>
        );
        return;
      }

      // Empty lines
      if (line.trim() === '') {
        flushList(index);
        elements.push(<div key={index} className="h-2" />);
        return;
      }

      // Regular paragraphs
      flushList(index);
      elements.push(
        <p key={index} className="text-slate-300 mb-3 leading-relaxed">
          {formatInlineText(line)}
        </p>
      );
    });

    // Flush anything still open at the end of the article (a list, or a table
    // that was the article's final block).
    flushList('end');
    flushTable('end');

    return elements;
  };

  // Format inline text (bold, etc)
  const formatInlineText = (text: string) => {
    const parts = text.split(/(\*\*[^*]+\*\*)/g);
    return parts.map((part, i) => {
      if (part.startsWith('**') && part.endsWith('**')) {
        return (
          <strong key={i} className="text-white font-medium">
            {part.replace(/\*\*/g, '')}
          </strong>
        );
      }
      return part;
    });
  };

  // A related link never opens a history note the chronicle has not unlocked.
  const relatedEntries = entry.relatedEntries
    .map((id) => getEntry(id))
    .filter(
      (e): e is KnowledgeEntry =>
        e !== undefined &&
        // A player article never links into the developer reference, or back.
        (e.audience ?? 'player') === (entry.audience ?? 'player') &&
        (e.unlockCondition.type === 'always' || isUnlocked(e.id))
    );

  return (
    <div className="h-full">
      {/* Article Header */}
      <div className="sticky top-0 z-10 bg-slate-900/95 backdrop-blur-sm border-b border-slate-700 px-6 py-4">
        <button
          type="button"
          onClick={onClose}
          data-entry-card-back
          className="mb-3 min-h-11 flex items-center gap-2 rounded text-sm text-slate-300 hover:text-white transition-colors motion-reduce:transition-none focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-cyan-400"
        >
          <ArrowLeft className="w-4 h-4" aria-hidden="true" />
          {t('backToList')}
        </button>
        <div className="flex items-start gap-4">
          <KnowledgeIconComponent icon={entry.icon} className="w-10 h-10 text-amber-400" />
          <div>
            <span className="text-xs text-amber-500 uppercase tracking-wide">
              {getCategoryLabel(entry.category)}
            </span>
            <h3 className="text-2xl font-bold text-white">{entry.title}</h3>
          </div>
        </div>
      </div>

      <div className="px-6 py-6">
        {/* Quote */}
        {entry.quote && (
          <div className="mb-6 pl-4 border-l-2 border-amber-500/50">
            <Quote className="w-5 h-5 text-amber-500/50 mb-2" aria-hidden="true" />
            <p className="text-lg text-slate-200 italic mb-1">"{entry.quote.text}"</p>
            <p className="text-sm text-slate-300">— {entry.quote.author}</p>
          </div>
        )}

        {/* Brief / Summary */}
        <div className="mb-6 p-4 bg-slate-800/50 rounded-lg border border-slate-700">
          <h4 className="text-xs text-slate-300 uppercase tracking-wide mb-2">{t('inBrief')}</h4>
          <p className="text-slate-200 leading-relaxed">{entry.brief}</p>
        </div>

        {/* Full Article */}
        <div className="prose prose-invert prose-slate max-w-none">
          {formatArticle(entry.article)}
        </div>

        {/* Where to see it in the running simulation */}
        {entry.seeInAction.length > 0 && (
          <div className="mt-6 pt-6 border-t border-slate-700">
            <h4 className="flex items-center gap-2 text-sm font-medium text-slate-300 mb-3">
              <Eye className="w-4 h-4" aria-hidden="true" />
              {t('whereToSeeIt')}
            </h4>
            <ul className="flex flex-wrap gap-2">
              {entry.seeInAction.map((place) => (
                <li
                  key={place}
                  className="rounded-full bg-slate-800 px-2 py-0.5 text-xs text-slate-300"
                >
                  {place}
                </li>
              ))}
            </ul>
          </div>
        )}

        {/* What the article was written from */}
        {entry.sources && entry.sources.length > 0 && (
          <div className="mt-6 pt-6 border-t border-slate-700">
            <h4 className="flex items-center gap-2 text-sm font-medium text-slate-300 mb-3">
              <BookOpen className="w-4 h-4" aria-hidden="true" />
              {t('sources')}
            </h4>
            <ul className="space-y-1 text-xs text-slate-300">
              {entry.sources.map((source) => (
                <li key={source.url}>
                  <a
                    href={source.url}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="rounded text-slate-300 underline decoration-slate-600 hover:text-white focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-cyan-400"
                  >
                    {source.title}
                  </a>
                  {`, ${source.publisher}`}
                </li>
              ))}
            </ul>
          </div>
        )}

        {/* Related Entries */}
        {relatedEntries.length > 0 && (
          <div className="mt-6 pt-6 border-t border-slate-700">
            <h4 className="flex items-center gap-2 text-sm font-medium text-slate-300 mb-3">
              <Link2 className="w-4 h-4" aria-hidden="true" />
              {t('relatedTopics')}
            </h4>
            <div className="flex flex-wrap gap-2">
              {relatedEntries.map((related) => (
                <button
                  type="button"
                  key={related.id}
                  onClick={() => onNavigate?.(related.id)}
                  className="min-h-11 flex items-center gap-2 px-3 py-1.5 text-sm rounded-lg border transition-colors motion-reduce:transition-none bg-slate-800 text-slate-300 border-slate-700 hover:bg-slate-700 hover:border-amber-500/50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-cyan-400"
                >
                  <KnowledgeIconComponent icon={related.icon} className="w-4 h-4" />
                  <span>{related.title}</span>
                </button>
              ))}
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
