import { useEffect, useState, type ChangeEvent, type KeyboardEvent } from 'react';
import {
  Activity,
  Brain,
  Check,
  CheckCircle2,
  Download,
  FolderKanban,
  FolderOpen,
  Moon,
  Plus,
  RotateCcw,
  Shield,
  Sparkles,
  Sun,
  Trash2,
  Upload,
  X,
} from 'lucide-react';
import type { User } from 'firebase/auth';
import { INTELLIGENCE_LEVELS, OMNIX_MODES, toFriendlyErrorMessage } from '../lib/omnixEngine';
import type {
  AuditLogRecord,
  FileRecord,
  IntelligenceLevel,
  MemoryRecord,
  OmnixModeId,
  ProjectRecord,
  SupportedLanguage,
  UserPreferences,
} from '../types/omnix';

/* ================= PROJECTS VIEW ================= */
export function ProjectsView({
  projects,
  activeProjectId,
  onSelectProject,
  onCreateProject,
  onUpdateProjectStatus,
  onDeleteProject,
}: {
  projects: ProjectRecord[];
  activeProjectId: string;
  onSelectProject: (id: string) => void;
  onCreateProject: (name: string, description: string, instructions: string) => void;
  onUpdateProjectStatus: (id: string, status: ProjectRecord['status']) => void;
  onDeleteProject: (id: string) => void;
}) {
  const [name, setName] = useState('');
  const [description, setDescription] = useState('');
  const [instructions, setInstructions] = useState('');

  const handleSubmit = () => {
    if (!name.trim()) return;
    onCreateProject(name.trim(), description.trim(), instructions.trim());
    setName('');
    setDescription('');
    setInstructions('');
  };

  const handleInputKeyDown = (e: KeyboardEvent<HTMLInputElement>) => {
    if (e.key === 'Enter' && name.trim()) {
      e.preventDefault();
      handleSubmit();
    }
  };

  return (
    <div className="h-full overflow-y-auto p-4 sm:p-8">
      <div className="mx-auto max-w-5xl space-y-6">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h1 className="font-display text-2xl font-bold text-slate-900 dark:text-white">
              Project Workspaces
            </h1>
            <p className="mt-1 text-sm text-slate-600 dark:text-slate-400">
              Isolate instructions, dedicated memory, files, and deliverables per initiative.
            </p>
          </div>
          {activeProjectId !== 'global' && (
            <button
              type="button"
              onClick={() => onSelectProject('global')}
              className="rounded-xl border border-slate-200 dark:border-white/15 px-3.5 py-2 text-xs font-medium hover:bg-slate-100 dark:hover:bg-white/10"
            >
              Switch to Global Workspace
            </button>
          )}
        </div>

        <div className="rounded-2xl border border-slate-200 dark:border-white/10 bg-white dark:bg-[#0b0d16]/85 backdrop-blur-md p-5 space-y-3">
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            <input
              type="text"
              dir="auto"
              value={name}
              onChange={(e) => setName(e.target.value)}
              onKeyDown={handleInputKeyDown}
              placeholder="Project Name"
              aria-label="Project Name"
              className="rounded-xl border border-slate-200 dark:border-white/15 bg-slate-50 dark:bg-[#05060b]/85 px-3.5 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-[#4d7cff]"
            />
            <input
              type="text"
              dir="auto"
              value={description}
              onChange={(e) => setDescription(e.target.value)}
              onKeyDown={handleInputKeyDown}
              placeholder="Short Description"
              aria-label="Project Description"
              className="rounded-xl border border-slate-200 dark:border-white/15 bg-slate-50 dark:bg-[#050508] px-3.5 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-[#49BFFF]"
            />
          </div>
          <textarea
            dir="auto"
            value={instructions}
            onChange={(e) => setInstructions(e.target.value)}
            rows={2}
            placeholder="Dedicated project system instructions (stack, constraints, target audience)..."
            aria-label="Project Instructions"
            className="w-full rounded-xl border border-slate-200 dark:border-white/15 bg-slate-50 dark:bg-[#050508] p-3 text-sm focus:outline-none focus:ring-2 focus:ring-[#49BFFF]"
          />
          <button
            type="button"
            onClick={handleSubmit}
            disabled={!name.trim()}
            className="inline-flex items-center gap-2 rounded-xl bg-[#8b5cf6] px-4 py-2 text-xs font-semibold text-white disabled:opacity-40"
          >
            <Plus className="h-4 w-4" />
            <span>Create Project Workspace</span>
          </button>
        </div>

        {projects.length === 0 ? (
          <div className="rounded-2xl border border-slate-200 dark:border-white/10 bg-white dark:bg-[#080D1B] p-8 text-center text-sm text-slate-500">
            No custom projects created yet. Create one above to give OMNIX dedicated project instructions.
          </div>
        ) : (
          <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
            {projects.map((p) => (
              <div
                key={p.id}
                className={`rounded-2xl border p-5 ${
                  p.id === activeProjectId
                    ? 'border-[#8B5CFF] bg-[#8B5CFF]/5 dark:bg-[#8B5CFF]/10'
                    : 'border-slate-200 dark:border-white/10 bg-white dark:bg-[#080D1B]'
                }`}
              >
                <div className="flex items-start justify-between gap-2">
                  <div className="flex items-center gap-2 min-w-0">
                    <FolderKanban className="h-4 w-4 shrink-0 text-[#49BFFF]" />
                    <h2 className="truncate font-display text-base font-semibold text-slate-900 dark:text-white">
                      {p.name}
                    </h2>
                  </div>
                  <div className="flex items-center gap-1.5">
                    <select
                      aria-label={`Status for ${p.name}`}
                      value={p.status}
                      onChange={(e) => onUpdateProjectStatus(p.id, e.target.value as ProjectRecord['status'])}
                      className="rounded-lg border border-slate-200 dark:border-white/15 bg-slate-50 dark:bg-[#050508] px-2 py-1 text-xs"
                    >
                      <option value="active">Active</option>
                      <option value="paused">Paused</option>
                      <option value="completed">Completed</option>
                    </select>
                    <button
                      type="button"
                      onClick={() => onDeleteProject(p.id)}
                      aria-label={`Delete project ${p.name}`}
                      className="rounded-lg p-1 text-slate-400 hover:bg-rose-500/10 hover:text-rose-500"
                    >
                      <Trash2 className="h-3.5 w-3.5" />
                    </button>
                  </div>
                </div>
                <p className="mt-1.5 text-xs text-slate-600 dark:text-slate-300">
                  {p.description || 'No description'}
                </p>
                {p.instructions && (
                  <p className="mt-2 line-clamp-2 font-mono text-[11px] text-slate-500 dark:text-slate-400">
                    {p.instructions}
                  </p>
                )}
                <div className="mt-4 flex items-center justify-between border-t border-slate-200 dark:border-white/10 pt-3 text-xs">
                  <span className="font-mono tabular-nums text-slate-500">Progress: {p.progress}%</span>
                  <button
                    type="button"
                    onClick={() => onSelectProject(p.id)}
                    className="font-semibold text-[#6d28d9] dark:text-[#49BFFF]"
                  >
                    {p.id === activeProjectId ? 'Active Workspace' : 'Switch to Project'}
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

/* ================= MEMORY VAULT VIEW ================= */
export function MemoryVaultView({
  memories,
  activeProjectId,
  activeProjectName,
  onAddMemory,
  onToggleApprove,
  onDeleteMemory,
}: {
  memories: MemoryRecord[];
  activeProjectId: string;
  activeProjectName?: string;
  onAddMemory: (category: MemoryRecord['category'], content: string, importance: MemoryRecord['importance']) => void;
  onToggleApprove: (id: string, approved: boolean) => void;
  onDeleteMemory: (id: string) => void;
}) {
  const [content, setContent] = useState('');
  const [category, setCategory] = useState<MemoryRecord['category']>('preference');
  const [importance, setImportance] = useState<MemoryRecord['importance']>('high');
  const [search, setSearch] = useState('');

  const handleStore = () => {
    if (!content.trim()) return;
    onAddMemory(category, content.trim(), importance);
    setContent('');
  };

  const filtered = memories.filter((m) =>
    m.content.toLowerCase().includes(search.toLowerCase())
  );

  return (
    <div className="h-full overflow-y-auto p-4 sm:p-8">
      <div className="mx-auto max-w-5xl space-y-6">
        <div>
          <h1 className="font-display text-2xl font-bold text-slate-900 dark:text-white">
            OMNIX Memory Architecture
          </h1>
          <p className="mt-1 text-sm text-slate-600 dark:text-slate-400">
            User-controlled long-term context, project facts, and approved preferences injected into reasoning when relevant.
          </p>
        </div>

        <div className="rounded-2xl border border-slate-200 dark:border-white/10 bg-white dark:bg-[#080D1B] p-5 space-y-3">
          <div className="flex flex-wrap gap-2">
            <select
              aria-label="Memory Category"
              value={category}
              onChange={(e) => setCategory(e.target.value as MemoryRecord['category'])}
              className="rounded-xl border border-slate-200 dark:border-white/15 bg-slate-50 dark:bg-[#050508] px-3 py-2 text-xs"
            >
              <option value="preference">User Preference</option>
              <option value="fact">Knowledge Fact</option>
              <option value="decision">Important Decision</option>
              <option value="project_context">
                Project Context ({activeProjectName || (activeProjectId === 'global' ? 'Global' : activeProjectId)})
              </option>
            </select>
            <select
              aria-label="Memory Importance"
              value={importance}
              onChange={(e) => setImportance(e.target.value as MemoryRecord['importance'])}
              className="rounded-xl border border-slate-200 dark:border-white/15 bg-slate-50 dark:bg-[#050508] px-3 py-2 text-xs"
            >
              <option value="high">High Priority</option>
              <option value="medium">Medium Priority</option>
              <option value="low">Low Priority</option>
            </select>
          </div>
          <div className="flex flex-col gap-3 sm:flex-row">
            <input
              type="text"
              dir="auto"
              value={content}
              onChange={(e) => setContent(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === 'Enter' && content.trim()) {
                  e.preventDefault();
                  handleStore();
                }
              }}
              placeholder="Add a persistent preference, decision, or domain fact..."
              aria-label="Memory Content"
              className="flex-1 rounded-xl border border-slate-200 dark:border-white/15 bg-slate-50 dark:bg-[#050508] px-4 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-[#49BFFF]"
            />
            <button
              type="button"
              onClick={handleStore}
              disabled={!content.trim()}
              className="inline-flex items-center justify-center gap-2 rounded-xl bg-[#8B5CFF] px-4 py-2 text-xs font-semibold text-white disabled:opacity-40 whitespace-nowrap"
            >
              <Brain className="h-4 w-4" />
              <span>Store Memory</span>
            </button>
          </div>
        </div>

        <input
          type="text"
          dir="auto"
          value={search}
          onChange={(e) => setSearch(e.target.value)}
          placeholder="Search memory vault..."
          aria-label="Search Memory Vault"
          className="w-full rounded-xl border border-slate-200 dark:border-white/15 bg-white dark:bg-[#080D1B] px-4 py-2.5 text-sm focus:outline-none focus:ring-2 focus:ring-[#49BFFF]"
        />

        <div className="space-y-3">
          {filtered.length === 0 ? (
            <div className="rounded-2xl border border-slate-200 dark:border-white/10 bg-white dark:bg-[#080D1B] p-8 text-center text-sm text-slate-500">
              No memory records match your filter.
            </div>
          ) : (
            filtered.map((mem) => (
              <div
                key={mem.id}
                className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-slate-200 dark:border-white/10 bg-white dark:bg-[#080D1B] p-4"
              >
                <div className="min-w-0 flex-1">
                  <div className="flex items-center gap-2 text-xs text-slate-500 dark:text-slate-400">
                    <span className="font-mono">{mem.category}</span>
                    <span aria-hidden="true">·</span>
                    <span>{mem.importance}</span>
                    <span aria-hidden="true">·</span>
                    <span>{mem.approved ? 'Active in Context' : 'Paused'}</span>
                  </div>
                  <p dir="auto" className="mt-1 text-sm text-slate-900 dark:text-slate-100">
                    {mem.content}
                  </p>
                </div>
                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={() => onToggleApprove(mem.id, !mem.approved)}
                    className={`inline-flex items-center gap-1 rounded-lg border px-2.5 py-1.5 text-xs font-medium ${
                      mem.approved
                        ? 'border-emerald-500/30 text-emerald-600 dark:text-emerald-400'
                        : 'border-slate-300 dark:border-white/15 text-slate-500'
                    }`}
                  >
                    <Check className="h-3.5 w-3.5" />
                    <span>{mem.approved ? 'Approved' : 'Enable'}</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => onDeleteMemory(mem.id)}
                    aria-label={`Delete memory ${mem.content.slice(0, 20)}`}
                    className="rounded-lg p-1.5 text-slate-400 hover:bg-rose-500/10 hover:text-rose-500"
                  >
                    <Trash2 className="h-4 w-4" />
                  </button>
                </div>
              </div>
            ))
          )}
        </div>
      </div>
    </div>
  );
}

/* ================= FILES HUB VIEW ================= */
export function FilesHubView({
  files,
  onUploadFile,
  onDeleteFile,
  onAskAboutFile,
}: {
  files: FileRecord[];
  onUploadFile: (file: File) => void;
  onDeleteFile: (id: string) => void;
  onAskAboutFile: (file: FileRecord) => void;
}) {
  const [fileError, setFileError] = useState('');

  const handlePick = (e: ChangeEvent<HTMLInputElement>) => {
    const picked = e.target.files?.[0];
    if (picked) {
      if (picked.size > 15 * 1024 * 1024) {
        setFileError('File exceeds the 15 MB browser workspace limit.');
      } else {
        setFileError('');
        onUploadFile(picked);
      }
    }
    e.target.value = '';
  };

  return (
    <div className="h-full overflow-y-auto p-4 sm:p-8">
      <div className="mx-auto max-w-5xl space-y-6">
        <div className="flex flex-wrap items-center justify-between gap-4">
          <div>
            <h1 className="font-display text-2xl font-bold text-slate-900 dark:text-white">
              Workspace Files &amp; Deliverables
            </h1>
            <p className="mt-1 text-sm text-slate-600 dark:text-slate-400">
              Manage uploaded documents, code artifacts, and generated deliverables.
            </p>
          </div>
          <label className="inline-flex cursor-pointer items-center gap-2 rounded-xl bg-[#8B5CFF] px-4 py-2.5 text-xs font-semibold text-white">
            <Upload className="h-4 w-4" />
            <span>Upload File</span>
            <input type="file" onChange={handlePick} className="hidden" />
          </label>
        </div>

        {fileError && (
          <div className="flex items-center justify-between gap-2 rounded-xl border border-rose-500/30 bg-rose-500/10 p-3 text-xs text-rose-600 dark:text-rose-300">
            <span>{fileError}</span>
            <button type="button" onClick={() => setFileError('')} aria-label="Dismiss error">
              <X className="h-3.5 w-3.5" />
            </button>
          </div>
        )}

        {files.length === 0 ? (
          <div className="rounded-2xl border border-slate-200 dark:border-white/10 bg-white dark:bg-[#080D1B] p-8 text-center text-sm text-slate-500">
            No workspace files yet. Upload a document or save deliverables from Labs and Studios.
          </div>
        ) : (
          <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
            {files.map((f) => (
              <div
                key={f.id}
                className="rounded-2xl border border-slate-200 dark:border-white/10 bg-white dark:bg-[#080D1B] p-4 space-y-3"
              >
                <div className="flex items-start justify-between gap-2">
                  <div className="flex items-center gap-2 min-w-0">
                    <FolderOpen className="h-4 w-4 shrink-0 text-[#49BFFF]" />
                    <span className="truncate font-semibold text-sm text-slate-900 dark:text-white">
                      {f.name}
                    </span>
                  </div>
                  <span className="font-mono text-[11px] tabular-nums text-slate-400">
                    {(f.sizeBytes / 1024).toFixed(1)} KB
                  </span>
                </div>
                {f.previewText && (
                  <pre className="max-h-24 overflow-hidden rounded-lg bg-slate-100 dark:bg-[#050508] p-2.5 font-mono text-[11px] text-slate-600 dark:text-slate-300">
                    {f.previewText.slice(0, 320)}
                  </pre>
                )}
                <div className="flex items-center justify-between border-t border-slate-200 dark:border-white/10 pt-2.5 text-xs">
                  <button
                    type="button"
                    onClick={() => onAskAboutFile(f)}
                    className="font-semibold text-[#6d28d9] dark:text-[#49BFFF]"
                  >
                    Analyze in Command Center
                  </button>
                  <div className="flex items-center gap-2">
                    {f.previewText && (
                      <button
                        type="button"
                        onClick={() => {
                          const blob = new Blob([f.previewText || ''], { type: f.mimeType });
                          const url = URL.createObjectURL(blob);
                          const a = document.createElement('a');
                          a.href = url;
                          a.download = f.name;
                          a.click();
                          URL.revokeObjectURL(url);
                        }}
                        aria-label={`Download ${f.name}`}
                        className="rounded p-1 text-slate-500 hover:text-slate-900 dark:hover:text-white"
                      >
                        <Download className="h-3.5 w-3.5" />
                      </button>
                    )}
                    <button
                      type="button"
                      onClick={() => onDeleteFile(f.id)}
                      aria-label={`Delete ${f.name}`}
                      className="rounded p-1 text-slate-400 hover:text-rose-500"
                    >
                      <Trash2 className="h-3.5 w-3.5" />
                    </button>
                  </div>
                </div>
              </div>
            ))}
          </div>
        )}
      </div>
    </div>
  );
}

/* ================= SETTINGS & SECURITY VIEW ================= */
export function SettingsView({
  prefs,
  onUpdatePrefs,
  onResetPrefs,
  onClearLocalData,
  prefsSavedAt,
  user,
  authError,
  onDismissAuthError,
  onSignIn,
  onSignOut,
  auditLogs,
  localStats,
}: {
  prefs: UserPreferences;
  onUpdatePrefs: (patch: Partial<UserPreferences>) => void;
  onResetPrefs: () => void;
  onClearLocalData: () => void;
  prefsSavedAt: number;
  user: User | null;
  authError: string;
  onDismissAuthError: () => void;
  onSignIn: () => void;
  onSignOut: () => void;
  auditLogs: AuditLogRecord[];
  localStats: { conversations: number; projects: number; memories: number; files: number };
}) {
  const [showSavedToast, setShowSavedToast] = useState(false);
  const [confirmClearData, setConfirmClearData] = useState(false);
  const [healthState, setHealthState] = useState<{
    checking: boolean;
    ok?: boolean;
    hasGeminiKey?: boolean;
    defaultModel?: string;
    error?: string;
  }>({ checking: false });

  useEffect(() => {
    if (!prefsSavedAt) return;
    setShowSavedToast(true);
    const t = setTimeout(() => setShowSavedToast(false), 1800);
    return () => clearTimeout(t);
  }, [prefsSavedAt]);

  const handleCheckEngineHealth = async () => {
    setHealthState({ checking: true });
    try {
      const resp = await fetch('/api/health');
      const data = await resp.json();
      if (!resp.ok) throw new Error(data.error || 'Health check failed.');
      setHealthState({
        checking: false,
        ok: Boolean(data.ok),
        hasGeminiKey: Boolean(data.hasGeminiKey),
        defaultModel: data.models?.default || 'gemini-4-hydrogen',
      });
    } catch (err) {
      setHealthState({
        checking: false,
        ok: false,
        error: toFriendlyErrorMessage(err, 'Unable to inspect engine status.'),
      });
    }
  };

  return (
    <div className="h-full overflow-y-auto p-4 sm:p-8">
      <div className="mx-auto max-w-4xl space-y-6">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div>
            <h1 className="font-display text-2xl font-bold text-slate-900 dark:text-white">
              Personalization, Security &amp; System Settings
            </h1>
            <p className="mt-1 text-sm text-slate-600 dark:text-slate-400">
              Configure theme, language behavior, intelligence defaults, response style, privacy, and live diagnostics.
            </p>
          </div>
          <div className="flex items-center gap-2">
            {showSavedToast && (
              <span
                role="status"
                className="inline-flex items-center gap-1 rounded-lg border border-emerald-500/30 bg-emerald-500/10 px-2.5 py-1 text-xs font-medium text-emerald-600 dark:text-emerald-400"
              >
                <CheckCircle2 className="h-3.5 w-3.5" />
                <span>Saved</span>
              </span>
            )}
            <button
              type="button"
              onClick={onResetPrefs}
              className="inline-flex items-center gap-1.5 rounded-xl border border-slate-200 dark:border-white/15 px-3 py-1.5 text-xs font-medium text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-white/10"
            >
              <RotateCcw className="h-3.5 w-3.5" />
              <span>Reset Defaults</span>
            </button>
          </div>
        </div>

        {/* 1. Interface & Language */}
        <section className="rounded-2xl border border-slate-200 dark:border-white/10 bg-white dark:bg-[#080D1B] p-5 space-y-4">
          <h2 className="font-display text-base font-semibold text-slate-900 dark:text-white">
            Interface &amp; Language
          </h2>
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
            <div>
              <div className="mb-1.5 text-xs font-medium text-slate-500 dark:text-slate-400">
                Theme Mode
              </div>
              <div className="flex gap-2">
                <button
                  type="button"
                  onClick={() => onUpdatePrefs({ theme: 'dark' })}
                  className={`inline-flex flex-1 items-center justify-center gap-2 rounded-xl border px-3 py-2 text-xs font-semibold transition-colors ${
                    prefs.theme === 'dark'
                      ? 'border-[#8B5CFF] bg-[#8B5CFF]/15 text-[#8B5CFF] dark:text-white'
                      : 'border-slate-200 dark:border-white/15 text-slate-600 dark:text-slate-400'
                  }`}
                >
                  <Moon className="h-4 w-4" />
                  <span>Dark OS</span>
                </button>
                <button
                  type="button"
                  onClick={() => onUpdatePrefs({ theme: 'light' })}
                  className={`inline-flex flex-1 items-center justify-center gap-2 rounded-xl border px-3 py-2 text-xs font-semibold transition-colors ${
                    prefs.theme === 'light'
                      ? 'border-[#8B5CFF] bg-[#8B5CFF]/15 text-[#6d28d9]'
                      : 'border-slate-200 dark:border-white/15 text-slate-600 dark:text-slate-400'
                  }`}
                >
                  <Sun className="h-4 w-4" />
                  <span>Light</span>
                </button>
              </div>
            </div>

            <div>
              <label
                htmlFor="language-select"
                className="mb-1.5 block text-xs font-medium text-slate-500 dark:text-slate-400"
              >
                Interface Language &amp; Script Direction
              </label>
              <select
                id="language-select"
                value={prefs.language}
                onChange={(e) => onUpdatePrefs({ language: e.target.value as SupportedLanguage })}
                className="w-full rounded-xl border border-slate-200 dark:border-white/15 bg-slate-50 dark:bg-[#050508] px-3 py-2 text-xs font-medium"
              >
                <option value="en">English (LTR)</option>
                <option value="fr">Français (LTR)</option>
                <option value="ar">العربية (RTL)</option>
                <option value="darija">الدارجة المغربية · Moroccan Darija (RTL)</option>
              </select>
            </div>
          </div>

          <label className="inline-flex items-center gap-2 text-xs text-slate-700 dark:text-slate-300 cursor-pointer">
            <input
              type="checkbox"
              checked={prefs.autoMatchLanguage}
              onChange={(e) => onUpdatePrefs({ autoMatchLanguage: e.target.checked })}
            />
            <span>Automatically match OMNIX replies to the exact language &amp; dialect of my prompt</span>
          </label>
        </section>

        {/* 2. Intelligence Engine, Style & Custom Instructions */}
        <section className="rounded-2xl border border-slate-200 dark:border-white/10 bg-white dark:bg-[#080D1B] p-5 space-y-4">
          <div className="flex items-center gap-2">
            <Sparkles className="h-4 w-4 text-[#49BFFF]" />
            <h2 className="font-display text-base font-semibold text-slate-900 dark:text-white">
              Intelligence Engine &amp; Response Style
            </h2>
          </div>

          <div className="grid grid-cols-1 gap-4 sm:grid-cols-3">
            <div>
              <label
                htmlFor="model-override-select"
                className="mb-1.5 block text-xs font-medium text-slate-500 dark:text-slate-400"
              >
                Model Selection
              </label>
              <select
                id="model-override-select"
                value={prefs.modelOverride}
                onChange={(e) =>
                  onUpdatePrefs({
                    modelOverride: e.target.value as UserPreferences['modelOverride'],
                  })
                }
                className="w-full rounded-xl border border-slate-200 dark:border-white/15 bg-slate-50 dark:bg-[#050508] px-3 py-2 text-xs font-medium"
              >
                <option value="auto">Automatic Routing (Recommended)</option>
                <option value="gemini-4-hydrogen">Gemini 4 Hydrogen (Reasoning)</option>
                <option value="gemini-3.5-flash-lite">Gemini 3.5 Flash Lite (Fast)</option>
              </select>
            </div>

            <div>
              <label
                htmlFor="default-mode-select"
                className="mb-1.5 block text-xs font-medium text-slate-500 dark:text-slate-400"
              >
                Operating Mode
              </label>
              <select
                id="default-mode-select"
                value={prefs.preferredMode}
                onChange={(e) => onUpdatePrefs({ preferredMode: e.target.value as OmnixModeId })}
                className="w-full rounded-xl border border-slate-200 dark:border-white/15 bg-slate-50 dark:bg-[#050508] px-3 py-2 text-xs font-medium"
              >
                {Object.values(OMNIX_MODES).map((m) => (
                  <option key={m.id} value={m.id}>
                    {m.shortLabel}
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label
                htmlFor="intelligence-level-select"
                className="mb-1.5 block text-xs font-medium text-slate-500 dark:text-slate-400"
              >
                Intelligence Depth
              </label>
              <select
                id="intelligence-level-select"
                value={prefs.intelligenceLevel}
                onChange={(e) =>
                  onUpdatePrefs({ intelligenceLevel: e.target.value as IntelligenceLevel })
                }
                className="w-full rounded-xl border border-slate-200 dark:border-white/15 bg-slate-50 dark:bg-[#050508] px-3 py-2 text-xs font-medium"
              >
                {Object.values(INTELLIGENCE_LEVELS).map((lvl) => (
                  <option key={lvl.id} value={lvl.id}>
                    {lvl.label}
                  </option>
                ))}
              </select>
            </div>
          </div>

          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
            <div>
              <div className="mb-1.5 text-xs font-medium text-slate-500 dark:text-slate-400">
                Response Style
              </div>
              <div className="flex gap-2">
                {(
                  [
                    ['concise', 'Concise'],
                    ['balanced', 'Balanced'],
                    ['detailed', 'Detailed'],
                  ] as const
                ).map(([styleId, label]) => (
                  <button
                    key={styleId}
                    type="button"
                    onClick={() => onUpdatePrefs({ responseStyle: styleId })}
                    className={`flex-1 rounded-xl border px-3 py-2 text-xs font-semibold transition-colors ${
                      prefs.responseStyle === styleId
                        ? 'border-[#49BFFF] bg-[#49BFFF]/15 text-[#0284c7] dark:text-[#49BFFF]'
                        : 'border-slate-200 dark:border-white/15 text-slate-600 dark:text-slate-400'
                    }`}
                  >
                    {label}
                  </button>
                ))}
              </div>
            </div>

            <div className="flex flex-col justify-end gap-2.5 text-xs text-slate-700 dark:text-slate-300">
              <label className="inline-flex items-center gap-2 cursor-pointer">
                <input
                  type="checkbox"
                  checked={prefs.useEmojis}
                  onChange={(e) => onUpdatePrefs({ useEmojis: e.target.checked })}
                />
                <span>Use light, tasteful emojis in responses</span>
              </label>
              <label className="inline-flex items-center gap-2 cursor-pointer">
                <input
                  type="checkbox"
                  checked={prefs.privacySaveMemory}
                  onChange={(e) => onUpdatePrefs({ privacySaveMemory: e.target.checked })}
                />
                <span>Inject approved Memory Vault context into reasoning</span>
              </label>
              <label className="inline-flex items-center gap-2 cursor-pointer">
                <input
                  type="checkbox"
                  checked={prefs.notificationsEnabled}
                  onChange={(e) => onUpdatePrefs({ notificationsEnabled: e.target.checked })}
                />
                <span>Enable task completion notifications</span>
              </label>
            </div>
          </div>

          <div>
            <div className="mb-1.5 flex items-center justify-between text-xs font-medium text-slate-500 dark:text-slate-400">
              <label htmlFor="custom-instructions-input">Custom AI Instructions</label>
              <span className="font-mono tabular-nums text-[11px]">
                {prefs.customInstructions.length} / 4000
              </span>
            </div>
            <textarea
              id="custom-instructions-input"
              dir="auto"
              maxLength={4000}
              value={prefs.customInstructions}
              onChange={(e) => onUpdatePrefs({ customInstructions: e.target.value })}
              rows={3}
              placeholder="Specify your preferred communication style, engineering standards, or domain context..."
              className="w-full rounded-xl border border-slate-200 dark:border-white/15 bg-slate-50 dark:bg-[#050508] p-3 text-sm focus:outline-none focus:ring-2 focus:ring-[#49BFFF]"
            />
          </div>
        </section>

        {/* 3. Account, Diagnostics & Data Management */}
        <div className="grid grid-cols-1 gap-6 md:grid-cols-2">
          <div className="rounded-2xl border border-slate-200 dark:border-white/10 bg-white dark:bg-[#080D1B] p-5 space-y-4">
            <h2 className="font-display text-base font-semibold text-slate-900 dark:text-white">
              Account, Storage &amp; Diagnostics
            </h2>
            <div className="text-xs text-slate-600 dark:text-slate-300">
              {user
                ? `Signed in as ${user.email}`
                : 'Using local browser storage. Sign in with Google to sync across devices.'}
            </div>

            {authError && (
              <div className="flex items-start justify-between gap-2 rounded-xl border border-rose-500/30 bg-rose-500/10 p-2.5 text-xs text-rose-600 dark:text-rose-300">
                <span>{authError}</span>
                <button
                  type="button"
                  onClick={onDismissAuthError}
                  aria-label="Dismiss auth notice"
                  className="shrink-0"
                >
                  <X className="h-3.5 w-3.5" />
                </button>
              </div>
            )}

            <div className="flex flex-wrap gap-2">
              {user ? (
                <button
                  type="button"
                  onClick={onSignOut}
                  className="rounded-xl border border-slate-200 dark:border-white/15 px-4 py-2 text-xs font-semibold hover:bg-slate-100 dark:hover:bg-white/10"
                >
                  Sign Out
                </button>
              ) : (
                <button
                  type="button"
                  onClick={onSignIn}
                  className="rounded-xl bg-[#8B5CFF] px-4 py-2 text-xs font-semibold text-white"
                >
                  Sign in with Google
                </button>
              )}

              <button
                type="button"
                onClick={() => void handleCheckEngineHealth()}
                disabled={healthState.checking}
                className="inline-flex items-center gap-1.5 rounded-xl border border-slate-200 dark:border-white/15 px-3.5 py-2 text-xs font-medium hover:bg-slate-100 dark:hover:bg-white/10"
              >
                <Activity className="h-3.5 w-3.5 text-[#49BFFF]" />
                <span>{healthState.checking ? 'Checking...' : 'Verify Engine Status'}</span>
              </button>
            </div>

            {healthState.ok !== undefined && (
              <div
                className={`rounded-xl border p-2.5 text-xs ${
                  healthState.ok
                    ? 'border-emerald-500/30 bg-emerald-500/10 text-emerald-700 dark:text-emerald-300'
                    : 'border-rose-500/30 bg-rose-500/10 text-rose-600 dark:text-rose-300'
                }`}
              >
                {healthState.ok
                  ? `Engine Online · API Key: ${healthState.hasGeminiKey ? 'Configured' : 'Missing'} · Model: ${healthState.defaultModel}`
                  : healthState.error || 'Engine check failed.'}
              </div>
            )}

            <div className="border-t border-slate-200 dark:border-white/10 pt-3 space-y-2">
              <div className="text-[11px] font-medium text-slate-500 dark:text-slate-400">
                Workspace Data ({localStats.conversations} threads · {localStats.projects} projects · {localStats.memories} memories · {localStats.files} files)
              </div>
              {confirmClearData ? (
                <div className="flex flex-wrap items-center gap-2 rounded-xl border border-rose-500/30 bg-rose-500/10 p-2.5 text-xs">
                  <span className="text-rose-700 dark:text-rose-300">
                    Clear all local threads, projects, memories, and files?
                  </span>
                  <button
                    type="button"
                    onClick={() => {
                      onClearLocalData();
                      setConfirmClearData(false);
                    }}
                    className="rounded-lg bg-rose-600 px-3 py-1 font-semibold text-white"
                  >
                    Confirm Clear
                  </button>
                  <button
                    type="button"
                    onClick={() => setConfirmClearData(false)}
                    className="rounded-lg px-2.5 py-1 text-slate-500 hover:text-slate-900 dark:hover:text-white"
                  >
                    Cancel
                  </button>
                </div>
              ) : (
                <button
                  type="button"
                  onClick={() => setConfirmClearData(true)}
                  className="inline-flex items-center gap-1.5 rounded-xl border border-rose-500/30 px-3 py-1.5 text-xs font-medium text-rose-600 dark:text-rose-400 hover:bg-rose-500/10"
                >
                  <Trash2 className="h-3.5 w-3.5" />
                  <span>Clear Local Workspace Data</span>
                </button>
              )}
            </div>

            <div className="border-t border-slate-200 dark:border-white/10 pt-3 space-y-1.5 text-xs text-slate-500 dark:text-slate-400">
              <div className="flex justify-between">
                <span>New Conversation</span>
                <kbd className="font-mono">Ctrl / ⌘ + K</kbd>
              </div>
              <div className="flex justify-between">
                <span>Toggle Theme</span>
                <kbd className="font-mono">Ctrl / ⌘ + J</kbd>
              </div>
              <div className="flex justify-between">
                <span>Send Command</span>
                <kbd className="font-mono">Enter</kbd>
              </div>
              <div className="flex justify-between">
                <span>Close Panel / Menu</span>
                <kbd className="font-mono">Esc</kbd>
              </div>
            </div>
          </div>

          <div className="rounded-2xl border border-slate-200 dark:border-white/10 bg-white dark:bg-[#080D1B] p-5 space-y-3">
            <div className="flex items-center gap-2">
              <Shield className="h-4 w-4 text-[#49BFFF]" />
              <h2 className="font-display text-base font-semibold text-slate-900 dark:text-white">
                Security &amp; Action Audit History
              </h2>
            </div>
            {auditLogs.length === 0 ? (
              <p className="text-xs text-slate-500">
                No sensitive authorization events recorded yet. High-risk operations in Autonomous Mode are logged here with your decision.
              </p>
            ) : (
              <div className="max-h-72 overflow-y-auto space-y-2 text-xs">
                {auditLogs.map((log) => (
                  <div
                    key={log.id}
                    className="flex items-center justify-between gap-2 border-b border-slate-200 dark:border-white/10 pb-1.5"
                  >
                    <span className="text-slate-700 dark:text-slate-200">{log.summary}</span>
                    <span className={log.approved ? 'text-emerald-500 font-medium' : 'text-rose-500 font-medium'}>
                      {log.approved ? 'Approved' : 'Denied'}
                    </span>
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}
