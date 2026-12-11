import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { onAuthStateChanged, type User } from 'firebase/auth';
import {
  collection,
  deleteDoc,
  doc,
  getDoc,
  limit,
  onSnapshot,
  query,
  serverTimestamp,
  setDoc,
  updateDoc,
  where,
  type Timestamp,
} from 'firebase/firestore';
import {
  ArrowLeft,
  LogIn,
  LogOut,
  Plus,
  Settings,
  ShieldAlert,
  Trash2,
  User as UserIcon,
  X,
} from 'lucide-react';
import {
  OperationType,
  auth,
  db,
  handleFirestoreError,
  signInWithGooglePopup,
  signOutOmnix,
  testFirestoreConnection,
} from './lib/firebase';
import { TRANSLATIONS } from './lib/i18n';
import {
  OMNIX_AGENTS,
  OMNIX_MODES,
  assessSensitiveOperation,
  inferMimeTypeFromName,
  resolveModelRouting,
  selectRelevantMemories,
  toFriendlyErrorMessage,
} from './lib/omnixEngine';
import { CommandCenter } from './components/CommandCenter';
import { OmnixCore3D } from './components/OmnixCore3D';
import { AgentsSwarmView } from './components/AgentsSwarmView';
import { AutonomousWorkerView } from './components/AutonomousWorkerView';
import { ResearchLabView } from './components/ResearchLabView';
import { CreativeStudioView } from './components/CreativeStudioView';
import { DevelopmentLabView } from './components/DevelopmentLabView';
import {
  FilesHubView,
  MemoryVaultView,
  ProjectsView,
  SettingsView,
} from './components/WorkspaceViews';
import type {
  AgentId,
  AttachmentItem,
  AuditLogRecord,
  ChatMessage,
  CitationSource,
  ConversationSummary,
  CoreActivityState,
  FileRecord,
  IntelligenceLevel,
  MemoryRecord,
  OmnixModeId,
  ProjectRecord,
  UserPreferences,
  WorkspaceSection,
} from './types/omnix';

const LOCAL_PREFS_KEY = 'omnix_prefs_v1';
const LOCAL_MEMORIES_KEY = 'omnix_memories_v1';
const LOCAL_PROJECTS_KEY = 'omnix_projects_v1';
const LOCAL_FILES_KEY = 'omnix_files_v1';
const LOCAL_CONVS_KEY = 'omnix_conversations_v1';
const LOCAL_MSGS_KEY = 'omnix_messages_v1';

const DEFAULT_PREFS: UserPreferences = {
  theme: 'dark',
  language: 'en',
  customInstructions: '',
  preferredMode: 'god',
  intelligenceLevel: 'deep_reasoning',
  modelOverride: 'auto',
  responseStyle: 'concise',
  useEmojis: true,
  autoMatchLanguage: true,
  privacySaveMemory: true,
  notificationsEnabled: true,
};

function loadLocalJson<T>(key: string, fallback: T): T {
  try {
    const raw = localStorage.getItem(key);
    if (!raw) return fallback;
    return JSON.parse(raw) as T;
  } catch {
    return fallback;
  }
}

function saveLocalJson(key: string, value: unknown) {
  try {
    localStorage.setItem(key, JSON.stringify(value));
  } catch {
    // Ignore storage quota errors
  }
}

function safeId(prefix: string): string {
  return `${prefix}_${Date.now()}_${Math.random().toString(36).slice(2, 8)}`;
}

function toMillis(val: unknown): number {
  if (typeof val === 'number') return val;
  if (val && typeof (val as Timestamp).toMillis === 'function') {
    return (val as Timestamp).toMillis();
  }
  return Date.now();
}

const WORKSPACE_TABS: Array<{ id: WorkspaceSection; label: string }> = [
  { id: 'settings', label: 'Settings' },
  { id: 'research', label: 'Research Lab' },
  { id: 'creative', label: 'Creative Studio' },
  { id: 'developer', label: 'Dev Lab' },
  { id: 'agents', label: 'Agents' },
  { id: 'swarm', label: 'Swarm' },
  { id: 'autonomous', label: 'Autonomous' },
  { id: 'memory', label: 'Memory' },
  { id: 'projects', label: 'Projects' },
  { id: 'files', label: 'Files' },
];

