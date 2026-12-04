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

// `rank` is seniority (User.rank): 1 is the most senior. A task can only be delegated
// to someone with a strictly bigger rank number, so chains always go down the ranks.
const USERS = [
  { email: 'alice@example.com', username: 'alice', rank: 1 },
  { email: 'dave@example.com', username: 'dave', rank: 2 },
  { email: 'erin@example.com', username: 'erin', rank: 3 },
  { email: 'grace@example.com', username: 'grace', rank: 3 },
  { email: 'bob@example.com', username: 'bob', rank: 4 },
  { email: 'kevin@example.com', username: 'kevin', rank: 5 },
  { email: 'carol@example.com', username: 'carol', rank: 6 },
  { email: 'laura@example.com', username: 'laura', rank: 7 },
  { email: 'ivan@example.com', username: 'ivan', rank: 8 },
  { email: 'nina@example.com', username: 'nina', rank: 8 },
  { email: 'frank@example.com', username: 'frank', rank: 10 },
  { email: 'heidi@example.com', username: 'heidi', rank: 11 },
  { email: 'peggy@example.com', username: 'peggy', rank: 12 },
  { email: 'victor@example.com', username: 'victor', rank: 12 },
  { email: 'judy@example.com', username: 'judy', rank: 13 },
  { email: 'mike@example.com', username: 'mike', rank: 14 },
  { email: 'sybil@example.com', username: 'sybil', rank: 15 },
  // In no team yet: an admin can add him to one.
  { email: 'oscar@example.com', username: 'oscar', rank: 16 },
];

// Every user is in at most one team. Members are [username, team role]: the owner is
// 1, then 2 = team lead and 3..6 = member 1..4 (TeamMembership.Role).
const TEAMS = [
  { name: 'Platform', owner: 'alice', members: [['bob', 2], ['laura', 3], ['frank', 4], ['mike', 5]] },
  { name: 'Security', owner: 'dave', members: [['kevin', 2], ['heidi', 3]] },
  { name: 'Design', owner: 'erin', members: [['ivan', 2], ['judy', 3]] },
  { name: 'Mobile', owner: 'grace', members: [['nina', 2], ['victor', 3]] },
  { name: 'QA Squad', owner: 'carol', members: [['peggy', 2], ['sybil', 3]] },
];

