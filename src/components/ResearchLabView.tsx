import { useState } from 'react';
import {
  AlertCircle,
  CheckCircle2,
  ExternalLink,
  Globe,
  Link2,
  Search,
  Save,
  X,
} from 'lucide-react';
import { MarkdownView } from './MarkdownView';
import { toFriendlyErrorMessage } from '../lib/omnixEngine';
import type { AgentId, CitationSource, CoreActivityState } from '../types/omnix';

interface ResearchLabViewProps {
  language: string;
  onCoreStateChange: (state: CoreActivityState, agents: AgentId[], task: string, progress: number) => void;
  onRecordActivity: (label: string) => void;
  onSaveReport: (name: string, content: string) => void;
}

export function ResearchLabView({
  language,
  onCoreStateChange,
  onRecordActivity,
  onSaveReport,
}: ResearchLabViewProps) {
  const [query, setQuery] = useState('');
  const [urlInput, setUrlInput] = useState('');
  const [urls, setUrls] = useState<string[]>([]);
  const [depth, setDepth] = useState<'focused' | 'deep'>('deep');
  const [isResearching, setIsResearching] = useState(false);
  const [errorMsg, setErrorMsg] = useState('');
  const [urlPreview, setUrlPreview] = useState<{ url: string; status: number; excerpt: string } | null>(null);
  const [result, setResult] = useState<{
    report: string;
    citations: CitationSource[];
    verifiedSourceCount: number;
    hasUncertaintiesFlagged: boolean;
  } | null>(null);

  const handleAddUrl = () => {
    const trimmed = urlInput.trim();
    if (!trimmed) return;
    if (!/^https?:\/\//i.test(trimmed)) {
      setErrorMsg('URLs must begin with http:// or https://');
      return;
    }
    setErrorMsg('');
    if (!urls.includes(trimmed) && urls.length < 6) {
      setUrls((prev) => [...prev, trimmed]);
    }
    setUrlInput('');
  };

  const handleInspectUrl = async (targetUrl: string) => {
    setErrorMsg('');
    onCoreStateChange('RESEARCHING', ['research'], `Inspecting ${targetUrl}`, 40);
    try {
      const resp = await fetch('/api/omnix/url-fetch', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ url: targetUrl }),
      });
      const data = await resp.json();
      if (!resp.ok) throw new Error(data.error || 'Unable to inspect website.');
      setUrlPreview(data);
      onRecordActivity(`Inspected website ${targetUrl}`);
    } catch (err) {
      setErrorMsg(toFriendlyErrorMessage(err, 'Unable to inspect website. Please verify the URL.'));
    } finally {
      onCoreStateChange('IDLE', ['research'], 'Website inspection complete', 100);
    }
  };

  const handleRunResearch = async () => {
    if (!query.trim() || isResearching) return;
    setIsResearching(true);
    setErrorMsg('');
    onCoreStateChange('RESEARCHING', ['master', 'research'], 'Verifying live sources', 35);
    onRecordActivity(`Research query: ${query.slice(0, 48)}`);

    try {
      const resp = await fetch('/api/omnix/research', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ query: query.trim(), urls, depth, language }),
      });
      const data = await resp.json();
      if (!resp.ok) throw new Error(data.error || 'Research request failed.');
      setResult(data);
      onCoreStateChange('IDLE', ['research'], 'Research verified', 100);
    } catch (err) {
      setErrorMsg(toFriendlyErrorMessage(err, 'Research request failed. Please try again.'));
      onCoreStateChange('IDLE', ['research'], 'Research failed', 0);
    } finally {
      setIsResearching(false);
    }
  };

  return (
    <div className="h-full overflow-y-auto p-4 sm:p-8">
      <div className="mx-auto max-w-5xl space-y-6">
        <div>
          <h1 className="font-display text-2xl font-bold text-slate-900 dark:text-white">
            OMNIX Research Lab
          </h1>
          <p className="mt-1 text-sm text-slate-600 dark:text-slate-400">
            Live Google Search grounding, URL context comparison, clickable citations, and explicit uncertainty indicators.
          </p>
        </div>

        <div className="rounded-2xl border border-slate-200 dark:border-white/10 bg-white dark:bg-[#0b0d16]/85 backdrop-blur-md p-5 space-y-4">
          <div className="flex flex-col gap-3 sm:flex-row">
            <input
              type="text"
              dir="auto"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === 'Enter' && query.trim()) {
                  e.preventDefault();
                  void handleRunResearch();
                }
              }}
              placeholder="Enter a research topic, technical question, or claim to fact-check..."
              aria-label="Research Query"
              className="flex-1 rounded-xl border border-slate-200 dark:border-white/15 bg-slate-50 dark:bg-[#05060b]/85 px-4 py-2.5 text-sm focus:outline-none focus:ring-2 focus:ring-[#4d7cff]"
            />

            <div className="flex items-center gap-2">
              <select
                aria-label="Research Depth"
                value={depth}
                onChange={(e) => setDepth(e.target.value as 'focused' | 'deep')}
                className="rounded-xl border border-slate-200 dark:border-white/15 bg-slate-50 dark:bg-[#050508] px-3 py-2.5 text-xs font-medium"
              >
                <option value="deep">Deep Verification</option>
                <option value="focused">Focused Brief</option>
              </select>

              <button
                type="button"
                onClick={handleRunResearch}
                disabled={isResearching || !query.trim()}
                className="inline-flex items-center gap-2 rounded-xl bg-[#4d7cff] hover:bg-[#3f6ef0] px-5 py-2.5 text-xs font-semibold text-white disabled:opacity-40 whitespace-nowrap transition-colors"
              >
                <Search className="h-4 w-4" />
                <span>{isResearching ? 'Verifying...' : 'Run Research'}</span>
              </button>
            </div>
          </div>

          {/* URL Context / Website Inspector */}
          <div className="border-t border-slate-200 dark:border-white/10 pt-3">
            <div className="flex flex-col gap-2 sm:flex-row sm:items-center">
              <div className="relative flex-1">
                <Link2 className="pointer-events-none absolute start-3 top-2.5 h-4 w-4 text-slate-400" />
                <input
                  type="url"
                  value={urlInput}
                  onChange={(e) => setUrlInput(e.target.value)}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter' && urlInput.trim()) {
                      e.preventDefault();
                      handleAddUrl();
                    }
                  }}
                  placeholder="Optional: Add specific source URL (https://...) to compare or inspect"
                  aria-label="Reference URL"
                  className="w-full rounded-xl border border-slate-200 dark:border-white/15 bg-slate-50 dark:bg-[#050508] ps-9 pe-3 py-2 text-xs focus:outline-none focus:ring-2 focus:ring-[#4d7cff]"
                />
              </div>
              <button
                type="button"
                onClick={handleAddUrl}
                className="rounded-xl border border-slate-200 dark:border-white/15 px-3.5 py-2 text-xs font-medium hover:bg-slate-100 dark:hover:bg-white/10"
              >
                Add Source URL
              </button>
            </div>

            {urls.length > 0 && (
              <div className="mt-2.5 flex flex-wrap gap-2">
                {urls.map((u) => (
                  <div
                    key={u}
                    className="inline-flex items-center gap-2 rounded-lg border border-slate-200 dark:border-white/10 bg-slate-50 dark:bg-white/5 px-2.5 py-1 text-xs"
                  >
                    <Globe className="h-3.5 w-3.5 text-[#49BFFF]" />
                    <span className="max-w-[220px] truncate">{u}</span>
                    <button
                      type="button"
                      onClick={() => handleInspectUrl(u)}
                      className="text-[11px] font-medium text-[#4d7cff] dark:text-[#7aa2ff] hover:underline"
                    >
                      Inspect
                    </button>
                    <button
                      type="button"
                      onClick={() => setUrls((prev) => prev.filter((x) => x !== u))}
                      aria-label={`Remove URL ${u}`}
                      className="text-slate-400 hover:text-rose-400"
                    >
                      ×
                    </button>
                  </div>
                ))}
              </div>
            )}
          </div>

          {errorMsg && (
            <div className="flex items-center justify-between gap-2 rounded-xl border border-rose-500/30 bg-rose-500/10 p-3 text-xs text-rose-600 dark:text-rose-300">
              <span>{errorMsg}</span>
              <button
                type="button"
                onClick={() => setErrorMsg('')}
                aria-label="Dismiss error"
                className="shrink-0 text-rose-400 hover:text-rose-200"
              >
                <X className="h-3.5 w-3.5" />
              </button>
            </div>
          )}
        </div>

        {urlPreview && (
          <div className="rounded-2xl border border-slate-200 dark:border-white/10 bg-white dark:bg-[#080D1B] p-5">
            <div className="flex items-center justify-between text-xs text-slate-500 dark:text-slate-400">
              <span className="font-mono">HTTP {urlPreview.status} · {urlPreview.url}</span>
              <button
                type="button"
                onClick={() => setUrlPreview(null)}
                className="hover:text-slate-900 dark:hover:text-white"
              >
                Close
              </button>
            </div>
            <p className="mt-2 max-h-40 overflow-y-auto text-xs leading-relaxed text-slate-700 dark:text-slate-300">
              {urlPreview.excerpt}
            </p>
          </div>
        )}

        {result && (
          <div className="space-y-4">
            {/* Verification Bar */}
            <div className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-slate-200 dark:border-white/10 bg-white dark:bg-[#080D1B] px-5 py-3.5 text-xs">
              <div className="flex flex-wrap items-center gap-4">
                <span className="inline-flex items-center gap-1.5 font-medium text-emerald-600 dark:text-emerald-400">
                  <CheckCircle2 className="h-4 w-4" />
                  <span className="tabular-nums">{result.verifiedSourceCount}</span> Verified Grounding Sources
                </span>
                {result.hasUncertaintiesFlagged && (
                  <span className="inline-flex items-center gap-1.5 text-amber-600 dark:text-amber-400">
                    <AlertCircle className="h-4 w-4" />
                    Uncertainty & Evidence Gaps Highlighted
                  </span>
                )}
              </div>

              <button
                type="button"
                onClick={() => {
                  const md = `# Research Report: ${query}\n\n${result.report}\n\n## Verified Citations\n${result.citations.map((c) => `- [${c.title}](${c.url})`).join('\n')}`;
                  onSaveReport(`research-${Date.now()}.md`, md);
                  onRecordActivity('Saved research report to Files');
                }}
                className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 dark:border-white/15 px-3 py-1.5 font-medium hover:bg-slate-100 dark:hover:bg-white/10"
              >
                <Save className="h-3.5 w-3.5" />
                <span>Save Report</span>
              </button>
            </div>

            <div className="rounded-2xl border border-slate-200 dark:border-white/10 bg-white dark:bg-[#080D1B] p-6">
              <MarkdownView content={result.report} />
            </div>

            {result.citations.length > 0 && (
              <div className="rounded-2xl border border-slate-200 dark:border-white/10 bg-white dark:bg-[#080D1B] p-5">
                <h2 className="font-display text-sm font-semibold text-slate-900 dark:text-white">
                  Clickable Grounding Citations
                </h2>
                <div className="mt-3 grid grid-cols-1 gap-2 sm:grid-cols-2">
                  {result.citations.map((c) => (
                    <a
                      key={c.url}
                      href={c.url}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="flex items-center justify-between gap-2 rounded-xl border border-slate-200 dark:border-white/10 bg-slate-50 dark:bg-[#050508] px-3.5 py-2.5 text-xs text-sky-700 dark:text-[#49BFFF] hover:border-[#49BFFF]"
                    >
                      <span className="truncate font-medium">{c.title}</span>
                      <ExternalLink className="h-3.5 w-3.5 shrink-0" />
                    </a>
                  ))}
                </div>
              </div>
            )}
          </div>
        )}
      </div>
    </div>
  );
}
