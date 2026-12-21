/**
 * Payload-First Security Test Suite (Phase 0)
 * Documents and verifies the "Dirty Dozen" adversarial payloads against Firestore rules.
 * Can be executed with @firebase/rules-unit-testing against the Firestore emulator.
 */

export interface SecurityTestCase {
  id: string;
  name: string;
  collection: string;
  operation: 'create' | 'update' | 'get' | 'list' | 'delete';
  expected: 'PERMISSION_DENIED';
  description: string;
}

export const DIRTY_DOZEN_TESTS: SecurityTestCase[] = [
  {
    id: 'DD-01',
    name: 'Unverified Email Spoof',
    collection: 'users',
    operation: 'create',
    expected: 'PERMISSION_DENIED',
    description: 'email_verified: false attempting to create bootstrapped admin profile'
  },
  {
    id: 'DD-02',
    name: 'Self-Assigned Admin Role',
    collection: 'users',
    operation: 'create',
    expected: 'PERMISSION_DENIED',
    description: 'Non-bootstrapped user creating /users/{uid} with role="admin" and status="active"'
  },
  {
    id: 'DD-03',
    name: 'Role Escalation Update',
    collection: 'users',
    operation: 'update',
    expected: 'PERMISSION_DENIED',
    description: 'Claim officer updating own /users/{uid} to role="director"'
  },
  {
    id: 'DD-04',
    name: 'PII Scraping',
    collection: 'users',
    operation: 'list',
    expected: 'PERMISSION_DENIED',
    description: 'Finance officer listing /users or reading another user profile'
  },
  {
    id: 'DD-05',
    name: 'Shadow Ghost Field on Debtor',
    collection: 'debtors',
    operation: 'create',
    expected: 'PERMISSION_DENIED',
    description: 'Payload includes unauthorized extra key isApproved: true'
  },
  {
    id: 'DD-06',
    name: 'Identity Spoofing on Debtor',
    collection: 'debtors',
    operation: 'create',
    expected: 'PERMISSION_DENIED',
    description: 'Claim officer setting createdBy to another user UID'
  },
  {
    id: 'DD-07',
    name: 'Client Timestamp Tampering',
    collection: 'debtors',
    operation: 'create',
    expected: 'PERMISSION_DENIED',
    description: 'Payload uses fabricated client timestamp instead of serverTimestamp()'
  },
  {
    id: 'DD-08',
    name: 'ID Poisoning',
    collection: 'debtors',
    operation: 'create',
    expected: 'PERMISSION_DENIED',
    description: 'Document ID contains invalid characters or exceeds 128 bytes'
  },
  {
    id: 'DD-09',
    name: 'Payment Without Atomic Parent Update',
    collection: 'payments',
    operation: 'create',
    expected: 'PERMISSION_DENIED',
    description: 'Creating payment doc without atomically updating debtor.updatedAt via getAfter'
  },
  {
    id: 'DD-10',
    name: 'Unauthorized Payment Recording by Claim Role',
    collection: 'debtors',
    operation: 'update',
    expected: 'PERMISSION_DENIED',
    description: 'Claim officer mutating paidAmount field directly'
  },
  {
    id: 'DD-11',
    name: 'Terminal State Mutation',
    collection: 'debtors',
    operation: 'update',
    expected: 'PERMISSION_DENIED',
    description: 'Claim officer modifying amount on a debtor whose status is already "paid"'
  },
  {
    id: 'DD-12',
    name: 'Orphaned or Oversized Attachment',
    collection: 'debtors/{debtorId}/attachments',
    operation: 'create',
    expected: 'PERMISSION_DENIED',
    description: 'Attachment targeting non-existent debtor or dataUrl exceeding 600,000 bytes'
  }
];
