import { useEffect, useRef, useState, type ChangeEvent, type KeyboardEvent } from 'react';
import {
  ArrowUp,
  Check,
  Copy,
  Download,
  ExternalLink,
  FileText,
  Globe,
  Mic,
  MicOff,
  Paperclip,
  Pencil,
  RefreshCw,
  Search,
  ShieldCheck,
  Square,
  Volume2,
  Wrench,
  X,
} from 'lucide-react';
import { motion } from 'motion/react';
import { MarkdownView } from './MarkdownView';
import {
  INTELLIGENCE_LEVELS,
  OMNIX_MODES,
  buildConversationExport,
  inferMimeTypeFromName,
  toFriendlyErrorMessage,
} from '../lib/omnixEngine';
import type { LanguageStrings } from '../lib/i18n';
import type {
  AttachmentItem,
  ChatMessage,
  CoreActivityState,
  IntelligenceLevel,
  OmnixModeId,
  WorkspaceSection,
} from '../types/omnix';

interface CommandCenterProps {
  strings: LanguageStrings;
  mode: OmnixModeId;
  onChangeMode: (mode: OmnixModeId) => void;
  intelligenceLevel: IntelligenceLevel;
  onChangeIntelligence: (level: IntelligenceLevel) => void;
  webSearchEnabled?: boolean;
  onToggleWebSearch?: () => void;
  coreState: CoreActivityState;
  messages: ChatMessage[];
  conversationTitle: string;
  isStreaming: boolean;
  streamingText: string;
  errorMsg: string;
  onDismissError?: () => void;
  onNotifyError?: (message: string) => void;
  onSendMessage: (text: string, attachments: AttachmentItem[], overrideMode?: OmnixModeId) => void;
  onStopStreaming: () => void;
  onRegenerate: (assistantMsgId: string) => void;
  onEditMessage: (msgId: string, newContent: string) => void;
  onCloseConversation?: () => void;
  onCoreStateHint: (state: CoreActivityState) => void;
  onVoiceEnergyChange?: (energy: number) => void;
  onDraftActiveChange?: (active: boolean) => void;
  onPulseCore?: () => void;
  onOpenWorkspace: (section: WorkspaceSection) => void;
}

const SUGGESTED_PROMPTS = [
  'Research the history of fusion energy',
  'What is 18% of 4,250?',
  'What time is it in Tokyo?',
];

const MODE_ORDER: OmnixModeId[] = [
  'god',
  'deep_thinking',
  'autonomous',
  'swarm',
  'research',
  'developer',
  'creative',
  'business',
  'teacher',
  'instant',
];

