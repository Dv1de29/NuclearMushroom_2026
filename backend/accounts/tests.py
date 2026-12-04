import base64
import io
import json
import os
from datetime import date

import jwt
from django.conf import settings
from django.contrib.auth import get_user_model
from django.core.cache import cache
from django.core.management import call_command
from django.core.management.base import CommandError
from django.db import IntegrityError, transaction
from django.test import override_settings
from rest_framework import serializers as drf_serializers
from rest_framework.test import APITestCase

from api.models import (
    Notification,
    Task,
    TaskAssignment,
    TaskKey,
    TaskLog,
    Team,
    TeamMembership,
)

from .audit import (
    GENESIS_HASH,
    compute_audit_entry_hash,
    log_audit_event,
    verify_audit_chain,
)
from .crypto import derive_auth_secret
from .models import AuditLog, User as AccountsUser
from .validators import (
    validate_task_ciphertext,
    validate_task_nonce,
    validate_wrapped_task_key,
    validate_wrapped_task_key_nonce,
)

User = get_user_model()

# Cross-language test vector verified identically in `nuclearMushroom/tests/auth.test.mjs`.
SEED_ADMIN_VECTOR_EMAIL = '  Admin@Example.COM '
SEED_ADMIN_VECTOR_PASSWORD = 'TempAdminPass2026!'
SEED_ADMIN_VECTOR_AUTH_SECRET = 'b1ZIsKA+MxbRduEKQtTV6smt6i+CAUrq5bco0O7Rt+Q='


def _b64(length: int, fill_byte: int | None = None) -> str:
    raw = bytes([fill_byte]) * length if fill_byte is not None else os.urandom(length)
    return base64.b64encode(raw).decode('ascii')


def _create_activated_user(
    *,
    email: str,
    username: str,
    auth_secret: str | None = None,
    role: str = AccountsUser.Role.USER,
    rank: int = 1,
    fill: int = 0x10,
    is_active: bool = True,
    is_agent: bool = False,
    owner=None,
):
    secret = auth_secret or _b64(32, fill)
    user = User.objects.create_user(
        email=email,
        username=username,
        password=secret,
        role=role,
        rank=rank,
        must_change_password=False,
        public_key=_b64(32, (fill + 1) % 256),
        encrypted_private_key=_b64(48, (fill + 2) % 256),
        private_key_nonce=_b64(24, (fill + 3) % 256),
        is_active=is_active,
        is_agent=is_agent,
        owner=owner,
    )
    return user, secret


