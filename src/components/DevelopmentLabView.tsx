import { useState } from 'react';
import {
  Check,
  Code2,
  Download,
  Eye,
  FileCode,
  Play,
  RotateCcw,
  Save,
  Terminal,
  X,
} from 'lucide-react';
import { toFriendlyErrorMessage } from '../lib/omnixEngine';
import type { AgentId, CoreActivityState } from '../types/omnix';

interface DevelopmentLabViewProps {
  language: string;
  onCoreStateChange: (state: CoreActivityState, agents: AgentId[], task: string, progress: number) => void;
  onRecordActivity: (label: string) => void;
  onSaveFile: (name: string, kind: 'code', content: string) => void;
}

interface GeneratedFile {
  path: string;
  language: string;
  content: string;
}

const DEFAULT_SANDBOX_CODE = `// OMNIX Isolated Node VM Sandbox
function fibonacci(n) {
  const seq = [0, 1];
  for (let i = 2; i < n; i++) seq.push(seq[i - 1] + seq[i - 2]);
  return seq.slice(0, n);
}

const result = fibonacci(10);
console.log("Sequence:", result.join(", "));
console.log("Sum:", result.reduce((a, b) => a + b, 0));
result;`;

const DEFAULT_PREVIEW_HTML = `<!doctype html>
<html>
<head>
<style>
  body { margin:0; font-family: system-ui, sans-serif; background:#05060b; color:#e7e9f0; display:grid; place-items:center; min-height:100vh; }
  .card { border:1px solid rgba(77,124,255,0.3); background:#0b0d16; padding:24px; border-radius:16px; max-width:380px; text-align:center; }
  button { background:#8b5cf6; color:white; border:none; padding:10px 18px; border-radius:8px; cursor:pointer; font-weight:600; margin-top:12px; }
</style>
</head>
<body>
  <div class="card">
    <h2>OMNIX Live Preview Ready</h2>
    <p id="status">Generate an application or edit HTML to inspect live execution.</p>
    <button onclick="document.getElementById('status').textContent = 'Interactive state verified at ' + new Date().toLocaleTimeString()">Test Interaction</button>
  </div>
</body>
</html>`;

