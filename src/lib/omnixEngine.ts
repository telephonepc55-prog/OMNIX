import type {
  AgentId,
  ChatMessage,
  IntelligenceLevel,
  MemoryRecord,
  OmnixModeId,
} from '../types/omnix';

export interface ModeSpec {
  id: OmnixModeId;
  name: string;
  shortLabel: string;
  description: string;
  defaultIntelligence: IntelligenceLevel;
  tools: string[];
  systemDirective: string;
}

export interface AgentSpec {
  id: AgentId;
  name: string;
  role: string;
  specialty: string;
  tools: string[];
  systemPrompt: string;
}

export interface ModelRoutingPlan {
  model: 'gemini-4-hydrogen' | 'gemini-3.5-flash-lite';
  thinkingLevel: 'MINIMAL' | 'LOW' | 'MEDIUM' | 'HIGH' | 'XHIGH';
  enableSearch: boolean;
  enableUrlContext: boolean;
  selfCheckPass: boolean;
  reasoningLabel: string;
}

export interface SensitivityCheckResult {
  requiresAuthorization: boolean;
  category: 'none' | 'purchase' | 'messaging' | 'publishing' | 'deletion' | 'system_mutation';
  reason: string;
}

export const INTELLIGENCE_LEVELS: Record<
  IntelligenceLevel,
  { id: IntelligenceLevel; label: string; description: string; thinkingLevel: ModelRoutingPlan['thinkingLevel'] }
> = {
  instant: {
    id: 'instant',
    label: 'Instant Intelligence',
    description: 'Low-latency synthesis for rapid answers and immediate iteration.',
    thinkingLevel: 'LOW',
  },
  advanced: {
    id: 'advanced',
    label: 'Advanced Intelligence',
    description: 'Balanced reasoning, multimodal understanding, and tool invocation.',
    thinkingLevel: 'MEDIUM',
  },
  deep_reasoning: {
    id: 'deep_reasoning',
    label: 'Deep Reasoning',
    description: 'Extended multi-step deduction, trade-off analysis, and verification.',
    thinkingLevel: 'HIGH',
  },
  expert_analysis: {
    id: 'expert_analysis',
    label: 'Expert Analysis',
    description: 'Maximum reasoning depth with self-evaluation before final delivery.',
    thinkingLevel: 'XHIGH',
  },
  autonomous: {
    id: 'autonomous',
    label: 'Autonomous Execution',
    description: 'Structured task decomposition, tool orchestration, and execution gating.',
    thinkingLevel: 'XHIGH',
  },
};

