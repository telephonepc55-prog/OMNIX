import { useState } from 'react';
import { Bot, Check, ExternalLink, Network, Play, Send, X } from 'lucide-react';
import { OMNIX_AGENTS, toFriendlyErrorMessage } from '../lib/omnixEngine';
import { MarkdownView } from './MarkdownView';
import type { AgentId, CoreActivityState, SwarmStageResult } from '../types/omnix';

interface AgentsSwarmViewProps {
  initialTab: 'agents' | 'swarm';
  language: string;
  projectInstructions: string;
  onInvokeSingleAgent: (agentId: AgentId, prompt: string) => void;
  onCoreStateChange: (state: CoreActivityState, agents: AgentId[], task: string, progress: number) => void;
  onRecordActivity: (label: string) => void;
}

const SPECIALIST_IDS: AgentId[] = [
  'research',
  'developer',
  'design',
  'business',
  'writer',
  'analyst',
  'security',
  'creative',
  'planner',
  'teacher',
  'video',
  'automation',
];

export function AgentsSwarmView({
  initialTab,
  language,
  projectInstructions,
  onInvokeSingleAgent,
  onCoreStateChange,
  onRecordActivity,
}: AgentsSwarmViewProps) {
  const [tab, setTab] = useState<'agents' | 'swarm'>(initialTab);
  const [selectedAgents, setSelectedAgents] = useState<AgentId[]>([
    'research',
    'developer',
    'design',
    'security',
  ]);
  const [missionPrompt, setMissionPrompt] = useState('');
  const [agentDirectPrompt, setAgentDirectPrompt] = useState('');
  const [focusedAgent, setFocusedAgent] = useState<AgentId>('research');
  const [isRunning, setIsRunning] = useState(false);
  const [errorMsg, setErrorMsg] = useState('');
  const [swarmResult, setSwarmResult] = useState<{
    strategy: string;
    stages: SwarmStageResult[];
    synthesis: string;
    citations: Array<{ title: string; url: string }>;
  } | null>(null);

  const toggleAgent = (id: AgentId) => {
    setSelectedAgents((prev) => {
      if (prev.includes(id)) {
        return prev.length > 1 ? prev.filter((x) => x !== id) : prev;
      }
      if (prev.length >= 6) return prev;
      return [...prev, id];
    });
  };

  const handleLaunchSwarm = async () => {
    if (!missionPrompt.trim() || isRunning) return;
    setIsRunning(true);
    setErrorMsg('');
    onCoreStateChange('EXECUTING', ['master', ...selectedAgents], 'Running Multi-Agent Swarm', 35);
    onRecordActivity(`Launched Swarm (${selectedAgents.length} agents)`);

    try {
      const resp = await fetch('/api/omnix/swarm', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          prompt: missionPrompt.trim(),
          agentIds: selectedAgents,
          language,
          projectInstructions,
        }),
      });
      const data = await resp.json();
      if (!resp.ok) {
        throw new Error(data.error || 'Swarm execution failed.');
      }
      setSwarmResult(data);
      onCoreStateChange('IDLE', ['master', ...selectedAgents], 'Swarm synthesis complete', 100);
      onRecordActivity('Swarm Master Synthesis delivered');
    } catch (err) {
      setErrorMsg(toFriendlyErrorMessage(err, 'Swarm execution failed. Please try again.'));
      onCoreStateChange('IDLE', ['master'], 'Swarm error', 0);
    } finally {
      setIsRunning(false);
    }
  };

  return (
    <div className="h-full overflow-y-auto p-4 sm:p-8">
      <div className="mx-auto max-w-6xl space-y-6">
        <div className="flex flex-wrap items-center justify-between gap-4">
          <div>
            <h1 className="font-display text-2xl font-bold text-slate-900 dark:text-white">
              Multi-Agent Intelligence Ecosystem
            </h1>
            <p className="mt-1 text-sm text-slate-600 dark:text-slate-400">
              Master Agent coordinates 12 specialized agents with parallel execution and peer review.
            </p>
          </div>

          <div className="flex items-center gap-1 rounded-xl border border-slate-200 dark:border-white/10 bg-slate-100 dark:bg-[#0b0d16]/85 backdrop-blur-md p-1">
            <button
              type="button"
              onClick={() => setTab('agents')}
              className={`inline-flex items-center gap-1.5 rounded-lg px-3.5 py-1.5 text-xs font-semibold transition-colors ${
                tab === 'agents'
                  ? 'bg-white dark:bg-[#8b5cf6] text-slate-900 dark:text-white'
                  : 'text-slate-600 dark:text-slate-300'
              }`}
            >
              <Bot className="h-3.5 w-3.5" />
              <span>12+1 Agents</span>
            </button>
            <button
              type="button"
              onClick={() => setTab('swarm')}
              className={`inline-flex items-center gap-1.5 rounded-lg px-3.5 py-1.5 text-xs font-semibold transition-colors ${
                tab === 'swarm'
                  ? 'bg-white dark:bg-[#8B5CFF] text-slate-900 dark:text-white'
                  : 'text-slate-600 dark:text-slate-300'
              }`}
            >
              <Network className="h-3.5 w-3.5" />
              <span>Agent Swarm</span>
            </button>
          </div>
        </div>

        {tab === 'agents' ? (
          <div className="space-y-6">
            {/* Master Agent Banner */}
            <div className="rounded-2xl border border-[#8B5CFF]/35 bg-white dark:bg-[#080D1B] p-5">
              <div className="flex flex-wrap items-center justify-between gap-4">
                <div>
                  <div className="text-xs font-mono text-[#6d28d9] dark:text-[#4d7cff]">
                    Central Orchestrator
                  </div>
                  <h2 className="mt-1 font-display text-lg font-bold text-slate-900 dark:text-white">
                    {OMNIX_AGENTS.master.name}
                  </h2>
                  <p className="mt-1 text-sm text-slate-600 dark:text-slate-300">
                    {OMNIX_AGENTS.master.specialty}
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => setTab('swarm')}
                  className="inline-flex items-center gap-2 rounded-xl bg-[#8B5CFF] px-4 py-2 text-xs font-semibold text-white hover:bg-[#7b49ff]"
                >
                  <Network className="h-4 w-4" />
                  <span>Open Agent Swarm</span>
                </button>
              </div>
            </div>

            {/* Direct Specialist Launcher */}
            <div className="rounded-2xl border border-slate-200 dark:border-white/10 bg-white dark:bg-[#080D1B] p-5">
              <div className="flex flex-col gap-3 sm:flex-row sm:items-center">
                <select
                  aria-label="Select specialist agent"
                  value={focusedAgent}
                  onChange={(e) => setFocusedAgent(e.target.value as AgentId)}
                  className="rounded-xl border border-slate-200 dark:border-white/15 bg-slate-50 dark:bg-[#05060b]/85 px-3 py-2 text-xs font-medium"
                >
                  {SPECIALIST_IDS.map((id) => (
                    <option key={id} value={id}>
                      {OMNIX_AGENTS[id].name} — {OMNIX_AGENTS[id].role}
                    </option>
                  ))}
                </select>
                <input
                  type="text"
                  dir="auto"
                  value={agentDirectPrompt}
                  onChange={(e) => setAgentDirectPrompt(e.target.value)}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter' && agentDirectPrompt.trim()) {
                      e.preventDefault();
                      onInvokeSingleAgent(focusedAgent, agentDirectPrompt.trim());
                      setAgentDirectPrompt('');
                    }
                  }}
                  placeholder={`Task for ${OMNIX_AGENTS[focusedAgent].name}...`}
                  className="min-w-0 flex-1 rounded-xl border border-slate-200 dark:border-white/15 bg-slate-50 dark:bg-[#050508] px-3.5 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-[#49BFFF]"
                />
                <button
                  type="button"
                  onClick={() => {
                    if (!agentDirectPrompt.trim()) return;
                    onInvokeSingleAgent(focusedAgent, agentDirectPrompt.trim());
                    setAgentDirectPrompt('');
                  }}
                  disabled={!agentDirectPrompt.trim()}
                  className="inline-flex items-center justify-center gap-1.5 rounded-xl bg-[#4d7cff] hover:bg-[#3f6ef0] px-4 py-2 text-xs font-semibold text-white disabled:opacity-40 whitespace-nowrap transition-colors"
                >
                  <Send className="h-3.5 w-3.5" />
                  <span>Dispatch Agent</span>
                </button>
              </div>
            </div>

            {/* 12 Specialized Agents Grid */}
            <div className="grid grid-cols-1 gap-4 md:grid-cols-2 lg:grid-cols-3">
              {SPECIALIST_IDS.map((id, idx) => {
                const agent = OMNIX_AGENTS[id];
                return (
                  <div
                    key={id}
                    className="flex flex-col justify-between rounded-2xl border border-slate-200 dark:border-white/10 bg-white dark:bg-[#080D1B] p-5"
                  >
                    <div>
                      <div className="flex items-center justify-between text-xs text-slate-500 dark:text-slate-400">
                        <span className="font-mono tabular-nums">
                          {String(idx + 1).padStart(2, '0')} · {agent.role}
                        </span>
                      </div>
                      <h3 className="mt-2 font-display text-base font-semibold text-slate-900 dark:text-white">
                        {agent.name}
                      </h3>
                      <p className="mt-1.5 text-xs leading-relaxed text-slate-600 dark:text-slate-300">
                        {agent.specialty}
                      </p>
                    </div>
                    <div className="mt-4 flex items-center justify-between border-t border-slate-200 dark:border-white/10 pt-3">
                      <span className="font-mono text-[11px] text-slate-500 dark:text-slate-400">
                        {agent.tools.join(' · ')}
                      </span>
                      <button
                        type="button"
                        onClick={() => {
                          setFocusedAgent(id);
                          onInvokeSingleAgent(
                            id,
                            `Introduce your capabilities as ${agent.name} and ask how we should begin.`
                          );
                        }}
                        className="text-xs font-semibold text-[#6d28d9] dark:text-[#49BFFF] hover:underline whitespace-nowrap"
                      >
                        Activate
                      </button>
                    </div>
                  </div>
                );
              })}
            </div>
          </div>
        ) : (
          <div className="space-y-6">
            {/* Swarm Mission Builder */}
            <div className="rounded-2xl border border-slate-200 dark:border-white/10 bg-white dark:bg-[#080D1B] p-5 space-y-4">
              <div>
                <div className="text-xs font-medium text-slate-500 dark:text-slate-400">
                  Select 2 to 6 Collaborating Agents ({selectedAgents.length}/6 active)
                </div>
                <div className="mt-2.5 flex flex-wrap gap-2">
                  {SPECIALIST_IDS.map((id) => {
                    const active = selectedAgents.includes(id);
                    return (
                      <button
                        key={id}
                        type="button"
                        onClick={() => toggleAgent(id)}
                        className={`inline-flex items-center gap-1.5 rounded-lg border px-3 py-1.5 text-xs font-medium transition-colors ${
                          active
                            ? 'border-[#8B5CFF] bg-[#8B5CFF]/15 text-[#6d28d9] dark:text-white'
                            : 'border-slate-200 dark:border-white/10 text-slate-600 dark:text-slate-400 hover:bg-slate-100 dark:hover:bg-white/5'
                        }`}
                      >
                        {active && <Check className="h-3 w-3 text-[#49BFFF]" />}
                        <span>{OMNIX_AGENTS[id].name}</span>
                      </button>
                    );
                  })}
                </div>
              </div>

              <div className="flex flex-col gap-3 sm:flex-row">
                <textarea
                  dir="auto"
                  value={missionPrompt}
                  onChange={(e) => setMissionPrompt(e.target.value)}
                  rows={2}
                  placeholder="Describe a complex multi-disciplinary mission for the Swarm to research, design, engineer, and audit..."
                  aria-label="Swarm Mission Prompt"
                  className="flex-1 rounded-xl border border-slate-200 dark:border-white/15 bg-slate-50 dark:bg-[#050508] p-3 text-sm focus:outline-none focus:ring-2 focus:ring-[#49BFFF]"
                />
                <button
                  type="button"
                  onClick={handleLaunchSwarm}
                  disabled={isRunning || !missionPrompt.trim()}
                  className="inline-flex items-center justify-center gap-2 rounded-xl bg-[#8B5CFF] px-5 py-3 text-xs font-semibold text-white hover:bg-[#7b49ff] disabled:opacity-40 whitespace-nowrap"
                >
                  <Play className="h-4 w-4" />
                  <span>{isRunning ? 'Swarm Collaborating...' : 'Launch Swarm'}</span>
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

            {/* Swarm Results */}
            {swarmResult && (
              <div className="space-y-6">
                <div className="rounded-2xl border border-[#49BFFF]/30 bg-white dark:bg-[#080D1B] p-5">
                  <div className="text-xs font-mono text-[#4d7cff] dark:text-[#7aa2ff]">
                    Master Decomposition Strategy
                  </div>
                  <p className="mt-1 text-sm text-slate-700 dark:text-slate-200">
                    {swarmResult.strategy}
                  </p>
                </div>

                <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
                  {swarmResult.stages.map((stage) => (
                    <div
                      key={stage.agentId}
                      className="rounded-2xl border border-slate-200 dark:border-white/10 bg-white dark:bg-[#080D1B] p-5"
                    >
                      <div className="flex items-center justify-between border-b border-slate-200 dark:border-white/10 pb-2.5">
                        <h3 className="font-display text-base font-semibold text-slate-900 dark:text-white">
                          {stage.agentName}
                        </h3>
                        <span className="text-xs text-slate-500 dark:text-slate-400">
                          {stage.role}
                        </span>
                      </div>
                      <div className="mt-3">
                        <MarkdownView content={stage.analysis} />
                      </div>
                    </div>
                  ))}
                </div>

                <div className="rounded-2xl border border-[#8B5CFF]/40 bg-white dark:bg-[#080D1B] p-6">
                  <h3 className="font-display text-lg font-bold text-slate-900 dark:text-white">
                    Master Agent Peer Review & Unified Synthesis
                  </h3>
                  <div className="mt-3">
                    <MarkdownView content={swarmResult.synthesis} />
                  </div>
                  {swarmResult.citations.length > 0 && (
                    <div className="mt-4 border-t border-slate-200 dark:border-white/10 pt-3 flex flex-wrap gap-2">
                      {swarmResult.citations.map((c) => (
                        <a
                          key={c.url}
                          href={c.url}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="inline-flex items-center gap-1 rounded-md border border-slate-200 dark:border-white/10 px-2.5 py-1 text-xs text-[#0284c7] dark:text-[#49BFFF]"
                        >
                          <span className="max-w-[220px] truncate">{c.title}</span>
                          <ExternalLink className="h-3 w-3" />
                        </a>
                      ))}
                    </div>
                  )}
                </div>
              </div>
            )}
          </div>
        )}
      </div>
    </div>
  );
}
