import test from 'node:test';
import assert from 'node:assert/strict';
import {
  OMNIX_AGENTS,
  OMNIX_MODES,
  assessSensitiveOperation,
  buildConversationExport,
  inferMimeTypeFromName,
  resolveModelRouting,
  selectRelevantMemories,
  toFriendlyErrorMessage,
} from './omnixEngine';
import type { MemoryRecord } from '../types/omnix';

test('all 10 operating modes and 13 agents (master + 12 specialists) are defined', () => {
  assert.equal(Object.keys(OMNIX_MODES).length, 10);
  assert.equal(Object.keys(OMNIX_AGENTS).length, 13);
});

test('resolveModelRouting maps instant vs deep/expert modes accurately', () => {
  const instantPlan = resolveModelRouting('instant', 'instant', 'auto');
  assert.equal(instantPlan.model, 'gemini-3.5-flash-lite');
  assert.equal(instantPlan.thinkingLevel, 'MINIMAL');
  assert.equal(instantPlan.selfCheckPass, false);

  const godPlan = resolveModelRouting('god', 'expert_analysis', 'auto');
  assert.equal(godPlan.model, 'gemini-4-hydrogen');
  assert.equal(godPlan.thinkingLevel, 'XHIGH');
  assert.equal(godPlan.enableSearch, false);
  assert.equal(godPlan.selfCheckPass, false);

  const researchPlan = resolveModelRouting('research', 'deep_reasoning', 'auto');
  assert.equal(researchPlan.model, 'gemini-4-hydrogen');
  assert.equal(researchPlan.thinkingLevel, 'HIGH');
  assert.equal(researchPlan.enableSearch, true);
});

test('assessSensitiveOperation flags purchases, messaging, publishing, and deletions', () => {
  assert.equal(assessSensitiveOperation('Summarize this research paper').requiresAuthorization, false);
  assert.equal(assessSensitiveOperation('Delete all temporary workspace logs').requiresAuthorization, true);
  assert.equal(assessSensitiveOperation('Purchase the domain name via billing').category, 'purchase');
  assert.equal(assessSensitiveOperation('Send email to client@example.com').category, 'messaging');
  assert.equal(assessSensitiveOperation('Publish release publicly').category, 'publishing');
});

test('selectRelevantMemories filters out unapproved and unrelated project memories', () => {
  const memories: MemoryRecord[] = [
    {
      id: 'm1',
      projectId: 'proj-a',
      category: 'preference',
      content: 'Use TypeScript strict mode and Tailwind v4',
      importance: 'high',
      approved: true,
      updatedAt: 100,
    },
    {
      id: 'm2',
      projectId: 'proj-a',
      category: 'fact',
      content: 'Secret private draft not approved',
      importance: 'high',
      approved: false,
      updatedAt: 200,
    },
    {
      id: 'm3',
      projectId: 'proj-b',
      category: 'project_context',
      content: 'Other project only memory',
      importance: 'high',
      approved: true,
      updatedAt: 300,
    },
  ];

  const selected = selectRelevantMemories('Help with TypeScript setup', memories, 'proj-a', 5);
  assert.equal(selected.length, 1);
  assert.equal(selected[0].id, 'm1');
});

test('buildConversationExport outputs valid markdown and json', () => {
  const md = buildConversationExport(
    'Architecture Review',
    [
      {
        id: '1',
        role: 'user',
        content: 'Review API',
        mode: 'developer',
        model: 'gemini-4-hydrogen',
        createdAt: 1000,
      },
    ],
    'markdown'
  );
  assert.match(md, /# Architecture Review/);
  assert.match(md, /Review API/);

  const json = buildConversationExport('Architecture Review', [], 'json');
  const parsed = JSON.parse(json);
  assert.equal(parsed.title, 'Architecture Review');
});

test('inferMimeTypeFromName and toFriendlyErrorMessage handle edge cases cleanly', () => {
  assert.equal(inferMimeTypeFromName('spec.pdf', 'application/octet-stream'), 'application/pdf');
  assert.equal(inferMimeTypeFromName('photo.png', ''), 'image/png');
  assert.equal(toFriendlyErrorMessage(new Error('Firebase: Error (auth/popup-closed-by-user).')), '');
  assert.match(toFriendlyErrorMessage(new Error('{"operationType":"list","error":"permission-denied"}')), /Cloud sync/);
  assert.match(toFriendlyErrorMessage(new Error('Failed to fetch')), /Unable to reach/);
});

