export type OmnixModeId =
  | 'god'
  | 'deep_thinking'
  | 'autonomous'
  | 'swarm'
  | 'research'
  | 'developer'
  | 'creative'
  | 'business'
  | 'teacher'
  | 'instant';

export type IntelligenceLevel =
  | 'instant'
  | 'advanced'
  | 'deep_reasoning'
  | 'expert_analysis'
  | 'autonomous';

export type CoreActivityState =
  | 'IDLE'
  | 'LISTENING'
  | 'THINKING'
  | 'RESEARCHING'
  | 'EXECUTING'
  | 'RESPONDING';

export type AgentId =
  | 'master'
  | 'research'
  | 'developer'
  | 'design'
  | 'business'
  | 'writer'
  | 'analyst'
  | 'security'
  | 'creative'
  | 'planner'
  | 'teacher'
  | 'video'
  | 'automation';

export type WorkspaceSection =
  | 'command'
  | 'agents'
  | 'swarm'
  | 'autonomous'
  | 'research'
  | 'creative'
  | 'developer'
  | 'projects'
  | 'memory'
  | 'files'
  | 'settings';

export type SupportedLanguage = 'en' | 'fr' | 'ar' | 'darija';

export interface CitationSource {
  title: string;
  url: string;
}

export interface AttachmentItem {
  id: string;
  name: string;
  mimeType: string;
  sizeBytes: number;
  base64Data?: string;
  textContent?: string;
}

export interface ChatMessage {
  id: string;
  role: 'user' | 'assistant' | 'system';
  content: string;
  mode: OmnixModeId;
  model: string;
  agentId?: AgentId;
  citations?: CitationSource[];
  attachments?: AttachmentItem[];
  reasoningSummary?: string;
  selfCheckNote?: string;
  createdAt: number;
}

export interface ConversationSummary {
  id: string;
  projectId: string;
  title: string;
  mode: OmnixModeId;
  model: string;
  messageCount: number;
  updatedAt: number;
}

export interface ProjectRecord {
  id: string;
  name: string;
  description: string;
  instructions: string;
  status: 'active' | 'paused' | 'completed' | 'archived';
  progress: number;
  activeAgents: AgentId[];
  updatedAt: number;
}

export interface TaskRecord {
  id: string;
  projectId: string;
  title: string;
  agentId: AgentId;
  status: 'queued' | 'running' | 'awaiting_approval' | 'completed' | 'failed';
  requiresApproval: boolean;
  approvalReason?: string;
  output?: string;
  updatedAt: number;
}

export interface MemoryRecord {
  id: string;
  projectId: string;
  category: 'preference' | 'fact' | 'decision' | 'project_context';
  content: string;
  importance: 'low' | 'medium' | 'high';
  approved: boolean;
  updatedAt: number;
}

export interface FileRecord {
  id: string;
  projectId: string;
  name: string;
  mimeType: string;
  sizeBytes: number;
  kind: 'code' | 'document' | 'image' | 'audio' | 'data' | 'deliverable';
  previewText?: string;
  updatedAt: number;
}

export interface AuditLogRecord {
  id: string;
  actionType: string;
  summary: string;
  approved: boolean;
  createdAt: number;
}

export interface SwarmStageResult {
  agentId: AgentId;
  agentName: string;
  role: string;
  analysis: string;
  peerReview?: string;
  citations?: CitationSource[];
}

export interface AutonomousStage {
  id: string;
  title: string;
  agentId: AgentId;
  actionKind: 'research' | 'code' | 'document' | 'analysis' | 'sensitive_action';
  requiresAuthorization: boolean;
  authorizationReason?: string;
  status: 'pending' | 'awaiting_approval' | 'running' | 'completed' | 'skipped' | 'failed';
  output?: string;
  citations?: CitationSource[];
}

export interface UserPreferences {
  theme: 'dark' | 'light';
  language: SupportedLanguage;
  customInstructions: string;
  preferredMode: OmnixModeId;
  intelligenceLevel: IntelligenceLevel;
  modelOverride: 'auto' | 'gemini-4-hydrogen' | 'gemini-3.5-flash-lite';
  responseStyle: 'concise' | 'balanced' | 'detailed';
  useEmojis: boolean;
  autoMatchLanguage: boolean;
  privacySaveMemory: boolean;
  notificationsEnabled: boolean;
}

