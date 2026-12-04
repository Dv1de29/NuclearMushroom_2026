// Builds backend/api/seed/demo_seed.json: demo users, teams and tasks with
// REAL end-to-end encryption, made with the same libsodium calls as the app
// (src/crypto/authCrypto.ts and taskCrypto.ts). The app can log in as these
// users and decrypt these tasks; the server only ever gets ciphertext.
//
// Run from the repo root, after `npm install` in nuclearMushroom/:
//   node backend/api/seed/generate_demo_seed.mjs
// Then load it with `python manage.py seed_demo`.
//
// Every run makes new keys, so regenerate only when the demo story changes.

import { writeFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const here = path.dirname(fileURLToPath(import.meta.url));
const requireFromApp = createRequire(path.join(here, '../../../nuclearMushroom/package.json'));
const sodium = requireFromApp('libsodium-wrappers-sumo');
await sodium.ready;

const B64 = sodium.base64_variants.ORIGINAL;
const b64 = (bytes) => sodium.to_base64(bytes, B64);
const fromB64 = (text) => sodium.from_base64(text, B64);

const DEMO_PASSWORD = 'DemoPass123!';

// ---- Demo story -----------------------------------------------------------

const USERS = [
  { email: 'alice@example.com', username: 'alice', role: 'Team lead' },
  { email: 'bob@example.com', username: 'bob', role: 'Backend developer' },
  { email: 'carol@example.com', username: 'carol', role: 'QA engineer' },
  { email: 'dave@example.com', username: 'dave', role: 'Security engineer' },
  { email: 'erin@example.com', username: 'erin', role: 'Designer' },
];

const TEAMS = [
  { name: 'Platform', owner: 'alice', members: ['bob', 'carol', 'dave', 'erin'] },
  { name: 'QA Squad', owner: 'bob', members: ['carol', 'dave'] },
  { name: 'Design', owner: 'erin', members: ['alice', 'carol'] },
];

// `assign`: the people given the task when it was created.
// `delegate`: hand-offs in order. `to` is one person or, with `group`, every
// member of that team. Each entry counts as one delegation (max 3).
// `working`: people who started on it. `done_by`: who completed it.
const TASKS = [
  {
    // The brief's example: X -> Y -> Z and T, then Z hands off once more.
    title: 'Harden the TLS setup for the demo',
    description: 'Check Caddy serves TLS 1.3 only on 443 and the app pins the local root certificate.',
    team: 'Platform', by: 'alice', priority: 'high', status: 'in-progress', start: -2, end: 3,
    assign: ['bob'],
    delegate: [
      { from: 'bob', group: 'QA Squad' },
      { from: 'carol', to: 'erin' },
    ],
    working: ['dave', 'erin'],
  },
  {
    title: 'Write the audit log tamper demo',
    description: 'Show the hash chain breaking when one row is edited, then recovering.',
    team: 'Platform', by: 'bob', priority: 'medium', status: 'done', start: -5, end: -1,
    assign: ['carol'],
    delegate: [{ from: 'carol', to: 'dave' }],
    done_by: 'dave',
  },
  {
    title: 'Design the delegation chain card',
    description: 'Draw who handed the task to whom above each card, with branches for groups.',
    team: 'Design', by: 'erin', priority: 'medium', status: 'in-review', start: -3, end: 2,
    assign: ['alice', 'carol'],
    working: ['alice', 'carol'],
    review_by: 'alice',
  },
  {
    // Uses all 3 delegations, so it can't be handed off again.
    title: 'Rotate the JWT signing key',
    description: 'Generate a new 256-bit key, update .env and confirm old tokens are rejected.',
    team: 'Platform', by: 'dave', priority: 'high', status: 'in-progress', start: -1, end: 4,
    assign: ['bob'],
    delegate: [
      { from: 'bob', to: 'alice' },
      { from: 'alice', to: 'carol' },
      { from: 'carol', to: 'erin' },
    ],
    working: ['erin'],
  },
  {
    title: 'Fix the flaky login test',
    description: 'The refresh-rotation test fails about once in ten runs on CI.',
    team: 'QA Squad', by: 'bob', priority: 'high', status: 'in-progress', start: -4, end: -1,
    assign: ['carol'],
    working: ['carol'],
  },
  {
    title: 'Record the 3-minute pitch video',
    description: 'Register, create a task, delegate it twice, complete it, show the notifications.',
    team: 'Platform', by: 'alice', priority: 'low', status: 'todo', start: 1, end: 5,
    assign: ['erin'],
  },
  {
    title: 'Order pizza for the night shift',
    description: 'Two vegetarian, one pepperoni. Nobody else needs to see this one.',
    team: 'Design', by: 'carol', priority: 'low', status: 'todo', start: 0, end: 0,
  },
];

// ---- Crypto, same contract as the app -------------------------------------

function deriveKeys(email) {
  const normalized = email.trim().toLowerCase();
  const salt = sodium.crypto_generichash(16, normalized, null);
  const master = sodium.crypto_pwhash(
    32,
    DEMO_PASSWORD,
    salt,
    sodium.crypto_pwhash_OPSLIMIT_INTERACTIVE,
    sodium.crypto_pwhash_MEMLIMIT_INTERACTIVE,
    sodium.crypto_pwhash_ALG_ARGON2ID13,
  );
  const backupKey = sodium.crypto_kdf_derive_from_key(32, 1, 'TASKAUTH', master);
  const authSecret = sodium.crypto_kdf_derive_from_key(32, 2, 'TASKAUTH', master);
  return { backupKey, authSecret: b64(authSecret) };
}

function makeUser(user) {
  const { backupKey, authSecret } = deriveKeys(user.email);
  const pair = sodium.crypto_box_keypair();
  const nonce = sodium.randombytes_buf(24);
  const encryptedPrivateKey = sodium.crypto_aead_xchacha20poly1305_ietf_encrypt(
    pair.privateKey, '', null, nonce, backupKey,
  );
  return {
    record: {
      ...user,
      auth_secret: authSecret,
      public_key: b64(pair.publicKey),
      encrypted_private_key: b64(encryptedPrivateKey),
      private_key_nonce: b64(nonce),
    },
    privateKey: pair.privateKey,
    publicKey: pair.publicKey,
  };
}

function wrapKey(taskKey, fromUser, toUser) {
  const keyNonce = sodium.randombytes_buf(24);
  const box = sodium.crypto_box_easy(taskKey, keyNonce, toUser.publicKey, fromUser.privateKey);
  return { encrypted_key: b64(box), key_nonce: b64(keyNonce) };
}

// ---- Build ----------------------------------------------------------------

const people = Object.fromEntries(USERS.map((u) => [u.username, makeUser(u)]));
const teamMembers = Object.fromEntries(TEAMS.map((t) => [t.name, [t.owner, ...t.members]]));

function buildTask(spec) {
  const taskKey = sodium.randombytes_buf(32);
  const nonce = sodium.randombytes_buf(24);
  const content = JSON.stringify({ title: spec.title, description: spec.description });
  const ciphertext = sodium.crypto_aead_xchacha20poly1305_ietf_encrypt(content, '', null, nonce, taskKey);

  const keys = [];
  const assignments = [];
  const logs = [];
  const notifications = [];
  const holder = {}; // username -> index of their assignment row
  const giveKey = (from, to) =>
    keys.push({ user: to, wrapped_by: from, ...wrapKey(taskKey, people[from], people[to]) });

  const addAssignment = (from, to, parent, viaTeam, event) => {
    if (to in holder || to === spec.by) throw new Error(`${spec.title}: ${to} already had this task`);
    if (!teamMembers[spec.team].includes(to)) throw new Error(`${spec.title}: ${to} is not in ${spec.team}`);
    holder[to] = assignments.length;
    assignments.push({ assigned_by: from, assignee: to, parent, via_team: viaTeam, state: 'working' });
    giveKey(from, to);
    logs.push({ actor: from, event, target_user: to, details: viaTeam ? { via_team: viaTeam } : {} });
    notifications.push({ user: to, type: 'assigned', actor: from });
  };

  giveKey(spec.by, spec.by);
  logs.push({ actor: spec.by, event: 'created', target_user: null, details: {} });
  for (const to of spec.assign ?? []) addAssignment(spec.by, to, null, null, 'assigned');
  if (!spec.assign?.length) {
    // Kept for themselves: the creator holds it (a root row with no assigner).
    holder[spec.by] = assignments.length;
    assignments.push({ assigned_by: null, assignee: spec.by, parent: null, via_team: null, state: 'working' });
  }

  for (const step of spec.delegate ?? []) {
    const parent = holder[step.from];
    if (parent === undefined || assignments[parent].state === 'delegated') {
      throw new Error(`${spec.title}: ${step.from} doesn't hold the task`);
    }
    // A group member hands off their slot, so the row keeps the group.
    const inherited = assignments[parent].via_team;
    assignments[parent].state = 'delegated';
    const targets = step.group ? teamMembers[step.group].filter((u) => u !== step.from) : [step.to];
    for (const to of targets) addAssignment(step.from, to, parent, step.group ?? inherited, 'delegated');
  }
  const delegationCount = (spec.delegate ?? []).length;
  if (delegationCount > 3) throw new Error(`${spec.title}: more than 3 delegations`);

  for (const who of spec.working ?? []) {
    assignments[holder[who]].state = 'working';
    logs.push({ actor: who, event: 'started', target_user: null, details: {} });
  }
  if (spec.review_by) {
    logs.push({ actor: spec.review_by, event: 'review-requested', target_user: null, details: {} });
    notifications.push({ user: spec.by, type: 'review-requested', actor: spec.review_by });
  }
  if (spec.done_by) {
    assignments[holder[spec.done_by]].state = 'working';
    logs.push({ actor: spec.done_by, event: 'completed', target_user: null, details: {} });
    // Everyone involved hears about it, except the person who finished it.
    const involved = new Set([spec.by, ...assignments.flatMap((a) => [a.assigned_by, a.assignee])]);
    involved.delete(null);
    involved.delete(spec.done_by);
    for (const user of involved) notifications.push({ user, type: 'completed', actor: spec.done_by });
  }

  // Older notifications are read; only the last couple of the story stay unread.
  notifications.forEach((n, i) => { n.is_read = i < notifications.length - 2; });

  return {
    team: spec.team,
    created_by: spec.by,
    ciphertext: b64(ciphertext),
    nonce: b64(nonce),
    start_offset_days: spec.start,
    end_offset_days: spec.end,
    priority: spec.priority,
    status: spec.status,
    completed_by: spec.done_by ?? null,
    delegation_count: delegationCount,
    keys,
    assignments,
    logs,
    notifications,
  };
}

const seed = {
  format: 1,
  note: 'Generated by generate_demo_seed.mjs. Task titles and descriptions are encrypted; '
    + 'log in from the app to read them. Dates are offsets in days from the day you seed.',
  users: Object.values(people).map((p) => p.record),
  teams: TEAMS,
  tasks: TASKS.map(buildTask),
};

// Self-check: every reader can open their key and decrypt the task.
for (const task of seed.tasks) {
  for (const key of task.keys) {
    const taskKey = sodium.crypto_box_open_easy(
      fromB64(key.encrypted_key), fromB64(key.key_nonce),
      people[key.wrapped_by].publicKey, people[key.user].privateKey,
    );
    sodium.crypto_aead_xchacha20poly1305_ietf_decrypt(
      null, fromB64(task.ciphertext), '', fromB64(task.nonce), taskKey,
    );
  }
}

const out = path.join(here, 'demo_seed.json');
writeFileSync(out, `${JSON.stringify(seed, null, 2)}\n`);
console.log(`Wrote ${path.relative(process.cwd(), out)}: ${seed.users.length} users, `
  + `${seed.teams.length} teams, ${seed.tasks.length} tasks (all keys verified).`);