// `start` / `end`: days from the day you seed (negative = past). `end` is the deadline.
// `assign`: people from the task's team given it at creation (none: the creator keeps it).
// `delegate`: hand-offs in order, each one delegation (max 3).
//   `to`: a person from the task's team, or a list of them (a branch).
//   `group`: every member of that team, which can be any team (they get a group slot;
//   whoever holds a slot can only pass it to one person from the task's team).
// `started_by`: who moved it to In progress (default: the newest holder).
// `edited_by`: someone who edited the title/description (an "updated" event).
// `review_by`: who asked for review (notifies the owner). `done_by`: who completed it
//   (notifies everyone in its chain).
const TASKS = [
  // ---- Platform: alice 1, bob 4, laura 7, frank 10, mike 14 -----------------
  {
    // The brief's example through a group: alice -> bob -> QA Squad, then carol -> laura.
    title: 'Harden the TLS setup for the demo',
    description: 'Check Caddy serves TLS 1.3 only on 443 and the app trusts only the local root certificate.',
    team: 'Platform', by: 'alice', priority: 'high', status: 'in-progress', start: -2, end: 3,
    assign: ['bob'],
    delegate: [{ from: 'bob', group: 'QA Squad' }, { from: 'carol', to: 'laura' }],
    started_by: 'peggy',
  },
  {
    title: 'Prepare the presentation deck',
    description: 'Ten slides: problem, architecture, E2EE, delegation rules, live demo, audit logs.',
    team: 'Platform', by: 'alice', priority: 'high', status: 'in-progress', start: -1, end: 1,
    assign: ['bob'],
    delegate: [{ from: 'bob', to: ['laura', 'frank'] }, { from: 'frank', to: 'mike' }],
    edited_by: 'alice',
  },
  {
    // Uses all 3 delegations, so it can't be handed off again.
    title: 'Rotate the JWT signing key',
    description: 'Generate a new 256-bit key, update .env and confirm old tokens are rejected.',
    team: 'Platform', by: 'alice', priority: 'high', status: 'in-progress', start: -1, end: 4,
    assign: ['bob'],
    delegate: [{ from: 'bob', to: 'laura' }, { from: 'laura', to: 'frank' }, { from: 'frank', to: 'mike' }],
  },
  {
    title: 'Write the audit log tamper demo',
    description: 'Show the hash chain breaking when one row is edited, then recovering.',
    team: 'Platform', by: 'bob', priority: 'medium', status: 'done', start: -5, end: -1,
    assign: ['laura'],
    delegate: [{ from: 'laura', to: 'frank' }],
    done_by: 'frank',
  },
  {
    // Done deep in a branch: everyone up the chain gets a "completed" notification.
    title: 'Move SQLite to WAL mode',
    description: 'Enable WAL, keep the database on the Docker volume and test two writers at once.',
    team: 'Platform', by: 'alice', priority: 'medium', status: 'done', start: -9, end: -6,
    assign: ['laura'],
    delegate: [{ from: 'laura', to: ['frank', 'mike'] }],
    done_by: 'frank',
  },
  {
    title: 'Write API docs for task delegation',
    description: 'Document POST /task/delegate/ and GET /users/canDelegate/ with example requests.',
    team: 'Platform', by: 'bob', priority: 'low', status: 'in-review', start: -4, end: 0,
    assign: ['frank'],
    delegate: [{ from: 'frank', to: 'mike' }],
    review_by: 'mike',
  },
  {
    title: 'Onboard oscar',
    description: 'Ask an admin to add oscar@example.com to Platform, then walk him through the app.',
    team: 'Platform', by: 'alice', priority: 'medium', status: 'todo', start: 0, end: 1,
    assign: ['bob'],
  },
  {
    title: 'Add health checks to docker compose',
    description: 'Caddy should wait until Django answers /api/health/ before taking traffic.',
    team: 'Platform', by: 'laura', priority: 'medium', status: 'todo', start: 0, end: 2,
    assign: ['mike'],
  },
  {
    title: 'Record the 3-minute pitch video',
    description: 'Log in, create a task, delegate it twice, complete it, show the notifications.',
    team: 'Platform', by: 'alice', priority: 'low', status: 'todo', start: 1, end: 5,
    assign: ['frank'],
  },
  {
    title: 'Plan the next sprint',
    description: 'Collect feedback from the judges and pick the three biggest improvements.',
    team: 'Platform', by: 'alice', priority: 'low', status: 'todo', start: 14, end: 20,
  },

  // ---- Security: dave 2, kevin 5, heidi 11 -----------------------------------
  {
    // Handed to another team as a group, then one of them passes their slot back.
    title: 'Security sign-off before the demo',
    description: 'Every screen that shows task content must have been reviewed by design and security.',
    team: 'Security', by: 'dave', priority: 'high', status: 'in-progress', start: -3, end: 1,
    delegate: [{ from: 'dave', group: 'Design' }, { from: 'ivan', to: 'heidi' }],
  },
  {
    title: 'Review the E2EE crypto module',
    description: 'XChaCha20-Poly1305 for content, X25519 key wrapping, Argon2id for the password.',
    team: 'Security', by: 'dave', priority: 'high', status: 'done', start: -10, end: -7,
    assign: ['kevin'],
    delegate: [{ from: 'kevin', to: 'heidi' }],
    done_by: 'heidi',
  },
  {
    // The creator kept it, then passed it on: the chain starts at the owner's own step.
    title: 'Threat model the key backup flow',
    description: 'What an attacker with the database, but not the password, can and cannot learn.',
    team: 'Security', by: 'kevin', priority: 'medium', status: 'in-progress', start: -6, end: 2,
    delegate: [{ from: 'kevin', to: 'heidi' }],
  },
  {
    // Two people at once from the start: the chain branches at the owner.
    title: 'Pen-test refresh token rotation',
    description: 'Replay an old refresh token after rotation; the whole family must be revoked.',
    team: 'Security', by: 'dave', priority: 'high', status: 'todo', start: 2, end: 6,
    assign: ['kevin', 'heidi'],
  },
  {
    title: 'Rate-limit the login endpoint',
    description: 'Five failed logins per minute per IP, then 429 with Retry-After.',
    team: 'Security', by: 'kevin', priority: 'high', status: 'todo', start: 1, end: 3,
    assign: ['heidi'],
  },
  {
    // Overdue and not started.
    title: 'Renew the demo certificate',
    description: "Caddy's local CA expires soon; export the new root and rebuild the app.",
    team: 'Security', by: 'dave', priority: 'medium', status: 'todo', start: -6, end: -2,
    assign: ['heidi'],
  },

  // ---- QA Squad: carol 6, peggy 12, sybil 15 ----------------------------------
  {
    title: 'Load-test the delegate endpoint',
    description: '200 parallel hand-offs of one task: the 3-delegation limit must never be passed.',
    team: 'QA Squad', by: 'carol', priority: 'high', status: 'in-review', start: -3, end: 1,
    assign: ['peggy'],
    delegate: [{ from: 'peggy', to: 'sybil' }],
    review_by: 'sybil',
  },
  {
    title: 'Fix the flaky login test',
    description: 'The refresh-rotation test fails about once in ten runs on CI.',
    team: 'QA Squad', by: 'carol', priority: 'high', status: 'in-progress', start: -4, end: -1,
    assign: ['sybil'],
  },
  {
    title: 'Regression tests for the delegation rules',
    description: 'No loops, nobody receives a task twice, max 3 delegations, ranks respected.',
    team: 'QA Squad', by: 'carol', priority: 'medium', status: 'in-progress', start: -2, end: 2,
    delegate: [{ from: 'carol', to: 'peggy' }, { from: 'peggy', to: 'sybil' }],
  },

  // ---- Mobile: grace 3, nina 8, victor 12 ------------------------------------
  {
    // A whole other team did it: QA Squad got it as a group and peggy finished it.
    title: 'Test the Android build on three devices',
    description: 'Pixel, Samsung and an old Android 10 phone: login, delegate, notifications.',
    team: 'Mobile', by: 'grace', priority: 'medium', status: 'done', start: -7, end: -2,
    delegate: [{ from: 'grace', group: 'QA Squad' }],
    done_by: 'peggy',
  },
  {
    title: 'Encrypt the local database',
    description: 'SQLCipher with a key kept in the Android Keystore; never written to disk in clear.',
    team: 'Mobile', by: 'grace', priority: 'high', status: 'in-progress', start: -2, end: 5,
    assign: ['nina'],
    delegate: [{ from: 'nina', to: 'victor' }],
  },
  {
    title: 'Build the notifications screen',
    description: 'List assigned, review and completed notifications; mark them read on open.',
    team: 'Mobile', by: 'grace', priority: 'medium', status: 'done', start: -8, end: -3,
    assign: ['nina', 'victor'],
    done_by: 'victor',
  },
  {
    // Kept and finished by its creator: a one-person chain.
    title: 'Android back button closes drawers',
    description: 'The delegate drawer should close on back instead of leaving the task page.',
    team: 'Mobile', by: 'nina', priority: 'low', status: 'done', start: -3, end: -2,
    done_by: 'nina',
  },
  {
    title: 'Offline queue for task edits',
    description: 'Keep encrypted edits made offline and send them when the connection is back.',
    team: 'Mobile', by: 'nina', priority: 'medium', status: 'todo', start: 3, end: 10,
    assign: ['victor'],
  },
  {
    title: 'Accessibility pass on Android',
    description: 'TalkBack labels on every button, 48dp touch targets, contrast in dark mode.',
    team: 'Mobile', by: 'grace', priority: 'medium', status: 'todo', start: 10, end: 24,
    assign: ['nina', 'victor'],
  },

  // ---- Design: erin 3, ivan 8, judy 13 ----------------------------------------
  {
    title: 'Design the delegation chain card',
    description: 'Draw who handed the task to whom above each card, with branches for groups.',
    team: 'Design', by: 'erin', priority: 'medium', status: 'in-review', start: -3, end: 2,
    assign: ['ivan', 'judy'],
    review_by: 'ivan',
  },
  {
    title: 'Dark mode contrast audit',
    description: 'Every text and icon color must pass WCAG AA on both surfaces.',
    team: 'Design', by: 'erin', priority: 'medium', status: 'in-progress', start: -1, end: 3,
    assign: ['ivan'],
    delegate: [{ from: 'ivan', to: 'judy' }],
  },
  {
    title: 'Usability test with five students',
    description: 'Can they delegate a task and find who completed it, without help?',
    team: 'Design', by: 'ivan', priority: 'low', status: 'todo', start: 4, end: 12,
    assign: ['judy'],
  },
  {
    title: 'Icon set for task priorities',
    description: 'High, medium and low, readable at 16px in both themes.',
    team: 'Design', by: 'erin', priority: 'low', status: 'done', start: -12, end: -9,
    assign: ['judy'],
    done_by: 'judy',
  },
  {
    // Kept private by its creator.
    title: 'Order pizza for the night shift',
    description: 'Two vegetarian, one pepperoni. Nobody else needs to see this one.',
    team: 'Design', by: 'judy', priority: 'low', status: 'todo', start: 0, end: 0,
  },
];