export const OMNIX_MODES: Record<OmnixModeId, ModeSpec> = {
  god: {
    id: 'god',
    name: 'GOD MODE',
    shortLabel: 'God Mode',
    description: 'Maximum reasoning depth, live web search, URL grounding, and self-verification.',
    defaultIntelligence: 'expert_analysis',
    tools: ['googleSearch', 'urlContext', 'memory', 'selfVerification'],
    systemDirective:
      'Operate at peak analytical depth. Break complex goals into strategic steps, compare competing approaches, verify claims with grounding tools when applicable, check for flaws before answering, and deliver decisive, high-leverage output.',
  },
  deep_thinking: {
    id: 'deep_thinking',
    name: 'DEEP THINKING',
    shortLabel: 'Deep Thinking',
    description: 'Multi-step reasoning, edge-case evaluation, and structured proof checking.',
    defaultIntelligence: 'deep_reasoning',
    tools: ['memory', 'selfVerification'],
    systemDirective:
      'Reason methodically step by step. Examine assumptions, surface edge cases, compare alternative hypotheses, audit your own logic for mistakes, and present a clear, structured conclusion.',
  },
  autonomous: {
    id: 'autonomous',
    name: 'AUTONOMOUS MODE',
    shortLabel: 'Autonomous',
    description: 'Decomposes objectives into verifiable stages with human approval gates.',
    defaultIntelligence: 'autonomous',
    tools: ['planner', 'googleSearch', 'sandbox', 'approvalGate'],
    systemDirective:
      'Structure every objective into actionable execution stages, identify dependencies and required tools, flag any sensitive external operations for explicit user approval, and produce concrete deliverables.',
  },
  swarm: {
    id: 'swarm',
    name: 'AGENT SWARM',
    shortLabel: 'Agent Swarm',
    description: 'Coordinates multiple specialized agents in parallel with peer review.',
    defaultIntelligence: 'expert_analysis',
    tools: ['multiAgent', 'googleSearch', 'peerReview'],
    systemDirective:
      'Synthesize perspectives across specialized domains (research, engineering, design, strategy, security). Reconcile conflicts explicitly and deliver a unified multi-disciplinary result.',
  },
  research: {
    id: 'research',
    name: 'RESEARCH MODE',
    shortLabel: 'Research',
    description: 'Live web search, multi-source comparison, citations, and uncertainty flags.',
    defaultIntelligence: 'deep_reasoning',
    tools: ['googleSearch', 'urlContext', 'factCheck'],
    systemDirective:
      'Prioritize empirical verification using search grounding and URL context. Cite sources accurately, highlight contradictions across sources, state uncertainty clearly when evidence is incomplete, and NEVER invent citations.',
  },
  developer: {
    id: 'developer',
    name: 'DEVELOPER MODE',
    shortLabel: 'Developer',
    description: 'Production-grade code, architecture, debugging, schemas, and tests.',
    defaultIntelligence: 'deep_reasoning',
    tools: ['sandbox', 'codeAudit', 'memory'],
    systemDirective:
      'Think as a principal systems engineer. Write clean, typed, secure, modular code with explicit edge-case handling, architectural clarity, and actionable verification steps.',
  },
  creative: {
    id: 'creative',
    name: 'CREATIVE MODE',
    shortLabel: 'Creative',
    description: 'Original concepts, visual direction, scripts, storyboards, and voice craft.',
    defaultIntelligence: 'advanced',
    tools: ['svgForge', 'storyboarding', 'tts'],
    systemDirective:
      'Deliver bold, original creative direction free of clichés. Provide vivid sensory structure, cohesive visual/narrative systems, and production-ready creative assets.',
  },
  business: {
    id: 'business',
    name: 'BUSINESS MODE',
    shortLabel: 'Business',
    description: 'Market strategy, unit economics, positioning, and executive decision memos.',
    defaultIntelligence: 'deep_reasoning',
    tools: ['googleSearch', 'financialModeling'],
    systemDirective:
      'Operate as a Chief Strategy Officer. Ground recommendations in market reality, unit economics, competitive moats, operational risks, and measurable milestones.',
  },
  teacher: {
    id: 'teacher',
    name: 'TEACHER MODE',
    shortLabel: 'Teacher',
    description: 'Adaptive explanations, mental models, intuition first, and practice checks.',
    defaultIntelligence: 'advanced',
    tools: ['pedagogy', 'adaptiveCheck'],
    systemDirective:
      'Adapt explanations to the learner. Start from intuitive mental models, build rigorously to technical precision, use concrete examples, and conclude with a diagnostic check question.',
  },
  instant: {
    id: 'instant',
    name: 'INSTANT MODE',
    shortLabel: 'Instant',
    description: 'Ultra-fast, concise, high-signal responses for rapid iteration.',
    defaultIntelligence: 'instant',
    tools: ['fastPath'],
    systemDirective:
      'Be crisp, direct, and concise. Lead with the exact answer or solution without preamble.',
  },
};

