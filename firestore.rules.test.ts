/**
 * Security Rule Verification Spec (Phase 0 TDD) for Attestatsiya Casebook.
 * Documents expected ALLOW / PERMISSION_DENIED outcomes for the Dirty Dozen payloads
 * against firestore.rules. Run manually with @firebase/rules-unit-testing when an emulator is running.
 */
export interface RuleCase {
  name: string;
  operation: 'get' | 'list' | 'create' | 'update' | 'delete';
  path: string;
  auth: 'anon' | 'user' | 'unverified-admin' | 'admin';
  expected: 'ALLOW' | 'DENY';
  note: string;
}

export const SECURITY_RULE_CASES: RuleCase[] = [
  { name: 'Public reads settings/public', operation: 'get', path: 'settings/public', auth: 'anon', expected: 'ALLOW', note: 'Landing pack title' },
  { name: 'Anon cannot write settings/public', operation: 'update', path: 'settings/public', auth: 'anon', expected: 'DENY', note: 'Admin only' },
  { name: 'Unverified admin email spoof blocked', operation: 'update', path: 'settings/public', auth: 'unverified-admin', expected: 'DENY', note: 'Requires email_verified == true' },
  { name: 'Admin updates settings/public', operation: 'update', path: 'settings/public', auth: 'admin', expected: 'ALLOW', note: 'Valid schema + server timestamp' },
  { name: 'Anon cannot read disabled question', operation: 'get', path: 'questions/q_disabled', auth: 'anon', expected: 'DENY', note: 'Only disabled == false public' },
  { name: 'Anon reads active question', operation: 'get', path: 'questions/q_active', auth: 'anon', expected: 'ALLOW', note: 'Active test bank' },
  { name: 'User cannot create question', operation: 'create', path: 'questions/q_1', auth: 'user', expected: 'DENY', note: 'Admin only' },
  { name: 'Non-admin cannot list all attempts', operation: 'list', path: 'attempts', auth: 'user', expected: 'DENY', note: 'Must filter ownerUid == auth.uid' },
  { name: 'User cannot spoof attempt ownerUid', operation: 'create', path: 'attempts/att_1', auth: 'user', expected: 'DENY', note: 'ownerUid must match auth.uid' },
  { name: 'User cannot add ghost field isAdmin', operation: 'create', path: 'attempts/att_2', auth: 'user', expected: 'DENY', note: 'hasOnly() blocks extra fields' },
  { name: 'User cannot forge score > 100%', operation: 'create', path: 'attempts/att_3', auth: 'user', expected: 'DENY', note: 'percentage <= 100 invariant' },
  { name: 'User cannot self-assign admin record', operation: 'create', path: 'admins/user_uid', auth: 'user', expected: 'DENY', note: 'Admin only' },
];
