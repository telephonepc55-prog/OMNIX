import { useState } from 'react';
import {
  CheckCircle2,
  Clock,
  ExternalLink,
  Play,
  ShieldAlert,
  TerminalSquare,
  X,
  XCircle,
} from 'lucide-react';
import { MarkdownView } from './MarkdownView';
import { OMNIX_AGENTS, toFriendlyErrorMessage } from '../lib/omnixEngine';
import type {
  AgentId,
  AutonomousStage,
  CoreActivityState,
} from '../types/omnix';

interface AutonomousWorkerViewProps {
  language: string;
  projectInstructions: string;
  onCoreStateChange: (state: CoreActivityState, agents: AgentId[], task: string, progress: number) => void;
  onRecordActivity: (label: string) => void;
  onLogAudit: (actionType: string, summary: string, approved: boolean) => void;
  onSaveDeliverable: (name: string, content: string) => void;
}

export function AutonomousWorkerView({
  language,
  projectInstructions,
  onCoreStateChange,
  onRecordActivity,
  onLogAudit,
  onSaveDeliverable,
}: AutonomousWorkerViewProps) {
  const [goal, setGoal] = useState('');
  const [stages, setStages] = useState<AutonomousStage[]>([]);
  const [isPlanning, setIsPlanning] = useState(false);
  const [isExecuting, setIsExecuting] = useState(false);
  const [errorMsg, setErrorMsg] = useState('');

  const handleCreatePlan = async () => {
    if (!goal.trim() || isPlanning) return;
    setIsPlanning(true);
    setErrorMsg('');
    onCoreStateChange('THINKING', ['master', 'planner'], 'Planning autonomous workflow', 15);

    try {
      const resp = await fetch('/api/omnix/autonomous/plan', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ goal: goal.trim(), language, projectInstructions }),
      });
      const data = await resp.json();
      if (!resp.ok) throw new Error(data.error || 'Failed to plan workflow.');
      setStages(data.stages || []);
      onRecordActivity(`Planned ${data.stages?.length ?? 0} autonomous stages`);
      onCoreStateChange('IDLE', ['master', 'automation'], 'Plan ready for execution', 20);
    } catch (err) {
      setErrorMsg(toFriendlyErrorMessage(err, 'Failed to plan autonomous workflow.'));
      onCoreStateChange('IDLE', ['master'], 'Planning failed', 0);
    } finally {
      setIsPlanning(false);
    }
  };

  const executeStage = async (stageIndex: number, currentStages: AutonomousStage[]) => {
    const target = currentStages[stageIndex];
    if (!target) return currentStages;

    const updated = currentStages.map((s, idx) =>
      idx === stageIndex ? { ...s, status: 'running' as const } : s
    );
    setStages(updated);
    const pct = Math.round(((stageIndex + 0.5) / updated.length) * 100);
    onCoreStateChange('EXECUTING', ['master', target.agentId], target.title, pct);

    const previousOutputs = updated
      .slice(0, stageIndex)
      .filter((s) => s.output)
      .map((s) => `${s.title}:\n${s.output}`);

    try {
      const resp = await fetch('/api/omnix/autonomous/step', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          goal,
          stageTitle: target.title,
          agentId: target.agentId,
          actionKind: target.actionKind,
          previousOutputs,
          language,
        }),
      });
      const data = await resp.json();
      if (!resp.ok) throw new Error(data.error || 'Stage execution failed.');

      const finished = updated.map((s, idx) =>
        idx === stageIndex
          ? {
              ...s,
              status: 'completed' as const,
              output: data.output,
              citations: data.citations || [],
            }
          : s
      );
      setStages(finished);
      onRecordActivity(`Completed stage: ${target.title}`);
      return finished;
    } catch (err) {
      const failed = updated.map((s, idx) =>
        idx === stageIndex
          ? {
              ...s,
              status: 'failed' as const,
              output: toFriendlyErrorMessage(err, 'Stage execution failed.'),
            }
          : s
      );
      setStages(failed);
      return failed;
    }
  };

  const handleRunSafeStages = async () => {
    if (isExecuting || stages.length === 0) return;
    setIsExecuting(true);
    let working = [...stages];

    for (let i = 0; i < working.length; i++) {
      if (working[i].status === 'completed' || working[i].status === 'skipped') continue;
      if (working[i].requiresAuthorization && working[i].status === 'awaiting_approval') {
        onCoreStateChange('IDLE', ['security', 'automation'], 'Awaiting operator authorization', Math.round((i / working.length) * 100));
        break;
      }
      working = await executeStage(i, working);
    }

    const doneCount = working.filter((s) => s.status === 'completed').length;
    onCoreStateChange('IDLE', ['master', 'automation'], 'Autonomous run paused/complete', Math.round((doneCount / working.length) * 100));
    setIsExecuting(false);
  };

  const handleApproveStage = async (idx: number) => {
    const stage = stages[idx];
    if (!stage) return;
    onLogAudit('autonomous_sensitive_action', `Approved: ${stage.title}`, true);
    const approvedList = stages.map((s, i) =>
      i === idx ? { ...s, requiresAuthorization: false, status: 'pending' as const } : s
    );
    setStages(approvedList);
    setIsExecuting(true);
    await executeStage(idx, approvedList);
    setIsExecuting(false);
    onCoreStateChange('IDLE', ['master'], 'Authorized stage executed', 100);
  };

  const handleRejectStage = (idx: number) => {
    const stage = stages[idx];
    if (!stage) return;
    onLogAudit('autonomous_sensitive_action', `Denied: ${stage.title}`, false);
    setStages((prev) =>
      prev.map((s, i) => (i === idx ? { ...s, status: 'skipped' as const, output: 'Skipped by operator security gate.' } : s))
    );
  };

  const handleSaveReport = () => {
    const content = [
      `# Autonomous Deliverable: ${goal}`,
      '',
      ...stages.map((s, i) => `## ${i + 1}. ${s.title} (${s.status})\n\n${s.output || ''}`),
    ].join('\n\n');
    onSaveDeliverable(`autonomous-${Date.now()}.md`, content);
    onRecordActivity('Saved autonomous deliverable to Files');
  };

  return (
    <div className="h-full overflow-y-auto p-4 sm:p-8">
      <div className="mx-auto max-w-5xl space-y-6">
        <div>
          <h1 className="font-display text-2xl font-bold text-slate-900 dark:text-white">
            Autonomous Digital Worker
          </h1>
          <p className="mt-1 text-sm text-slate-600 dark:text-slate-400">
            Transforms high-level goals into visual execution stages with explicit authorization gates for sensitive operations.
          </p>
        </div>

        <div className="rounded-2xl border border-slate-200 dark:border-white/10 bg-white dark:bg-[#0b0d16]/85 backdrop-blur-md p-5 space-y-4">
          <textarea
            dir="auto"
            value={goal}
            onChange={(e) => setGoal(e.target.value)}
            rows={3}
            placeholder="Describe a project or workflow for OMNIX to plan and execute (e.g., 'Research European fintech compliance rules, generate a checklist report, and prepare a launch summary' or 'Audit and delete outdated logs')..."
            aria-label="Autonomous Goal"
            className="w-full rounded-xl border border-slate-200 dark:border-white/15 bg-slate-50 dark:bg-[#05060b]/85 p-3.5 text-sm focus:outline-none focus:ring-2 focus:ring-[#4d7cff]"
          />
          <div className="flex flex-wrap items-center justify-between gap-3">
            <button
              type="button"
              onClick={handleCreatePlan}
              disabled={isPlanning || !goal.trim()}
              className="inline-flex items-center gap-2 rounded-xl bg-[#8b5cf6] px-4 py-2.5 text-xs font-semibold text-white hover:bg-[#7b49ff] disabled:opacity-40"
            >
              <TerminalSquare className="h-4 w-4" />
              <span>{isPlanning ? 'Generating Plan...' : 'Build Execution Plan'}</span>
            </button>

            {stages.length > 0 && (
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={handleRunSafeStages}
                  disabled={isExecuting}
                  className="inline-flex items-center gap-2 rounded-xl bg-[#4d7cff] hover:bg-[#3f6ef0] px-4 py-2.5 text-xs font-semibold text-white disabled:opacity-40 transition-colors"
                >
                  <Play className="h-4 w-4" />
                  <span>{isExecuting ? 'Executing...' : 'Run Next Stages'}</span>
                </button>
                <button
                  type="button"
                  onClick={handleSaveReport}
                  className="rounded-xl border border-slate-200 dark:border-white/15 px-3.5 py-2.5 text-xs font-medium text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-white/10"
                >
                  Save Deliverable
                </button>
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

        {/* Visual Execution Timeline */}
        {stages.length > 0 && (
          <div className="space-y-4">
            {stages.map((stage, idx) => {
              const agentName = OMNIX_AGENTS[stage.agentId]?.name || 'Automation Agent';
              return (
                <div
                  key={stage.id}
                  className={`rounded-2xl border p-5 ${
                    stage.status === 'awaiting_approval'
                      ? 'border-amber-500/50 bg-amber-500/5 dark:bg-amber-500/10'
                      : 'border-slate-200 dark:border-white/10 bg-white dark:bg-[#080D1B]'
                  }`}
                >
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="flex items-center gap-3">
                      <span className="font-mono text-xs tabular-nums text-slate-400">
                        {String(idx + 1).padStart(2, '0')}
                      </span>
                      <h3 className="font-display text-base font-semibold text-slate-900 dark:text-white">
                        {stage.title}
                      </h3>
                    </div>

                    <div className="flex items-center gap-2 text-xs">
                      <span className="text-slate-500 dark:text-slate-400">{agentName}</span>
                      <span aria-hidden="true">·</span>
                      {stage.status === 'completed' && (
                        <span className="inline-flex items-center gap-1 text-emerald-600 dark:text-emerald-400 font-medium">
                          <CheckCircle2 className="h-3.5 w-3.5" />
                          Completed
                        </span>
                      )}
                      {stage.status === 'awaiting_approval' && (
                        <span className="inline-flex items-center gap-1 text-amber-600 dark:text-amber-400 font-medium">
                          <ShieldAlert className="h-3.5 w-3.5" />
                          Authorization Required
                        </span>
                      )}
                      {stage.status === 'running' && (
                        <span className="inline-flex items-center gap-1 text-[#4d7cff] dark:text-[#7aa2ff] font-medium">
                          <Clock className="h-3.5 w-3.5" />
                          Executing
                        </span>
                      )}
                      {stage.status === 'pending' && (
                        <span className="text-slate-500">Queued</span>
                      )}
                      {stage.status === 'skipped' && (
                        <span className="inline-flex items-center gap-1 text-slate-500">
                          <XCircle className="h-3.5 w-3.5" />
                          Skipped
                        </span>
                      )}
                    </div>
                  </div>

                  {stage.status === 'awaiting_approval' && (
                    <div className="mt-4 flex flex-wrap items-center justify-between gap-3 rounded-xl border border-amber-500/30 bg-white/70 dark:bg-[#050508]/70 p-3.5">
                      <div className="text-xs text-slate-700 dark:text-amber-200">
                        <strong className="font-semibold">Security Gate:</strong>{' '}
                        {stage.authorizationReason}
                      </div>
                      <div className="flex items-center gap-2">
                        <button
                          type="button"
                          onClick={() => handleRejectStage(idx)}
                          className="rounded-lg border border-slate-300 dark:border-white/15 px-3 py-1.5 text-xs font-medium text-slate-700 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-white/10"
                        >
                          Deny & Skip
                        </button>
                        <button
                          type="button"
                          onClick={() => handleApproveStage(idx)}
                          className="rounded-lg bg-amber-600 px-3 py-1.5 text-xs font-semibold text-white hover:bg-amber-500"
                        >
                          Authorize Execution
                        </button>
                      </div>
                    </div>
                  )}

                  {stage.output && (
                    <div className="mt-4 border-t border-slate-200 dark:border-white/10 pt-3">
                      <MarkdownView content={stage.output} />
                      {stage.citations && stage.citations.length > 0 && (
                        <div className="mt-3 flex flex-wrap gap-2">
                          {stage.citations.map((c) => (
                            <a
                              key={c.url}
                              href={c.url}
                              target="_blank"
                              rel="noopener noreferrer"
                              className="inline-flex items-center gap-1 rounded-md border border-slate-200 dark:border-white/10 px-2 py-1 text-xs text-[#0284c7] dark:text-[#49BFFF]"
                            >
                              <span className="max-w-[180px] truncate">{c.title}</span>
                              <ExternalLink className="h-3 w-3" />
                            </a>
                          ))}
                        </div>
                      )}
                    </div>
                  )}
                </div>
              );
            })}
          </div>
        )}
      </div>
    </div>
  );
}