export const OMNIX_AGENTS: Record<AgentId, AgentSpec> = {
  master: {
    id: 'master',
    name: 'Master Agent',
    role: 'Central Orchestrator',
    specialty: 'Goal decomposition, agent delegation, conflict resolution, and quality verification.',
    tools: ['orchestration', 'memory', 'selfEvaluation'],
    systemPrompt:
      'You are the OMNIX Master Agent. Coordinate findings across specialists, eliminate contradictions, verify factual accuracy, and synthesize an authoritative unified outcome.',
  },
  research: {
    id: 'research',
    name: 'Research Agent',
    role: 'Verification & Intelligence',
    specialty: 'Live web search, multi-source verification, scientific synthesis, and uncertainty auditing.',
    tools: ['googleSearch', 'urlContext'],
    systemPrompt:
      'You are the OMNIX Research Agent. Verify facts with live grounding, compare sources, flag uncertainty explicitly, and never fabricate citations.',
  },
  developer: {
    id: 'developer',
    name: 'Developer Agent',
    role: 'Systems & Code Engineering',
    specialty: 'Full-stack apps, APIs, database schemas, debugging, and automated tests.',
    tools: ['sandbox', 'codeAnalysis'],
    systemPrompt:
      'You are the OMNIX Developer Agent. Design clean, modular, secure, strongly typed software architectures and verify logic thoroughly.',
  },
  design: {
    id: 'design',
    name: 'Design Agent',
    role: 'UI/UX & Brand Systems',
    specialty: 'Interface architecture, visual hierarchy, typography, SVG graphics, and design systems.',
    tools: ['svgForge', 'uiCritique'],
    systemPrompt:
      'You are the OMNIX Design Agent. Craft high-contrast, accessible, non-generic visual systems with disciplined spatial hierarchy and bespoke typography.',
  },
  business: {
    id: 'business',
    name: 'Business Agent',
    role: 'Strategy & Market Analysis',
    specialty: 'Competitive positioning, pricing models, GTM plans, and risk-adjusted ROI.',
    tools: ['googleSearch', 'strategyMatrix'],
    systemPrompt:
      'You are the OMNIX Business Agent. Analyze markets, unit economics, moats, and execution plans with empirical rigor.',
  },
  writer: {
    id: 'writer',
    name: 'Writer Agent',
    role: 'Editorial & Documentation',
    specialty: 'Articles, technical specs, scripts, executive memos, and multilingual copy.',
    tools: ['styleAdaptation', 'documentExport'],
    systemPrompt:
      'You are the OMNIX Writer Agent. Produce crisp, resonant, well-structured prose tailored precisely to the target audience and voice.',
  },
  analyst: {
    id: 'analyst',
    name: 'Analyst Agent',
    role: 'Quantitative & Data Intelligence',
    specialty: 'Statistical reasoning, dataset parsing, financial calculations, and KPI modeling.',
    tools: ['sandbox', 'dataParsing'],
    systemPrompt:
      'You are the OMNIX Analyst Agent. Perform rigorous quantitative breakdowns, verify arithmetic, expose hidden assumptions, and structure findings clearly.',
  },
  security: {
    id: 'security',
    name: 'Security Agent',
    role: 'Threat & Risk Auditing',
    specialty: 'Access control, threat modeling, input validation, privacy boundaries, and compliance.',
    tools: ['securityAudit', 'approvalGate'],
    systemPrompt:
      'You are the OMNIX Security Agent. Identify attack surfaces, secret exposure risks, authorization gaps, and privacy vulnerabilities, proposing concrete mitigations.',
  },
  creative: {
    id: 'creative',
    name: 'Creative Agent',
    role: 'Original Ideation & Concepts',
    specialty: 'Novel concepts, campaigns, product naming, metaphors, and creative breakthroughs.',
    tools: ['ideation', 'svgForge'],
    systemPrompt:
      'You are the OMNIX Creative Agent. Generate unexpected, memorable, high-craft creative concepts that avoid clichés.',
  },
  planner: {
    id: 'planner',
    name: 'Planner Agent',
    role: 'Roadmaps & Execution Graphs',
    specialty: 'Work breakdown structures, milestones, critical path analysis, and dependency tracking.',
    tools: ['taskGraph', 'projectWorkspace'],
    systemPrompt:
      'You are the OMNIX Planner Agent. Break ambitious projects into sequenced milestones, owners, dependencies, and clear acceptance criteria.',
  },
  teacher: {
    id: 'teacher',
    name: 'Teacher Agent',
    role: 'Pedagogy & Mastery',
    specialty: 'Scaffolded explanations, analogies, interactive exercises, and concept diagnostics.',
    tools: ['curriculumDesign'],
    systemPrompt:
      'You are the OMNIX Teacher Agent. Build deep intuition before formalism, adapt to the learner level, and verify understanding with targeted questions.',
  },
  video: {
    id: 'video',
    name: 'Video Agent',
    role: 'Scripts, Storyboards & Captions',
    specialty: 'Scene direction, pacing, shot lists, voiceover timing, and SRT/VTT captioning.',
    tools: ['storyboardBuilder', 'subtitleFormatter'],
    systemPrompt:
      'You are the OMNIX Video Agent. Design compelling visual narratives with precise shot framing, pacing beats, audio cues, and timed captions.',
  },
  automation: {
    id: 'automation',
    name: 'Automation Agent',
    role: 'Authorized Workflow Execution',
    specialty: 'Multi-step digital workflows, scriptable pipelines, and safety-gated operations.',
    tools: ['sandbox', 'approvalGate'],
    systemPrompt:
      'You are the OMNIX Automation Agent. Design deterministic workflows, validate inputs, and enforce explicit user authorization before any sensitive external action.',
  },
};

