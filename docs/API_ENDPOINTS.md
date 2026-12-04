# NuclearMushroom API Reference

Base URL: `/api/` (served over TLS 1.2+ via Caddy reverse proxy).
Django's built-in `/admin/` panel and public self-registration (`/auth/register`) are intentionally disabled.

All authenticated endpoints require an `Authorization: Bearer <access_token>` header (HS256 JWT signed with a dedicated `JWT_SIGNING_KEY`; access tokens expire in 15 minutes, refresh tokens rotate and blacklist on every refresh).

---

## Complete Endpoint Table

| Method | Endpoint | Access / Role | Throttle | Request Body / Query | Response | How It Works |
| :--- | :--- | :--- | :--- | :--- | :--- | :--- |
| `GET` | `/api/health/` | Public (`AllowAny`) | Default | — | `200` `{ "status": "ok" }` | Lightweight liveness check used by Docker, Caddy, and mobile startup diagnostics. |
| `POST` | `/api/auth/login` | Public (`AllowAny`) | `5/min` | `{ email, auth_secret }` | `200` `{ access, refresh, user, public_key, encrypted_private_key, private_key_nonce }` | Verifies the client-derived `auth_secret` against the Argon2id hash stored in Django (the raw password never leaves the phone). Rejects `is_agent=True` accounts and returns generic `401` errors on failure. If `must_change_password=True`, key fields are `null` and the app forces first-login setup. |
| `POST` | `/api/auth/complete-setup` | Authenticated (`must_change_password=True`) | `10/min` | `{ current_auth_secret, new_auth_secret, public_key, encrypted_private_key, private_key_nonce }` | `200` `{ access, refresh, user }` | Mandatory first-login activation for Admin-provisioned accounts. Verifies the temporary `current_auth_secret`, stores the new Argon2id password hash and the user's device-generated X25519 public key + XChaCha20-Poly1305 encrypted private-key backup, clears `must_change_password`, blacklists all prior refresh tokens, and issues fresh JWTs. |
| `POST` | `/api/auth/change-password` | Activated User or Admin | `10/min` | `{ current_auth_secret, new_auth_secret, encrypted_private_key, private_key_nonce }` | `200` `{ access, refresh, user }` | Post-activation password change. Verifies `current_auth_secret`, updates the password hash and re-encrypted private-key backup **without rotating `public_key`**, so all existing wrapped `TaskKey` rows stay decryptable. Blacklists all prior refresh tokens and returns fresh JWTs. |
| `POST` | `/api/auth/refresh` | Public (valid refresh token) | Default | `{ refresh }` | `200` `{ access, refresh }` | Rotates the refresh token and immediately blacklists the previous refresh token so replay attempts are rejected. |
| `POST` | `/api/auth/logout` | Authenticated | Default | `{ refresh }` | `204 No Content` | Blacklists the provided refresh token (verified to belong to the caller) and records a `LOGOUT` entry in the server `AuditLog`. |
| `GET` | `/api/user/` | Authenticated | Default | — | `200` `{ id, username, email, public_key, role, rank, must_change_password, image_url, team, team_id }` | Returns the authenticated user's non-sensitive profile, delegation rank, role, single team summary (`{ id, name } | null`), and setup state. |
| `GET` | `/api/users/<id>/public-key` | Activated User or Admin | Default | Path param `id` | `200` `{ id, username, public_key, rank, role }` | Returns another activated user's Standard Base64 X25519 public key so the caller can wrap a 256-bit `TaskKey` for them. Returns `409 Conflict` if the target user has not completed E2EE setup yet. |
| `GET` | `/api/admin/users/` | **Admin Only** (Activated) | Default | — | `200` `[ { id, email, username, role, rank, team, must_change_password, has_e2ee_keys, is_active, date_joined }, ... ]` | Lists all human accounts with their role, delegation rank, single team assignment, and E2EE activation status. |
| `POST` | `/api/admin/users/` | **Admin Only** (Activated) | Default | `{ email, username, auth_secret, role, rank, team_id? }` | `201` Admin user object | Provisions a shell account (`must_change_password=True`, E2EE key fields `null`) using an `auth_secret` derived on the Admin's device from a temporary password. The Admin never generates or sees the employee's X25519 private key. Optionally assigns the user to a single team. |
| `PATCH` | `/api/admin/users/<id>/` | **Admin Only** (Activated) | Default | `{ role?, rank?, team_id? }` | `200` Updated admin user object | Updates an account's role, delegation rank (`>= 1`), or atomically reassigns/clears their single team (`team_id: null` removes membership). Blocks self-demotion and demoting the last active Admin. |
| `GET` | `/api/teams/` | Activated User or Admin | Default | — | `200` `[ { id, name, created_by, created_at, members }, ... ]` | Admins see all teams; standard users see only their own team. Each member includes `public_key`, `rank`, `user_role`, and `has_e2ee_keys`. |
| `POST` | `/api/teams/` | **Admin Only** (Activated) | Default | `{ name }` | `201` Team object | Creates a new user group without adding the Admin as a member (enforcing Admin management-only separation and single-team membership). |
| `GET` | `/api/teams/<id>/` | Activated User or Admin | Default | Path param `id` | `200` Team object | Returns a single team with its members. Admins can view any team; standard users get `404` for teams they do not belong to. |
| `POST` | `/api/teams/<id>/members/` | **Admin Only** (Activated) | Default | `{ email \| username, role? }` | `201` Updated team object | Adds a human user to a team. Enforces the DB-level single-team constraint (`unique_user_single_team`); returns `400` if the user already belongs to another team. |
| `GET` | `/api/tasks/` | **Standard User Only** (Activated) | Default | — | `200` `{ tasks: [...], users: [...] }` | Returns only tasks for which the caller holds a `TaskKey` row. Titles and descriptions are returned strictly as `ciphertext` + `nonce` along with the caller's own wrapped `task_key`, delegation chain (`assignments`), and referenced user summaries. |
| `POST` | `/api/tasks/` | **Standard User Only** (Activated) | Default | `{ ciphertext, nonce, start_date, end_date, priority?, status?, assignees?, keys }` | `201` `{ task, users }` | Creates an E2EE task in the creator's team. Validates strict Base64 ciphertext/nonce lengths and requires exactly one wrapped `TaskKey` for the creator plus each activated same-team standard-user assignee. Logs creation/assignments and notifies assignees. |
| `GET` | `/api/tasks/<id>/` | **Standard User Only** (Activated) | Default | Path param `id` | `200` `{ task, users }` | Returns a single encrypted task, the caller's `task_key`, its delegation tree, and referenced users. Returns `404` if the caller has no `TaskKey` for the task. |
| `PATCH` | `/api/tasks/<id>/` | **Standard User Only** (Activated) | Default | `{ ciphertext?, nonce?, start_date?, end_date?, priority?, status? }` | `200` `{ task, users }` | Updates metadata and/or re-encrypted content (ciphertext + nonce must be sent together). Only the creator or an active (`working`) holder can edit. Setting `status="in-review"` notifies the creator; setting `status="done"` records completion and notifies every participant in the delegation chain. |
| `GET` | `/api/users/canDelegate/` | **Standard User Only** (Activated) | Default | Query `?task_id=<id>` | `200` `[ TaskUser, ... ]` | Lists eligible delegation targets in the task's team: active, activated standard users with E2EE keys, strictly higher rank number (`candidate.rank > caller.rank`), who have never held the task. Returns `403` if the caller is not actively holding the task or `delegation_count >= 3`. |
| `POST` | `/api/task/delegate/` | **Standard User Only** (Activated) | Default | `{ task_id, user_ids? \| team_id?, keys }` | `200` `{ task, users }` | Atomically delegates the caller's active slot to one or more users (branching) or an entire team, locked with `SELECT FOR UPDATE`. Enforces max 3 delegations, no loops, activated standard-user targets, and strict rank hierarchy (`assignee.rank > delegator.rank`). Stores one caller-wrapped `TaskKey` per recipient, logs `TASK_DELEGATED`, and notifies recipients. |