export default function App() {
  const [user, setUser] = useState<User | null>(null);
  const [authReady, setAuthReady] = useState(false);

  const [prefs, setPrefs] = useState<UserPreferences>(() => ({
    ...DEFAULT_PREFS,
    ...loadLocalJson<Partial<UserPreferences>>(LOCAL_PREFS_KEY, {}),
  }));
  const [activeSection, setActiveSection] = useState<WorkspaceSection>('command');
  const [profileMenuOpen, setProfileMenuOpen] = useState(false);

  const [mode, setMode] = useState<OmnixModeId>(prefs.preferredMode || 'god');
  const [intelligenceLevel, setIntelligenceLevel] = useState<IntelligenceLevel>(
    prefs.intelligenceLevel || 'deep_reasoning'
  );

  // Core Reactivity State
  const [coreState, setCoreState] = useState<CoreActivityState>('IDLE');

  // Domain Data State (synced to Firestore when signed in & verified, otherwise localStorage)
  const [projects, setProjects] = useState<ProjectRecord[]>(() =>
    loadLocalJson<ProjectRecord[]>(LOCAL_PROJECTS_KEY, [])
  );
  const [activeProjectId, setActiveProjectId] = useState<string>('global');

  const [conversations, setConversations] = useState<ConversationSummary[]>(() =>
    loadLocalJson<ConversationSummary[]>(LOCAL_CONVS_KEY, [])
  );
  const [activeConversationId, setActiveConversationId] = useState<string>(() =>
    safeId('conv')
  );
  const [messagesByConv, setMessagesByConv] = useState<Record<string, ChatMessage[]>>(() =>
    loadLocalJson<Record<string, ChatMessage[]>>(LOCAL_MSGS_KEY, {})
  );

  const [memories, setMemories] = useState<MemoryRecord[]>(() =>
    loadLocalJson<MemoryRecord[]>(LOCAL_MEMORIES_KEY, [])
  );
  const [files, setFiles] = useState<FileRecord[]>(() =>
    loadLocalJson<FileRecord[]>(LOCAL_FILES_KEY, [])
  );
  const [auditLogs, setAuditLogs] = useState<AuditLogRecord[]>([]);

  // Streaming & Authorization Gate State
  const [webSearchEnabled, setWebSearchEnabled] = useState(false);
  const [isStreaming, setIsStreaming] = useState(false);
  const [streamingText, setStreamingText] = useState('');
  const [chatError, setChatError] = useState('');
  const [authError, setAuthError] = useState('');
  const [prefsSavedAt, setPrefsSavedAt] = useState<number>(0);
  const [voiceEnergy, setVoiceEnergy] = useState(0);
  const [isDraftActive, setIsDraftActive] = useState(false);
  const [introProgress, setIntroProgress] = useState(() => {
    if (typeof window !== 'undefined') {
      const skip =
        window.location.search.includes('autostart=1') ||
        window.matchMedia('(prefers-reduced-motion: reduce)').matches;
      if (skip) return 100;
    }
    return 0;
  });
  const [introVisible, setIntroVisible] = useState(() => {
    if (typeof window !== 'undefined') {
      const skip =
        window.location.search.includes('autostart=1') ||
        window.matchMedia('(prefers-reduced-motion: reduce)').matches;
      return !skip;
    }
    return false;
  });
  const [pendingSensitivePrompt, setPendingSensitivePrompt] = useState<{
    text: string;
    attachments: AttachmentItem[];
    overrideMode?: OmnixModeId;
    category: string;
    reason: string;
  } | null>(null);
  const abortControllerRef = useRef<AbortController | null>(null);
  const profileMenuRef = useRef<HTMLDivElement | null>(null);
  const prefsRef = useRef<UserPreferences>(prefs);
  prefsRef.current = prefs;

  const strings = TRANSLATIONS[prefs.language] ?? TRANSLATIONS.en;
  const isVerifiedUser = Boolean(user && user.emailVerified);

  const handleCoreStateChange = useCallback(
    (state: CoreActivityState, _agents: AgentId[], _task: string, _progress: number) => {
      setCoreState(state);
    },
    []
  );

  // Sync theme & RTL language direction to document root
  useEffect(() => {
    const root = document.documentElement;
    if (prefs.theme === 'dark') {
      root.classList.add('dark');
    } else {
      root.classList.remove('dark');
    }
    root.dir = strings.dir;
    root.lang = prefs.language === 'darija' ? 'ar' : prefs.language;
  }, [prefs.theme, prefs.language, strings.dir]);

  // Persist local preferences & offline data caches when signed out
  useEffect(() => {
    saveLocalJson(LOCAL_PREFS_KEY, prefs);
  }, [prefs]);

  useEffect(() => {
    if (!isVerifiedUser) {
      saveLocalJson(LOCAL_PROJECTS_KEY, projects);
      saveLocalJson(LOCAL_CONVS_KEY, conversations);
      saveLocalJson(LOCAL_MSGS_KEY, messagesByConv);
      saveLocalJson(LOCAL_MEMORIES_KEY, memories);
      saveLocalJson(LOCAL_FILES_KEY, files);
    }
  }, [isVerifiedUser, projects, conversations, messagesByConv, memories, files]);

  // Boot Auth observer + click-outside close for profile menu
  useEffect(() => {
    void testFirestoreConnection();
    const unsub = onAuthStateChanged(auth, async (nextUser) => {
      setUser(nextUser);
      setAuthReady(true);
      if (nextUser && nextUser.emailVerified) {
        try {
          const userRef = doc(db, 'users', nextUser.uid);
          const snap = await getDoc(userRef);
          if (!snap.exists()) {
            const current = prefsRef.current;
            await setDoc(userRef, {
              uid: nextUser.uid,
              displayName: (nextUser.displayName || 'OMNIX Operator').slice(0, 120),
              email: (nextUser.email || '').slice(0, 200),
              theme: current.theme,
              language: current.language,
              customInstructions: current.customInstructions.slice(0, 4000),
              preferredMode: current.preferredMode,
              privacySaveMemory: current.privacySaveMemory,
              notificationsEnabled: current.notificationsEnabled,
              createdAt: serverTimestamp(),
              updatedAt: serverTimestamp(),
            });
          } else {
            const data = snap.data();
            const nextPreferredMode = (data.preferredMode as OmnixModeId) || prefsRef.current.preferredMode;
            setPrefs((prev) => ({
              ...prev,
              theme: data.theme === 'light' ? 'light' : 'dark',
              language: ['en', 'fr', 'ar', 'darija'].includes(data.language)
                ? data.language
                : prev.language,
              customInstructions: String(data.customInstructions ?? ''),
              preferredMode: nextPreferredMode,
              privacySaveMemory: Boolean(data.privacySaveMemory),
              notificationsEnabled: Boolean(data.notificationsEnabled),
            }));
            setMode(nextPreferredMode);
          }
        } catch (err) {
          handleFirestoreError(err, OperationType.GET, `users/${nextUser.uid}`);
        }
      }
    });
    return () => unsub();
  }, []);

  useEffect(() => {
    if (!introVisible) return;
    let frame = 0;
    const start = performance.now();
    const duration = 750;
    const step = (now: number) => {
      const pct = Math.min(100, Math.round(((now - start) / duration) * 100));
      setIntroProgress(pct);
      if (pct < 100) {
        frame = requestAnimationFrame(step);
      } else {
        window.setTimeout(() => setIntroVisible(false), 240);
      }
    };
    frame = requestAnimationFrame(step);
    return () => cancelAnimationFrame(frame);
  }, [introVisible]);

  useEffect(() => {
    if (!profileMenuOpen) return;
    const handlePointerDown = (ev: MouseEvent) => {
      if (profileMenuRef.current && !profileMenuRef.current.contains(ev.target as Node)) {
        setProfileMenuOpen(false);
      }
    };
    window.addEventListener('mousedown', handlePointerDown);
    return () => window.removeEventListener('mousedown', handlePointerDown);
  }, [profileMenuOpen]);

  // Firestore real-time listeners when authenticated & verified
  useEffect(() => {
    if (!authReady || !isVerifiedUser || !user) return;
    const uid = user.uid;

    const unsubProjects = onSnapshot(
      query(collection(db, 'projects'), where('ownerId', '==', uid), limit(50)),
      (snap) => {
        const list: ProjectRecord[] = snap.docs.map((d) => {
          const data = d.data();
          return {
            id: d.id,
            name: String(data.name ?? ''),
            description: String(data.description ?? ''),
            instructions: String(data.instructions ?? ''),
            status: (data.status as ProjectRecord['status']) || 'active',
            progress: Number(data.progress ?? 0),
            activeAgents: (data.activeAgents as AgentId[]) || ['master'],
            updatedAt: toMillis(data.updatedAt),
          };
        });
        list.sort((a, b) => b.updatedAt - a.updatedAt);
        setProjects(list);
      },
      (err) => handleFirestoreError(err, OperationType.LIST, 'projects')
    );

    const unsubConvs = onSnapshot(
      query(collection(db, 'conversations'), where('ownerId', '==', uid), limit(50)),
      (snap) => {
        const list: ConversationSummary[] = snap.docs.map((d) => {
          const data = d.data();
          return {
            id: d.id,
            projectId: String(data.projectId ?? 'global'),
            title: String(data.title ?? 'New Thread'),
            mode: (data.mode as OmnixModeId) || 'god',
            model: String(data.model ?? 'gemini-4-hydrogen'),
            messageCount: Number(data.messageCount ?? 0),
            updatedAt: toMillis(data.updatedAt),
          };
        });
        list.sort((a, b) => b.updatedAt - a.updatedAt);
        setConversations(list);
      },
      (err) => handleFirestoreError(err, OperationType.LIST, 'conversations')
    );

    const unsubMemories = onSnapshot(
      query(collection(db, 'memories'), where('ownerId', '==', uid), limit(50)),
      (snap) => {
        const list: MemoryRecord[] = snap.docs.map((d) => {
          const data = d.data();
          return {
            id: d.id,
            projectId: String(data.projectId ?? 'global'),
            category: (data.category as MemoryRecord['category']) || 'fact',
            content: String(data.content ?? ''),
            importance: (data.importance as MemoryRecord['importance']) || 'medium',
            approved: Boolean(data.approved),
            updatedAt: toMillis(data.updatedAt),
          };
        });
        list.sort((a, b) => b.updatedAt - a.updatedAt);
        setMemories(list);
      },
      (err) => handleFirestoreError(err, OperationType.LIST, 'memories')
    );

    const unsubFiles = onSnapshot(
      query(collection(db, 'files'), where('ownerId', '==', uid), limit(50)),
      (snap) => {
        const list: FileRecord[] = snap.docs.map((d) => {
          const data = d.data();
          return {
            id: d.id,
            projectId: String(data.projectId ?? 'global'),
            name: String(data.name ?? 'file'),
            mimeType: String(data.mimeType ?? 'text/plain'),
            sizeBytes: Number(data.sizeBytes ?? 0),
            kind: (data.kind as FileRecord['kind']) || 'document',
            previewText: data.previewText ? String(data.previewText) : undefined,
            updatedAt: toMillis(data.updatedAt),
          };
        });
        list.sort((a, b) => b.updatedAt - a.updatedAt);
        setFiles(list);
      },
      (err) => handleFirestoreError(err, OperationType.LIST, 'files')
    );

    const unsubAudit = onSnapshot(
      query(collection(db, 'auditLogs'), where('ownerId', '==', uid), limit(50)),
      (snap) => {
        const list: AuditLogRecord[] = snap.docs.map((d) => {
          const data = d.data();
          return {
            id: d.id,
            actionType: String(data.actionType ?? ''),
            summary: String(data.summary ?? ''),
            approved: Boolean(data.approved),
            createdAt: toMillis(data.createdAt),
          };
        });
        list.sort((a, b) => b.createdAt - a.createdAt);
        setAuditLogs(list);
      },
      (err) => handleFirestoreError(err, OperationType.LIST, 'auditLogs')
    );

    return () => {
      unsubProjects();
      unsubConvs();
      unsubMemories();
      unsubFiles();
      unsubAudit();
    };
  }, [authReady, isVerifiedUser, user]);

  // Listen to messages of activeConversationId in Firestore when signed in & verified
  useEffect(() => {
    if (!authReady || !isVerifiedUser || !user || !activeConversationId) return;
    const convExists = conversations.some((c) => c.id === activeConversationId);
    if (!convExists) return;

    const msgsQuery = query(
      collection(db, 'conversations', activeConversationId, 'messages'),
      where('ownerId', '==', user.uid),
      limit(50)
    );
    const unsub = onSnapshot(
      msgsQuery,
      (snap) => {
        const msgs: ChatMessage[] = snap.docs.map((d) => {
          const data = d.data();
          const rawCitations: string[] = Array.isArray(data.citations) ? data.citations : [];
          const citations: CitationSource[] = rawCitations
            .map((entry) => {
              const sepIdx = entry.indexOf('||');
              if (sepIdx > -1) {
                return { title: entry.slice(0, sepIdx), url: entry.slice(sepIdx + 2) };
              }
              return { title: entry, url: entry };
            })
            .filter((c) => /^https?:\/\//i.test(c.url));
          return {
            id: d.id,
            role: (data.role as ChatMessage['role']) || 'assistant',
            content: String(data.content ?? ''),
            mode: (data.mode as OmnixModeId) || 'god',
            model: String(data.model ?? 'gemini-4-hydrogen'),
            agentId: (data.agentId as AgentId) || undefined,
            citations: citations.length > 0 ? citations : undefined,
            createdAt: toMillis(data.createdAt),
          };
        });
        msgs.sort((a, b) => a.createdAt - b.createdAt);
        setMessagesByConv((prev) => ({ ...prev, [activeConversationId]: msgs }));
      },
      (err) =>
        handleFirestoreError(
          err,
          OperationType.LIST,
          `conversations/${activeConversationId}/messages`
        )
    );
    return () => unsub();
  }, [authReady, isVerifiedUser, user, activeConversationId, conversations]);

  const handleNewConversation = useCallback(() => {
    abortControllerRef.current?.abort();
    abortControllerRef.current = null;
    const newId = safeId('conv');
    setActiveConversationId(newId);
    setIsStreaming(false);
    setChatError('');
    setStreamingText('');
    setCoreState('IDLE');
    setActiveSection('command');
  }, []);

  const handleUpdatePrefs = useCallback(
    async (patch: Partial<UserPreferences>) => {
      const updated: UserPreferences = { ...prefsRef.current, ...patch };
      setPrefs(updated);
      setPrefsSavedAt(Date.now());

      if (patch.preferredMode) {
        setMode(patch.preferredMode);
        if (!patch.intelligenceLevel) {
          setIntelligenceLevel(OMNIX_MODES[patch.preferredMode].defaultIntelligence);
        }
      }
      if (patch.intelligenceLevel) {
        setIntelligenceLevel(patch.intelligenceLevel);
      }

      if (isVerifiedUser && user) {
        const userRef = doc(db, 'users', user.uid);
        try {
          const snap = await getDoc(userRef);
          const profileFields = {
            displayName: (user.displayName || 'OMNIX Operator').slice(0, 120),
            email: (user.email || '').slice(0, 200),
            theme: updated.theme,
            language: updated.language,
            customInstructions: updated.customInstructions.slice(0, 4000),
            preferredMode: updated.preferredMode,
            privacySaveMemory: updated.privacySaveMemory,
            notificationsEnabled: updated.notificationsEnabled,
            updatedAt: serverTimestamp(),
          };
          if (!snap.exists()) {
            await setDoc(userRef, {
              uid: user.uid,
              ...profileFields,
              createdAt: serverTimestamp(),
            });
          } else {
            await updateDoc(userRef, profileFields);
          }
        } catch (err) {
          handleFirestoreError(err, OperationType.UPDATE, `users/${user.uid}`);
        }
      }
    },
    [isVerifiedUser, user]
  );

  const handleResetPrefs = useCallback(() => {
    void handleUpdatePrefs({ ...DEFAULT_PREFS });
  }, [handleUpdatePrefs]);

  const handleClearLocalData = useCallback(() => {
    abortControllerRef.current?.abort();
    abortControllerRef.current = null;
    setConversations([]);
    setMessagesByConv({});
    setProjects([]);
    setMemories([]);
    setFiles([]);
    setAuditLogs([]);
    setActiveProjectId('global');
    setActiveConversationId(safeId('conv'));
    setChatError('');
    setStreamingText('');
    setIsStreaming(false);
    setCoreState('IDLE');
    try {
      localStorage.removeItem(LOCAL_CONVS_KEY);
      localStorage.removeItem(LOCAL_MSGS_KEY);
      localStorage.removeItem(LOCAL_PROJECTS_KEY);
      localStorage.removeItem(LOCAL_MEMORIES_KEY);
      localStorage.removeItem(LOCAL_FILES_KEY);
    } catch {
      // Ignore storage access errors
    }
  }, []);

  // Global keyboard shortcuts (Ctrl/Cmd+K -> New Conversation, Ctrl/Cmd+J -> Toggle Theme)
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'k') {
        e.preventDefault();
        handleNewConversation();
      } else if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'j') {
        e.preventDefault();
        void handleUpdatePrefs({ theme: prefs.theme === 'dark' ? 'light' : 'dark' });
      } else if (e.key === 'Escape') {
        setProfileMenuOpen(false);
        if (activeSection !== 'command') {
          setActiveSection('command');
        }
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [activeSection, handleNewConversation, handleUpdatePrefs, prefs.theme]);

  const activeProject = useMemo(
    () => projects.find((p) => p.id === activeProjectId) || null,
    [projects, activeProjectId]
  );

  const activeMessages = messagesByConv[activeConversationId] || [];
  const activeConversation = conversations.find((c) => c.id === activeConversationId);
  const conversationTitle = activeConversation?.title || 'New OMNIX Thread';
  const hasConversation = activeMessages.length > 0 || isStreaming;

  const handleLogAudit = useCallback(
    async (actionType: string, summary: string, approved: boolean) => {
      const logItem: AuditLogRecord = {
        id: safeId('log'),
        actionType: actionType.slice(0, 80),
        summary: summary.slice(0, 500),
        approved,
        createdAt: Date.now(),
      };
      setAuditLogs((prev) => [logItem, ...prev]);

      if (isVerifiedUser && user) {
        try {
          await setDoc(doc(db, 'auditLogs', logItem.id), {
            ownerId: user.uid,
            actionType: logItem.actionType,
            summary: logItem.summary,
            approved: logItem.approved,
            createdAt: serverTimestamp(),
          });
        } catch (err) {
          handleFirestoreError(err, OperationType.CREATE, `auditLogs/${logItem.id}`);
        }
      }
    },
    [isVerifiedUser, user]
  );

  const persistConversationAndMessage = useCallback(
    async (
      convId: string,
      title: string,
      targetMode: OmnixModeId,
      modelName: string,
      msgCount: number,
      msg: ChatMessage
    ) => {
      if (!isVerifiedUser || !user) return;
      const uid = user.uid;
      const convRef = doc(db, 'conversations', convId);

      try {
        const snap = await getDoc(convRef);
        if (!snap.exists()) {
          await setDoc(convRef, {
            ownerId: uid,
            projectId: activeProjectId,
            title: title.slice(0, 200) || 'OMNIX Thread',
            mode: targetMode,
            model: modelName,
            messageCount: msgCount,
            createdAt: serverTimestamp(),
            updatedAt: serverTimestamp(),
          });
        } else {
          await updateDoc(convRef, {
            title: title.slice(0, 200) || 'OMNIX Thread',
            mode: targetMode,
            model: modelName,
            messageCount: Math.min(10000, msgCount),
            updatedAt: serverTimestamp(),
          });
        }

        const msgPayload: Record<string, unknown> = {
          ownerId: uid,
          role: msg.role,
          content: msg.content.slice(0, 60000) || ' ',
          mode: msg.mode,
          model: msg.model,
          createdAt: serverTimestamp(),
        };
        if (msg.agentId) {
          msgPayload.agentId = msg.agentId;
        }
        if (msg.citations && msg.citations.length > 0) {
          msgPayload.citations = msg.citations
            .slice(0, 20)
            .map((c) => `${c.title}||${c.url}`.slice(0, 500));
        }

        await setDoc(doc(db, 'conversations', convId, 'messages', msg.id), msgPayload);
      } catch (err) {
        handleFirestoreError(
          err,
          OperationType.WRITE,
          `conversations/${convId}/messages/${msg.id}`
        );
      }
    },
    [activeProjectId, isVerifiedUser, user]
  );

  const executeSendMessage = useCallback(
    async (
      text: string,
      attachments: AttachmentItem[],
      overrideMode?: OmnixModeId,
      bypassSensitivityCheck = false,
      forcedHistory?: ChatMessage[]
    ) => {
      const targetMode = overrideMode || mode;
      const trimmed = text.trim();
      if (!trimmed && attachments.length === 0) return;

      if (!bypassSensitivityCheck && targetMode === 'autonomous') {
        const check = assessSensitiveOperation(trimmed);
        if (check.requiresAuthorization) {
          setPendingSensitivePrompt({
            text: trimmed,
            attachments,
            overrideMode,
            category: check.category,
            reason: check.reason,
          });
          return;
        }
      }

      setChatError('');
      const routing = resolveModelRouting(targetMode, intelligenceLevel, prefs.modelOverride);
      const convId = activeConversationId;
      const baseHistory = forcedHistory ?? (messagesByConv[convId] || []);

      const userMsg: ChatMessage = {
        id: safeId('msg'),
        role: 'user',
        content: trimmed || `Analyzed ${attachments.length} attachment(s).`,
        mode: targetMode,
        model: routing.model,
        attachments: attachments.length > 0 ? attachments : undefined,
        createdAt: Date.now(),
      };

      const nextMessages = [...baseHistory, userMsg];
      setMessagesByConv((prev) => ({ ...prev, [convId]: nextMessages }));

      const derivedTitle =
        baseHistory.length === 0
          ? (trimmed || attachments[0]?.name || 'OMNIX Thread').slice(0, 64)
          : conversationTitle;

      setConversations((prev) => {
        const existingIdx = prev.findIndex((c) => c.id === convId);
        const summary: ConversationSummary = {
          id: convId,
          projectId: activeProjectId,
          title: derivedTitle,
          mode: targetMode,
          model: routing.model,
          messageCount: nextMessages.length,
          updatedAt: Date.now(),
        };
        if (existingIdx >= 0) {
          const clone = [...prev];
          clone[existingIdx] = summary;
          return clone;
        }
        return [summary, ...prev];
      });

      void persistConversationAndMessage(
        convId,
        derivedTitle,
        targetMode,
        routing.model,
        nextMessages.length,
        userMsg
      );

      setIsStreaming(true);
      setStreamingText('');
      setCoreState(targetMode === 'research' ? 'RESEARCHING' : 'THINKING');

      const relevantMemories = prefs.privacySaveMemory
        ? selectRelevantMemories(trimmed, memories, activeProjectId, 6)
        : [];

      const controller = new AbortController();
      abortControllerRef.current = controller;

      let assembledText = '';
      let citations: CitationSource[] = [];
      let selfCheckNote = '';
      let finalModel = routing.model;

      try {
        const resp = await fetch('/api/omnix/chat', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          signal: controller.signal,
          body: JSON.stringify({
            prompt: userMsg.content,
            history: baseHistory.map((m) => ({ role: m.role, content: m.content })),
            mode: targetMode,
            thinkingLevel: routing.thinkingLevel,
            modelOverride: prefs.modelOverride,
            language: prefs.language,
            customInstructions: prefs.customInstructions,
            projectInstructions: activeProject?.instructions || '',
            memories: relevantMemories.map((m) => ({
              category: m.category,
              content: m.content,
            })),
            attachments: attachments.map((a) => ({
              name: a.name,
              mimeType: a.mimeType,
              base64Data: a.base64Data,
              textContent: a.textContent,
            })),
            enableSearch: routing.enableSearch || webSearchEnabled,
            enableUrlContext: routing.enableUrlContext,
            selfCheckPass: routing.selfCheckPass,
            responseStyle: prefs.responseStyle,
            useEmojis: prefs.useEmojis,
            autoMatchLanguage: prefs.autoMatchLanguage,
          }),
        });

        if (!resp.ok) {
          const errPayload = await resp.json().catch(() => ({}));
          throw new Error(errPayload.error || `Engine error (${resp.status})`);
        }

        const reader = resp.body?.getReader();
        if (!reader) throw new Error('Streaming response unavailable.');

        const decoder = new TextDecoder();
        let buffer = '';

        while (true) {
          const { value, done } = await reader.read();
          if (done) break;
          buffer += decoder.decode(value, { stream: true });

          const blocks = buffer.split('\n\n');
          buffer = blocks.pop() || '';

          for (const block of blocks) {
            const lines = block.split('\n');
            let evType = 'message';
            let dataLine = '';
            for (const line of lines) {
              if (line.startsWith('event: ')) evType = line.slice(7).trim();
              if (line.startsWith('data: ')) dataLine = line.slice(6);
            }
            if (!dataLine) continue;
            try {
              const payload = JSON.parse(dataLine);
              if (evType === 'delta' && payload.text) {
                assembledText += payload.text;
                setStreamingText(assembledText);
                setCoreState('RESPONDING');
              } else if (evType === 'status' && payload.state) {
                setCoreState(payload.state as CoreActivityState);
                if (payload.model) finalModel = payload.model;
              } else if (evType === 'citations' && Array.isArray(payload.citations)) {
                citations = payload.citations;
              } else if (evType === 'meta') {
                if (payload.model) finalModel = payload.model;
                if (payload.selfCheckNote) selfCheckNote = payload.selfCheckNote;
              } else if (evType === 'error') {
                throw new Error(payload.error || 'Intelligence stream error.');
              }
            } catch (parseErr) {
              if (evType === 'error') throw parseErr;
            }
          }
        }

        const assistantMsg: ChatMessage = {
          id: safeId('msg'),
          role: 'assistant',
          content: assembledText || 'No response generated.',
          mode: targetMode,
          model: finalModel,
          citations: citations.length > 0 ? citations : undefined,
          selfCheckNote: selfCheckNote || undefined,
          createdAt: Date.now(),
        };

        const finalMsgs = [...nextMessages, assistantMsg];
        setMessagesByConv((prev) => ({ ...prev, [convId]: finalMsgs }));
        void persistConversationAndMessage(
          convId,
          derivedTitle,
          targetMode,
          finalModel,
          finalMsgs.length,
          assistantMsg
        );
        setCoreState('IDLE');
      } catch (err) {
        if ((err as Error)?.name === 'AbortError') {
          if (assembledText.trim()) {
            const partialMsg: ChatMessage = {
              id: safeId('msg'),
              role: 'assistant',
              content: `${assembledText}\n\n_(Generation stopped)_`,
              mode: targetMode,
              model: finalModel,
              createdAt: Date.now(),
            };
            setMessagesByConv((prev) => ({ ...prev, [convId]: [...nextMessages, partialMsg] }));
          }
          setCoreState('IDLE');
        } else {
          setChatError(toFriendlyErrorMessage(err, 'Unable to reach OMNIX right now. Please try again.'));
          setCoreState('IDLE');
        }
      } finally {
        setIsStreaming(false);
        setStreamingText('');
        abortControllerRef.current = null;
      }
    },
    [
      activeConversationId,
      activeProject?.instructions,
      activeProjectId,
      conversationTitle,
      intelligenceLevel,
      memories,
      messagesByConv,
      mode,
      persistConversationAndMessage,
      prefs.autoMatchLanguage,
      prefs.customInstructions,
      prefs.language,
      prefs.modelOverride,
      prefs.privacySaveMemory,
      prefs.responseStyle,
      prefs.useEmojis,
      webSearchEnabled,
    ]
  );

  const handleStopStreaming = () => {
    abortControllerRef.current?.abort();
  };

  const handleRegenerate = (assistantMsgId: string) => {
    const idx = activeMessages.findIndex((m) => m.id === assistantMsgId);
    if (idx <= 0) return;
    const precedingUserIdx = activeMessages
      .slice(0, idx)
      .reverse()
      .findIndex((m) => m.role === 'user');
    if (precedingUserIdx === -1) return;
    const realUserIdx = idx - 1 - precedingUserIdx;
    const targetUserMsg = activeMessages[realUserIdx];
    const trimmedHistory = activeMessages.slice(0, realUserIdx);
    void executeSendMessage(
      targetUserMsg.content,
      targetUserMsg.attachments || [],
      targetUserMsg.mode,
      true,
      trimmedHistory
    );
  };

  const handleEditMessage = (msgId: string, newContent: string) => {
    const idx = activeMessages.findIndex((m) => m.id === msgId);
    if (idx === -1) return;
    const target = activeMessages[idx];
    const trimmedHistory = activeMessages.slice(0, idx);
    void executeSendMessage(
      newContent,
      target.attachments || [],
      target.mode,
      false,
      trimmedHistory
    );
  };

  const handleDeleteConversation = async (convId: string) => {
    setConversations((prev) => prev.filter((c) => c.id !== convId));
    setMessagesByConv((prev) => {
      const next = { ...prev };
      delete next[convId];
      return next;
    });
    if (activeConversationId === convId) {
      handleNewConversation();
    }
    if (isVerifiedUser && user) {
      try {
        await deleteDoc(doc(db, 'conversations', convId));
      } catch (err) {
        handleFirestoreError(err, OperationType.DELETE, `conversations/${convId}`);
      }
    }
  };

  const handleInvokeSingleAgent = (agentId: AgentId, prompt: string) => {
    const spec = OMNIX_AGENTS[agentId];
    setActiveSection('command');
    setMode(
      agentId === 'research'
        ? 'research'
        : agentId === 'developer'
        ? 'developer'
        : agentId === 'business'
        ? 'business'
        : agentId === 'teacher'
        ? 'teacher'
        : agentId === 'creative' || agentId === 'design' || agentId === 'video'
        ? 'creative'
        : 'god'
    );
    const wrappedPrompt = `[Direct Specialist Directive → ${spec.name} (${spec.role})]\n${prompt}`;
    void executeSendMessage(wrappedPrompt, []);
  };

  const handleSaveFile = async (
    name: string,
    kind: FileRecord['kind'],
    content: string,
    mimeType = 'text/plain'
  ) => {
    const newFile: FileRecord = {
      id: safeId('file'),
      projectId: activeProjectId,
      name: name.slice(0, 200),
      mimeType,
      sizeBytes: new Blob([content]).size,
      kind,
      previewText: content.slice(0, 30000),
      updatedAt: Date.now(),
    };
    setFiles((prev) => [newFile, ...prev]);

    if (isVerifiedUser && user) {
      try {
        await setDoc(doc(db, 'files', newFile.id), {
          ownerId: user.uid,
          projectId: newFile.projectId,
          name: newFile.name,
          mimeType: newFile.mimeType,
          sizeBytes: newFile.sizeBytes,
          kind: newFile.kind,
          previewText: newFile.previewText || '',
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        });
      } catch (err) {
        handleFirestoreError(err, OperationType.CREATE, `files/${newFile.id}`);
      }
    }
  };

  const handleUploadWorkspaceFile = async (file: File) => {
    const inferredMime = inferMimeTypeFromName(file.name, file.type);
    const isText =
      inferredMime.startsWith('text/') ||
      /\.(ts|tsx|js|jsx|json|md|csv|py|html|css|sql|txt)$/i.test(file.name);
    const previewText = isText
      ? (await file.text()).slice(0, 30000)
      : `Binary asset (${inferredMime})`;
    const kind: FileRecord['kind'] = inferredMime.startsWith('image/')
      ? 'image'
      : inferredMime.startsWith('audio/')
      ? 'audio'
      : /\.(ts|tsx|js|jsx|py|html|css|sql|json)$/i.test(file.name)
      ? 'code'
      : 'document';
    await handleSaveFile(file.name, kind, previewText, inferredMime);
  };

  const handleDeleteFile = async (id: string) => {
    setFiles((prev) => prev.filter((f) => f.id !== id));
    if (isVerifiedUser && user) {
      try {
        await deleteDoc(doc(db, 'files', id));
      } catch (err) {
        handleFirestoreError(err, OperationType.DELETE, `files/${id}`);
      }
    }
  };

  const handleCreateProject = async (
    name: string,
    description: string,
    instructions: string
  ) => {
    const newProj: ProjectRecord = {
      id: safeId('proj'),
      name: name.slice(0, 160),
      description: description.slice(0, 1000),
      instructions: instructions.slice(0, 4000),
      status: 'active',
      progress: 0,
      activeAgents: ['master', 'planner'],
      updatedAt: Date.now(),
    };
    setProjects((prev) => [newProj, ...prev]);
    setActiveProjectId(newProj.id);

    if (isVerifiedUser && user) {
      try {
        await setDoc(doc(db, 'projects', newProj.id), {
          ownerId: user.uid,
          name: newProj.name,
          description: newProj.description,
          instructions: newProj.instructions,
          status: newProj.status,
          progress: newProj.progress,
          activeAgents: newProj.activeAgents,
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        });
      } catch (err) {
        handleFirestoreError(err, OperationType.CREATE, `projects/${newProj.id}`);
      }
    }
  };

  const handleUpdateProjectStatus = async (id: string, status: ProjectRecord['status']) => {
    const progress = status === 'completed' ? 100 : status === 'paused' ? 50 : 25;
    setProjects((prev) =>
      prev.map((p) => (p.id === id ? { ...p, status, progress, updatedAt: Date.now() } : p))
    );
    if (isVerifiedUser && user) {
      try {
        await updateDoc(doc(db, 'projects', id), {
          status,
          progress,
          updatedAt: serverTimestamp(),
        });
      } catch (err) {
        handleFirestoreError(err, OperationType.UPDATE, `projects/${id}`);
      }
    }
  };

  const handleDeleteProject = async (id: string) => {
    setProjects((prev) => prev.filter((p) => p.id !== id));
    if (activeProjectId === id) {
      setActiveProjectId('global');
    }
    if (isVerifiedUser && user) {
      try {
        await deleteDoc(doc(db, 'projects', id));
      } catch (err) {
        handleFirestoreError(err, OperationType.DELETE, `projects/${id}`);
      }
    }
  };

  const handleAddMemory = async (
    category: MemoryRecord['category'],
    content: string,
    importance: MemoryRecord['importance']
  ) => {
    const mem: MemoryRecord = {
      id: safeId('mem'),
      projectId: activeProjectId,
      category,
      content: content.slice(0, 2000),
      importance,
      approved: true,
      updatedAt: Date.now(),
    };
    setMemories((prev) => [mem, ...prev]);

    if (isVerifiedUser && user) {
      try {
        await setDoc(doc(db, 'memories', mem.id), {
          ownerId: user.uid,
          projectId: mem.projectId,
          category: mem.category,
          content: mem.content,
          importance: mem.importance,
          approved: mem.approved,
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        });
      } catch (err) {
        handleFirestoreError(err, OperationType.CREATE, `memories/${mem.id}`);
      }
    }
  };

  const handleToggleMemoryApprove = async (id: string, approved: boolean) => {
    setMemories((prev) =>
      prev.map((m) => (m.id === id ? { ...m, approved, updatedAt: Date.now() } : m))
    );
    if (isVerifiedUser && user) {
      try {
        await updateDoc(doc(db, 'memories', id), {
          approved,
          updatedAt: serverTimestamp(),
        });
      } catch (err) {
        handleFirestoreError(err, OperationType.UPDATE, `memories/${id}`);
      }
    }
  };

  const handleDeleteMemory = async (id: string) => {
    setMemories((prev) => prev.filter((m) => m.id !== id));
    if (isVerifiedUser && user) {
      try {
        await deleteDoc(doc(db, 'memories', id));
      } catch (err) {
        handleFirestoreError(err, OperationType.DELETE, `memories/${id}`);
      }
    }
  };

  const handleSignIn = async () => {
    setAuthError('');
    try {
      await signInWithGooglePopup();
      setProfileMenuOpen(false);
    } catch (err) {
      const friendly = toFriendlyErrorMessage(err, 'Google sign-in could not complete. Your local session remains active.');
      if (friendly) {
        setAuthError(friendly);
      }
    }
  };

  const handleSignOut = async () => {
    setAuthError('');
    try {
      await signOutOmnix();
      setProfileMenuOpen(false);
    } catch (err) {
      setAuthError(toFriendlyErrorMessage(err, 'Unable to sign out right now.'));
    }
  };

  return (
    <div
      dir={strings.dir}
      className="relative flex h-screen w-screen flex-col overflow-hidden bg-[#f5f7fc] text-[#0b1120] dark:bg-[#05060b] dark:text-[#e7e9f0]"
    >
      {/* Full-Viewport Interactive 3D Starfield & Volumetric Core */}
      <OmnixCore3D
        activityState={coreState}
        voiceEnergy={voiceEnergy}
        size="backdrop"
        activeZoom={isDraftActive && !hasConversation && activeSection === 'command'}
        subtle={hasConversation || activeSection !== 'command'}
        theme={prefs.theme}
      />

      {/* Brief Non-Blocking Intro Reveal */}
      {introVisible && (
        <div
          role="status"
          aria-label={`Initializing OMNIX, ${introProgress} percent`}
          className={`fixed inset-0 z-50 flex flex-col items-center justify-center bg-[#05060b] transition-opacity duration-300 pointer-events-none ${
            introProgress >= 100 ? 'opacity-0' : 'opacity-100'
          }`}
        >
          <div aria-hidden="true" className="flex items-center gap-4 text-sm font-light tracking-[0.65em] text-[#e7e9f0]">
            <span>O</span>
            <span>M</span>
            <span>N</span>
            <span>I</span>
            <span>X</span>
          </div>
          <div className="mt-5 flex items-center gap-3 text-[10px] font-mono uppercase tracking-[0.28em] text-[#8a8fa3]">
            <span>Initializing core</span>
            <span className="tabular-nums text-[#e7e9f0]">{String(introProgress).padStart(3, '0')}</span>
          </div>
        </div>
      )}

      {/* Exact 3-Zone Top Bar */}
      <header className="relative z-20 flex h-16 shrink-0 items-center justify-between gap-8 px-5 sm:px-8">
        {/* Zone 1: Dual-Orbit Emblem + Wordmark */}
        <button
          type="button"
          onClick={() => {
            if (activeSection !== 'command') {
              setActiveSection('command');
            } else if (hasConversation) {
              handleNewConversation();
            }
          }}
          className="flex items-center gap-3 text-start focus:outline-none whitespace-nowrap shrink-0"
          aria-label="OMNIX Home"
        >
          <svg
            viewBox="0 0 28 28"
            className="h-6 w-6 shrink-0"
            aria-hidden="true"
          >
            <defs>
              <radialGradient id="omnixLogoCore" cx="50%" cy="50%" r="50%">
                <stop offset="0%" stopColor="#e7e9f0" />
                <stop offset="55%" stopColor="#4d7cff" />
                <stop offset="100%" stopColor="#8b5cf6" stopOpacity="0" />
              </radialGradient>
            </defs>
            <ellipse
              cx="14"
              cy="14"
              rx="11"
              ry="4.8"
              transform="rotate(-28 14 14)"
              fill="none"
              stroke="#4d7cff"
              strokeWidth="1.25"
              strokeOpacity="0.85"
            />
            <ellipse
              cx="14"
              cy="14"
              rx="11"
              ry="4.8"
              transform="rotate(28 14 14)"
              fill="none"
              stroke="#8b5cf6"
              strokeWidth="1.25"
              strokeOpacity="0.85"
            />
            <circle cx="14" cy="14" r="3.4" fill="url(#omnixLogoCore)" />
          </svg>
          <span className="font-display text-[13px] font-medium tracking-[0.28em] text-slate-900 dark:text-[#e7e9f0]">
            OMNIX
          </span>
        </button>

        {/* Zone 2: Clean Typography Navigation Links */}
        <nav
          aria-label="Primary"
          className="hidden md:flex items-center gap-8 text-[13px] font-normal"
        >
          <button
            type="button"
            onClick={() =>
              setActiveSection((prev) =>
                ['agents', 'swarm', 'autonomous', 'developer', 'creative'].includes(prev)
                  ? 'command'
                  : 'agents'
              )
            }
            className={`whitespace-nowrap shrink-0 transition-colors ${
              ['agents', 'swarm', 'autonomous', 'developer', 'creative'].includes(activeSection)
                ? 'text-slate-900 dark:text-[#e7e9f0]'
                : 'text-slate-500 dark:text-[#8a8fa3] hover:text-slate-900 dark:hover:text-[#e7e9f0]'
            }`}
          >
            Platform
          </button>
          <button
            type="button"
            onClick={() => setActiveSection((prev) => (prev === 'research' ? 'command' : 'research'))}
            className={`whitespace-nowrap shrink-0 transition-colors ${
              activeSection === 'research'
                ? 'text-slate-900 dark:text-[#e7e9f0]'
                : 'text-slate-500 dark:text-[#8a8fa3] hover:text-slate-900 dark:hover:text-[#e7e9f0]'
            }`}
          >
            Research
          </button>
          <button
            type="button"
            onClick={() =>
              setActiveSection((prev) =>
                ['projects', 'memory', 'files'].includes(prev) ? 'command' : 'projects'
              )
            }
            className={`whitespace-nowrap shrink-0 transition-colors ${
              ['projects', 'memory', 'files'].includes(activeSection)
                ? 'text-slate-900 dark:text-[#e7e9f0]'
                : 'text-slate-500 dark:text-[#8a8fa3] hover:text-slate-900 dark:hover:text-[#e7e9f0]'
            }`}
          >
            Enterprise
          </button>
        </nav>

        {/* Zone 3: Sign In / Profile + Primary Action */}
        <div ref={profileMenuRef} className="relative flex items-center gap-3 shrink-0">
          {hasConversation && activeSection === 'command' && (
            <button
              type="button"
              onClick={handleNewConversation}
              aria-label="New conversation"
              title="New conversation"
              className="flex h-8 w-8 items-center justify-center rounded-full text-slate-500 hover:bg-slate-200/70 dark:text-[#8a8fa3] dark:hover:bg-white/10 dark:hover:text-[#e7e9f0] transition-colors"
            >
              <Plus className="h-4 w-4" />
            </button>
          )}

          <button
            type="button"
            onClick={() => setProfileMenuOpen((v) => !v)}
            aria-label="Profile"
            aria-expanded={profileMenuOpen}
            className="inline-flex items-center gap-1.5 px-2 py-1.5 text-[13px] font-normal text-slate-600 dark:text-[#8a8fa3] hover:text-slate-900 dark:hover:text-[#e7e9f0] transition-colors whitespace-nowrap shrink-0"
          >
            {user?.displayName ? (
              <span className="inline-flex items-center gap-1.5 text-slate-900 dark:text-[#e7e9f0]">
                <UserIcon className="h-3.5 w-3.5" />
                <span>{user.displayName.split(' ')[0]}</span>
              </span>
            ) : (
              <span>Sign in</span>
            )}
          </button>

          <button
            type="button"
            onClick={() => {
              setProfileMenuOpen(false);
              setActiveSection((prev) => (prev === 'command' ? 'settings' : 'command'));
            }}
            aria-label="Settings"
            className={`rounded-full border px-4 py-1.5 text-[13px] font-medium whitespace-nowrap shrink-0 transition-all ${
              activeSection !== 'command'
                ? 'border-[#4d7cff]/60 bg-[#4d7cff]/15 text-slate-900 dark:text-[#e7e9f0]'
                : 'border-slate-300/90 dark:border-[#e7e9f0]/15 bg-white/75 dark:bg-[#e7e9f0]/[0.04] text-slate-800 dark:text-[#e7e9f0] hover:border-[#4d7cff]/50 hover:bg-slate-100 dark:hover:bg-[#e7e9f0]/[0.08]'
            }`}
          >
            {activeSection !== 'command' ? 'Core Home' : 'Settings'}
          </button>

          {/* Compact Profile, Mobile Nav & Threads Popover */}
          {profileMenuOpen && (
            <div className="absolute end-0 top-12 z-40 w-72 rounded-2xl border border-slate-200 dark:border-[#e7e9f0]/14 bg-white/95 dark:bg-[#0b0d16]/95 backdrop-blur-2xl p-3.5 shadow-2xl space-y-3 text-xs">
              <div className="flex items-center justify-between border-b border-slate-200 dark:border-white/10 pb-2.5">
                <div className="min-w-0">
                  <div className="truncate font-semibold text-slate-900 dark:text-[#e7e9f0]">
                    {user ? user.displayName || 'OMNIX Operator' : 'Local Session'}
                  </div>
                  <div className="truncate text-[11px] text-slate-500 dark:text-[#8a8fa3]">
                    {user ? user.email : 'Sign in to sync across devices'}
                  </div>
                </div>
                <button
                  type="button"
                  onClick={() => setProfileMenuOpen(false)}
                  aria-label="Close profile menu"
                  className="rounded-lg p-1 text-slate-400 hover:text-slate-900 dark:hover:text-white"
                >
                  <X className="h-3.5 w-3.5" />
                </button>
              </div>

              {conversations.length > 0 && (
                <div className="space-y-1">
                  <div className="text-[11px] font-medium text-slate-400">Recent Conversations</div>
                  <div className="max-h-36 overflow-y-auto space-y-1">
                    {conversations.slice(0, 6).map((c) => (
                      <div
                        key={c.id}
                        className="flex items-center justify-between gap-1 rounded-lg px-2 py-1.5 hover:bg-slate-100 dark:hover:bg-white/5"
                      >
                        <button
                          type="button"
                          onClick={() => {
                            setActiveConversationId(c.id);
                            setActiveSection('command');
                            setProfileMenuOpen(false);
                          }}
                          className="flex-1 truncate text-start text-slate-700 dark:text-slate-200"
                        >
                          {c.title}
                        </button>
                        <button
                          type="button"
                          onClick={() => void handleDeleteConversation(c.id)}
                          aria-label={`Delete ${c.title}`}
                          className="p-0.5 text-slate-400 hover:text-rose-400"
                        >
                          <Trash2 className="h-3 w-3" />
                        </button>
                      </div>
                    ))}
                  </div>
                </div>
              )}

              <div className="grid grid-cols-2 gap-1.5 border-t border-slate-200 dark:border-white/10 pt-2.5">
                <button
                  type="button"
                  onClick={() => {
                    setActiveSection('agents');
                    setProfileMenuOpen(false);
                  }}
                  className="rounded-lg border border-slate-200 dark:border-white/10 px-2.5 py-1.5 text-start hover:border-[#4d7cff]/40"
                >
                  Platform
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setActiveSection('research');
                    setProfileMenuOpen(false);
                  }}
                  className="rounded-lg border border-slate-200 dark:border-white/10 px-2.5 py-1.5 text-start hover:border-[#4d7cff]/40"
                >
                  Research
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setActiveSection('memory');
                    setProfileMenuOpen(false);
                  }}
                  className="rounded-lg border border-slate-200 dark:border-white/10 px-2.5 py-1.5 text-start hover:border-[#4d7cff]/40"
                >
                  Memory
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setActiveSection('projects');
                    setProfileMenuOpen(false);
                  }}
                  className="rounded-lg border border-slate-200 dark:border-white/10 px-2.5 py-1.5 text-start hover:border-[#4d7cff]/40"
                >
                  Projects
                </button>
              </div>

              <div className="border-t border-slate-200 dark:border-white/10 pt-2.5 space-y-2">
                <div className="flex items-center justify-between">
                  <span className="text-[11px] text-slate-400">Theme</span>
                  <div className="flex items-center gap-1">
                    {(['dark', 'light'] as const).map((t) => (
                      <button
                        key={t}
                        type="button"
                        onClick={() => void handleUpdatePrefs({ theme: t })}
                        className={`rounded-md px-2 py-0.5 text-[11px] capitalize ${
                          prefs.theme === t
                            ? 'bg-[#4d7cff] text-white'
                            : 'text-slate-500 hover:bg-slate-100 dark:hover:bg-white/10'
                        }`}
                      >
                        {t}
                      </button>
                    ))}
                  </div>
                </div>
                <div className="flex items-center justify-between">
                  <span className="text-[11px] text-slate-400">UI</span>
                  <div className="flex items-center gap-1">
                    {(
                      [
                        ['en', 'EN'],
                        ['fr', 'FR'],
                        ['ar', 'AR'],
                        ['darija', 'الدارجة'],
                      ] as const
                    ).map(([code, label]) => (
                      <button
                        key={code}
                        type="button"
                        onClick={() => void handleUpdatePrefs({ language: code })}
                        className={`rounded-md px-1.5 py-0.5 text-[11px] ${
                          prefs.language === code
                            ? 'bg-[#4d7cff]/20 text-[#3b66f5] dark:text-[#4d7cff] font-semibold'
                            : 'text-slate-500 hover:bg-slate-100 dark:hover:bg-white/10'
                        }`}
                      >
                        {label}
                      </button>
                    ))}
                  </div>
                </div>
              </div>

              <div className="border-t border-slate-200 dark:border-white/10 pt-2.5 space-y-2">
                {authError && (
                  <div className="flex items-start justify-between gap-2 rounded-lg border border-rose-500/30 bg-rose-500/10 px-2.5 py-1.5 text-[11px] text-rose-600 dark:text-rose-300">
                    <span>{authError}</span>
                    <button
                      type="button"
                      onClick={() => setAuthError('')}
                      aria-label="Dismiss sign-in notice"
                      className="shrink-0 text-rose-400 hover:text-rose-200"
                    >
                      <X className="h-3 w-3" />
                    </button>
                  </div>
                )}
                {user ? (
                  <button
                    type="button"
                    onClick={() => void handleSignOut()}
                    className="flex w-full items-center justify-center gap-2 rounded-xl border border-slate-200 dark:border-white/15 py-2 font-medium text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-white/10"
                  >
                    <LogOut className="h-3.5 w-3.5" />
                    <span>Sign Out</span>
                  </button>
                ) : (
                  <button
                    type="button"
                    onClick={() => void handleSignIn()}
                    className="flex w-full items-center justify-center gap-2 rounded-xl bg-gradient-to-r from-[#4d7cff] to-[#8b5cf6] py-2 font-semibold text-white"
                  >
                    <LogIn className="h-3.5 w-3.5" />
                    <span>Sign in with Google</span>
                  </button>
                )}
              </div>
            </div>
          )}
        </div>
      </header>

      {/* Main Viewport */}
      <main className="relative z-10 min-h-0 flex-1 overflow-hidden">
        {activeSection === 'command' ? (
          <CommandCenter
            strings={strings}
            mode={mode}
            onChangeMode={(m) => {
              setMode(m);
              setIntelligenceLevel(OMNIX_MODES[m].defaultIntelligence);
            }}
            intelligenceLevel={intelligenceLevel}
            onChangeIntelligence={(lvl) => setIntelligenceLevel(lvl)}
            webSearchEnabled={webSearchEnabled}
            onToggleWebSearch={() => setWebSearchEnabled((v) => !v)}
            coreState={coreState}
            messages={activeMessages}
            conversationTitle={conversationTitle}
            isStreaming={isStreaming}
            streamingText={streamingText}
            errorMsg={chatError}
            onDismissError={() => setChatError('')}
            onNotifyError={(msg) => setChatError(toFriendlyErrorMessage(msg))}
            onSendMessage={(text, atts, override) =>
              void executeSendMessage(text, atts, override)
            }
            onStopStreaming={handleStopStreaming}
            onRegenerate={handleRegenerate}
            onEditMessage={handleEditMessage}
            onCloseConversation={handleNewConversation}
            onCoreStateHint={(st) => setCoreState(st)}
            onVoiceEnergyChange={setVoiceEnergy}
            onDraftActiveChange={setIsDraftActive}
            onPulseCore={() => {
              setCoreState((prev) => (prev === 'IDLE' ? 'THINKING' : prev));
              window.setTimeout(() => {
                setCoreState((prev) => (prev === 'THINKING' ? 'IDLE' : prev));
              }, 700);
            }}
            onOpenWorkspace={(sec) => setActiveSection(sec)}
          />
        ) : (
          /* On-Demand Glass Workspace Overlay (Labs, Studios, Agents, Swarm, Memory, Settings) */
          <div className="flex h-full flex-col bg-[#f5f7fc]/92 dark:bg-[#05060b]/82 backdrop-blur-2xl">
            <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-200 dark:border-[#e7e9f0]/10 px-4 py-2.5 sm:px-8">
              <button
                type="button"
                onClick={() => setActiveSection('command')}
                className="inline-flex items-center gap-1.5 rounded-full px-3 py-1.5 text-xs font-medium text-slate-600 dark:text-[#8a8fa3] hover:bg-slate-200/60 dark:hover:bg-white/10 hover:text-slate-900 dark:hover:text-[#e7e9f0]"
              >
                <ArrowLeft className="h-3.5 w-3.5" />
                <span>Back to Core</span>
              </button>

              <div className="flex items-center gap-1 overflow-x-auto">
                {WORKSPACE_TABS.map((t) => (
                  <button
                    key={t.id}
                    type="button"
                    onClick={() => setActiveSection(t.id)}
                    className={`rounded-full px-3 py-1 text-xs font-medium whitespace-nowrap transition-colors ${
                      activeSection === t.id
                        ? 'bg-[#4d7cff] text-white'
                        : 'text-slate-600 dark:text-[#8a8fa3] hover:bg-slate-200/50 dark:hover:bg-white/10 hover:text-slate-900 dark:hover:text-[#e7e9f0]'
                    }`}
                  >
                    {t.label}
                  </button>
                ))}
              </div>
            </div>

            <div className="min-h-0 flex-1 overflow-hidden">
              {(activeSection === 'agents' || activeSection === 'swarm') && (
                <AgentsSwarmView
                  key={activeSection}
                  initialTab={activeSection === 'swarm' ? 'swarm' : 'agents'}
                  language={prefs.language}
                  projectInstructions={activeProject?.instructions || ''}
                  onInvokeSingleAgent={handleInvokeSingleAgent}
                  onCoreStateChange={handleCoreStateChange}
                  onRecordActivity={() => {}}
                />
              )}

              {activeSection === 'autonomous' && (
                <AutonomousWorkerView
                  language={prefs.language}
                  projectInstructions={activeProject?.instructions || ''}
                  onCoreStateChange={handleCoreStateChange}
                  onRecordActivity={() => {}}
                  onLogAudit={(t, s, ok) => void handleLogAudit(t, s, ok)}
                  onSaveDeliverable={(name, content) =>
                    void handleSaveFile(name, 'deliverable', content, 'text/markdown')
                  }
                />
              )}

              {activeSection === 'research' && (
                <ResearchLabView
                  language={prefs.language}
                  onCoreStateChange={handleCoreStateChange}
                  onRecordActivity={() => {}}
                  onSaveReport={(name, content) =>
                    void handleSaveFile(name, 'document', content, 'text/markdown')
                  }
                />
              )}

              {activeSection === 'creative' && (
                <CreativeStudioView
                  language={prefs.language}
                  onCoreStateChange={handleCoreStateChange}
                  onRecordActivity={() => {}}
                  onSaveFile={(name, kind, content) =>
                    void handleSaveFile(
                      name,
                      kind,
                      content,
                      kind === 'image'
                        ? 'image/svg+xml'
                        : kind === 'data'
                        ? 'text/csv'
                        : 'text/markdown'
                    )
                  }
                />
              )}

              {activeSection === 'developer' && (
                <DevelopmentLabView
                  language={prefs.language}
                  onCoreStateChange={handleCoreStateChange}
                  onRecordActivity={() => {}}
                  onSaveFile={(name, kind, content) =>
                    void handleSaveFile(name, kind, content, 'text/plain')
                  }
                />
              )}

              {activeSection === 'projects' && (
                <ProjectsView
                  projects={projects}
                  activeProjectId={activeProjectId}
                  onSelectProject={(id) => {
                    setActiveProjectId(id);
                    setActiveSection('command');
                  }}
                  onCreateProject={(n, d, i) => void handleCreateProject(n, d, i)}
                  onUpdateProjectStatus={(id, st) => void handleUpdateProjectStatus(id, st)}
                  onDeleteProject={(id) => void handleDeleteProject(id)}
                />
              )}

              {activeSection === 'memory' && (
                <MemoryVaultView
                  memories={memories}
                  activeProjectId={activeProjectId}
                  activeProjectName={activeProject?.name}
                  onAddMemory={(cat, content, imp) => void handleAddMemory(cat, content, imp)}
                  onToggleApprove={(id, app) => void handleToggleMemoryApprove(id, app)}
                  onDeleteMemory={(id) => void handleDeleteMemory(id)}
                />
              )}

              {activeSection === 'files' && (
                <FilesHubView
                  files={files}
                  onUploadFile={(f) => void handleUploadWorkspaceFile(f)}
                  onDeleteFile={(id) => void handleDeleteFile(id)}
                  onAskAboutFile={(f) => {
                    setActiveSection('command');
                    void executeSendMessage(
                      `Analyze the workspace file "${f.name}":\n\n${f.previewText || '(Binary file)'}`,
                      []
                    );
                  }}
                />
              )}

              {activeSection === 'settings' && (
                <SettingsView
                  prefs={prefs}
                  onUpdatePrefs={(patch) => void handleUpdatePrefs(patch)}
                  onResetPrefs={handleResetPrefs}
                  onClearLocalData={handleClearLocalData}
                  prefsSavedAt={prefsSavedAt}
                  user={user}
                  authError={authError}
                  onDismissAuthError={() => setAuthError('')}
                  onSignIn={() => void handleSignIn()}
                  onSignOut={() => void handleSignOut()}
                  auditLogs={auditLogs}
                  localStats={{
                    conversations: conversations.length,
                    projects: projects.length,
                    memories: memories.length,
                    files: files.length,
                  }}
                />
              )}
            </div>
          </div>
        )}
      </main>

      {/* Sensitive Operation Authorization Modal */}
      {pendingSensitivePrompt && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 p-4"
          role="dialog"
          aria-modal="true"
          aria-labelledby="sensitive-auth-title"
        >
          <div className="w-full max-w-md rounded-2xl border border-amber-500/40 bg-white dark:bg-[#0A0C12] p-6 space-y-4">
            <div className="flex items-center gap-2.5 text-amber-500">
              <ShieldAlert className="h-5 w-5 shrink-0" />
              <h2 id="sensitive-auth-title" className="font-display text-base font-bold">
                Authorization Required ({pendingSensitivePrompt.category})
              </h2>
            </div>
            <p className="text-sm text-slate-600 dark:text-slate-300">
              {pendingSensitivePrompt.reason}
            </p>
            <div className="rounded-xl border border-slate-200 dark:border-white/10 bg-slate-50 dark:bg-black p-3 text-xs text-slate-700 dark:text-slate-300">
              {pendingSensitivePrompt.text}
            </div>
            <div className="flex justify-end gap-2 pt-2">
              <button
                type="button"
                onClick={() => {
                  void handleLogAudit(
                    `command_${pendingSensitivePrompt.category}`,
                    pendingSensitivePrompt.text,
                    false
                  );
                  setPendingSensitivePrompt(null);
                }}
                className="rounded-xl border border-slate-300 dark:border-white/15 px-4 py-2 text-xs font-semibold"
              >
                Deny &amp; Cancel
              </button>
              <button
                type="button"
                onClick={() => {
                  const req = pendingSensitivePrompt;
                  setPendingSensitivePrompt(null);
                  void handleLogAudit(`command_${req.category}`, req.text, true);
                  void executeSendMessage(req.text, req.attachments, req.overrideMode, true);
                }}
                className="rounded-xl bg-[#8b5cf6] px-4 py-2 text-xs font-semibold text-white hover:bg-[#7c3aed] transition-colors"
              >
                Authorize &amp; Execute
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
