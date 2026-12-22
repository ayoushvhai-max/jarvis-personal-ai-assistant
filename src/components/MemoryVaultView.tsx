import { useMemo, useState, type FormEvent } from 'react';
import { Download, Pin, Plus, Search, Trash2, Check, X, Pencil } from 'lucide-react';
import type { MemoryCategory, MemoryImportance, MemoryItem } from '../types/jarvis';

interface MemoryVaultViewProps {
  memories: MemoryItem[];
  onCreateMemory: (input: {
    content: string;
    category: MemoryCategory;
    importance: MemoryImportance;
    pinned: boolean;
  }) => Promise<void>;
  onUpdateMemory: (
    id: string,
    patch: Partial<{
      content: string;
      category: MemoryCategory;
      importance: MemoryImportance;
      pinned: boolean;
    }>,
  ) => Promise<void>;
  onDeleteMemory: (id: string) => Promise<void>;
  onExportArchive: () => void;
}

const CATEGORIES: Array<{ value: 'all' | MemoryCategory; label: string }> = [
  { value: 'all', label: 'All' },
  { value: 'preference', label: 'Preferences' },
  { value: 'identity', label: 'Identity' },
  { value: 'project', label: 'Projects' },
  { value: 'rule', label: 'Rules' },
  { value: 'fact', label: 'Facts' },
];