// Notifications older than this are already read; newer ones show as unread.
const UNREAD_WITHIN_HOURS = 36;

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

const MAX_DELEGATIONS = 3;
const people = Object.fromEntries(USERS.map((u) => [u.username, makeUser(u)]));
const rank = Object.fromEntries(USERS.map((u) => [u.username, u.rank]));
const teamMembers = Object.fromEntries(
  TEAMS.map((t) => [t.name, [t.owner, ...t.members.map(([username]) => username)]]),
);
// Same as the database: a user can be in one team only (unique_user_single_team).
const teamOf = {};
for (const [team, members] of Object.entries(teamMembers)) {
  for (const username of members) {
    if (!(username in rank)) throw new Error(`${team}: no user ${username}`);
    if (teamOf[username]) throw new Error(`${username} is in ${teamOf[username]} and ${team}`);
    teamOf[username] = team;
  }
}

/**
 * When the task was created, in hours from the moment you seed (negative = past), and
 * by when its story has played out. Its events are spread evenly between the two.
 */
function storyWindow(spec) {
  const created = spec.start <= 0 ? -(-spec.start * 24 + 30) : -20;
  // A finished task finished before its deadline; anything else ends a little before now.
  const last = spec.status === 'done' && spec.end < 0 ? spec.end * 24 + 6 : -0.5;
  return { created, last: Math.max(last, created + 1) };
}