export function DevelopmentLabView({
  language,
  onCoreStateChange,
  onRecordActivity,
  onSaveFile,
}: DevelopmentLabViewProps) {
  const [prompt, setPrompt] = useState('');
  const [stack, setStack] = useState('web');
  const [isGenerating, setIsGenerating] = useState(false);
  const [projectName, setProjectName] = useState('omnix-prototype');
  const [files, setFiles] = useState<GeneratedFile[]>([
    { path: 'src/app.js', language: 'javascript', content: DEFAULT_SANDBOX_CODE },
    { path: 'index.html', language: 'html', content: DEFAULT_PREVIEW_HTML },
  ]);
  const [activeFileIdx, setActiveFileIdx] = useState(0);
  const [previewHtml, setPreviewHtml] = useState(DEFAULT_PREVIEW_HTML);
  const [sandboxCode, setSandboxCode] = useState(DEFAULT_SANDBOX_CODE);
  const [sandboxOutput, setSandboxOutput] = useState<{
    ok?: boolean;
    stdout: string[];
    result?: string;
    error?: string;
    durationMs?: number;
  } | null>(null);
  const [isRunningSandbox, setIsRunningSandbox] = useState(false);
  const [errorMsg, setErrorMsg] = useState('');
  const [activePane, setActivePane] = useState<'preview' | 'sandbox'>('sandbox');
  const [savedFileToast, setSavedFileToast] = useState(false);

  const handleGenerateProject = async () => {
    if (!prompt.trim() || isGenerating) return;
    setIsGenerating(true);
    setErrorMsg('');
    onCoreStateChange('EXECUTING', ['developer', 'design', 'security'], 'Building software project', 40);

    try {
      const resp = await fetch('/api/omnix/dev/generate', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ prompt: prompt.trim(), stack, language }),
      });
      const data = await resp.json();
      if (!resp.ok) throw new Error(data.error || 'Project generation failed.');
      if (data.projectName) setProjectName(data.projectName);
      if (Array.isArray(data.files) && data.files.length > 0) {
        setFiles(data.files);
        setActiveFileIdx(0);
      }
      if (data.previewHtml) {
        setPreviewHtml(data.previewHtml);
        setActivePane('preview');
      }
      if (data.sandboxTestJs) setSandboxCode(data.sandboxTestJs);
      onRecordActivity(`Generated project: ${data.projectName || stack}`);
      onCoreStateChange('IDLE', ['developer'], 'Build ready', 100);
    } catch (err) {
      setErrorMsg(toFriendlyErrorMessage(err, 'Project generation failed. Please try again.'));
      onCoreStateChange('IDLE', ['developer'], 'Generation error', 0);
    } finally {
      setIsGenerating(false);
    }
  };

  const handleRunSandbox = async () => {
    if (!sandboxCode.trim() || isRunningSandbox) return;
    setIsRunningSandbox(true);
    onCoreStateChange('EXECUTING', ['developer'], 'Running isolated VM sandbox', 60);
    try {
      const resp = await fetch('/api/omnix/sandbox/run', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ code: sandboxCode }),
      });
      const data = await resp.json();
      setSandboxOutput(data);
      onRecordActivity('Executed code in VM sandbox');
    } catch (err) {
      setSandboxOutput({
        ok: false,
        stdout: [],
        error: toFriendlyErrorMessage(err, 'Sandbox execution failed.'),
      });
    } finally {
      setIsRunningSandbox(false);
      onCoreStateChange('IDLE', ['developer'], 'Sandbox finished', 100);
    }
  };

  const handleDownloadBundle = () => {
    const safeName = (projectName.trim() || 'omnix-prototype').toLowerCase().replace(/[^a-z0-9-]+/g, '-') || 'omnix-prototype';
    const bundle = JSON.stringify({ projectName: safeName, previewHtml, files }, null, 2);
    const blob = new Blob([bundle], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `${safeName}.omnix-project.json`;
    a.click();
    URL.revokeObjectURL(url);
    onSaveFile(`${safeName}.json`, 'code', bundle);
  };

  const activeFile = files[activeFileIdx];

  return (
    <div className="h-full overflow-y-auto p-4 sm:p-8">
      <div className="mx-auto max-w-6xl space-y-6">
        <div className="flex flex-wrap items-center justify-between gap-4">
          <div>
            <h1 className="font-display text-2xl font-bold text-slate-900 dark:text-white">
              OMNIX Development Lab
            </h1>
            <p className="mt-1 text-sm text-slate-600 dark:text-slate-400">
              Full-stack &amp; web generation, live sandboxed preview, isolated VM code runner, and downloadable bundles.
            </p>
          </div>
          <button
            type="button"
            onClick={handleDownloadBundle}
            className="inline-flex items-center gap-2 rounded-xl border border-slate-200 dark:border-white/15 px-3.5 py-2 text-xs font-medium hover:bg-slate-100 dark:hover:bg-white/10"
          >
            <Download className="h-4 w-4" />
            <span>Download Project Bundle</span>
          </button>
        </div>

        {/* Project Builder Bar */}
        <div className="rounded-2xl border border-slate-200 dark:border-white/10 bg-white dark:bg-[#0b0d16]/85 backdrop-blur-md p-4 space-y-3">
          <div className="flex flex-col gap-3 sm:flex-row">
            <select
              aria-label="Target Stack"
              value={stack}
              onChange={(e) => setStack(e.target.value)}
              className="rounded-xl border border-slate-200 dark:border-white/15 bg-slate-50 dark:bg-[#05060b]/85 px-3 py-2 text-xs font-medium"
            >
              <option value="web">Interactive Web App</option>
              <option value="fullstack">Full-Stack TypeScript API</option>
              <option value="game">2D Canvas Game</option>
              <option value="mobile-web">Mobile-First PWA</option>
            </select>
            <input
              type="text"
              dir="auto"
              value={prompt}
              onChange={(e) => setPrompt(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === 'Enter' && prompt.trim()) {
                  e.preventDefault();
                  void handleGenerateProject();
                }
              }}
              placeholder="Describe an app, API, database schema, or game to build and test..."
              aria-label="Development Specification"
              className="flex-1 rounded-xl border border-slate-200 dark:border-white/15 bg-slate-50 dark:bg-[#050508] px-4 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-[#4d7cff]"
            />
            <button
              type="button"
              onClick={handleGenerateProject}
              disabled={isGenerating || !prompt.trim()}
              className="inline-flex items-center justify-center gap-2 rounded-xl bg-[#8b5cf6] px-5 py-2 text-xs font-semibold text-white disabled:opacity-40 whitespace-nowrap"
            >
              <Code2 className="h-4 w-4" />
              <span>{isGenerating ? 'Building...' : 'Build Project'}</span>
            </button>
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

        <div className="grid grid-cols-1 gap-6 lg:grid-cols-2">
          {/* Code Explorer & Editor */}
          <div className="flex flex-col rounded-2xl border border-slate-200 dark:border-white/10 bg-white dark:bg-[#080D1B] overflow-hidden">
            <div className="flex items-center justify-between gap-2 border-b border-slate-200 dark:border-white/10 bg-slate-50 dark:bg-[#050508] px-3 py-2">
              <div className="flex items-center gap-1 overflow-x-auto">
                {files.map((f, idx) => (
                  <button
                    key={f.path}
                    type="button"
                    onClick={() => setActiveFileIdx(idx)}
                    className={`inline-flex items-center gap-1.5 rounded-lg px-2.5 py-1 text-xs font-mono whitespace-nowrap ${
                      idx === activeFileIdx
                        ? 'bg-[#8B5CFF] text-white'
                        : 'text-slate-600 dark:text-slate-400 hover:bg-slate-200/70 dark:hover:bg-white/10'
                    }`}
                  >
                    <FileCode className="h-3.5 w-3.5" />
                    <span>{f.path}</span>
                  </button>
                ))}
              </div>
              {activeFile && (
                <button
                  type="button"
                  onClick={() => {
                    onSaveFile(activeFile.path, 'code', activeFile.content);
                    setSavedFileToast(true);
                    setTimeout(() => setSavedFileToast(false), 1600);
                  }}
                  className="inline-flex shrink-0 items-center gap-1 rounded-lg border border-slate-200 dark:border-white/15 px-2.5 py-1 text-[11px] font-medium text-slate-600 dark:text-slate-300 hover:bg-slate-200/60 dark:hover:bg-white/10"
                >
                  {savedFileToast ? (
                    <>
                      <Check className="h-3 w-3 text-emerald-500" />
                      <span>Saved</span>
                    </>
                  ) : (
                    <>
                      <Save className="h-3 w-3" />
                      <span>Save File</span>
                    </>
                  )}
                </button>
              )}
            </div>
            <textarea
              value={activeFile?.content ?? ''}
              onChange={(e) => {
                const val = e.target.value;
                setFiles((prev) =>
                  prev.map((f, idx) => (idx === activeFileIdx ? { ...f, content: val } : f))
                );
                if (activeFile?.path.endsWith('.html')) {
                  setPreviewHtml(val);
                }
              }}
              aria-label="Code Editor"
              rows={18}
              className="w-full flex-1 resize-none bg-slate-950 p-4 font-mono text-xs leading-relaxed text-slate-100 focus:outline-none"
            />
          </div>

          {/* Right Pane: Sandbox Runner OR Live Preview */}
          <div className="flex flex-col rounded-2xl border border-slate-200 dark:border-white/10 bg-white dark:bg-[#080D1B] overflow-hidden">
            <div className="flex items-center justify-between border-b border-slate-200 dark:border-white/10 bg-slate-50 dark:bg-[#050508] px-3 py-2">
              <div className="flex items-center gap-1">
                <button
                  type="button"
                  onClick={() => setActivePane('sandbox')}
                  className={`inline-flex items-center gap-1.5 rounded-lg px-3 py-1 text-xs font-semibold ${
                    activePane === 'sandbox'
                      ? 'bg-[#8B5CFF] text-white'
                      : 'text-slate-600 dark:text-slate-400'
                  }`}
                >
                  <Terminal className="h-3.5 w-3.5" />
                  <span>VM Sandbox</span>
                </button>
                <button
                  type="button"
                  onClick={() => setActivePane('preview')}
                  className={`inline-flex items-center gap-1.5 rounded-lg px-3 py-1 text-xs font-semibold ${
                    activePane === 'preview'
                      ? 'bg-[#8B5CFF] text-white'
                      : 'text-slate-600 dark:text-slate-400'
                  }`}
                >
                  <Eye className="h-3.5 w-3.5" />
                  <span>Live Preview</span>
                </button>
              </div>

              {activePane === 'sandbox' && (
                <div className="flex items-center gap-1.5">
                  <button
                    type="button"
                    onClick={() => {
                      setSandboxCode(DEFAULT_SANDBOX_CODE);
                      setSandboxOutput(null);
                    }}
                    title="Reset Sandbox"
                    aria-label="Reset Sandbox"
                    className="rounded-lg border border-slate-200 dark:border-white/15 p-1.5 text-slate-500 hover:text-slate-900 dark:text-slate-400 dark:hover:text-white"
                  >
                    <RotateCcw className="h-3.5 w-3.5" />
                  </button>
                  <button
                    type="button"
                    onClick={handleRunSandbox}
                    disabled={isRunningSandbox}
                    className="inline-flex items-center gap-1.5 rounded-lg bg-[#4d7cff] hover:bg-[#3f6ef0] px-3 py-1 text-xs font-semibold text-white transition-colors"
                  >
                    <Play className="h-3.5 w-3.5" />
                    <span>{isRunningSandbox ? 'Running...' : 'Run in Sandbox'}</span>
                  </button>
                </div>
              )}
            </div>

            {activePane === 'sandbox' ? (
              <div className="flex flex-1 flex-col">
                <textarea
                  value={sandboxCode}
                  onChange={(e) => setSandboxCode(e.target.value)}
                  rows={11}
                  aria-label="Sandbox JavaScript Code"
                  className="w-full resize-none bg-slate-950 p-4 font-mono text-xs leading-relaxed text-cyan-200 focus:outline-none border-b border-white/10"
                />
                <div className="flex-1 bg-[#05060b] p-4 font-mono text-xs text-slate-200 space-y-1.5 min-h-[140px]">
                  <div className="flex items-center justify-between text-[11px] text-slate-400">
                    <span>Isolated Sandbox Output</span>
                    {sandboxOutput?.durationMs !== undefined && (
                      <span className="tabular-nums">{sandboxOutput.durationMs} ms</span>
                    )}
                  </div>
                  {sandboxOutput ? (
                    <>
                      {sandboxOutput.stdout.map((line, idx) => (
                        <div key={idx} className="text-emerald-300">
                          {line}
                        </div>
                      ))}
                      {sandboxOutput.result !== undefined && (
                        <div className="text-[#49BFFF]">Return: {sandboxOutput.result}</div>
                      )}
                      {sandboxOutput.error && (
                        <div className="text-rose-400">Error: {sandboxOutput.error}</div>
                      )}
                    </>
                  ) : (
                    <div className="text-slate-500">Click &quot;Run in Sandbox&quot; to execute safely on the server.</div>
                  )}
                </div>
              </div>
            ) : (
              <iframe
                title="OMNIX Live Project Preview"
                sandbox="allow-scripts"
                srcDoc={previewHtml}
                className="h-[400px] w-full border-0 bg-white"
              />
            )}
          </div>
        </div>
      </div>
    </div>
  );
}
