import 'dotenv/config';
import express, { type Request, type Response } from 'express';
import fs from 'node:fs';
import path from 'node:path';
import vm from 'node:vm';
import dns from 'node:dns/promises';
import net from 'node:net';
import { fileURLToPath } from 'node:url';
import { GoogleGenAI, ThinkingLevel, Type } from '@google/genai';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const PORT = 3000;

function getAiClients() {
  const apiKey = process.env.GEMINI_API_KEY;
  if (!apiKey) {
    throw new Error('GEMINI_API_KEY is not configured in Settings > Secrets.');
  }
  const ai = new GoogleGenAI({
    apiKey,
    httpOptions: {
      headers: { 'User-Agent': 'aistudio-build' },
    },
  });
  const ttsAi = new GoogleGenAI({
    apiKey,
    apiVersion: 'v1beta',
    httpOptions: {
      headers: { 'User-Agent': 'aistudio-build' },
    },
  });
  return { ai, ttsAi };
}

function isQuotaError(err: unknown): boolean {
  const raw = err instanceof Error ? err.message : String(err);
  const status = (err as { status?: number })?.status;
  return status === 429 || raw.includes('RESOURCE_EXHAUSTED') || raw.includes('429');
}

function sleep(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

function safeParseJson<T>(raw: string | undefined | null, fallback: T): T {
  if (!raw || typeof raw !== 'string') return fallback;
  const cleaned = raw
    .trim()
    .replace(/^```(?:json)?\s*/i, '')
    .replace(/\s*```$/i, '')
    .trim();
  if (!cleaned) return fallback;
  try {
    return JSON.parse(cleaned) as T;
  } catch {
    const startObj = cleaned.indexOf('{');
    const endObj = cleaned.lastIndexOf('}');
    if (startObj !== -1 && endObj > startObj) {
      try {
        return JSON.parse(cleaned.slice(startObj, endObj + 1)) as T;
      } catch {
        return fallback;
      }
    }
    return fallback;
  }
}

function stripMarkdownForSpeech(text: string): string {
  return text
    .replace(/```[\s\S]*?```/g, ' Code snippet omitted. ')
    .replace(/`([^`]+)`/g, '$1')
    .replace(/!\[[^\]]*\]\([^)]+\)/g, '')
    .replace(/\[([^\]]+)\]\([^)]+\)/g, '$1')
    .replace(/[#>*_~|-]+/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

let hydrogenDailyExhaustedUntil = 0;

function isDailyQuotaExhausted(err: unknown): boolean {
  const raw = err instanceof Error ? err.message : String(err);
  return isQuotaError(err) && (raw.includes('PerDay') || raw.includes('per day'));
}

function isHydrogenCoolingDown(): boolean {
  return Date.now() < hydrogenDailyExhaustedUntil;
}

function markHydrogenDailyExhausted() {
  hydrogenDailyExhaustedUntil = Date.now() + 5 * 60 * 1000;
}

function formatApiError(err: unknown): { status: number; message: string } {
  const raw = err instanceof Error ? err.message : String(err);
  const name = err instanceof Error ? err.name : '';
  if (raw.includes('GEMINI_API_KEY is not configured')) {
    return { status: 400, message: raw };
  }
  if (
    raw.includes('Invalid URL') ||
    raw.includes('http and https') ||
    raw.includes('private network') ||
    raw.includes('restricted private range') ||
    raw.includes('Unable to resolve target hostname')
  ) {
    return { status: 400, message: raw };
  }
  if (
    raw.includes('Vector generator produced an incomplete SVG') ||
    raw.includes('The planner returned an incomplete format') ||
    raw.includes('Project output was incomplete') ||
    raw.includes('Document generator returned an incomplete payload') ||
    raw.includes('Audio synthesis returned empty payload')
  ) {
    return { status: 502, message: raw };
  }
  if (name === 'AbortError' || raw.toLowerCase().includes('aborted') || raw.toLowerCase().includes('timeout')) {
    return { status: 504, message: 'The request timed out while waiting for a response. Please try again.' };
  }
  if (raw.includes('PERMISSION_DENIED') || raw.includes('API_KEY_INVALID') || raw.includes('403')) {
    return {
      status: 403,
      message: 'Gemini API key permission error. Please verify GEMINI_API_KEY in Settings > Secrets.',
    };
  }
  if (isQuotaError(err)) {
    const retryMatch = raw.match(/retry in (\d+(?:\.\d+)?s)/i);
    const retryHint = retryMatch ? ` Retry suggested in ${retryMatch[1]}.` : '';
    return {
      status: 429,
      message: `API quota reached (429).${retryHint} Free-tier rate limit or project quota exceeded — wait a moment or check GEMINI_API_KEY in Settings > Secrets.`,
    };
  }
  if (raw.includes('Unterminated string') || raw.includes('Unexpected token') || raw.includes('JSON')) {
    return {
      status: 502,
      message: 'The intelligence engine returned an incomplete structure. Please try again.',
    };
  }
  return { status: 500, message: 'Unable to complete the request right now. Please try again.' };
}

async function generateWithResilience(
  ai: GoogleGenAI,
  params: Parameters<GoogleGenAI['models']['generateContent']>[0]
) {
  const configObj = (params.config ?? {}) as Record<string, unknown>;
  const isStructuredJson = configObj.responseMimeType === 'application/json';
  const fallbackThinking = isStructuredJson ? ThinkingLevel.LOW : ThinkingLevel.MINIMAL;

  if (params.model === 'gemini-4-hydrogen' && isHydrogenCoolingDown()) {
    const { tools: _droppedTools, ...restConfig } = configObj;
    return await ai.models.generateContent({
      ...params,
      model: 'gemini-3.5-flash-lite',
      config: {
        ...restConfig,
        thinkingConfig: { thinkingLevel: fallbackThinking },
      } as typeof params.config,
    });
  }

  try {
    return await ai.models.generateContent(params);
  } catch (err) {
    if (!isQuotaError(err)) throw err;
    if (params.model === 'gemini-4-hydrogen' && isDailyQuotaExhausted(err)) {
      markHydrogenDailyExhausted();
    }

    const hadTools = Array.isArray(configObj.tools) && configObj.tools.length > 0;

    // 1. If Search Grounding / URL Context triggered 429 (common on free tier), retry without tools on the same model
    if (hadTools && !(params.model === 'gemini-4-hydrogen' && isHydrogenCoolingDown())) {
      const { tools: _droppedTools, ...configWithoutTools } = configObj;
      try {
        return await ai.models.generateContent({
          ...params,
          config: configWithoutTools as typeof params.config,
        });
      } catch (errNoTools) {
        if (!isQuotaError(errNoTools)) throw errNoTools;
        if (params.model === 'gemini-4-hydrogen' && isDailyQuotaExhausted(errNoTools)) {
          markHydrogenDailyExhausted();
        }
      }
    }

    // 2. If primary model (e.g. gemini-4-hydrogen) hit 429 rate/quota limit, fall back to gemini-3.5-flash-lite
    if (params.model !== 'gemini-3.5-flash-lite') {
      if (!isHydrogenCoolingDown()) {
        await sleep(800);
      }
      const { tools: _droppedTools, ...restConfig } = configObj;
      return await ai.models.generateContent({
        ...params,
        model: 'gemini-3.5-flash-lite',
        config: {
          ...restConfig,
          thinkingConfig: { thinkingLevel: fallbackThinking },
        } as typeof params.config,
      });
    }

    throw err;
  }
}

function extractGroundingCitations(response: unknown): Array<{ title: string; url: string }> {
  const resp = response as {
    candidates?: Array<{
      groundingMetadata?: {
        groundingChunks?: Array<{
          web?: { uri?: string; title?: string };
        }>;
      };
    }>;
  };
  const chunks = resp?.candidates?.[0]?.groundingMetadata?.groundingChunks ?? [];
  const seen = new Set<string>();
  const citations: Array<{ title: string; url: string }> = [];
  for (const chunk of chunks) {
    const uri = chunk?.web?.uri;
    if (uri && (uri.startsWith('http://') || uri.startsWith('https://')) && !seen.has(uri)) {
      seen.add(uri);
      citations.push({
        title: chunk.web?.title?.trim() || uri,
        url: uri,
      });
    }
  }
  return citations;
}

function isPrivateIp(ip: string): boolean {
  if (net.isIPv4(ip)) {
    const parts = ip.split('.').map(Number);
    if (parts[0] === 127) return true;
    if (parts[0] === 10) return true;
    if (parts[0] === 0) return true;
    if (parts[0] === 169 && parts[1] === 254) return true;
    if (parts[0] === 172 && parts[1] >= 16 && parts[1] <= 31) return true;
    if (parts[0] === 192 && parts[1] === 168) return true;
    return false;
  }
  if (net.isIPv6(ip)) {
    const normalized = ip.toLowerCase();
    return (
      normalized === '::1' ||
      normalized === '::' ||
      normalized.startsWith('fc') ||
      normalized.startsWith('fd') ||
      normalized.startsWith('fe80')
    );
  }
  return true;
}

async function validateExternalUrl(rawUrl: string): Promise<URL> {
  let parsed: URL;
  try {
    parsed = new URL(rawUrl);
  } catch {
    throw new Error('Invalid URL format.');
  }
  if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') {
    throw new Error('Only http and https URLs are permitted.');
  }
  const hostname = parsed.hostname.toLowerCase();
  if (
    hostname === 'localhost' ||
    hostname.endsWith('.local') ||
    hostname.endsWith('.internal') ||
    net.isIP(hostname) !== 0 && isPrivateIp(hostname)
  ) {
    throw new Error('Access to local or private network addresses is blocked.');
  }
  try {
    const lookup = await dns.lookup(hostname, { all: true });
    for (const addr of lookup) {
      if (isPrivateIp(addr.address)) {
        throw new Error('Resolved destination IP is in a restricted private range.');
      }
    }
  } catch (err) {
    if (err instanceof Error && err.message.includes('restricted')) {
      throw err;
    }
    throw new Error('Unable to resolve target hostname.');
  }
  return parsed;
}

const MODE_SYSTEM_DIRECTIVES: Record<string, string> = {
  god: 'GOD MODE: Deliver sharp, accurate, high-signal answers. Keep replies direct and concise for straightforward questions, and go deep only when complexity demands it.',
  deep_thinking: 'DEEP THINKING MODE: Reason step-by-step, expose key assumptions, test edge cases, and present clear, structured conclusions.',
  autonomous: 'AUTONOMOUS MODE: Decompose the request into clear executable stages, specify tools and verification checks, and flag any sensitive external actions (purchases, emails, publishing, deletions) for user authorization.',
  swarm: 'AGENT SWARM MODE: Synthesize research, engineering, design, strategy, and security viewpoints cleanly into one unified, conflict-free deliverable.',
  research: 'RESEARCH MODE: Verify facts carefully, highlight discrepancies, explicitly state uncertainty where evidence is incomplete, and NEVER invent citations.',
  developer: 'DEVELOPER MODE: Act as a principal systems engineer. Write clean, modular, typed, secure code with concise explanation and verification guidance.',
  creative: 'CREATIVE MODE: Produce distinctive, non-generic creative concepts, narrative structures, and visual/audio direction.',
  business: 'BUSINESS MODE: Act as a Chief Strategy Officer focusing on unit economics, market dynamics, competitive moats, and concrete KPIs.',
  teacher: 'TEACHER MODE: Adapt to the learner, start with clear intuition before technical depth, use concrete examples, and end with a quick check.',
  instant: 'INSTANT MODE: Respond concisely and directly with high signal and zero fluff.',
};

function buildCoreCommunicationRules(opts?: {
  responseStyle?: string;
  useEmojis?: boolean;
  autoMatchLanguage?: boolean;
}): string {
  const style = opts?.responseStyle || 'concise';
  const useEmojis = opts?.useEmojis !== false;
  const autoMatch = opts?.autoMatchLanguage !== false;

  const rules: string[] = [];
  if (autoMatch) {
    rules.push(
      'LANGUAGE MIRRORING (MANDATORY): Always detect and reply in the EXACT same language and dialect as the user\'s latest prompt (e.g., Moroccan Darija -> Moroccan Darija, Arabic -> Arabic, French -> French, English -> English). Never switch languages unless explicitly asked.'
    );
  }
  if (style === 'detailed') {
    rules.push(
      'THOROUGH & STRUCTURED: Provide comprehensive explanations, examples, and edge-case coverage organized clearly for fast scanning.'
    );
  } else if (style === 'balanced') {
    rules.push(
      'BALANCED CLARITY: Be clear and structured without filler introductions, adjusting depth naturally to the question.'
    );
  } else {
    rules.push(
      'CONCISE & DIRECT: Answer directly what the user asked without rambling, filler introductions, or over-explaining. Keep everyday replies crisp and brief; only write long detailed responses when the task genuinely demands depth.'
    );
  }
  if (useEmojis) {
    rules.push(
      'TASTEFUL EMOJIS: Add a light, natural touch of relevant emojis (around 1–3 well-placed emojis for clarity and warmth, never excessive and never inside code blocks).'
    );
  } else {
    rules.push('NO EMOJIS: Keep responses strictly plain and professional with zero emojis.');
  }
  return rules.join('\n');
}

const LANGUAGE_DIRECTIVES: Record<string, string> = {
  en: 'Fallback language only if prompt language is completely ambiguous: crisp natural English.',
  fr: 'Fallback language only if prompt language is completely ambiguous: natural French.',
  ar: 'Fallback language only if prompt language is completely ambiguous: clear Arabic.',
  darija: 'Fallback language only if prompt language is completely ambiguous: natural Moroccan Darija.',
};

const AGENT_PROMPTS: Record<string, { name: string; role: string; prompt: string; search?: boolean }> = {
  research: {
    name: 'Research Agent',
    role: 'Verification & Intelligence',
    prompt: 'Verify facts via Google Search grounding, cross-check sources, and note any uncertainty explicitly.',
    search: true,
  },
  developer: {
    name: 'Developer Agent',
    role: 'Systems & Code Engineering',
    prompt: 'Design production-grade architecture, data schemas, API contracts, and clean TypeScript/code.',
  },
  design: {
    name: 'Design Agent',
    role: 'UI/UX & Brand Systems',
    prompt: 'Define visual hierarchy, typography, accessible contrast, and bespoke interaction design.',
  },
  business: {
    name: 'Business Agent',
    role: 'Strategy & Market Analysis',
    prompt: 'Evaluate market sizing, unit economics, competitive differentiation, and go-to-market execution.',
    search: true,
  },
  writer: {
    name: 'Writer Agent',
    role: 'Editorial & Documentation',
    prompt: 'Craft compelling, structured executive prose and documentation tailored to the audience.',
  },
  analyst: {
    name: 'Analyst Agent',
    role: 'Quantitative & Data Intelligence',
    prompt: 'Perform rigorous quantitative breakdowns, calculations, and risk-adjusted sensitivity analysis.',
  },
  security: {
    name: 'Security Agent',
    role: 'Threat & Risk Auditing',
    prompt: 'Audit threat surfaces, secret boundaries, authorization rules, and compliance risks.',
  },
  creative: {
    name: 'Creative Agent',
    role: 'Original Ideation & Concepts',
    prompt: 'Generate bold, memorable creative directions and differentiated product concepts.',
  },
  planner: {
    name: 'Planner Agent',
    role: 'Roadmaps & Execution Graphs',
    prompt: 'Build phased execution timelines, dependency graphs, and clear acceptance criteria.',
  },
  teacher: {
    name: 'Teacher Agent',
    role: 'Pedagogy & Mastery',
    prompt: 'Translate complex concepts into intuitive mental models and step-by-step mastery guides.',
  },
  video: {
    name: 'Video Agent',
    role: 'Scripts, Storyboards & Captions',
    prompt: 'Structure scene-by-scene scripts, camera direction, pacing beats, and caption timelines.',
  },
  automation: {
    name: 'Automation Agent',
    role: 'Authorized Workflow Execution',
    prompt: 'Design deterministic automation workflows with explicit safety gates before sensitive operations.',
  },
};

function mapThinkingLevel(level: string, model: string): ThinkingLevel {
  if (model === 'gemini-3.5-flash-lite') {
    return ThinkingLevel.MINIMAL;
  }
  switch (level) {
    case 'LOW':
      return ThinkingLevel.LOW;
    case 'MEDIUM':
      return ThinkingLevel.MEDIUM;
    case 'XHIGH':
      return ThinkingLevel.XHIGH;
    case 'HIGH':
    default:
      return ThinkingLevel.HIGH;
  }
}

async function startServer() {
  const app = express();
  app.use(express.json({ limit: '20mb' }));

  app.get('/api/health', (_req: Request, res: Response) => {
    res.json({
      ok: true,
      hasGeminiKey: Boolean(process.env.GEMINI_API_KEY),
      models: {
        default: 'gemini-4-hydrogen',
        fast: 'gemini-3.5-flash-lite',
        tts: 'gemini-3.8-flash-lite-tts',
        ttsMulti: 'gemini-3.8-flash-tts',
        transcribe: 'gemini-3.5-transcribe',
        embedding: 'gemini-embedding-2',
      },
    });
  });

  // 1. Streaming Intelligent Chat & Multimodal Engine
  app.post('/api/omnix/chat', async (req: Request, res: Response) => {
    try {
      const { ai } = getAiClients();
      const {
        prompt,
        history = [],
        mode = 'god',
        thinkingLevel = 'HIGH',
        modelOverride = 'auto',
        language = 'en',
        customInstructions = '',
        projectInstructions = '',
        memories = [],
        attachments = [],
        enableSearch = false,
        enableUrlContext = false,
        selfCheckPass = false,
        responseStyle = 'concise',
        useEmojis = true,
        autoMatchLanguage = true,
      } = req.body ?? {};

      if (typeof prompt !== 'string' || !prompt.trim()) {
        res.status(400).json({ error: 'Prompt is required.' });
        return;
      }

      const requestedFastModel =
        modelOverride === 'gemini-3.5-flash-lite' ||
        (modelOverride === 'auto' && (mode === 'instant' || isHydrogenCoolingDown()));
      const model: 'gemini-4-hydrogen' | 'gemini-3.5-flash-lite' = requestedFastModel
        ? 'gemini-3.5-flash-lite'
        : 'gemini-4-hydrogen';

      const memoryBlock =
        Array.isArray(memories) && memories.length > 0
          ? `\n\nApproved User & Project Memory:\n${memories
              .slice(0, 8)
              .map((m: { category?: string; content?: string }) => `- [${m.category ?? 'context'}] ${String(m.content ?? '').slice(0, 400)}`)
              .join('\n')}`
          : '';

      const coreRules = buildCoreCommunicationRules({
        responseStyle: String(responseStyle),
        useEmojis: Boolean(useEmojis),
        autoMatchLanguage: Boolean(autoMatchLanguage),
      });

      const systemInstruction = [
        'You are OMNIX, a unified next-generation artificial intelligence operating system.',
        coreRules,
        MODE_SYSTEM_DIRECTIVES[mode] ?? MODE_SYSTEM_DIRECTIVES.god,
        LANGUAGE_DIRECTIVES[language] ?? LANGUAGE_DIRECTIVES.en,
        projectInstructions ? `\nActive Project Instructions:\n${String(projectInstructions).slice(0, 3000)}` : '',
        customInstructions ? `\nUser Custom Instructions:\n${String(customInstructions).slice(0, 3000)}` : '',
        memoryBlock,
      ]
        .filter(Boolean)
        .join('\n');

      const isQuickConversationalPrompt =
        mode === 'god' &&
        prompt.trim().length < 180 &&
        (!Array.isArray(attachments) || attachments.length === 0) &&
        !/\b(architect|analyze|compare|audit|code|debug|write a|design|plan|step by step|proof)\b/i.test(prompt);

      const effectiveThinkingRequest =
        isQuickConversationalPrompt && (thinkingLevel === 'HIGH' || thinkingLevel === 'MEDIUM')
          ? 'LOW'
          : thinkingLevel;

      const contents: Array<{ role: string; parts: Array<Record<string, unknown>> }> = [];
      if (Array.isArray(history)) {
        for (const msg of history.slice(-16)) {
          if (msg && (msg.role === 'user' || msg.role === 'assistant') && typeof msg.content === 'string') {
            contents.push({
              role: msg.role === 'assistant' ? 'model' : 'user',
              parts: [{ text: msg.content.slice(0, 12000) }],
            });
          }
        }
      }

      const userParts: Array<Record<string, unknown>> = [];
      if (Array.isArray(attachments)) {
        for (const att of attachments.slice(0, 6)) {
          if (att?.base64Data && att?.mimeType) {
            userParts.push({
              inlineData: {
                mimeType: String(att.mimeType),
                data: String(att.base64Data),
              },
            });
          } else if (att?.textContent) {
            userParts.push({
              text: `[Attached file: ${String(att.name ?? 'file')}]\n${String(att.textContent).slice(0, 20000)}`,
            });
          }
        }
      }
      userParts.push({ text: prompt });
      contents.push({ role: 'user', parts: userParts });

      const tools: Array<Record<string, unknown>> = [];
      if (model === 'gemini-4-hydrogen') {
        if (enableSearch || mode === 'research') {
          tools.push({ googleSearch: {} });
        }
        if (enableUrlContext || /https?:\/\/\S+/i.test(prompt)) {
          tools.push({ urlContext: {} });
        }
      }

      res.setHeader('Content-Type', 'text/event-stream');
      res.setHeader('Cache-Control', 'no-cache');
      res.setHeader('Connection', 'keep-alive');
      res.flushHeaders?.();

      let clientClosed = false;
      res.on('close', () => {
        if (!res.writableEnded) {
          clientClosed = true;
        }
      });

      const sendEvent = (event: string, data: unknown) => {
        if (clientClosed || res.writableEnded) return;
        res.write(`event: ${event}\ndata: ${JSON.stringify(data)}\n\n`);
      };

      let activeModel: 'gemini-4-hydrogen' | 'gemini-3.5-flash-lite' = model;
      let activeThinkingLevel = mapThinkingLevel(effectiveThinkingRequest, activeModel);

      sendEvent('status', {
        state: tools.length > 0 && mode === 'research' ? 'RESEARCHING' : 'THINKING',
        model: activeModel,
        thinkingLevel: activeThinkingLevel,
      });

      let fullText = '';
      let citations: Array<{ title: string; url: string }> = [];

      const runStreamAttempt = async (
        attemptModel: 'gemini-4-hydrogen' | 'gemini-3.5-flash-lite',
        attemptTools: Array<Record<string, unknown>>,
        extraSystemNote = ''
      ) => {
        const attemptThinking = mapThinkingLevel(effectiveThinkingRequest, attemptModel);
        const attemptSystem = extraSystemNote
          ? `${systemInstruction}\n${extraSystemNote}`
          : systemInstruction;

        const stream = await ai.models.generateContentStream({
          model: attemptModel,
          contents,
          config: {
            systemInstruction: attemptSystem,
            thinkingConfig: {
              thinkingLevel: attemptThinking,
            },
            ...(attemptTools.length > 0 ? { tools: attemptTools } : {}),
          },
        });

        for await (const chunk of stream) {
          if (clientClosed) break;
          if (chunk.text) {
            fullText += chunk.text;
            sendEvent('delta', { text: chunk.text });
          }
          const chunkCitations = extractGroundingCitations(chunk);
          if (chunkCitations.length > 0) {
            const existingUrls = new Set(citations.map((c) => c.url));
            for (const c of chunkCitations) {
              if (!existingUrls.has(c.url)) {
                citations.push(c);
              }
            }
          }
        }
        activeModel = attemptModel;
        activeThinkingLevel = attemptThinking;
      };

      try {
        await runStreamAttempt(model, tools);
      } catch (streamErr) {
        if (model === 'gemini-4-hydrogen' && isDailyQuotaExhausted(streamErr)) {
          markHydrogenDailyExhausted();
        }
        // Only fall back before any partial response has been streamed to the client
        if (fullText.length > 0 || !isQuotaError(streamErr)) {
          throw streamErr;
        }

        let handled = false;
        if (tools.length > 0 && !(model === 'gemini-4-hydrogen' && isHydrogenCoolingDown())) {
          try {
            sendEvent('status', { state: 'THINKING', model, thinkingLevel: activeThinkingLevel });
            await runStreamAttempt(
              model,
              [],
              'Note: Live Google Search grounding quota is currently unavailable on this API key; answer directly using core knowledge and clearly note any real-time verification limits.'
            );
            handled = true;
          } catch (noToolErr) {
            if (model === 'gemini-4-hydrogen' && isDailyQuotaExhausted(noToolErr)) {
              markHydrogenDailyExhausted();
            }
            if (fullText.length > 0 || !isQuotaError(noToolErr)) {
              throw noToolErr;
            }
          }
        }

        if (!handled && model !== 'gemini-3.5-flash-lite') {
          if (!isHydrogenCoolingDown()) {
            await sleep(800);
          }
          sendEvent('status', {
            state: 'THINKING',
            model: 'gemini-3.5-flash-lite',
            thinkingLevel: ThinkingLevel.MINIMAL,
          });
          await runStreamAttempt('gemini-3.5-flash-lite', []);
        } else if (!handled) {
          throw streamErr;
        }
      }

      let selfCheckNote = '';
      if (selfCheckPass && fullText.length > 40) {
        sendEvent('status', { state: 'EXECUTING', label: 'Self-evaluating output quality' });
        try {
          const checkResp = await ai.models.generateContent({
            model: 'gemini-3.5-flash-lite',
            contents: `Review this AI response to the user request for factual consistency, completeness, and edge cases. Reply in 1 concise sentence starting with "Verified:" or "Caveat:".\n\nUser request: ${prompt.slice(0, 800)}\n\nDraft response: ${fullText.slice(0, 3000)}`,
            config: {
              thinkingConfig: { thinkingLevel: ThinkingLevel.MINIMAL },
            },
          });
          selfCheckNote = checkResp.text?.trim() ?? '';
        } catch {
          selfCheckNote = '';
        }
      }

      sendEvent('citations', { citations });
      sendEvent('meta', {
        model: activeModel,
        thinkingLevel: activeThinkingLevel,
        selfCheckNote,
      });
      sendEvent('done', { ok: true });
      res.end();
    } catch (err) {
      const formatted = formatApiError(err);
      if (res.headersSent) {
        res.write(`event: error\ndata: ${JSON.stringify({ error: formatted.message })}\n\n`);
        res.end();
      } else {
        res.status(formatted.status).json({ error: formatted.message });
      }
    }
  });

  // 2. Multi-Agent Swarm Orchestration
  app.post('/api/omnix/swarm', async (req: Request, res: Response) => {
    try {
      const { ai } = getAiClients();
      const { prompt, agentIds = ['research', 'developer', 'design', 'security'], language = 'en', projectInstructions = '' } = req.body ?? {};
      if (typeof prompt !== 'string' || !prompt.trim()) {
        res.status(400).json({ error: 'Swarm mission prompt is required.' });
        return;
      }

      const selectedIds: string[] = Array.isArray(agentIds)
        ? agentIds.filter((id) => typeof id === 'string' && id in AGENT_PROMPTS).slice(0, 6)
        : ['research', 'developer', 'security'];

      if (selectedIds.length === 0) {
        selectedIds.push('research', 'developer', 'planner');
      }

      const langDirective = LANGUAGE_DIRECTIVES[language] ?? LANGUAGE_DIRECTIVES.en;

      // Stage 1: Master Agent decomposition
      const planResp = await generateWithResilience(ai, {
        model: 'gemini-4-hydrogen',
        contents: `Decompose this mission for the selected specialist agents (${selectedIds.join(', ')}): "${prompt}". ${projectInstructions ? `Project context: ${projectInstructions}` : ''}`,
        config: {
          systemInstruction: `You are the OMNIX Master Agent. Assign a focused, non-overlapping sub-brief to each selected agent. ${langDirective}`,
          thinkingConfig: { thinkingLevel: ThinkingLevel.LOW },
          responseMimeType: 'application/json',
          responseSchema: {
            type: Type.OBJECT,
            required: ['strategy', 'assignments'],
            properties: {
              strategy: { type: Type.STRING },
              assignments: {
                type: Type.ARRAY,
                items: {
                  type: Type.OBJECT,
                  required: ['agentId', 'focus'],
                  properties: {
                    agentId: { type: Type.STRING },
                    focus: { type: Type.STRING },
                  },
                },
              },
            },
          },
        },
      });

      let strategy = 'Coordinated parallel execution';
      const focusByAgent = new Map<string, string>();
      const parsedPlan = safeParseJson<{ strategy?: string; assignments?: Array<{ agentId?: string; focus?: string }> }>(
        planResp.text,
        {}
      );
      if (parsedPlan.strategy) strategy = parsedPlan.strategy;
      for (const a of parsedPlan.assignments ?? []) {
        if (a.agentId && a.focus) focusByAgent.set(a.agentId, a.focus);
      }

      // Stage 2: Specialist Execution (batched by 2 to avoid free-tier RPM bursts)
      const agentResults: Array<{
        agentId: string;
        agentName: string;
        role: string;
        analysis: string;
        citations: Array<{ title: string; url: string }>;
      }> = [];
      for (let i = 0; i < selectedIds.length; i += 2) {
        const batch = selectedIds.slice(i, i + 2);
        const batchRes = await Promise.all(
          batch.map(async (agentId) => {
            const spec = AGENT_PROMPTS[agentId];
            const subBrief = focusByAgent.get(agentId) || prompt;
            const resp = await generateWithResilience(ai, {
              model: 'gemini-4-hydrogen',
              contents: `Mission: ${prompt}\n\nYour assigned specialist focus: ${subBrief}\n\nProvide a concise, actionable, high-rigor specialist report (200-350 words).`,
              config: {
                systemInstruction: `${spec.prompt} ${langDirective}`,
                thinkingConfig: { thinkingLevel: ThinkingLevel.MEDIUM },
                ...(spec.search ? { tools: [{ googleSearch: {} }] } : {}),
              },
            });
            return {
              agentId,
              agentName: spec.name,
              role: spec.role,
              analysis: resp.text?.trim() || 'No output returned.',
              citations: extractGroundingCitations(resp),
            };
          })
        );
        agentResults.push(...batchRes);
      }

      // Stage 3: Cross-Agent Peer Review & Master Synthesis
      const combinedFindings = agentResults
        .map((r) => `### ${r.agentName} (${r.role})\n${r.analysis}`)
        .join('\n\n');

      const synthesisResp = await generateWithResilience(ai, {
        model: 'gemini-4-hydrogen',
        contents: `Original Mission: ${prompt}\n\nSpecialist Reports:\n${combinedFindings}\n\nPerform two tasks:\n1. Identify any contradictions, gaps, or risks across the specialist reports (peer review).\n2. Deliver a unified, executive-grade Master Synthesis combining the best insights.`,
        config: {
          systemInstruction: `You are the OMNIX Master Agent. ${langDirective}`,
          thinkingConfig: { thinkingLevel: ThinkingLevel.HIGH },
        },
      });

      const allCitations = agentResults.flatMap((r) => r.citations ?? []);

      res.json({
        strategy,
        stages: agentResults,
        synthesis: synthesisResp.text?.trim() || '',
        citations: allCitations,
        model: 'gemini-4-hydrogen',
      });
    } catch (err) {
      const formatted = formatApiError(err);
      res.status(formatted.status).json({ error: formatted.message });
    }
  });

  // 3. Autonomous Digital Worker — Plan & Step Execution
  app.post('/api/omnix/autonomous/plan', async (req: Request, res: Response) => {
    try {
      const { ai } = getAiClients();
      const { goal, language = 'en', projectInstructions = '' } = req.body ?? {};
      if (typeof goal !== 'string' || !goal.trim()) {
        res.status(400).json({ error: 'Autonomous goal is required.' });
        return;
      }

      const resp = await generateWithResilience(ai, {
        model: 'gemini-4-hydrogen',
        contents: `Create a concrete 4-to-5 stage digital execution plan for this goal: "${goal}". ${projectInstructions ? `Project context: ${projectInstructions}` : ''}`,
        config: {
          systemInstruction: `You are OMNIX Autonomous Planner. Break the goal into ordered stages. Mark requiresAuthorization=true ONLY if a stage involves purchases, external messaging/emails, public publishing, or file deletion. ${LANGUAGE_DIRECTIVES[language] ?? LANGUAGE_DIRECTIVES.en}`,
          thinkingConfig: { thinkingLevel: ThinkingLevel.MEDIUM },
          responseMimeType: 'application/json',
          responseSchema: {
            type: Type.OBJECT,
            required: ['stages'],
            properties: {
              stages: {
                type: Type.ARRAY,
                items: {
                  type: Type.OBJECT,
                  required: ['title', 'agentId', 'actionKind', 'requiresAuthorization'],
                  properties: {
                    title: { type: Type.STRING },
                    agentId: { type: Type.STRING },
                    actionKind: { type: Type.STRING },
                    requiresAuthorization: { type: Type.BOOLEAN },
                    authorizationReason: { type: Type.STRING },
                  },
                },
              },
            },
          },
        },
      });

      const parsed = safeParseJson<{ stages?: Array<Record<string, unknown>> }>(resp.text, { stages: [] });
      if (!Array.isArray(parsed.stages) || parsed.stages.length === 0) {
        throw new Error('The planner returned an incomplete format. Please retry.');
      }
      const sensitiveRegex = /\b(buy|purchase|pay|billing|send email|send message|publish|deploy to prod|delete|remove all|wipe)\b/i;

      const stages = (parsed.stages ?? []).slice(0, 6).map((s: Record<string, unknown>, idx: number) => {
        const title = String(s.title ?? `Stage ${idx + 1}`);
        const regexFlagged = sensitiveRegex.test(title) || sensitiveRegex.test(goal);
        const requiresAuth = Boolean(s.requiresAuthorization) || (idx === (parsed.stages?.length ?? 1) - 1 && regexFlagged);
        const validActionKinds = ['research', 'code', 'document', 'analysis', 'sensitive_action'];
        const actionKind = validActionKinds.includes(String(s.actionKind)) ? String(s.actionKind) : 'analysis';
        const validAgent = String(s.agentId) in AGENT_PROMPTS ? String(s.agentId) : 'automation';

        return {
          id: `stage_${Date.now()}_${idx}`,
          title,
          agentId: validAgent,
          actionKind: requiresAuth ? 'sensitive_action' : actionKind,
          requiresAuthorization: requiresAuth,
          authorizationReason: requiresAuth
            ? String(s.authorizationReason || 'Sensitive action requires explicit operator approval before execution.')
            : '',
          status: requiresAuth ? 'awaiting_approval' : 'pending',
        };
      });

      res.json({ stages });
    } catch (err) {
      const formatted = formatApiError(err);
      res.status(formatted.status).json({ error: formatted.message });
    }
  });

  app.post('/api/omnix/autonomous/step', async (req: Request, res: Response) => {
    try {
      const { ai } = getAiClients();
      const { goal, stageTitle, agentId = 'automation', actionKind = 'analysis', previousOutputs = [], language = 'en' } = req.body ?? {};
      if (typeof stageTitle !== 'string' || !stageTitle.trim()) {
        res.status(400).json({ error: 'Stage title is required.' });
        return;
      }

      const spec = AGENT_PROMPTS[agentId] ?? AGENT_PROMPTS.automation;
      const useSearch = actionKind === 'research' || agentId === 'research';
      const contextSummary = Array.isArray(previousOutputs) && previousOutputs.length > 0
        ? `\nPrior completed stages:\n${previousOutputs.slice(-3).join('\n---\n')}`
        : '';

      const resp = await generateWithResilience(ai, {
        model: 'gemini-4-hydrogen',
        contents: `Overall Goal: ${String(goal ?? '')}\nExecute Stage: ${stageTitle}${contextSummary}\n\nProduce the concrete deliverable or verification result for this stage.`,
        config: {
          systemInstruction: `${spec.prompt} ${LANGUAGE_DIRECTIVES[language] ?? LANGUAGE_DIRECTIVES.en}`,
          thinkingConfig: { thinkingLevel: ThinkingLevel.MEDIUM },
          ...(useSearch ? { tools: [{ googleSearch: {} }] } : {}),
        },
      });

      res.json({
        output: resp.text?.trim() || 'Completed.',
        citations: extractGroundingCitations(resp),
      });
    } catch (err) {
      const formatted = formatApiError(err);
      res.status(formatted.status).json({ error: formatted.message });
    }
  });

  // 4. Deep Research Lab
  app.post('/api/omnix/research', async (req: Request, res: Response) => {
    try {
      const { ai } = getAiClients();
      const { query, urls = [], depth = 'deep', language = 'en' } = req.body ?? {};
      if (typeof query !== 'string' || !query.trim()) {
        res.status(400).json({ error: 'Research query is required.' });
        return;
      }

      const validUrls: string[] = [];
      if (Array.isArray(urls)) {
        for (const u of urls.slice(0, 6)) {
          if (typeof u === 'string' && u.trim()) {
            const parsed = await validateExternalUrl(u.trim());
            validUrls.push(parsed.toString());
          }
        }
      }

      const tools: Array<Record<string, unknown>> = [{ googleSearch: {} }];
      if (validUrls.length > 0) {
        tools.push({ urlContext: {} });
      }

      const urlInstruction = validUrls.length > 0 ? `\n\nInspect and compare these specific URLs:\n${validUrls.join('\n')}` : '';

      const resp = await generateWithResilience(ai, {
        model: 'gemini-4-hydrogen',
        contents: `Conduct ${depth === 'deep' ? 'comprehensive multi-source' : 'focused'} verified research on:\n${query}${urlInstruction}\n\nStructure your report with:\n1. Executive Summary\n2. Multi-Source Findings & Comparison\n3. Fact Verification & Uncertainty Indicators (explicitly distinguish verified facts from unverified claims or gaps; NEVER invent citations).`,
        config: {
          systemInstruction: `You are OMNIX Research Lab. Always ground claims in Google Search / URL Context results when available. Never fabricate URLs, DOIs, or citations. ${LANGUAGE_DIRECTIVES[language] ?? LANGUAGE_DIRECTIVES.en}`,
          thinkingConfig: { thinkingLevel: depth === 'deep' ? ThinkingLevel.XHIGH : ThinkingLevel.HIGH },
          tools,
        },
      });

      const citations = extractGroundingCitations(resp);
      res.json({
        report: resp.text?.trim() || '',
        citations,
        verifiedSourceCount: citations.length,
        hasUncertaintiesFlagged: /uncertain|unverified|limited evidence|contradict|gap|unknown/i.test(resp.text ?? ''),
        model: 'gemini-4-hydrogen',
      });
    } catch (err) {
      const formatted = formatApiError(err);
      res.status(formatted.status).json({ error: formatted.message });
    }
  });

  // SSRF-Safe Website Analyzer
  app.post('/api/omnix/url-fetch', async (req: Request, res: Response) => {
    try {
      const { url } = req.body ?? {};
      if (typeof url !== 'string' || !url.trim()) {
        res.status(400).json({ error: 'URL is required.' });
        return;
      }
      const parsed = await validateExternalUrl(url.trim());
      const controller = new AbortController();
      const timer = setTimeout(() => controller.abort(), 8000);
      const response = await fetch(parsed.toString(), {
        signal: controller.signal,
        headers: { 'User-Agent': 'OMNIX-Research-Inspector/1.0' },
      });
      clearTimeout(timer);

      const contentType = response.headers.get('content-type') || 'text/plain';
      const rawText = await response.text();
      const stripped = rawText
        .replace(/<script[\s\S]*?<\/script>/gi, ' ')
        .replace(/<style[\s\S]*?<\/style>/gi, ' ')
        .replace(/<[^>]+>/g, ' ')
        .replace(/\s+/g, ' ')
        .trim()
        .slice(0, 12000);

      res.json({
        url: parsed.toString(),
        status: response.status,
        contentType,
        excerpt: stripped,
      });
    } catch (err) {
      const formatted = formatApiError(err);
      res.status(formatted.status).json({ error: formatted.message });
    }
  });

  // 5. Development Lab — Code Generation & Isolated VM Sandbox
  app.post('/api/omnix/dev/generate', async (req: Request, res: Response) => {
    try {
      const { ai } = getAiClients();
      const { prompt, stack = 'web', language = 'en' } = req.body ?? {};
      if (typeof prompt !== 'string' || !prompt.trim()) {
        res.status(400).json({ error: 'Development specification is required.' });
        return;
      }

      const resp = await generateWithResilience(ai, {
        model: 'gemini-4-hydrogen',
        contents: `Build a complete, functional ${stack} implementation for: "${prompt}".\nReturn structured JSON with: projectName, architectureNotes, previewHtml (a self-contained interactive HTML+CSS+JS document that runs cleanly in a sandboxed iframe with zero external dependencies), sandboxTestJs (a standalone JavaScript snippet with console.log assertions that can run inside a Node VM sandbox), and files (array of { path, language, content }).`,
        config: {
          systemInstruction: `You are OMNIX Development Lab. Generate real, clean, working code with zero placeholders. ${LANGUAGE_DIRECTIVES[language] ?? LANGUAGE_DIRECTIVES.en}`,
          thinkingConfig: { thinkingLevel: ThinkingLevel.HIGH },
          responseMimeType: 'application/json',
          responseSchema: {
            type: Type.OBJECT,
            required: ['projectName', 'architectureNotes', 'previewHtml', 'sandboxTestJs', 'files'],
            properties: {
              projectName: { type: Type.STRING },
              architectureNotes: { type: Type.STRING },
              previewHtml: { type: Type.STRING },
              sandboxTestJs: { type: Type.STRING },
              files: {
                type: Type.ARRAY,
                items: {
                  type: Type.OBJECT,
                  required: ['path', 'language', 'content'],
                  properties: {
                    path: { type: Type.STRING },
                    language: { type: Type.STRING },
                    content: { type: Type.STRING },
                  },
                },
              },
            },
          },
        },
      });

      const project = safeParseJson<{
        projectName?: string;
        architectureNotes?: string;
        previewHtml?: string;
        sandboxTestJs?: string;
        files?: Array<{ path: string; language: string; content: string }>;
      }>(resp.text, {});
      if (!project.projectName && !project.previewHtml && (!project.files || project.files.length === 0)) {
        throw new Error('Project output was incomplete. Please try again with a concise prompt.');
      }
      res.json(project);
    } catch (err) {
      const formatted = formatApiError(err);
      res.status(formatted.status).json({ error: formatted.message });
    }
  });

  app.post('/api/omnix/sandbox/run', (req: Request, res: Response) => {
    const { code } = req.body ?? {};
    if (typeof code !== 'string' || !code.trim()) {
      res.status(400).json({ error: 'Code snippet is required.' });
      return;
    }
    if (code.length > 50000) {
      res.status(400).json({ error: 'Code exceeds 50KB sandbox limit.' });
      return;
    }

    const logs: string[] = [];
    const formatVal = (v: unknown) => {
      if (typeof v === 'string') return v;
      try {
        return JSON.stringify(v);
      } catch {
        return String(v);
      }
    };

    const sandboxGlobals = Object.create(null);
    sandboxGlobals.console = {
      log: (...args: unknown[]) => logs.push(args.map(formatVal).join(' ')),
      info: (...args: unknown[]) => logs.push(`[INFO] ${args.map(formatVal).join(' ')}`),
      warn: (...args: unknown[]) => logs.push(`[WARN] ${args.map(formatVal).join(' ')}`),
      error: (...args: unknown[]) => logs.push(`[ERR] ${args.map(formatVal).join(' ')}`),
    };
    sandboxGlobals.Math = Math;
    sandboxGlobals.JSON = JSON;
    sandboxGlobals.Date = Date;
    sandboxGlobals.Array = Array;
    sandboxGlobals.Object = Object;
    sandboxGlobals.String = String;
    sandboxGlobals.Number = Number;
    sandboxGlobals.Boolean = Boolean;
    sandboxGlobals.Map = Map;
    sandboxGlobals.Set = Set;
    sandboxGlobals.RegExp = RegExp;
    sandboxGlobals.Intl = Intl;
    sandboxGlobals.Error = Error;
    sandboxGlobals.TypeError = TypeError;
    sandboxGlobals.RangeError = RangeError;
    sandboxGlobals.SyntaxError = SyntaxError;
    sandboxGlobals.parseInt = parseInt;
    sandboxGlobals.parseFloat = parseFloat;
    sandboxGlobals.isNaN = isNaN;
    sandboxGlobals.isFinite = isFinite;
    sandboxGlobals.encodeURIComponent = encodeURIComponent;
    sandboxGlobals.decodeURIComponent = decodeURIComponent;

    const start = performance.now();
    try {
      const context = vm.createContext(sandboxGlobals, {
        codeGeneration: { strings: false, wasm: false },
      });
      const result = vm.runInContext(code, context, {
        timeout: 1500,
        filename: 'omnix-sandbox.js',
      });
      const durationMs = Math.round((performance.now() - start) * 100) / 100;
      res.json({
        ok: true,
        stdout: logs,
        result: result !== undefined ? formatVal(result) : undefined,
        durationMs,
      });
    } catch (err) {
      const durationMs = Math.round((performance.now() - start) * 100) / 100;
      res.json({
        ok: false,
        stdout: logs,
        error: err instanceof Error ? err.message : String(err),
        durationMs,
      });
    }
  });

  // 6. Creative Studio Endpoints
  app.post('/api/omnix/creative/svg', async (req: Request, res: Response) => {
    try {
      const { ai } = getAiClients();
      const { prompt, category = 'logo', aspectRatio = '1:1' } = req.body ?? {};
      if (typeof prompt !== 'string' || !prompt.trim()) {
        res.status(400).json({ error: 'Creative prompt is required.' });
        return;
      }

      const viewBox =
        aspectRatio === '16:9' ? '0 0 800 450' : aspectRatio === '4:3' ? '0 0 800 600' : '0 0 512 512';

      const resp = await generateWithResilience(ai, {
        model: 'gemini-4-hydrogen',
        contents: `Design a crisp, high-craft minimalist geometric vector ${category} SVG graphic for: "${prompt}". Requirements: viewBox="${viewBox}", xmlns="http://www.w3.org/2000/svg", clean geometric primitives (<circle>, <rect>, <path>, <polygon>, <defs>, <linearGradient>), NO embedded base64 images, NO scripts, and KEEP svgCode compact (under 3000 characters total).`,
        config: {
          systemInstruction:
            'You are OMNIX Design Studio. Return compact, valid JSON containing standalone SVG markup (under 3000 characters, no <script>, no onload attributes) and brief design rationale.',
          thinkingConfig: { thinkingLevel: ThinkingLevel.LOW },
          maxOutputTokens: 4096,
          responseMimeType: 'application/json',
          responseSchema: {
            type: Type.OBJECT,
            required: ['title', 'rationale', 'palette', 'svgCode'],
            properties: {
              title: { type: Type.STRING },
              rationale: { type: Type.STRING },
              palette: { type: Type.ARRAY, items: { type: Type.STRING } },
              svgCode: { type: Type.STRING },
            },
          },
        },
      });

      const rawText = resp.text ?? '';
      const data = safeParseJson<{
        title?: string;
        rationale?: string;
        palette?: string[];
        svgCode?: string;
      }>(rawText, {});

      let candidateSvg = String(data.svgCode ?? '');
      if (!candidateSvg.includes('<svg')) {
        const svgMatch = rawText.match(/<svg[\s\S]*?<\/svg>/i);
        if (svgMatch) {
          candidateSvg = svgMatch[0].replace(/\\"/g, '"').replace(/\\n/g, '\n');
        }
      }

      if (!candidateSvg.includes('<svg')) {
        const directSvgResp = await generateWithResilience(ai, {
          model: 'gemini-3.5-flash-lite',
          contents: `Output ONLY raw standalone SVG markup (<svg xmlns="http://www.w3.org/2000/svg" viewBox="${viewBox}">...</svg>) with clean geometric shapes for a ${category} of: "${prompt}". No markdown, no explanation.`,
          config: {
            thinkingConfig: { thinkingLevel: ThinkingLevel.LOW },
            maxOutputTokens: 2048,
          },
        });
        const directMatch = (directSvgResp.text ?? '').match(/<svg[\s\S]*?<\/svg>/i);
        if (directMatch) {
          candidateSvg = directMatch[0];
        }
      }

      const sanitizedSvg = candidateSvg
        .replace(/<script[\s\S]*?<\/script>/gi, '')
        .replace(/\son\w+\s*=/gi, ' data-stripped=')
        .trim();

      if (!sanitizedSvg.includes('<svg')) {
        throw new Error('Vector generator produced an incomplete SVG. Try a simpler prompt.');
      }

      res.json({
        title: data.title || 'Vector Concept',
        rationale: data.rationale || 'Geometric vector concept synthesized by OMNIX Design Studio.',
        palette: Array.isArray(data.palette) ? data.palette : [],
        svgCode: sanitizedSvg,
      });
    } catch (err) {
      const formatted = formatApiError(err);
      res.status(formatted.status).json({ error: formatted.message });
    }
  });

  app.post('/api/omnix/creative/vision', async (req: Request, res: Response) => {
    try {
      const { ai } = getAiClients();
      const { base64Data, mimeType, instruction = 'Analyze this visual asset in detail.' } = req.body ?? {};
      if (!base64Data || !mimeType) {
        res.status(400).json({ error: 'Media file data and MIME type are required.' });
        return;
      }

      const resp = await generateWithResilience(ai, {
        model: 'gemini-4-hydrogen',
        contents: {
          parts: [
            { inlineData: { data: String(base64Data), mimeType: String(mimeType) } },
            { text: String(instruction) },
          ],
        },
        config: {
          thinkingConfig: { thinkingLevel: ThinkingLevel.MEDIUM },
        },
      });

      res.json({ analysis: resp.text?.trim() || '' });
    } catch (err) {
      const formatted = formatApiError(err);
      res.status(formatted.status).json({ error: formatted.message });
    }
  });

  app.post('/api/omnix/creative/tts', async (req: Request, res: Response) => {
    try {
      const { ttsAi } = getAiClients();
      const {
        text,
        voiceName = 'Kore',
        style = 'Clear, articulate studio voice',
        multiSpeaker = false,
        secondSpeakerText = '',
        secondVoiceName = 'Puck',
      } = req.body ?? {};

      if (typeof text !== 'string' || !text.trim()) {
        res.status(400).json({ error: 'Text for speech synthesis is required.' });
        return;
      }

      const cleanPrimary = stripMarkdownForSpeech(text);
      const cleanSecondary = stripMarkdownForSpeech(String(secondSpeakerText ?? ''));

      if (!cleanPrimary) {
        res.status(400).json({ error: 'Speakable text is required for voice synthesis.' });
        return;
      }

      if (multiSpeaker && cleanSecondary) {
        const resp = await ttsAi.models.generateContent({
          model: 'gemini-3.8-flash-tts',
          contents: [
            {
              role: 'user',
              parts: [
                {
                  text: `Speaker A: ${cleanPrimary}`,
                  speechMetadata: { speaker: 'Speaker A', style },
                },
                {
                  text: `Speaker B: ${cleanSecondary}`,
                  speechMetadata: { speaker: 'Speaker B', style },
                },
              ],
            },
          ],
          config: {
            responseModalities: ['AUDIO'],
            speechConfig: {
              multiSpeakerVoiceConfig: {
                speakerVoiceConfigs: [
                  { speaker: 'Speaker A', voiceConfig: { prebuiltVoiceConfig: { voiceName } } },
                  { speaker: 'Speaker B', voiceConfig: { prebuiltVoiceConfig: { voiceName: secondVoiceName } } },
                ],
              },
            },
          },
        });
        const base64Audio = resp.candidates?.[0]?.content?.parts?.[0]?.inlineData?.data;
        if (!base64Audio) throw new Error('Audio synthesis returned empty payload.');
        res.json({ audioBase64: base64Audio, mimeType: 'audio/wav', model: 'gemini-3.8-flash-tts' });
        return;
      }

      const resp = await ttsAi.models.generateContent({
        model: 'gemini-3.8-flash-lite-tts',
        contents: [
          {
            role: 'user',
            parts: [
              {
                text: cleanPrimary,
                speechMetadata: { style },
              },
            ],
          },
        ],
        config: {
          responseModalities: ['AUDIO'],
          speechConfig: {
            voiceConfig: {
              prebuiltVoiceConfig: { voiceName },
            },
          },
        },
      });

      const base64Audio = resp.candidates?.[0]?.content?.parts?.[0]?.inlineData?.data;
      if (!base64Audio) throw new Error('Audio synthesis returned empty payload.');
      res.json({ audioBase64: base64Audio, mimeType: 'audio/wav', model: 'gemini-3.8-flash-lite-tts' });
    } catch (err) {
      const formatted = formatApiError(err);
      res.status(formatted.status).json({ error: formatted.message });
    }
  });

  app.post('/api/omnix/creative/transcribe', async (req: Request, res: Response) => {
    try {
      const { ai } = getAiClients();
      const { base64Audio, mimeType = 'audio/webm', instruction = 'Transcribe this audio accurately and summarize key points and tone.' } = req.body ?? {};
      if (!base64Audio) {
        res.status(400).json({ error: 'Audio payload is required.' });
        return;
      }

      const resp = await ai.models.generateContent({
        model: 'gemini-3.5-transcribe',
        contents: {
          parts: [
            { inlineData: { mimeType: String(mimeType), data: String(base64Audio) } },
            { text: String(instruction) },
          ],
        },
      });

      res.json({ transcript: resp.text?.trim() || '', model: 'gemini-3.5-transcribe' });
    } catch (err) {
      const formatted = formatApiError(err);
      res.status(formatted.status).json({ error: formatted.message });
    }
  });

  app.post('/api/omnix/creative/document', async (req: Request, res: Response) => {
    try {
      const { ai } = getAiClients();
      const { docType = 'report', topic, language = 'en' } = req.body ?? {};
      if (typeof topic !== 'string' || !topic.trim()) {
        res.status(400).json({ error: 'Document topic is required.' });
        return;
      }

      const resp = await generateWithResilience(ai, {
        model: 'gemini-4-hydrogen',
        contents: `Create a professional ${docType} about: "${topic}".\nIf docType is "spreadsheet", populate columns and rows with realistic structured data and formulas.\nIf docType is "presentation", populate 5-7 crisp slides with titles, key points, and speaker notes.\nIf docType is "video_storyboard", populate 5-7 scenes with shot framing, narration, durationSec, and SRT captions.\nOtherwise populate structured sections with headings and rich prose.`,
        config: {
          systemInstruction: `You are OMNIX Document & Storyboard Studio. Output clean structured JSON. ${LANGUAGE_DIRECTIVES[language] ?? LANGUAGE_DIRECTIVES.en}`,
          thinkingConfig: { thinkingLevel: ThinkingLevel.MEDIUM },
          responseMimeType: 'application/json',
          responseSchema: {
            type: Type.OBJECT,
            required: ['title', 'subtitle', 'sections'],
            properties: {
              title: { type: Type.STRING },
              subtitle: { type: Type.STRING },
              sections: {
                type: Type.ARRAY,
                items: {
                  type: Type.OBJECT,
                  required: ['heading', 'body'],
                  properties: {
                    heading: { type: Type.STRING },
                    body: { type: Type.STRING },
                    meta: { type: Type.STRING },
                  },
                },
              },
              columns: { type: Type.ARRAY, items: { type: Type.STRING } },
              rows: {
                type: Type.ARRAY,
                items: {
                  type: Type.ARRAY,
                  items: { type: Type.STRING },
                },
              },
              srtCaptions: { type: Type.STRING },
            },
          },
        },
      });

      const docPayload = safeParseJson<Record<string, unknown>>(resp.text, {});
      if (!docPayload.title && !docPayload.sections && !docPayload.columns) {
        throw new Error('Document generator returned an incomplete payload. Please try again.');
      }
      res.json(docPayload);
    } catch (err) {
      const formatted = formatApiError(err);
      res.status(formatted.status).json({ error: formatted.message });
    }
  });

  app.post('/api/omnix/embed', async (req: Request, res: Response) => {
    try {
      const { ai } = getAiClients();
      const { text } = req.body ?? {};
      if (typeof text !== 'string' || !text.trim()) {
        res.status(400).json({ error: 'Text is required for embedding.' });
        return;
      }
      const result = await ai.models.embedContent({
        model: 'gemini-embedding-2',
        contents: [text.slice(0, 4000)],
      });
      res.json({ values: result.embeddings?.[0]?.values ?? [] });
    } catch (err) {
      const formatted = formatApiError(err);
      res.status(formatted.status).json({ error: formatted.message });
    }
  });

  // Vite dev middleware or static production build
  const isProd = process.env.NODE_ENV === 'production' && fs.existsSync(path.join(__dirname, 'dist', 'index.html'));
  if (isProd) {
    app.use(express.static(path.join(__dirname, 'dist')));
    app.get('*', (_req, res) => {
      res.sendFile(path.join(__dirname, 'dist', 'index.html'));
    });
  } else {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  }

  app.listen(PORT, '0.0.0.0', () => {
    console.log(`OMNIX OS server running on http://0.0.0.0:${PORT}`);
  });
}

startServer();