function buildTask(spec) {
  const fail = (message) => { throw new Error(`${spec.title}: ${message}`); };
  const members = teamMembers[spec.team] ?? fail(`no team ${spec.team}`);
  if (!members.includes(spec.by)) fail(`${spec.by} is not in ${spec.team}`);
  if ((spec.delegate ?? []).length > MAX_DELEGATIONS) fail(`more than ${MAX_DELEGATIONS} delegations`);

  const taskKey = sodium.randombytes_buf(32);
  const nonce = sodium.randombytes_buf(24);
  const content = JSON.stringify({ title: spec.title, description: spec.description });
  const ciphertext = sodium.crypto_aead_xchacha20poly1305_ietf_encrypt(content, '', null, nonce, taskKey);

  // One tick per event after creation: assignment, each delegation, start, edit, review, done.
  const isStarted = ['in-progress', 'in-review', 'done'].includes(spec.status);
  const ticks = 1 + (spec.delegate ?? []).length + (isStarted ? 1 : 0)
    + (spec.edited_by ? 1 : 0) + (spec.review_by ? 1 : 0) + (spec.done_by ? 1 : 0);
  const window = storyWindow(spec);
  const step = (window.last - window.created) / ticks;
  let clock = window.created;
  const at = () => Number(clock.toFixed(2));
  const tick = () => { clock += step; return at(); };

  const keys = [];
  const assignments = [];
  const logs = [];
  const notifications = [];
  const holder = {}; // username -> index of their assignment row
  const giveKey = (from, to) =>
    keys.push({ user: to, wrapped_by: from, ...wrapKey(taskKey, people[from], people[to]) });

  // `group`: the team `to` gets the task through as a group member, if any.
  const addAssignment = (from, to, parent, viaTeam, event, when, group = null) => {
    if (to in holder || to === spec.by) fail(`${to} already had this task`);
    // People are picked from the task's team; a group can be any team.
    if (!group && !members.includes(to)) fail(`${to} is not in ${spec.team}`);
    // Same rule as POST /task/delegate/: only to a strictly bigger rank number.
    if (event === 'delegated' && rank[to] <= rank[from]) {
      fail(`${from} (rank ${rank[from]}) can't delegate to ${to} (rank ${rank[to]})`);
    }
    holder[to] = assignments.length;
    assignments.push({
      assigned_by: from, assignee: to, parent, via_team: viaTeam, state: 'working', at_hours: when,
    });
    giveKey(from, to);
    logs.push({
      actor: from, event, target_user: to, details: viaTeam ? { via_team: viaTeam } : {}, at_hours: when,
    });
    notifications.push({ user: to, type: 'assigned', actor: from, at_hours: when });
  };

  giveKey(spec.by, spec.by);
  logs.push({ actor: spec.by, event: 'created', target_user: null, details: {}, at_hours: at() });
  const createdAt = at();
  if (spec.assign?.length) {
    const when = tick();
    for (const to of spec.assign) addAssignment(spec.by, to, null, null, 'assigned', when);
  } else {
    // Kept for themselves: the creator holds it (a root row with no assigner).
    tick();
    holder[spec.by] = assignments.length;
    assignments.push({
      assigned_by: null, assignee: spec.by, parent: null, via_team: null, state: 'working', at_hours: createdAt,
    });
  }

  for (const hop of spec.delegate ?? []) {
    const parent = holder[hop.from];
    if (parent === undefined || assignments[parent].state === 'delegated') {
      fail(`${hop.from} doesn't hold the task`);
    }
    // A group member hands off their slot, so the new row keeps the group.
    const inherited = assignments[parent].via_team;
    if (inherited && (hop.group || [hop.to].flat().length !== 1)) {
      fail('a group slot goes to one person only');
    }
    assignments[parent].state = 'delegated';
    const when = tick();
    const targets = hop.group
      ? (teamMembers[hop.group] ?? fail(`no group ${hop.group}`))
      : [hop.to].flat();
    for (const to of targets) {
      addAssignment(hop.from, to, parent, hop.group ?? inherited, 'delegated', when, hop.group ?? null);
    }
  }

  const working = assignments.filter((a) => a.state === 'working').map((a) => a.assignee);
  const mustHold = (who, what) => {
    if (!working.includes(who)) fail(`${who} can't ${what}: they don't hold the task`);
  };
  if (isStarted) {
    const startedBy = spec.started_by ?? working[working.length - 1];
    mustHold(startedBy, 'start it');
    logs.push({ actor: startedBy, event: 'started', target_user: null, details: {}, at_hours: tick() });
  }
  if (spec.edited_by) {
    logs.push({
      actor: spec.edited_by, event: 'updated', target_user: null, details: { fields: ['content'] }, at_hours: tick(),
    });
  }
  if (spec.review_by) {
    mustHold(spec.review_by, 'ask for review');
    const when = tick();
    logs.push({ actor: spec.review_by, event: 'review-requested', target_user: null, details: {}, at_hours: when });
    if (spec.review_by !== spec.by) {
      notifications.push({ user: spec.by, type: 'review-requested', actor: spec.review_by, at_hours: when });
    }
  }
  let completedAt = null;
  if (spec.done_by) {
    if (spec.status !== 'done') fail('done_by needs status done');
    mustHold(spec.done_by, 'complete it');
    completedAt = tick();
    logs.push({ actor: spec.done_by, event: 'completed', target_user: null, details: {}, at_hours: completedAt });
    // Everyone involved hears about it, except the person who finished it.
    const involved = new Set([spec.by, ...assignments.flatMap((a) => [a.assigned_by, a.assignee])]);
    involved.delete(null);
    involved.delete(spec.done_by);
    for (const user of involved) {
      notifications.push({ user, type: 'completed', actor: spec.done_by, at_hours: completedAt });
    }
  } else if (spec.status === 'done') {
    fail('status done needs done_by');
  }

  for (const n of notifications) n.is_read = n.at_hours < -UNREAD_WITHIN_HOURS;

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
    completed_at_hours: completedAt,
    created_at_hours: createdAt,
    delegation_count: (spec.delegate ?? []).length,
    keys,
    assignments,
    logs,
    notifications,
  };
}

const seed = {
  format: 2,
  note: 'Generated by generate_demo_seed.mjs. Task titles and descriptions are encrypted; '
    + 'log in from the app to read them. Dates are offsets in days, and *_hours / at_hours '
    + 'offsets in hours, from the moment you seed.',
  users: Object.values(people).map((p) => p.record),
  teams: TEAMS.map((t) => ({
    name: t.name,
    owner: t.owner,
    members: t.members.map(([user, role]) => ({ user, role })),
  })),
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