export function MemoryVaultView({
  memories,
  onCreateMemory,
  onUpdateMemory,
  onDeleteMemory,
  onExportArchive,
}: MemoryVaultViewProps) {
  const [filter, setFilter] = useState<'all' | MemoryCategory>('all');
  const [searchQuery, setSearchQuery] = useState('');
  const [newContent, setNewContent] = useState('');
  const [newCategory, setNewCategory] = useState<MemoryCategory>('preference');
  const [newImportance, setNewImportance] = useState<MemoryImportance>('normal');
  const [newPinned, setNewPinned] = useState(false);
  const [saving, setSaving] = useState(false);

  const [editingId, setEditingId] = useState<string | null>(null);
  const [editingText, setEditingText] = useState('');

  const filteredMemories = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return memories.filter((m) => {
      if (filter !== 'all' && m.category !== filter) return false;
      if (q && !m.content.toLowerCase().includes(q)) return false;
      return true;
    });
  }, [memories, filter, searchQuery]);

  const handleAdd = async (e: FormEvent) => {
    e.preventDefault();
    if (!newContent.trim()) return;
    setSaving(true);
    try {
      await onCreateMemory({
        content: newContent.trim(),
        category: newCategory,
        importance: newImportance,
        pinned: newPinned,
      });
      setNewContent('');
      setNewPinned(false);
    } finally {
      setSaving(false);
    }
  };

  const handleSaveEdit = async (id: string) => {
    if (!editingText.trim()) return;
    await onUpdateMemory(id, { content: editingText.trim() });
    setEditingId(null);
    setEditingText('');
  };

  return (
    <div className="flex-1 overflow-y-auto p-6 md:p-8">
      <div className="max-w-4xl mx-auto space-y-6">
        <div className="flex flex-wrap items-center justify-between gap-4 border-b border-slate-200 dark:border-slate-800 pb-5">
          <div>
            <h1 className="text-xl font-semibold">Long-Term Memory Vault</h1>
            <p className="text-sm text-slate-600 dark:text-slate-400 mt-1">
              Persistent knowledge and preferences JARVIS uses across conversations. Memories are only saved with your permission.
            </p>
          </div>
          <button
            type="button"
            onClick={onExportArchive}
            className="inline-flex items-center gap-2 px-4 py-2 rounded-lg border border-slate-200 dark:border-slate-700 text-xs font-medium hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors cursor-pointer whitespace-nowrap shrink-0"
          >
            <Download className="w-3.5 h-3.5" />
            Export Archive
          </button>
        </div>

        <form
          onSubmit={handleAdd}
          className="jarvis-glass-panel rounded-2xl p-4 space-y-3"
        >
          <textarea
            rows={2}
            maxLength={1000}
            value={newContent}
            onChange={(e) => setNewContent(e.target.value)}
            placeholder="Add a permanent fact, rule, or preference for JARVIS to remember..."
            className="w-full px-3.5 py-2.5 rounded-lg bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 text-sm focus:outline-none focus:ring-2 focus:ring-sky-500 resize-none"
          />
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="flex flex-wrap items-center gap-2">
              <select
                value={newCategory}
                onChange={(e) => setNewCategory(e.target.value as MemoryCategory)}
                className="px-3 py-1.5 rounded-lg bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 text-xs"
              >
                <option value="preference">Preference</option>
                <option value="identity">Identity</option>
                <option value="project">Project</option>
                <option value="rule">Rule</option>
                <option value="fact">Fact</option>
              </select>
              <select
                value={newImportance}
                onChange={(e) => setNewImportance(e.target.value as MemoryImportance)}
                className="px-3 py-1.5 rounded-lg bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 text-xs"
              >
                <option value="normal">Normal Priority</option>
                <option value="high">High Priority</option>
              </select>
              <label className="inline-flex items-center gap-1.5 text-xs text-slate-600 dark:text-slate-300 cursor-pointer px-2">
                <input
                  type="checkbox"
                  checked={newPinned}
                  onChange={(e) => setNewPinned(e.target.checked)}
                  className="accent-sky-600"
                />
                Pin to active context
              </label>
            </div>
            <button
              type="submit"
              disabled={saving || !newContent.trim()}
              className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg bg-cyan-600 dark:bg-cyan-500/95 hover:bg-cyan-500 disabled:opacity-45 text-white dark:text-[#04070d] text-xs font-semibold transition-colors cursor-pointer whitespace-nowrap shrink-0"
            >
              <Plus className="w-3.5 h-3.5" />
              Save Memory
            </button>
          </div>
        </form>

        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-1 p-1 bg-slate-100 dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-lg overflow-x-auto">
            {CATEGORIES.map((cat) => (
              <button
                key={cat.value}
                type="button"
                onClick={() => setFilter(cat.value)}
                className={`px-3 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                  filter === cat.value
                    ? 'bg-white dark:bg-slate-800 text-slate-900 dark:text-white shadow-sm'
                    : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white'
                }`}
              >
                {cat.label}
              </button>
            ))}
          </div>

          <div className="relative min-w-[220px] flex-1 max-w-xs">
            <Search className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
            <input
              type="text"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="Search memories..."
              className="w-full pl-8 pr-3 py-1.5 rounded-lg bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 text-xs focus:outline-none focus:ring-2 focus:ring-sky-500"
            />
          </div>
        </div>

        {filteredMemories.length === 0 ? (
          <div className="border border-dashed border-slate-300 dark:border-slate-800 rounded-xl p-10 text-center space-y-2">
            <p className="text-sm font-medium text-slate-700 dark:text-slate-300">
              No matching memories yet
            </p>
            <p className="text-xs text-slate-500 dark:text-slate-400">
              Save preferences above or approve memory suggestions when chatting with JARVIS.
            </p>
          </div>
        ) : (
          <div className="divide-y divide-slate-200 dark:divide-slate-800 jarvis-glass-panel rounded-2xl">
            {filteredMemories.map((item) => (
              <div key={item.id} className="p-4 flex items-start justify-between gap-4">
                <div className="flex-1 space-y-1.5 min-w-0">
                  <div className="flex items-center gap-2 text-xs text-slate-500 dark:text-slate-400">
                    <span className="capitalize font-medium text-slate-700 dark:text-slate-300">
                      {item.category}
                    </span>
                    <span aria-hidden="true">·</span>
                    <span className="capitalize">{item.importance} priority</span>
                    {item.pinned ? (
                      <>
                        <span aria-hidden="true">·</span>
                        <span className="text-sky-600 dark:text-sky-400 font-medium">Pinned</span>
                      </>
                    ) : null}
                  </div>

                  {editingId === item.id ? (
                    <div className="flex items-center gap-2 pt-1">
                      <input
                        type="text"
                        value={editingText}
                        onChange={(e) => setEditingText(e.target.value)}
                        maxLength={1000}
                        className="flex-1 px-3 py-1.5 rounded-lg bg-slate-50 dark:bg-slate-950 border border-slate-300 dark:border-slate-700 text-sm"
                      />
                      <button
                        type="button"
                        onClick={() => void handleSaveEdit(item.id)}
                        className="p-1.5 rounded-lg bg-sky-600 text-white hover:bg-sky-700 cursor-pointer"
                        title="Save"
                      >
                        <Check className="w-4 h-4" />
                      </button>
                      <button
                        type="button"
                        onClick={() => setEditingId(null)}
                        className="p-1.5 rounded-lg border border-slate-300 dark:border-slate-700 cursor-pointer"
                        title="Cancel"
                      >
                        <X className="w-4 h-4" />
                      </button>
                    </div>
                  ) : (
                    <p className="text-sm text-slate-800 dark:text-slate-100 leading-relaxed">
                      {item.content}
                    </p>
                  )}
                </div>

                <div className="flex items-center gap-1 shrink-0">
                  <button
                    type="button"
                    onClick={() => void onUpdateMemory(item.id, { pinned: !item.pinned })}
                    title={item.pinned ? 'Unpin memory' : 'Pin memory'}
                    className={`p-2 rounded-lg transition-colors cursor-pointer ${
                      item.pinned
                        ? 'text-sky-600 dark:text-sky-400 bg-sky-50 dark:bg-sky-950/50'
                        : 'text-slate-400 hover:text-slate-700 dark:hover:text-slate-200'
                    }`}
                  >
                    <Pin className="w-4 h-4" />
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      setEditingId(item.id);
                      setEditingText(item.content);
                    }}
                    title="Edit memory"
                    className="p-2 rounded-lg text-slate-400 hover:text-slate-700 dark:hover:text-slate-200 transition-colors cursor-pointer"
                  >
                    <Pencil className="w-4 h-4" />
                  </button>
                  <button
                    type="button"
                    onClick={() => void onDeleteMemory(item.id)}
                    title="Delete memory"
                    className="p-2 rounded-lg text-slate-400 hover:text-rose-600 dark:hover:text-rose-400 transition-colors cursor-pointer"
                  >
                    <Trash2 className="w-4 h-4" />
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