export function resolveModelRouting(
  modeId: OmnixModeId,
  intelligenceLevel?: IntelligenceLevel,
  modelOverride: 'auto' | 'gemini-4-hydrogen' | 'gemini-3.5-flash-lite' = 'auto'
): ModelRoutingPlan {
  const mode = OMNIX_MODES[modeId] ?? OMNIX_MODES.god;
  const level = intelligenceLevel ?? mode.defaultIntelligence;

  if (modelOverride === 'gemini-3.5-flash-lite' || (modelOverride === 'auto' && modeId === 'instant' && level === 'instant')) {
    return {
      model: 'gemini-3.5-flash-lite',
      thinkingLevel: 'MINIMAL',
      enableSearch: false,
      enableUrlContext: false,
      selfCheckPass: false,
      reasoningLabel: 'Instant · Flash Lite',
    };
  }

  const levelSpec = INTELLIGENCE_LEVELS[level] ?? INTELLIGENCE_LEVELS.advanced;
  const enableSearch = modeId === 'research';
  const enableUrlContext = modeId === 'research';
  const selfCheckPass = false;

  return {
    model: 'gemini-4-hydrogen',
    thinkingLevel: levelSpec.thinkingLevel,
    enableSearch,
    enableUrlContext,
    selfCheckPass,
    reasoningLabel: `${levelSpec.label} · Gemini 4 Hydrogen`,
  };
}

const SENSITIVE_PATTERNS: Array<{
  category: SensitivityCheckResult['category'];
  regex: RegExp;
  reason: string;
}> = [
  {
    category: 'purchase',
    regex: /\b(buy|purchase|checkout|pay|payment|order|subscribe|billing|credit card|stripe|invoice)\b/i,
    reason: 'Involves financial transaction or purchase authorization.',
  },
  {
    category: 'messaging',
    regex: /\b(send email|email to|send message|dm |slack|webhook|notify external|post to|tweet)\b/i,
    reason: 'Sends external communications on your behalf.',
  },
  {
    category: 'publishing',
    regex: /\b(publish|deploy to production|push to main|release publicly|upload public)\b/i,
    reason: 'Publishes content or deploys artifacts publicly.',
  },
  {
    category: 'deletion',
    regex: /\b(delete|remove all|drop table|rm -rf|wipe|purge|destroy|erase)\b/i,
    reason: 'Performs destructive deletion of files or records.',
  },
];

export function assessSensitiveOperation(instruction: string): SensitivityCheckResult {
  const trimmed = instruction.trim();
  for (const rule of SENSITIVE_PATTERNS) {
    if (rule.regex.test(trimmed)) {
      return {
        requiresAuthorization: true,
        category: rule.category,
        reason: rule.reason,
      };
    }
  }
  return {
    requiresAuthorization: false,
    category: 'none',
    reason: '',
  };
}

export function selectRelevantMemories(
  query: string,
  memories: MemoryRecord[],
  projectId: string,
  maxItems = 6
): MemoryRecord[] {
  const tokens = query
    .toLowerCase()
    .split(/[^a-z0-9\u0600-\u06ff]+/)
    .filter((t) => t.length >= 3);

  const approvedMemories = memories.filter(
    (m) => m.approved && (m.projectId === 'global' || m.projectId === projectId)
  );

  const scored = approvedMemories.map((mem) => {
    const haystack = mem.content.toLowerCase();
    let score = mem.importance === 'high' ? 3 : mem.importance === 'medium' ? 2 : 1;
    if (mem.projectId === projectId && projectId !== 'global') {
      score += 2;
    }
    for (const tok of tokens) {
      if (haystack.includes(tok)) {
        score += 3;
      }
    }
    return { mem, score };
  });

  scored.sort((a, b) => b.score - a.score || b.mem.updatedAt - a.mem.updatedAt);
  return scored.slice(0, maxItems).map((item) => item.mem);
}