> **Note:** Auth endpoints (`/auth/*`, `/user/`, `/users/<id>/public-key`, `/admin/users/*`) are mounted under both `/api/` and the root path `/` for client flexibility.

---

## Role & Activation Access Matrix

| Caller State | `/auth/login`, `/auth/refresh` | `/auth/complete-setup`, `/user/`, `/auth/logout` | `/admin/users/*`, `POST /teams/`, `POST /teams/<id>/members/` | `/tasks/*`, `/task/delegate/`, `/users/canDelegate/` |
| :--- | :---: | :---: | :---: | :---: |
| **Unauthenticated** | Allowed | `401` | `401` | `401` |
| **Pending Setup** (`must_change_password=True` or no E2EE keys) | Allowed | Allowed | `403` (`setup_required`) | `403` (`setup_required`) |
| **Admin** (Activated) | Allowed | Allowed | **Allowed** | `403 Forbidden` (logged as `ACCESS_DENIED`) |
| **Standard User** (Activated) | Allowed | Allowed | `403 Forbidden` (logged as `ACCESS_DENIED`) | **Allowed** |

---

## Security & Cryptographic Guarantees

1. **Zero-Knowledge Password Split (Client-Side Argon2id + BLAKE2b KDF):**
   - Email is normalized (`trim().toLowerCase()`) and hashed with BLAKE2b-128 as the deterministic salt.
   - `master_key = Argon2id(password, salt, INTERACTIVE)` derives two 256-bit subkeys via libsodium KDF (`ctx="TASKAUTH"`):
     - Subkey 1 (`backup_key`): stays strictly on the device to encrypt/decrypt the user's X25519 private key backup (`XChaCha20-Poly1305`).
     - Subkey 2 (`auth_secret`): sent to Django over TLS and hashed again server-side with Argon2id.
2. **End-to-End Task Encryption (>= 128-bit Security):**
   - Each task gets a random 256-bit symmetric `task_key` encrypting `{ title, description }` via `XChaCha20-Poly1305`.
   - `task_key` is individually wrapped for each participant via `crypto_box` (X25519 + XSalsa20-Poly1305) using the sender's private key and recipient's public key.
   - Changing a password re-encrypts the existing X25519 private key under the new `backup_key` with a fresh 24-byte nonce—keys are never rotated, so historical tasks remain decryptable.
3. **Dual-Side Tamper-Evident Auditing:**
   - **Server:** `accounts.AuditLog` chains every event (`LOGIN_SUCCESS`, `LOGIN_FAILED`, `LOGOUT`, `ACCESS_DENIED`, `USER_PROVISIONED`, `USER_UPDATED`, `PASSWORD_CHANGED`, `TEAM_CREATED`, `TASK_DELEGATED`, etc.) via SHA-256 (`entry_hash = SHA256(prev_hash || canonical_payload)`), verifiable live with `python manage.py verify_audit_chain`.
   - **Client:** `localAuditLogger` persists security events locally inside an `expo-sqlite` **SQLCipher**-encrypted database whose 256-bit key is stored strictly in `expo-secure-store`.