export function CommandCenter({
  strings,
  mode,
  onChangeMode,
  intelligenceLevel,
  onChangeIntelligence,
  webSearchEnabled = false,
  onToggleWebSearch,
  coreState,
  messages,
  conversationTitle,
  isStreaming,
  streamingText,
  errorMsg,
  onDismissError,
  onNotifyError,
  onSendMessage,
  onStopStreaming,
  onRegenerate,
  onEditMessage,
  onCloseConversation,
  onCoreStateHint,
  onVoiceEnergyChange,
  onDraftActiveChange,
  onPulseCore,
  onOpenWorkspace,
}: CommandCenterProps) {
  const [input, setInput] = useState('');
  const [attachments, setAttachments] = useState<AttachmentItem[]>([]);
  const [toolsOpen, setToolsOpen] = useState(false);
  const [searchQuery, setSearchQuery] = useState('');
  const [editingId, setEditingId] = useState<string | null>(null);
  const [editDraft, setEditDraft] = useState('');
  const [copiedId, setCopiedId] = useState<string | null>(null);
  const [isRecording, setIsRecording] = useState(false);
  const [speakingMsgId, setSpeakingMsgId] = useState<string | null>(null);

  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const textareaRef = useRef<HTMLTextAreaElement | null>(null);
  const chatEndRef = useRef<HTMLDivElement | null>(null);
  const mediaRecorderRef = useRef<MediaRecorder | null>(null);
  const audioChunksRef = useRef<Blob[]>([]);
  const currentAudioRef = useRef<HTMLAudioElement | null>(null);
  const voiceRafRef = useRef<number | null>(null);
  const audioCtxRef = useRef<AudioContext | null>(null);

  const hasConversation = messages.length > 0 || isStreaming;
  const hasDraft = input.trim().length > 0 || attachments.length > 0;

  useEffect(() => {
    onDraftActiveChange?.(hasDraft);
  }, [hasDraft, onDraftActiveChange]);

  const filteredMessages = searchQuery.trim()
    ? messages.filter((m) => m.content.toLowerCase().includes(searchQuery.toLowerCase()))
    : messages;

  useEffect(() => {
    if (hasConversation) {
      chatEndRef.current?.scrollIntoView({ behavior: 'smooth', block: 'end' });
    }
  }, [messages.length, streamingText, hasConversation]);

  // Smooth auto-growing textarea height
  useEffect(() => {
    const el = textareaRef.current;
    if (!el) return;
    el.style.height = 'auto';
    el.style.height = `${Math.min(el.scrollHeight, 136)}px`;
  }, [input]);

  // Clean up audio & voice analyzer on unmount or reset
  useEffect(() => {
    if (!hasConversation) {
      setToolsOpen(false);
      currentAudioRef.current?.pause();
      setSpeakingMsgId(null);
    }
  }, [hasConversation]);

  useEffect(() => {
    if (!toolsOpen) return;
    const onEsc = (e: globalThis.KeyboardEvent) => {
      if (e.key === 'Escape') setToolsOpen(false);
    };
    window.addEventListener('keydown', onEsc);
    return () => window.removeEventListener('keydown', onEsc);
  }, [toolsOpen]);

  useEffect(() => {
    return () => {
      currentAudioRef.current?.pause();
      if (voiceRafRef.current) cancelAnimationFrame(voiceRafRef.current);
      if (audioCtxRef.current && audioCtxRef.current.state !== 'closed') {
        void audioCtxRef.current.close();
      }
    };
  }, []);

  const handleFilePick = async (e: ChangeEvent<HTMLInputElement>) => {
    const fileList = e.target.files;
    if (!fileList) return;
    const loaded: AttachmentItem[] = [];

    for (const file of Array.from(fileList).slice(0, 6)) {
      if (file.size > 10 * 1024 * 1024) {
        onNotifyError?.(`"${file.name}" exceeds the 10 MB attachment limit.`);
        continue;
      }
      const id = `att_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`;
      const mimeType = inferMimeTypeFromName(file.name, file.type);
      const isTextLike =
        mimeType.startsWith('text/') ||
        /\.(ts|tsx|js|jsx|json|md|csv|py|html|css|sql|yaml|yml|txt)$/i.test(file.name);

      if (isTextLike && file.size < 250_000) {
        const textContent = await file.text();
        loaded.push({
          id,
          name: file.name,
          mimeType,
          sizeBytes: file.size,
          textContent,
        });
      } else {
        const base64Data = await new Promise<string>((resolve) => {
          const reader = new FileReader();
          reader.onload = () => {
            const res = String(reader.result || '');
            resolve(res.split(',')[1] || '');
          };
          reader.readAsDataURL(file);
        });
        loaded.push({
          id,
          name: file.name,
          mimeType,
          sizeBytes: file.size,
          base64Data,
        });
      }
    }

    if (loaded.length > 0) {
      setAttachments((prev) => [...prev, ...loaded].slice(0, 6));
    }
    e.target.value = '';
  };

  const stopVoiceAnalyzer = () => {
    if (voiceRafRef.current) {
      cancelAnimationFrame(voiceRafRef.current);
      voiceRafRef.current = null;
    }
    if (audioCtxRef.current && audioCtxRef.current.state !== 'closed') {
      void audioCtxRef.current.close();
      audioCtxRef.current = null;
    }
  };

  const handleVoiceToggle = async () => {
    if (isRecording) {
      mediaRecorderRef.current?.stop();
      stopVoiceAnalyzer();
      setIsRecording(false);
      onVoiceEnergyChange?.(0);
      onCoreStateHint('IDLE');
      return;
    }

    try {
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      const recorder = new MediaRecorder(stream);
      audioChunksRef.current = [];
      mediaRecorderRef.current = recorder;
      setIsRecording(true);
      onVoiceEnergyChange?.(0.5);
      onCoreStateHint('LISTENING');

      try {
        const ctx = new AudioContext();
        audioCtxRef.current = ctx;
        const source = ctx.createMediaStreamSource(stream);
        const analyser = ctx.createAnalyser();
        analyser.fftSize = 128;
        source.connect(analyser);
        const data = new Uint8Array(analyser.frequencyBinCount);
        const tick = () => {
          analyser.getByteFrequencyData(data);
          let sum = 0;
          for (let i = 0; i < data.length; i++) sum += data[i];
          const avg = sum / data.length / 255;
          onVoiceEnergyChange?.(Math.min(1, 0.22 + avg * 2.4));
          voiceRafRef.current = requestAnimationFrame(tick);
        };
        tick();
      } catch {
        onVoiceEnergyChange?.(0.75);
      }

      recorder.ondataavailable = (ev) => {
        if (ev.data.size > 0) audioChunksRef.current.push(ev.data);
      };

      recorder.onstop = async () => {
        stopVoiceAnalyzer();
        onVoiceEnergyChange?.(0);
        stream.getTracks().forEach((t) => t.stop());
        const blob = new Blob(audioChunksRef.current, { type: recorder.mimeType || 'audio/webm' });
        const base64Audio = await new Promise<string>((resolve) => {
          const reader = new FileReader();
          reader.onload = () => resolve(String(reader.result || '').split(',')[1] || '');
          reader.readAsDataURL(blob);
        });

        onCoreStateHint('THINKING');
        try {
          const resp = await fetch('/api/omnix/creative/transcribe', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({
              base64Audio,
              mimeType: recorder.mimeType || 'audio/webm',
              instruction:
                'Transcribe the spoken command verbatim in its original language with no extra commentary.',
            }),
          });
          const data = await resp.json();
          if (!resp.ok) throw new Error(data.error || 'Voice transcription failed.');
          if (data.transcript) {
            setInput((prev) => (prev ? `${prev} ${data.transcript}` : data.transcript));
          }
        } catch (err) {
          onNotifyError?.(toFriendlyErrorMessage(err, 'Unable to transcribe voice recording.'));
        } finally {
          onCoreStateHint('IDLE');
        }
      };

      recorder.start();
    } catch {
      const SpeechRec =
        (
          window as unknown as {
            SpeechRecognition?: new () => unknown;
            webkitSpeechRecognition?: new () => unknown;
          }
        ).SpeechRecognition ||
        (window as unknown as { webkitSpeechRecognition?: new () => unknown })
          .webkitSpeechRecognition;

      if (SpeechRec) {
        try {
          const rec = new SpeechRec() as {
            lang: string;
            onresult: (e: { results: ArrayLike<ArrayLike<{ transcript: string }>> }) => void;
            onend: () => void;
            onerror: () => void;
            start: () => void;
          };
          rec.lang = strings.dir === 'rtl' ? 'ar-MA' : 'en-US';
          onCoreStateHint('LISTENING');
          setIsRecording(true);
          rec.onresult = (event) => {
            const text = event.results[0]?.[0]?.transcript || '';
            if (text) setInput((prev) => (prev ? `${prev} ${text}` : text));
          };
          rec.onerror = () => {
            setIsRecording(false);
            onCoreStateHint('IDLE');
            onNotifyError?.('Microphone permission or voice recognition failed.');
          };
          rec.onend = () => {
            setIsRecording(false);
            onCoreStateHint('IDLE');
          };
          rec.start();
        } catch {
          setIsRecording(false);
          onCoreStateHint('IDLE');
          onNotifyError?.('Microphone permission is required for voice input.');
        }
      } else {
        onNotifyError?.('Voice recording is not permitted or unsupported in this browser.');
      }
    }
  };

  const handleSpeakMessage = async (msg: ChatMessage) => {
    if (speakingMsgId === msg.id) {
      currentAudioRef.current?.pause();
      setSpeakingMsgId(null);
      return;
    }
    setSpeakingMsgId(msg.id);
    try {
      const resp = await fetch('/api/omnix/creative/tts', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ text: msg.content.slice(0, 1500), voiceName: 'Kore' }),
      });
      const data = await resp.json();
      if (!resp.ok) throw new Error(data.error || 'Voice playback failed.');
      if (data.audioBase64) {
        currentAudioRef.current?.pause();
        const audio = new Audio(`data:audio/wav;base64,${data.audioBase64}`);
        currentAudioRef.current = audio;
        audio.onended = () => setSpeakingMsgId(null);
        await audio.play();
      } else {
        setSpeakingMsgId(null);
      }
    } catch (err) {
      setSpeakingMsgId(null);
      onNotifyError?.(toFriendlyErrorMessage(err, 'Unable to play voice audio right now.'));
    }
  };

  const handleSubmit = () => {
    if (!input.trim() && attachments.length === 0) return;
    if (isStreaming) return;
    onSendMessage(input.trim(), attachments);
    setInput('');
    setAttachments([]);
  };

  const handleKeyDown = (e: KeyboardEvent<HTMLTextAreaElement>) => {
    if (e.key === 'Enter' && !e.shiftKey) {
      e.preventDefault();
      handleSubmit();
    }
  };

  const handleExport = (format: 'markdown' | 'json') => {
    const content = buildConversationExport(conversationTitle, messages, format);
    const blob = new Blob([content], {
      type: format === 'json' ? 'application/json' : 'text/markdown',
    });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `omnix-${conversationTitle.toLowerCase().replace(/[^a-z0-9]+/g, '-')}.${
      format === 'json' ? 'json' : 'md'
    }`;
    a.click();
    URL.revokeObjectURL(url);
  };

  const canSend = hasDraft;

  const capsuleInputBar = (
    <div className="mx-auto w-full max-w-[660px]">
      {attachments.length > 0 && (
        <div className="mb-2.5 flex flex-wrap justify-center gap-2">
          {attachments.map((att) => (
            <div
              key={att.id}
              className="flex items-center gap-2 rounded-full border border-slate-200 dark:border-[#e7e9f0]/15 bg-white/85 dark:bg-[#0b0e19]/85 px-3 py-1.5 text-xs text-slate-700 dark:text-[#e7e9f0] backdrop-blur-md"
            >
              <FileText className="h-3.5 w-3.5 text-[#4d7cff]" />
              <span className="max-w-[160px] truncate">{att.name}</span>
              <button
                type="button"
                onClick={() => setAttachments((prev) => prev.filter((a) => a.id !== att.id))}
                aria-label={`Remove attachment ${att.name}`}
                className="text-slate-400 hover:text-rose-400"
              >
                <X className="h-3.5 w-3.5" />
              </button>
            </div>
          ))}
        </div>
      )}

      <div className="flex items-center gap-1.5 rounded-full border border-slate-300/90 dark:border-[#e7e9f0]/14 bg-white/85 dark:bg-[#0b0e19]/75 px-3 py-1.5 backdrop-blur-2xl shadow-[0_14px_48px_rgba(0,0,0,0.22)] dark:shadow-[0_14px_48px_rgba(0,0,0,0.65)] focus-within:border-[#4d7cff]/60 transition-colors">
        <input
          ref={fileInputRef}
          type="file"
          multiple
          accept="image/*,audio/*,video/*,.pdf,.txt,.md,.json,.csv,.ts,.tsx,.js,.py,.html,.css"
          onChange={handleFilePick}
          className="hidden"
        />

        <button
          type="button"
          onClick={() => fileInputRef.current?.click()}
          aria-label="Attach an image, PDF, or text file"
          title="Attach file"
          className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full text-slate-500 hover:bg-slate-200/60 dark:text-[#8a8fa3] dark:hover:bg-white/[0.07] dark:hover:text-[#e7e9f0] transition-colors"
        >
          <Paperclip className="h-4 w-4" />
        </button>

        <textarea
          ref={textareaRef}
          dir="auto"
          value={input}
          onChange={(e) => setInput(e.target.value)}
          onKeyDown={handleKeyDown}
          placeholder="Ask OMNIX anything…"
          aria-label="Ask OMNIX anything"
          rows={1}
          className="max-h-32 min-h-[24px] flex-1 resize-none bg-transparent py-2 px-1.5 text-sm sm:text-[15px] leading-6 text-slate-900 dark:text-[#e7e9f0] placeholder:truncate placeholder:text-slate-400 dark:placeholder:text-[#8a8fa3]/75 focus:outline-none"
        />

        <button
          type="button"
          onClick={handleVoiceToggle}
          aria-label={isRecording ? 'Stop voice input' : 'Start voice input'}
          title={isRecording ? 'Stop listening' : 'Voice input'}
          className={`flex h-9 w-9 shrink-0 items-center justify-center rounded-full transition-colors ${
            isRecording
              ? 'bg-rose-500 text-white'
              : 'text-slate-500 hover:bg-slate-200/60 dark:text-[#8a8fa3] dark:hover:bg-white/[0.07] dark:hover:text-[#e7e9f0]'
          }`}
        >
          {isRecording ? <MicOff className="h-4 w-4" /> : <Mic className="h-4 w-4" />}
        </button>

        {hasConversation && (
          <button
            type="button"
            onClick={() => setToolsOpen((v) => !v)}
            aria-label="Toggle tools"
            aria-expanded={toolsOpen}
            title="Tools & Modes"
            className={`flex h-9 w-9 shrink-0 items-center justify-center rounded-full transition-colors ${
              toolsOpen
                ? 'bg-[#4d7cff]/20 text-[#3b66f5] dark:text-[#4d7cff]'
                : 'text-slate-500 hover:bg-slate-200/60 dark:text-[#8a8fa3] dark:hover:bg-white/[0.07] dark:hover:text-[#e7e9f0]'
            }`}
          >
            <Wrench className="h-4 w-4" />
          </button>
        )}

        {isStreaming ? (
          <button
            type="button"
            onClick={onStopStreaming}
            aria-label="Stop generation"
            className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-rose-600 text-white hover:bg-rose-500 transition-colors"
          >
            <Square className="h-3.5 w-3.5" />
          </button>
        ) : (
          <button
            type="button"
            onClick={handleSubmit}
            disabled={!canSend}
            aria-label="Send prompt"
            className={`flex h-9 w-9 shrink-0 items-center justify-center rounded-full transition-all ${
              canSend
                ? 'bg-slate-900 text-white dark:bg-[#e7e9f0] dark:text-[#05060b] hover:opacity-90 shadow-md'
                : 'bg-slate-200 text-slate-400 dark:bg-white/[0.08] dark:text-[#8a8fa3]/70 cursor-not-allowed'
            }`}
          >
            <ArrowUp className="h-4 w-4" />
          </button>
        )}
      </div>
    </div>
  );

  if (!hasConversation) {
    return (
      <div className="relative flex h-full w-full flex-col items-center justify-end overflow-y-auto px-5 pb-4 pt-4 sm:px-8 pointer-events-none">
        {/* Interactive Core Trigger Zone */}
        <div className="flex flex-1 min-h-[210px] sm:min-h-[290px] w-full items-center justify-center">
          <button
            type="button"
            onClick={() => {
              onPulseCore?.();
              textareaRef.current?.focus();
            }}
            aria-label="Activate OMNIX core"
            className="pointer-events-auto h-40 w-40 sm:h-52 sm:w-52 rounded-full bg-transparent focus:outline-none focus-visible:ring-2 focus-visible:ring-[#4d7cff]/60"
          />
        </div>

        {/* Center Hero Typography + Capsule Input + Suggested Prompts */}
        <div className="pointer-events-auto flex w-full max-w-[760px] flex-col items-center text-center">
          <p className="inline-flex items-center gap-2 rounded-full bg-white/40 dark:bg-[#05060b]/45 px-3 py-0.5 text-[11px] font-medium uppercase tracking-[0.28em] text-slate-600 dark:text-[#b4bad0] backdrop-blur-sm">
            <span className="h-1.5 w-1.5 rounded-full bg-[#4d7cff]" aria-hidden="true" />
            <span>
              {coreState === 'IDLE'
                ? 'Core v1 — Online'
                : `Core v1 — ${strings.coreStates[coreState]}`}
            </span>
          </p>

          <h1 className="mt-4 font-display font-light tracking-[-0.03em] leading-[1.06] text-[40px] sm:text-[62px] lg:text-[72px] text-balance">
            <span className="block text-slate-900 dark:text-[#e7e9f0]">Your Intelligence.</span>
            <span className="block text-slate-500 dark:text-[#8a8fa3]/85">Beyond Limits.</span>
          </h1>

          <div className="mt-8 w-full">{capsuleInputBar}</div>

          {errorMsg && (
            <div className="mt-3 inline-flex items-center gap-2 rounded-full border border-rose-500/30 bg-rose-500/10 px-4 py-1.5 text-xs text-rose-500 dark:text-rose-300 backdrop-blur-md">
              <span>{errorMsg}</span>
              {onDismissError && (
                <button
                  type="button"
                  onClick={onDismissError}
                  aria-label="Dismiss error"
                  className="shrink-0 text-rose-400 hover:text-rose-200"
                >
                  <X className="h-3.5 w-3.5" />
                </button>
              )}
            </div>
          )}

          {/* Suggested Prompts */}
          <ul
            aria-label="Suggested prompts"
            className="mt-5 flex flex-wrap items-center justify-center gap-2.5"
          >
            {SUGGESTED_PROMPTS.map((promptText) => {
              const isActive = input.trim() === promptText;
              return (
                <li key={promptText}>
                  <button
                    type="button"
                    onClick={() => {
                      setInput(promptText);
                      onPulseCore?.();
                      textareaRef.current?.focus();
                    }}
                    className={`rounded-full border px-4 py-1.5 text-xs transition-all whitespace-nowrap ${
                      isActive
                        ? 'border-[#4d7cff]/70 bg-[#4d7cff]/15 text-slate-900 dark:text-[#e7e9f0]'
                        : 'border-slate-300/80 dark:border-[#e7e9f0]/12 bg-white/60 dark:bg-[#0a0d18]/55 text-slate-600 dark:text-[#8a8fa3] hover:border-[#4d7cff]/40 hover:text-slate-900 dark:hover:text-[#e7e9f0] backdrop-blur-md'
                    }`}
                  >
                    {promptText}
                  </button>
                </li>
              );
            })}
          </ul>
        </div>

        {/* Bottom Subtle Telemetry Hints & Brand Copyright */}
        <div className="pointer-events-auto mt-6 sm:mt-8 flex w-full items-center justify-between text-[10px] uppercase tracking-[0.22em] text-slate-400 dark:text-[#8a8fa3]/60">
          <span className="hidden sm:inline">
            Move to steer · Hold to attract · Click the core
          </span>
          <span className="mx-auto sm:mx-0">© 2026 OMNIX Labs</span>
        </div>
      </div>
    );
  }

  return (
    <motion.div
      initial={{ opacity: 0, y: 8 }}
      animate={{ opacity: 1, y: 0 }}
      transition={{ duration: 0.22 }}
      className="relative z-10 mx-auto flex h-full w-full max-w-[820px] flex-col gap-3 px-4 pb-4 pt-2 sm:px-6"
    >
      {/* Floating Glass Conversation Region over Live 3D Backdrop */}
      <section
        aria-label="Conversation with OMNIX"
        className="flex min-h-0 flex-1 flex-col overflow-hidden rounded-2xl border border-slate-200 dark:border-[#e7e9f0]/12 bg-white/88 dark:bg-[#080b15]/78 backdrop-blur-2xl shadow-[0_24px_80px_rgba(0,0,0,0.18)] dark:shadow-[0_24px_80px_rgba(0,0,0,0.65)]"
      >
        <div className="flex shrink-0 items-center justify-between border-b border-slate-200/80 dark:border-[#e7e9f0]/10 px-4 py-3 sm:px-5">
          <div className="flex items-center gap-2.5 min-w-0">
            <span
              className={`h-2 w-2 rounded-full ${
                isStreaming ? 'bg-[#8b5cf6] animate-pulse' : 'bg-[#4d7cff]'
              }`}
              aria-hidden="true"
            />
            <p className="truncate text-xs font-medium tracking-[0.06em] text-slate-700 dark:text-[#e7e9f0]">
              {isStreaming ? `OMNIX — ${strings.coreStates[coreState]}` : 'OMNIX — Ready'}
            </p>
            <span aria-hidden="true" className="text-slate-300 dark:text-white/20">
              ·
            </span>
            <span className="truncate text-xs text-slate-500 dark:text-[#8a8fa3]">
              {OMNIX_MODES[mode]?.shortLabel || mode}
            </span>
          </div>

          {onCloseConversation && (
            <button
              type="button"
              onClick={onCloseConversation}
              aria-label="Close conversation"
              title="Close conversation"
              className="flex h-7 w-7 items-center justify-center rounded-lg text-slate-500 hover:bg-slate-200/70 hover:text-slate-900 dark:text-[#8a8fa3] dark:hover:bg-white/10 dark:hover:text-[#e7e9f0] transition-colors"
            >
              <X className="h-4 w-4" />
            </button>
          )}
        </div>

        {/* Conversation Stream */}
        <div className="flex-1 overflow-y-auto px-4 py-5 sm:px-6">
          <div className="space-y-5">
            {filteredMessages.map((msg) => (
              <motion.div
                key={msg.id}
                initial={{ opacity: 0, y: 6 }}
                animate={{ opacity: 1, y: 0 }}
                transition={{ duration: 0.18 }}
                className={
                  msg.role === 'user'
                    ? 'ms-auto max-w-xl rounded-2xl border border-slate-200 dark:border-[#e7e9f0]/12 bg-slate-50/90 dark:bg-[#0e1220]/90 px-4 py-3'
                    : 'py-1'
                }
              >
                {msg.attachments && msg.attachments.length > 0 && (
                  <div className="mb-3 flex flex-wrap gap-2">
                    {msg.attachments.map((att) => (
                      <div
                        key={att.id}
                        className="overflow-hidden rounded-lg border border-slate-200 dark:border-white/10 bg-slate-50 dark:bg-black/40 p-2 text-xs"
                      >
                        {att.mimeType.startsWith('image/') && att.base64Data ? (
                          <img
                            src={`data:${att.mimeType};base64,${att.base64Data}`}
                            alt={att.name}
                            referrerPolicy="no-referrer"
                            className="max-h-40 rounded object-cover"
                          />
                        ) : (
                          <div className="flex items-center gap-1.5">
                            <FileText className="h-3.5 w-3.5 text-[#4d7cff]" />
                            <span className="max-w-[180px] truncate">{att.name}</span>
                          </div>
                        )}
                      </div>
                    ))}
                  </div>
                )}

                {editingId === msg.id ? (
                  <div className="space-y-2">
                    <textarea
                      value={editDraft}
                      onChange={(e) => setEditDraft(e.target.value)}
                      rows={3}
                      className="w-full rounded-xl border border-slate-300 dark:border-white/15 bg-white dark:bg-[#05060b] p-3 text-sm focus:outline-none focus:ring-2 focus:ring-[#4d7cff]"
                    />
                    <div className="flex justify-end gap-2">
                      <button
                        type="button"
                        onClick={() => setEditingId(null)}
                        className="rounded-lg px-3 py-1.5 text-xs text-slate-500 hover:text-slate-900 dark:hover:text-white"
                      >
                        Cancel
                      </button>
                      <button
                        type="button"
                        disabled={!editDraft.trim()}
                        onClick={() => {
                          if (!editDraft.trim()) return;
                          onEditMessage(msg.id, editDraft.trim());
                          setEditingId(null);
                        }}
                        className="rounded-lg bg-[#4d7cff] px-3 py-1.5 text-xs font-medium text-white disabled:opacity-40"
                      >
                        Save &amp; Run
                      </button>
                    </div>
                  </div>
                ) : (
                  <MarkdownView content={msg.content} />
                )}

                {msg.selfCheckNote && (
                  <div className="mt-3 flex items-start gap-2 rounded-xl border border-[#4d7cff]/25 bg-[#4d7cff]/5 px-3 py-2 text-xs text-sky-800 dark:text-sky-200">
                    <ShieldCheck className="mt-0.5 h-3.5 w-3.5 shrink-0" />
                    <span>{msg.selfCheckNote}</span>
                  </div>
                )}

                {msg.citations && msg.citations.length > 0 && (
                  <div className="mt-3 flex flex-wrap gap-2 pt-2 border-t border-slate-200/70 dark:border-white/10">
                    {msg.citations.map((cit) => (
                      <a
                        key={cit.url}
                        href={cit.url}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="inline-flex items-center gap-1 text-xs text-[#3b66f5] dark:text-[#4d7cff] hover:underline"
                      >
                        <span className="max-w-[240px] truncate">{cit.title}</span>
                        <ExternalLink className="h-3 w-3 shrink-0" />
                      </a>
                    ))}
                  </div>
                )}

                <div className="mt-2 flex flex-wrap items-center gap-2 text-[11px] text-slate-400 dark:text-[#8a8fa3]">
                  {msg.role === 'assistant' && (
                    <>
                      <span className="font-mono">{OMNIX_MODES[msg.mode]?.shortLabel || msg.mode}</span>
                      <span aria-hidden="true">·</span>
                      <button
                        type="button"
                        onClick={() => handleSpeakMessage(msg)}
                        aria-label={speakingMsgId === msg.id ? 'Stop speaking' : 'Listen'}
                        title="Listen"
                        className="p-1 hover:text-slate-800 dark:hover:text-[#e7e9f0]"
                      >
                        <Volume2 className={`h-3.5 w-3.5 ${speakingMsgId === msg.id ? 'text-[#4d7cff]' : ''}`} />
                      </button>
                      <button
                        type="button"
                        onClick={() => onRegenerate(msg.id)}
                        aria-label="Regenerate response"
                        title="Regenerate"
                        className="p-1 hover:text-slate-800 dark:hover:text-[#e7e9f0]"
                      >
                        <RefreshCw className="h-3.5 w-3.5" />
                      </button>
                      {!isStreaming && (
                        <>
                          <button
                            type="button"
                            onClick={() =>
                              onSendMessage(
                                'Summarize your previous answer in 2 crisp bullet points in the exact same language.',
                                []
                              )
                            }
                            className="rounded px-1.5 py-0.5 hover:bg-slate-100 dark:hover:bg-white/10 hover:text-slate-800 dark:hover:text-[#e7e9f0] transition-colors"
                          >
                            Shorter
                          </button>
                          <button
                            type="button"
                            onClick={() =>
                              onSendMessage(
                                'Expand on your previous answer with practical examples in the exact same language.',
                                []
                              )
                            }
                            className="rounded px-1.5 py-0.5 hover:bg-slate-100 dark:hover:bg-white/10 hover:text-slate-800 dark:hover:text-[#e7e9f0] transition-colors"
                          >
                            Deeper
                          </button>
                        </>
                      )}
                    </>
                  )}
                  {msg.role === 'user' && (
                    <button
                      type="button"
                      onClick={() => {
                        setEditingId(msg.id);
                        setEditDraft(msg.content);
                      }}
                      aria-label="Edit message"
                      className="p-1 hover:text-slate-800 dark:hover:text-[#e7e9f0]"
                    >
                      <Pencil className="h-3.5 w-3.5" />
                    </button>
                  )}
                  <button
                    type="button"
                    onClick={async () => {
                      await navigator.clipboard.writeText(msg.content);
                      setCopiedId(msg.id);
                      setTimeout(() => setCopiedId(null), 1500);
                    }}
                    aria-label="Copy message"
                    className="p-1 hover:text-slate-800 dark:hover:text-[#e7e9f0]"
                  >
                    {copiedId === msg.id ? (
                      <Check className="h-3.5 w-3.5 text-[#4d7cff]" />
                    ) : (
                      <Copy className="h-3.5 w-3.5" />
                    )}
                  </button>
                </div>
              </motion.div>
            ))}

            {isStreaming && (
              <div dir="auto" className="py-2">
                {streamingText ? (
                  <MarkdownView content={streamingText} />
                ) : (
                  <p className="text-sm text-slate-500 dark:text-[#8a8fa3]">
                    {strings.coreStates[coreState]}...
                  </p>
                )}
              </div>
            )}
            <div ref={chatEndRef} />
          </div>
        </div>

        {/* Expandable On-Demand Tools Drawer */}
        {toolsOpen && (
          <div className="border-t border-slate-200 dark:border-[#e7e9f0]/10 bg-slate-50/90 dark:bg-[#0a0d18]/95 px-4 py-3">
            <div className="space-y-3">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="flex flex-wrap items-center gap-1">
                  {MODE_ORDER.map((mId) => (
                    <button
                      key={mId}
                      type="button"
                      onClick={() => onChangeMode(mId)}
                      className={`rounded-lg px-2.5 py-1 text-xs font-medium whitespace-nowrap ${
                        mode === mId
                          ? 'bg-[#4d7cff] text-white'
                          : 'text-slate-600 dark:text-[#8a8fa3] hover:bg-slate-200/70 dark:hover:bg-white/10'
                      }`}
                    >
                      {OMNIX_MODES[mId].shortLabel}
                    </button>
                  ))}
                </div>
                <select
                  aria-label="Intelligence Level"
                  value={intelligenceLevel}
                  onChange={(e) => onChangeIntelligence(e.target.value as IntelligenceLevel)}
                  className="rounded-lg border border-slate-200 dark:border-white/15 bg-white dark:bg-[#05060b] px-2.5 py-1 text-xs"
                >
                  {Object.values(INTELLIGENCE_LEVELS).map((lvl) => (
                    <option key={lvl.id} value={lvl.id}>
                      {lvl.label}
                    </option>
                  ))}
                </select>
              </div>

              <div className="flex flex-wrap items-center justify-between gap-2 border-t border-slate-200 dark:border-white/10 pt-2.5 text-xs">
                <div className="flex flex-wrap items-center gap-2">
                  {(
                    [
                      ['research', 'Research Lab'],
                      ['creative', 'Creative Studio'],
                      ['developer', 'Dev Lab & Sandbox'],
                      ['swarm', 'Agent Swarm'],
                      ['autonomous', 'Autonomous Worker'],
                      ['memory', 'Memory'],
                      ['files', 'Files'],
                    ] as Array<[WorkspaceSection, string]>
                  ).map(([sec, label]) => (
                    <button
                      key={sec}
                      type="button"
                      onClick={() => {
                        setToolsOpen(false);
                        onOpenWorkspace(sec);
                      }}
                      className="rounded-lg border border-slate-200 dark:border-white/10 px-2.5 py-1 text-slate-700 dark:text-[#e7e9f0] hover:border-[#4d7cff]/50"
                    >
                      {label}
                    </button>
                  ))}
                </div>

                <div className="flex flex-wrap items-center gap-2">
                  {onToggleWebSearch && (
                    <button
                      type="button"
                      onClick={onToggleWebSearch}
                      aria-pressed={webSearchEnabled}
                      className={`inline-flex items-center gap-1 rounded-lg border px-2.5 py-1 text-xs font-medium ${
                        webSearchEnabled
                          ? 'border-[#4d7cff] bg-[#4d7cff]/15 text-[#3b66f5] dark:text-[#4d7cff]'
                          : 'border-slate-200 dark:border-white/15 text-slate-600 dark:text-[#8a8fa3]'
                      }`}
                    >
                      <Globe className="h-3 w-3" />
                      <span>Web Search</span>
                    </button>
                  )}
                  <button
                    type="button"
                    disabled={isStreaming || messages.length === 0}
                    onClick={() => {
                      setToolsOpen(false);
                      onSendMessage(
                        'Give a short, clear bullet summary of our conversation so far in the same language we used.',
                        []
                      );
                    }}
                    className="rounded-lg border border-slate-200 dark:border-white/15 px-2.5 py-1 text-xs disabled:opacity-40 hover:border-[#4d7cff]/50"
                  >
                    Summarize
                  </button>
                  <div className="relative">
                    <Search className="pointer-events-none absolute start-2.5 top-1/2 h-3 w-3 -translate-y-1/2 text-slate-400" />
                    <input
                      type="text"
                      value={searchQuery}
                      onChange={(e) => setSearchQuery(e.target.value)}
                      placeholder="Filter..."
                      aria-label="Filter thread messages"
                      className="w-28 sm:w-32 rounded-lg border border-slate-200 dark:border-white/15 bg-white dark:bg-[#05060b] py-1 ps-7 pe-2 text-xs"
                    />
                  </div>
                  <button
                    type="button"
                    onClick={() => handleExport('markdown')}
                    aria-label="Export Markdown"
                    className="inline-flex items-center gap-1 rounded-lg border border-slate-200 dark:border-white/15 px-2.5 py-1 text-xs"
                  >
                    <Download className="h-3 w-3" />
                    <span>MD</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => handleExport('json')}
                    aria-label="Export JSON"
                    className="inline-flex items-center gap-1 rounded-lg border border-slate-200 dark:border-white/15 px-2.5 py-1 text-xs"
                  >
                    <Download className="h-3 w-3" />
                    <span>JSON</span>
                  </button>
                </div>
              </div>
            </div>
          </div>
        )}
      </section>

      {errorMsg && (
        <div className="mx-auto flex w-full max-w-[660px] items-center justify-between gap-2 rounded-full border border-rose-500/30 bg-rose-500/10 px-4 py-2 text-xs text-rose-600 dark:text-rose-300 backdrop-blur-md">
          <span>{errorMsg}</span>
          {onDismissError && (
            <button
              type="button"
              onClick={onDismissError}
              aria-label="Dismiss error"
              className="shrink-0 text-rose-400 hover:text-rose-200"
            >
              <X className="h-3.5 w-3.5" />
            </button>
          )}
        </div>
      )}

      {/* Fixed Bottom Capsule Input */}
      <div className="shrink-0 pb-1">{capsuleInputBar}</div>
    </motion.div>
  );
}