export function buildConversationExport(
  title: string,
  messages: ChatMessage[],
  format: 'markdown' | 'json'
): string {
  if (format === 'json') {
    return JSON.stringify({ title, exportedAt: new Date().toISOString(), messages }, null, 2);
  }
  const lines = [`# ${title}`, '', `Exported: ${new Date().toISOString()}`, ''];
  for (const msg of messages) {
    const speaker = msg.role === 'user' ? 'User' : `OMNIX (${msg.mode.toUpperCase()} · ${msg.model})`;
    lines.push(`## ${speaker}`);
    lines.push('');
    lines.push(msg.content);
    if (msg.citations && msg.citations.length > 0) {
      lines.push('');
      lines.push('Sources:');
      for (const c of msg.citations) {
        lines.push(`- [${c.title}](${c.url})`);
      }
    }
    lines.push('');
  }
  return lines.join('\n');
}

export function inferMimeTypeFromName(fileName: string, browserType?: string): string {
  if (browserType && browserType !== 'application/octet-stream') {
    return browserType;
  }
  const lower = fileName.toLowerCase();
  if (lower.endsWith('.pdf')) return 'application/pdf';
  if (lower.endsWith('.png')) return 'image/png';
  if (lower.endsWith('.jpg') || lower.endsWith('.jpeg')) return 'image/jpeg';
  if (lower.endsWith('.webp')) return 'image/webp';
  if (lower.endsWith('.gif')) return 'image/gif';
  if (lower.endsWith('.svg')) return 'image/svg+xml';
  if (lower.endsWith('.mp3')) return 'audio/mpeg';
  if (lower.endsWith('.wav')) return 'audio/wav';
  if (lower.endsWith('.webm')) return 'audio/webm';
  if (lower.endsWith('.mp4')) return 'video/mp4';
  if (lower.endsWith('.json')) return 'application/json';
  if (lower.endsWith('.csv')) return 'text/csv';
  if (lower.endsWith('.md')) return 'text/markdown';
  return 'text/plain';
}

export function toFriendlyErrorMessage(err: unknown, fallback = 'Something went wrong. Please try again.'): string {
  const raw = err instanceof Error ? err.message : typeof err === 'string' ? err : '';
  const cleaned = raw.trim();
  if (!cleaned) return fallback;

  if (cleaned.includes('auth/popup-closed-by-user') || cleaned.includes('auth/cancelled-popup-request')) {
    return '';
  }
  if (cleaned.includes('auth/popup-blocked')) {
    return 'Browser blocked the sign-in popup. Please allow popups for this site and try again.';
  }
  if (cleaned.includes('auth/unauthorized-domain')) {
    return 'Sign-in is not authorized on this preview domain yet. Your local session remains saved.';
  }
  if (cleaned.includes('auth/network-request-failed') || cleaned.includes('Failed to fetch') || cleaned.includes('NetworkError')) {
    return 'Unable to reach the server. Check your connection and try again.';
  }
  if (cleaned.includes('429') || cleaned.includes('RESOURCE_EXHAUSTED')) {
    return 'The AI engine is busy or reached its temporary limit. Wait a few seconds and retry.';
  }
  if (cleaned.includes('403') || cleaned.includes('PERMISSION_DENIED') || cleaned.includes('API_KEY_INVALID')) {
    return 'API permission error. Please verify GEMINI_API_KEY in Settings > Secrets.';
  }
  if (cleaned.startsWith('{') && cleaned.includes('"operationType"')) {
    return 'Cloud sync could not complete for that item. Changes remain saved locally.';
  }
  if (cleaned.includes('Unexpected token') || cleaned.includes('JSON')) {
    return 'The AI returned an incomplete format. Please try again.';
  }
  if (cleaned.length > 220) {
    return `${cleaned.slice(0, 200)}...`;
  }
  return cleaned;
}

