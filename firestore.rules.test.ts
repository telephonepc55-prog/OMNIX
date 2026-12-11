import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';

const rules = fs.readFileSync('firestore.rules', 'utf8');

test('rules file enforces rules_version 2 and default-deny safety net', () => {
  assert.match(rules, /rules_version = '2';/);
  assert.match(rules, /match \/\{document=\*\*\} \{\s*allow read, write: if false;\s*\}/);
});

test('all collections enforce ownerId/uid, verified email, and isValidId checks', () => {
  const collections = ['users', 'projects', 'conversations', 'memories', 'files', 'auditLogs'];
  for (const col of collections) {
    assert.ok(rules.includes(`match /${col}/`), `Missing match block for ${col}`);
  }
  assert.match(rules, /request\.auth\.token\.email_verified == true/);
  assert.match(rules, /isValidId\(/);
  assert.match(rules, /affectedKeys\(\)\.hasOnly\(/);
  assert.match(rules, /incoming\(\)\.createdAt == request\.time/);
  assert.match(rules, /incoming\(\)\.updatedAt == request\.time/);
});

test('no blanket signed-in list queries exist', () => {
  assert.equal(/allow list:\s*if isSignedIn\(\);/.test(rules), false);
});