class AccountsRBACAndAuthTestCase(APITestCase):
    def setUp(self):
        super().setUp()
        cache.clear()
        self.admin, self.admin_secret = _create_activated_user(
            email='rootadmin@example.com',
            username='rootadmin',
            role=AccountsUser.Role.ADMIN,
            rank=1,
            fill=0x05,
        )

    def tearDown(self):
        cache.clear()
        super().tearDown()

    def _login(self, email: str, auth_secret: str, **extra):
        return self.client.post(
            '/auth/login',
            {'email': email, 'auth_secret': auth_secret},
            format='json',
            **extra,
        )

    def test_django_admin_and_public_register_routes_are_disabled(self):
        self.assertEqual(self.client.get('/admin/').status_code, 404)
        self.assertEqual(self.client.post('/auth/register', {}, format='json').status_code, 404)
        self.assertEqual(self.client.post('/api/auth/register', {}, format='json').status_code, 404)

    def test_health_endpoint_is_public_and_does_not_pollute_audit_log(self):
        res = self.client.get(
            '/api/health/',
            HTTP_X_FORWARDED_PROTO='https',
            HTTP_AUTHORIZATION='Bearer stale-invalid-token',
        )
        self.assertEqual(res.status_code, 200)
        self.assertEqual(res.json(), {'status': 'ok'})
        self.assertEqual(AuditLog.objects.count(), 0)

    def test_sqlite_wal_and_caddy_proxy_settings_are_configured(self):
        db_options = settings.DATABASES['default']['OPTIONS']
        self.assertIn('journal_mode=WAL', db_options.get('init_command', ''))
        self.assertEqual(db_options.get('transaction_mode'), 'IMMEDIATE')
        self.assertEqual(
            settings.SECURE_PROXY_SSL_HEADER,
            ('HTTP_X_FORWARDED_PROTO', 'https'),
        )
        self.assertEqual(settings.REST_FRAMEWORK['NUM_PROXIES'], 1)

    def test_user_model_constraints_rank_gte_1_and_e2ee_keys_all_or_none(self):
        with self.assertRaises(IntegrityError), transaction.atomic():
            User.objects.create_user(
                email='zerorank@example.com',
                username='zerorank',
                password=_b64(32, 0x11),
                rank=0,
            )

        with self.assertRaises(IntegrityError), transaction.atomic():
            User.objects.create_user(
                email='partialkeys@example.com',
                username='partialkeys',
                password=_b64(32, 0x12),
                public_key=_b64(32, 0x22),
                encrypted_private_key=None,
                private_key_nonce=None,
            )

    def test_seed_admin_command_creates_unactivated_admin_with_cross_language_crypto_parity(self):
        self.assertEqual(
            derive_auth_secret(SEED_ADMIN_VECTOR_EMAIL, SEED_ADMIN_VECTOR_PASSWORD),
            SEED_ADMIN_VECTOR_AUTH_SECRET,
        )

        out = io.StringIO()
        call_command(
            'seed_admin',
            email=SEED_ADMIN_VECTOR_EMAIL,
            username='firstadmin',
            password=SEED_ADMIN_VECTOR_PASSWORD,
            stdout=out,
        )
        self.assertIn('Seeded unactivated Admin', out.getvalue())

        seeded = User.objects.get(email='admin@example.com')
        self.assertEqual(seeded.role, AccountsUser.Role.ADMIN)
        self.assertEqual(seeded.rank, 1)
        self.assertTrue(seeded.must_change_password)
        self.assertIsNone(seeded.public_key)
        self.assertIsNone(seeded.encrypted_private_key)
        self.assertIsNone(seeded.private_key_nonce)
        self.assertTrue(seeded.password.startswith('argon2$'))
        self.assertTrue(seeded.check_password(SEED_ADMIN_VECTOR_AUTH_SECRET))

        # Idempotent on repeated run
        out2 = io.StringIO()
        call_command(
            'seed_admin',
            email='admin@example.com',
            username='firstadmin',
            password=SEED_ADMIN_VECTOR_PASSWORD,
            stdout=out2,
        )
        self.assertIn('already exists', out2.getvalue())

        # Can log in with client-derived auth_secret vector and receives setup flag + null keys
        login_res = self._login('admin@example.com', SEED_ADMIN_VECTOR_AUTH_SECRET)
        self.assertEqual(login_res.status_code, 200)
        body = login_res.json()
        self.assertTrue(body['user']['must_change_password'])
        self.assertEqual(body['user']['role'], 'admin')
        self.assertIsNone(body['public_key'])
        self.assertIsNone(body['encrypted_private_key'])
        self.assertIsNone(body['private_key_nonce'])

    def test_admin_provision_then_deferred_e2ee_complete_setup_lifecycle(self):
        admin_login = self._login(self.admin.email, self.admin_secret).json()
        admin_auth = {'HTTP_AUTHORIZATION': f"Bearer {admin_login['access']}"}

        # Admin creates team first
        team_res = self.client.post('/api/teams/', {'name': 'Security'}, format='json', **admin_auth)
        self.assertEqual(team_res.status_code, 201)
        team_id = team_res.json()['id']

        # Admin provisions shell employee account (temp auth_secret only, no E2EE keys)
        temp_secret = _b64(32, 0x31)
        prov_res = self.client.post(
            '/api/admin/users/',
            {
                'email': '  Alice.Emp@Example.COM ',
                'username': 'alice_emp',
                'auth_secret': temp_secret,
                'role': 'user',
                'rank': 2,
                'team_id': team_id,
            },
            format='json',
            REMOTE_ADDR='172.18.0.2',
            HTTP_X_FORWARDED_FOR='10.0.0.99, 203.0.113.10',
            **admin_auth,
        )
        self.assertEqual(prov_res.status_code, 201, prov_res.content)
        prov_data = prov_res.json()
        self.assertEqual(prov_data['email'], 'alice.emp@example.com')
        self.assertEqual(prov_data['role'], 'user')
        self.assertEqual(prov_data['rank'], 2)
        self.assertEqual(prov_data['team'], {'id': team_id, 'name': 'Security'})
        self.assertTrue(prov_data['must_change_password'])
        self.assertFalse(prov_data['has_e2ee_keys'])

        # Duplicate normalized email rejected
        dup_res = self.client.post(
            '/api/admin/users/',
            {
                'email': 'ALICE.EMP@example.com',
                'username': 'alice_dup',
                'auth_secret': temp_secret,
                'role': 'user',
                'rank': 2,
            },
            format='json',
            **admin_auth,
        )
        self.assertEqual(dup_res.status_code, 400)

        # Target user public key returns 409 Conflict before activation
        pk_before = self.client.get(
            f"/api/users/{prov_data['id']}/public-key",
            **admin_auth,
        )
        self.assertEqual(pk_before.status_code, 409)

        # Provisioned user logs in with temp password
        first_login = self._login('alice.emp@example.com', temp_secret)
        self.assertEqual(first_login.status_code, 200)
        first_body = first_login.json()
        self.assertTrue(first_body['user']['must_change_password'])
        self.assertIsNone(first_body['public_key'])
        self.assertIsNone(first_body['encrypted_private_key'])
        self.assertIsNone(first_body['private_key_nonce'])
        old_refresh = first_body['refresh']
        alice_auth = {'HTTP_AUTHORIZATION': f"Bearer {first_body['access']}"}

        # Unactivated user is blocked from normal endpoints with 403 + code=setup_required
        for path in ('/api/tasks/', '/api/teams/', f'/api/users/{self.admin.id}/public-key'):
            blocked = self.client.get(path, **alice_auth)
            self.assertEqual(blocked.status_code, 403, path)
            self.assertEqual(blocked.json().get('code'), 'setup_required', path)

        # Unactivated user CAN still read /user/
        me_res = self.client.get('/api/user/', **alice_auth)
        self.assertEqual(me_res.status_code, 200)
        self.assertTrue(me_res.json()['must_change_password'])

        # Reject reusing same temp auth_secret on complete-setup
        new_secret = _b64(32, 0x71)
        new_pub = _b64(32, 0x72)
        new_enc_priv = _b64(48, 0x73)
        new_nonce = _b64(24, 0x74)
        same_res = self.client.post(
            '/api/auth/complete-setup',
            {
                'current_auth_secret': temp_secret,
                'new_auth_secret': temp_secret,
                'public_key': new_pub,
                'encrypted_private_key': new_enc_priv,
                'private_key_nonce': new_nonce,
            },
            format='json',
            **alice_auth,
        )
        self.assertEqual(same_res.status_code, 400)

        # Reject wrong current_auth_secret
        wrong_cur = self.client.post(
            '/api/auth/complete-setup',
            {
                'current_auth_secret': _b64(32, 0x99),
                'new_auth_secret': new_secret,
                'public_key': new_pub,
                'encrypted_private_key': new_enc_priv,
                'private_key_nonce': new_nonce,
            },
            format='json',
            **alice_auth,
        )
        self.assertEqual(wrong_cur.status_code, 400)

        # Complete setup with valid new password + device-generated E2EE keys
        setup_res = self.client.post(
            '/api/auth/complete-setup',
            {
                'current_auth_secret': temp_secret,
                'new_auth_secret': new_secret,
                'public_key': new_pub,
                'encrypted_private_key': new_enc_priv,
                'private_key_nonce': new_nonce,
            },
            format='json',
            **alice_auth,
        )
        self.assertEqual(setup_res.status_code, 200, setup_res.content)
        setup_body = setup_res.json()
        self.assertFalse(setup_body['user']['must_change_password'])
        self.assertEqual(setup_body['user']['public_key'], new_pub)
        self.assertNotEqual(setup_body['refresh'], old_refresh)

        # Old refresh token was blacklisted
        self.assertEqual(
            self.client.post('/api/auth/refresh', {'refresh': old_refresh}, format='json').status_code,
            401,
        )

        # Calling complete-setup again returns 400
        alice_new_auth = {'HTTP_AUTHORIZATION': f"Bearer {setup_body['access']}"}
        again_res = self.client.post(
            '/api/auth/complete-setup',
            {
                'current_auth_secret': new_secret,
                'new_auth_secret': _b64(32, 0x81),
                'public_key': new_pub,
                'encrypted_private_key': new_enc_priv,
                'private_key_nonce': new_nonce,
            },
            format='json',
            **alice_new_auth,
        )
        self.assertEqual(again_res.status_code, 400)

        # Now activated user can access /tasks/ and /users/<id>/public-key
        self.assertEqual(self.client.get('/api/tasks/', **alice_new_auth).status_code, 200)
        pk_after = self.client.get(f"/api/users/{prov_data['id']}/public-key", **admin_auth)
        self.assertEqual(pk_after.status_code, 200)
        self.assertEqual(pk_after.json()['public_key'], new_pub)
        self.assertEqual(pk_after.json()['rank'], 2)
        self.assertEqual(pk_after.json()['role'], 'user')

        # AuditLog contains USER_PROVISIONED, PASSWORD_CHANGED, KEY_SET with intact chain and zero secret leaks
        actions = list(AuditLog.objects.order_by('id').values_list('action', flat=True))
        self.assertIn(AuditLog.Action.USER_PROVISIONED, actions)
        self.assertIn(AuditLog.Action.PASSWORD_CHANGED, actions)
        self.assertIn(AuditLog.Action.KEY_SET, actions)
        self.assertTrue(verify_audit_chain())
        for entry in AuditLog.objects.all():
            serialized = json.dumps(entry.details)
            for secret in (temp_secret, new_secret, new_enc_priv, new_nonce, old_refresh):
                self.assertNotIn(secret, serialized)

    def test_profile_change_password_keeps_public_key_and_revokes_prior_refresh_tokens(self):
        user, old_secret = _create_activated_user(
            email='carol@example.com',
            username='carol',
            role=AccountsUser.Role.USER,
            rank=2,
            fill=0x20,
        )
        original_public_key = user.public_key

        login_body = self._login('carol@example.com', old_secret).json()
        old_refresh = login_body['refresh']
        headers = {'HTTP_AUTHORIZATION': f"Bearer {login_body['access']}"}

        new_secret = _b64(32, 0x61)
        new_enc_priv = _b64(48, 0x62)
        new_nonce = _b64(24, 0x63)

        # Same password rejected
        same_res = self.client.post(
            '/api/auth/change-password',
            {
                'current_auth_secret': old_secret,
                'new_auth_secret': old_secret,
                'encrypted_private_key': new_enc_priv,
                'private_key_nonce': new_nonce,
            },
            format='json',
            **headers,
        )
        self.assertEqual(same_res.status_code, 400)

        # Valid change password
        res = self.client.post(
            '/api/auth/change-password',
            {
                'current_auth_secret': old_secret,
                'new_auth_secret': new_secret,
                'encrypted_private_key': new_enc_priv,
                'private_key_nonce': new_nonce,
            },
            format='json',
            **headers,
        )
        self.assertEqual(res.status_code, 200, res.content)
        self.assertIn('access', res.json())
        self.assertIn('refresh', res.json())

        user.refresh_from_db()
        self.assertEqual(user.public_key, original_public_key)
        self.assertEqual(user.encrypted_private_key, new_enc_priv)
        self.assertEqual(user.private_key_nonce, new_nonce)

        # Prior refresh token is blacklisted
        self.assertEqual(
            self.client.post('/api/auth/refresh', {'refresh': old_refresh}, format='json').status_code,
            401,
        )
        # Old password no longer logs in; new password works
        self.assertEqual(self._login('carol@example.com', old_secret).status_code, 401)
        relogin = self._login('carol@example.com', new_secret)
        self.assertEqual(relogin.status_code, 200)
        self.assertEqual(relogin.json()['public_key'], original_public_key)
        self.assertEqual(relogin.json()['encrypted_private_key'], new_enc_priv)
        self.assertTrue(
            AuditLog.objects.filter(
                action=AuditLog.Action.PASSWORD_CHANGED,
                actor=user,
            ).exists()
        )
        self.assertTrue(verify_audit_chain())

    def test_rbac_enforcement_and_admin_user_update_guards(self):
        emp, emp_secret = _create_activated_user(
            email='emp@example.com',
            username='emp',
            role=AccountsUser.Role.USER,
            rank=3,
            fill=0x40,
        )
        admin_access = self._login(self.admin.email, self.admin_secret).json()['access']
        emp_access = self._login(emp.email, emp_secret).json()['access']
        admin_hdr = {'HTTP_AUTHORIZATION': f'Bearer {admin_access}'}
        emp_hdr = {'HTTP_AUTHORIZATION': f'Bearer {emp_access}'}

        # Regular user blocked from Admin endpoints and team creation (403 + ACCESS_DENIED)
        self.assertEqual(self.client.get('/api/admin/users/', **emp_hdr).status_code, 403)
        self.assertEqual(
            self.client.post(
                '/api/admin/users/',
                {'email': 'x@e.com', 'username': 'xx', 'auth_secret': _b64(32, 1)},
                format='json',
                **emp_hdr,
            ).status_code,
            403,
        )
        self.assertEqual(
            self.client.post('/api/teams/', {'name': 'Rogue'}, format='json', **emp_hdr).status_code,
            403,
        )
        self.assertGreaterEqual(
            AuditLog.objects.filter(action=AuditLog.Action.ACCESS_DENIED, actor=emp).count(),
            3,
        )

        # Admin blocked from task endpoints (management-only least privilege)
        self.assertEqual(self.client.get('/api/tasks/', **admin_hdr).status_code, 403)
        self.assertEqual(
            self.client.post('/api/tasks/', {}, format='json', **admin_hdr).status_code,
            403,
        )
        self.assertEqual(
            self.client.get('/api/users/canDelegate/', {'task_id': 1}, **admin_hdr).status_code,
            403,
        )
        self.assertEqual(
            self.client.post('/api/task/delegate/', {}, format='json', **admin_hdr).status_code,
            403,
        )

        # Admin creates two teams and swaps employee's single team cleanly via PATCH /admin/users/<id>/
        t1 = self.client.post('/api/teams/', {'name': 'Alpha'}, format='json', **admin_hdr).json()
        t2 = self.client.post('/api/teams/', {'name': 'Beta'}, format='json', **admin_hdr).json()

        p1 = self.client.patch(
            f'/api/admin/users/{emp.id}/',
            {'rank': 2, 'team_id': t1['id']},
            format='json',
            **admin_hdr,
        )
        self.assertEqual(p1.status_code, 200)
        self.assertEqual(p1.json()['rank'], 2)
        self.assertEqual(p1.json()['team'], {'id': t1['id'], 'name': 'Alpha'})

        # Swap to team 2 — replaces single membership atomically
        p2 = self.client.patch(
            f'/api/admin/users/{emp.id}/',
            {'team_id': t2['id']},
            format='json',
            **admin_hdr,
        )
        self.assertEqual(p2.status_code, 200)
        self.assertEqual(p2.json()['team'], {'id': t2['id'], 'name': 'Beta'})
        self.assertEqual(TeamMembership.objects.filter(user=emp).count(), 1)

        # Clear team membership with team_id: null
        p3 = self.client.patch(
            f'/api/admin/users/{emp.id}/',
            {'team_id': None},
            format='json',
            **admin_hdr,
        )
        self.assertEqual(p3.status_code, 200)
        self.assertIsNone(p3.json()['team'])
        self.assertEqual(TeamMembership.objects.filter(user=emp).count(), 0)

        # Admin cannot self-demote or demote the last active admin
        demote_self = self.client.patch(
            f'/api/admin/users/{self.admin.id}/',
            {'role': 'user'},
            format='json',
            **admin_hdr,
        )
        self.assertEqual(demote_self.status_code, 400)
        self.assertTrue(
            AuditLog.objects.filter(action=AuditLog.Action.USER_UPDATED, actor=self.admin).exists()
        )

    def test_login_generic_401_jwt_hs256_and_agent_or_inactive_rejection(self):
        bob, bob_secret = _create_activated_user(
            email='bob@example.com',
            username='bob',
            role=AccountsUser.Role.USER,
            rank=2,
            fill=0x50,
        )
        agent, agent_secret = _create_activated_user(
            email='agent@example.com',
            username='agent1',
            is_agent=True,
            owner=bob,
            fill=0x55,
        )
        inactive, inactive_secret = _create_activated_user(
            email='inactive@example.com',
            username='inactive1',
            is_active=False,
            fill=0x5A,
        )

        # Success with mixed case & JWT HS256 signed strictly with JWT_SIGNING_KEY
        ok_res = self._login('  BOB@Example.COM ', bob_secret)
        self.assertEqual(ok_res.status_code, 200)
        access = ok_res.json()['access']
        header = jwt.get_unverified_header(access)
        self.assertEqual(header['alg'], 'HS256')
        decoded = jwt.decode(access, settings.JWT_SIGNING_KEY, algorithms=['HS256'])
        self.assertEqual(str(decoded['user_id']), str(bob.pk))
        with self.assertRaises(jwt.InvalidSignatureError):
            jwt.decode(access, settings.SECRET_KEY, algorithms=['HS256'])

        # Wrong secret, unknown email, agent, and inactive all return identical generic 401
        for email, secret in (
            ('bob@example.com', _b64(32, 0x99)),
            ('Nobody@Example.COM', _b64(32, 0x99)),
            (agent.email, agent_secret),
            (inactive.email, inactive_secret),
        ):
            res = self._login(email, secret)
            self.assertEqual(res.status_code, 401)
            self.assertEqual(res.json(), {'detail': 'Invalid credentials.'})

    def test_refresh_rotation_and_logout_ownership_enforcement(self):
        alice, alice_secret = _create_activated_user(email='alice@example.com', username='alice', fill=0x60)
        bob, bob_secret = _create_activated_user(email='bob@example.com', username='bob2', fill=0x65)

        a_login = self._login(alice.email, alice_secret).json()
        b_login = self._login(bob.email, bob_secret).json()

        # Refresh rotates & blacklists old refresh token
        ref = self.client.post('/auth/refresh', {'refresh': a_login['refresh']}, format='json')
        self.assertEqual(ref.status_code, 200)
        self.assertNotEqual(ref.json()['refresh'], a_login['refresh'])
        self.assertEqual(
            self.client.post('/auth/refresh', {'refresh': a_login['refresh']}, format='json').status_code,
            401,
        )

        # Alice cannot revoke Bob's refresh token (403)
        cross = self.client.post(
            '/auth/logout',
            {'refresh': b_login['refresh']},
            format='json',
            HTTP_AUTHORIZATION=f"Bearer {ref.json()['access']}",
        )
        self.assertEqual(cross.status_code, 403)

        # Alice revokes her own refresh token (204)
        out = self.client.post(
            '/auth/logout',
            {'refresh': ref.json()['refresh']},
            format='json',
            HTTP_AUTHORIZATION=f"Bearer {ref.json()['access']}",
        )
        self.assertEqual(out.status_code, 204)
        self.assertEqual(
            self.client.post('/auth/refresh', {'refresh': ref.json()['refresh']}, format='json').status_code,
            401,
        )

    def test_caddy_x_forwarded_for_throttling_num_proxies_1(self):
        bad_login = {'email': 'nobody@example.com', 'auth_secret': _b64(32, 0xAA)}
        for i in range(10):
            res = self.client.post(
                '/auth/login',
                bad_login,
                format='json',
                REMOTE_ADDR='172.18.0.2',
                HTTP_X_FORWARDED_FOR=f'198.51.100.{i + 1}, 203.0.113.77',
            )
            self.assertEqual(res.status_code, 401)

        throttled = self.client.post(
            '/auth/login',
            bad_login,
            format='json',
            REMOTE_ADDR='172.18.0.2',
            HTTP_X_FORWARDED_FOR='198.51.100.250, 203.0.113.77',
        )
        self.assertEqual(throttled.status_code, 429)

        other_client = self.client.post(
            '/auth/login',
            bad_login,
            format='json',
            REMOTE_ADDR='172.18.0.2',
            HTTP_X_FORWARDED_FOR='198.51.100.250, 203.0.113.88',
        )
        self.assertEqual(other_client.status_code, 401)

    def test_audit_log_hash_chain_tamper_detection_and_cli_command(self):
        login_res = self._login(self.admin.email, self.admin_secret)
        self.assertEqual(login_res.status_code, 200)
        self.client.get('/api/admin/users/')  # 401 ACCESS_DENIED

        entries = list(AuditLog.objects.order_by('id'))
        self.assertGreaterEqual(len(entries), 2)
        self.assertEqual(entries[0].prev_hash, GENESIS_HASH)
        for prev, curr in zip(entries, entries[1:]):
            self.assertEqual(curr.prev_hash, compute_audit_entry_hash(prev))
        self.assertTrue(verify_audit_chain())

        with self.assertRaises(ValueError):
            log_audit_event(action=AuditLog.Action.LOGIN_FAILED, details={'auth_secret': _b64(32, 1)})

        out = io.StringIO()
        err = io.StringIO()
        call_command('verify_audit_chain', stdout=out, stderr=err)
        self.assertIn('VALID', out.getvalue())
        self.assertEqual(err.getvalue(), '')

        AuditLog.objects.filter(pk=entries[0].pk).update(details={'email': 'tampered@evil.com'})
        self.assertFalse(verify_audit_chain())
        out_t = io.StringIO()
        err_t = io.StringIO()
        with self.assertRaises(CommandError):
            call_command('verify_audit_chain', stdout=out_t, stderr=err_t)
        self.assertIn('TAMPERED', err_t.getvalue())

    @override_settings(DEBUG=False)
    def test_audit_log_handles_malformed_x_forwarded_for_gracefully(self):
        res = self._login(
            'badxff@example.com',
            _b64(32, 0x01),
            REMOTE_ADDR='127.0.0.1',
            HTTP_X_FORWARDED_FOR='not-a-valid-ip',
        )
        self.assertEqual(res.status_code, 401)
        last_log = AuditLog.objects.order_by('id').last()
        self.assertEqual(last_log.ip, '127.0.0.1')

    def test_task_e2ee_validators_match_api_task_and_taskkey_columns(self):
        valid_nonce = _b64(24, 0x11)
        valid_ciphertext = _b64(48, 0x22)
        valid_wrapped_key = _b64(48, 0x33)
        valid_key_nonce = _b64(24, 0x44)

        self.assertEqual(validate_task_nonce(valid_nonce), valid_nonce)
        self.assertEqual(validate_task_ciphertext(valid_ciphertext), valid_ciphertext)
        self.assertEqual(validate_wrapped_task_key(valid_wrapped_key), valid_wrapped_key)
        self.assertEqual(validate_wrapped_task_key_nonce(valid_key_nonce), valid_key_nonce)

        with self.assertRaises(drf_serializers.ValidationError):
            validate_task_ciphertext(_b64(15, 0x01))
        with self.assertRaises(drf_serializers.ValidationError):
            validate_task_nonce(_b64(16, 0x01))
        with self.assertRaises(drf_serializers.ValidationError):
            validate_wrapped_task_key(_b64(32, 0x01))
        with self.assertRaises(drf_serializers.ValidationError):
            validate_wrapped_task_key_nonce(_b64(23, 0x01))

    def test_activated_users_integrate_with_api_teams_tasks_branching_and_keys(self):
        team = Team.objects.create(name='Core Security', created_by=self.admin)
        users = {}
        for idx, name in enumerate(('userx', 'usery', 'userz', 'usert'), start=1):
            u, _ = _create_activated_user(
                email=f'{name}@example.com',
                username=name,
                role=AccountsUser.Role.USER,
                rank=idx,
                fill=0x70 + idx,
            )
            TeamMembership.objects.create(user=u, team=team)
            users[name] = u

        task = Task.objects.create(
            team=team,
            created_by=users['userx'],
            ciphertext=_b64(64, 0xAA),
            nonce=_b64(24, 0xBB),
            start_date=date(2026, 12, 4),
            end_date=date(2026, 12, 6),
            delegation_count=2,
        )
        a_xy = TaskAssignment.objects.create(
            task=task,
            assigned_by=users['userx'],
            assignee=users['usery'],
            state=TaskAssignment.State.DELEGATED,
        )
        a_yz = TaskAssignment.objects.create(
            task=task,
            assigned_by=users['usery'],
            assignee=users['userz'],
            parent=a_xy,
            via_team=team,
        )
        a_yt = TaskAssignment.objects.create(
            task=task,
            assigned_by=users['usery'],
            assignee=users['usert'],
            parent=a_xy,
            via_team=team,
        )
        TaskKey.objects.create(
            task=task,
            user=users['usery'],
            wrapped_by=users['userx'],
            encrypted_key=_b64(48, 0xCC),
            key_nonce=_b64(24, 0xDD),
        )
        Notification.objects.create(
            user=users['userx'],
            task=task,
            type=Notification.Type.COMPLETED,
            actor=users['userz'],
        )
        TaskLog.objects.create(
            task=task,
            actor=users['usery'],
            event=TaskLog.Event.DELEGATED,
            target_user=users['userz'],
        )
        self.assertEqual(a_xy.children.count(), 2)
        self.assertEqual(set(a_xy.children.values_list('pk', flat=True)), {a_yz.pk, a_yt.pk})
