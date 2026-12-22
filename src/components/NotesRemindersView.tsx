import { useMemo, useState, type FormEvent } from 'react';
import { Bell, CheckCircle2, Circle, FileText, Pin, Plus, Search, Trash2 } from 'lucide-react';
import type { NoteKind, NoteReminderItem } from '../types/jarvis';

interface NotesRemindersViewProps {
  notes: NoteReminderItem[];
  onCreateNote: (input: {
    kind: NoteKind;
    title: string;
    content: string;
    dueAt?: string;
    pinned?: boolean;
  }) => Promise<void>;
  onUpdateNote: (
    id: string,
    patch: Partial<{
      kind: NoteKind;
      title: string;
      content: string;
      dueAt: string;
      completed: boolean;
      pinned: boolean;
    }>,
  ) => Promise<void>;
  onDeleteNote: (id: string) => Promise<void>;
}

export function NotesRemindersView({
  notes,
  onCreateNote,
  onUpdateNote,
  onDeleteNote,
}: NotesRemindersViewProps) {
  const [kind, setKind] = useState<NoteKind>('note');
  const [title, setTitle] = useState('');
  const [content, setContent] = useState('');
  const [dueAt, setDueAt] = useState('');
  const [pinned, setPinned] = useState(false);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');

  const [filter, setFilter] = useState<'all' | 'note' | 'reminder' | 'done'>('all');
  const [searchQuery, setSearchQuery] = useState('');

  const filtered = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return notes.filter((item) => {
      if (filter === 'note' && item.kind !== 'note') return false;
      if (filter === 'reminder' && item.kind !== 'reminder') return false;
      if (filter === 'done' && !item.completed) return false;
      if (q) {
        const hay = `${item.title} ${item.content} ${item.dueAt}`.toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });
  }, [notes, filter, searchQuery]);

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    if (!title.trim()) return;
    setSaving(true);
    setError('');
    try {
      await onCreateNote({
        kind,
        title: title.trim(),
        content: content.trim(),
        dueAt: kind === 'reminder' ? dueAt.trim() : '',
        pinned,
      });
      setTitle('');
      setContent('');
      setDueAt('');
      setPinned(false);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to save item.');
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="flex-1 overflow-y-auto p-6 md:p-8">
      <div className="max-w-4xl mx-auto space-y-6">
        <div className="flex flex-wrap items-center justify-between gap-4 border-b border-slate-200 dark:border-slate-800 pb-5">
          <div>
            <h1 className="text-xl font-semibold">Notes & Reminders</h1>
            <p className="text-sm text-slate-600 dark:text-slate-400 mt-1">
              Persistent notes, tasks, and schedule reminders synced privately to your owner vault.
            </p>
          </div>
          <div className="text-xs text-slate-500 dark:text-slate-400 tabular-nums">
            {notes.filter((n) => !n.completed).length} active · {notes.filter((n) => n.completed).length} completed
          </div>
        </div>

        <form
          onSubmit={handleSubmit}
          className="jarvis-glass-panel rounded-2xl p-5 space-y-4"
        >
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="flex items-center gap-1 p-1 rounded-lg bg-slate-100 dark:bg-slate-950 border border-slate-200 dark:border-slate-800">
              <button
                type="button"
                onClick={() => setKind('note')}
                className={`px-3 py-1.5 rounded-md text-xs font-medium inline-flex items-center gap-1.5 transition-colors cursor-pointer whitespace-nowrap shrink-0 ${
                  kind === 'note'
                    ? 'bg-white dark:bg-slate-800 text-slate-900 dark:text-white shadow-sm'
                    : 'text-slate-500 dark:text-slate-400'
                }`}
              >
                <FileText className="w-3.5 h-3.5" />
                Note
              </button>
              <button
                type="button"
                onClick={() => setKind('reminder')}
                className={`px-3 py-1.5 rounded-md text-xs font-medium inline-flex items-center gap-1.5 transition-colors cursor-pointer whitespace-nowrap shrink-0 ${
                  kind === 'reminder'
                    ? 'bg-white dark:bg-slate-800 text-slate-900 dark:text-white shadow-sm'
                    : 'text-slate-500 dark:text-slate-400'
                }`}
              >
                <Bell className="w-3.5 h-3.5" />
                Reminder
              </button>
            </div>

            <label className="inline-flex items-center gap-2 text-xs text-slate-600 dark:text-slate-300 cursor-pointer">
              <input
                type="checkbox"
                checked={pinned}
                onChange={(e) => setPinned(e.target.checked)}
                className="accent-cyan-500"
              />
              <span>Pin to top</span>
            </label>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
            <input
              type="text"
              required
              maxLength={160}
              value={title}
              onChange={(e) => setTitle(e.target.value)}
              placeholder={kind === 'reminder' ? 'Reminder title (e.g. Deploy weekly build)' : 'Note title'}
              className="md:col-span-2 px-3.5 py-2.5 rounded-lg bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 text-sm focus:outline-none focus:ring-2 focus:ring-cyan-500"
            />
            {kind === 'reminder' ? (
              <input
                type="text"
                maxLength={64}
                value={dueAt}
                onChange={(e) => setDueAt(e.target.value)}
                placeholder="When (e.g. Tomorrow 9:00 AM)"
                className="px-3.5 py-2.5 rounded-lg bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 text-sm focus:outline-none focus:ring-2 focus:ring-cyan-500"
              />
            ) : null}
          </div>

          <textarea
            rows={2}
            maxLength={4000}
            value={content}
            onChange={(e) => setContent(e.target.value)}
            placeholder="Details, checklist items, or context..."
            className="w-full px-3.5 py-2.5 rounded-lg bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 text-sm focus:outline-none focus:ring-2 focus:ring-cyan-500 resize-none"
          />

          {error ? <p className="text-xs text-rose-500">{error}</p> : null}

          <div className="flex justify-end">
            <button
              type="submit"
              disabled={saving || !title.trim()}
              className="inline-flex items-center gap-2 px-4 py-2 rounded-lg bg-cyan-600 dark:bg-cyan-500/95 hover:bg-cyan-500 disabled:opacity-45 text-white dark:text-[#04070d] text-xs font-semibold transition-colors cursor-pointer"
            >
              <Plus className="w-3.5 h-3.5" />
              {saving ? 'Saving...' : kind === 'reminder' ? 'Save Reminder' : 'Save Note'}
            </button>
          </div>
        </form>

        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-1 p-1 rounded-lg bg-slate-100 dark:bg-slate-900 border border-slate-200 dark:border-slate-800">
            {(
              [
                ['all', 'All'],
                ['note', 'Notes'],
                ['reminder', 'Reminders'],
                ['done', 'Completed'],
              ] as const
            ).map(([key, label]) => (
              <button
                key={key}
                type="button"
                onClick={() => setFilter(key)}
                className={`px-3 py-1 rounded-md text-xs font-medium transition-colors cursor-pointer whitespace-nowrap shrink-0 ${
                  filter === key
                    ? 'bg-white dark:bg-slate-800 text-slate-900 dark:text-white shadow-sm'
                    : 'text-slate-500 dark:text-slate-400'
                }`}
              >
                {label}
              </button>
            ))}
          </div>

          <div className="relative min-w-[220px] flex-1 max-w-xs">
            <Search className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
            <input
              type="search"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="Search notes & reminders..."
              className="w-full pl-9 pr-3 py-1.5 rounded-lg bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 text-xs focus:outline-none focus:ring-2 focus:ring-cyan-500"
            />
          </div>
        </div>

        {filtered.length === 0 ? (
          <div className="jarvis-glass-panel rounded-2xl p-10 text-center text-sm text-slate-500 dark:text-slate-400">
            No matching notes or reminders yet. Ask JARVIS in chat to save one or create one above.
          </div>
        ) : (
          <div className="space-y-3">
            {filtered.map((item) => (
              <div
                key={item.id}
                className="jarvis-glass-panel rounded-2xl p-4 flex items-start justify-between gap-4"
              >
                <div className="flex items-start gap-3 min-w-0 flex-1">
                  <button
                    type="button"
                    onClick={() => void onUpdateNote(item.id, { completed: !item.completed })}
                    className="mt-0.5 text-slate-400 hover:text-cyan-400 cursor-pointer shrink-0"
                    title={item.completed ? 'Mark active' : 'Mark completed'}
                  >
                    {item.completed ? (
                      <CheckCircle2 className="w-4 h-4 text-emerald-500" />
                    ) : (
                      <Circle className="w-4 h-4" />
                    )}
                  </button>
                  <div className="min-w-0 space-y-1">
                    <div className="flex flex-wrap items-center gap-2 text-xs">
                      <span className="font-medium text-cyan-600 dark:text-cyan-400">
                        {item.kind === 'reminder' ? 'Reminder' : 'Note'}
                      </span>
                      {item.dueAt ? (
                        <span className="text-slate-500 dark:text-slate-400">· {item.dueAt}</span>
                      ) : null}
                      {item.pinned ? (
                        <span className="text-amber-600 dark:text-amber-400">· Pinned</span>
                      ) : null}
                    </div>
                    <h3
                      className={`text-sm font-semibold ${
                        item.completed ? 'line-through text-slate-400 dark:text-slate-500' : ''
                      }`}
                    >
                      {item.title}
                    </h3>
                    {item.content ? (
                      <p className="text-xs text-slate-600 dark:text-slate-300 whitespace-pre-wrap leading-relaxed">
                        {item.content}
                      </p>
                    ) : null}
                  </div>
                </div>

                <div className="flex items-center gap-1.5 shrink-0">
                  <button
                    type="button"
                    onClick={() => void onUpdateNote(item.id, { pinned: !item.pinned })}
                    title={item.pinned ? 'Unpin' : 'Pin'}
                    className={`p-1.5 rounded-lg border transition-colors cursor-pointer ${
                      item.pinned
                        ? 'border-cyan-500 text-cyan-600 dark:text-cyan-400 bg-cyan-50 dark:bg-cyan-950/30'
                        : 'border-slate-200 dark:border-slate-800 text-slate-400 hover:text-slate-700 dark:hover:text-slate-200'
                    }`}
                  >
                    <Pin className="w-3.5 h-3.5" />
                  </button>
                  <button
                    type="button"
                    onClick={() => void onDeleteNote(item.id)}
                    title="Delete"
                    className="p-1.5 rounded-lg border border-slate-200 dark:border-slate-800 text-slate-400 hover:text-rose-500 transition-colors cursor-pointer"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                  </button>
                </div>
              </div>
            ))}
          </div>
        )}
      </div>
    </div>
  );
}
