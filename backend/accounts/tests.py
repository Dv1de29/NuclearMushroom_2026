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
from .models import AuditLog
from .validators import (
    validate_task_ciphertext,
    validate_task_nonce,
    validate_wrapped_task_key,
    validate_wrapped_task_key_nonce,
)

User = get_user_model()


def _b64(length: int, fill_byte: int | None = None) -> str:
    raw = bytes([fill_byte]) * length if fill_byte is not None else os.urandom(length)
    return base64.b64encode(raw).decode('ascii')


def _register_payload(
    *,
    email: str = 'Alice@Example.COM',
    username: str = 'alice',
    auth_secret: str | None = None,
    public_key: str | None = None,
    encrypted_private_key: str | None = None,
    private_key_nonce: str | None = None,
) -> dict[str, str]:
    return {
        'email': email,
        'username': username,
        'auth_secret': auth_secret if auth_secret is not None else _b64(32, 0x11),
        'public_key': public_key if public_key is not None else _b64(32, 0x22),
        'encrypted_private_key': (
            encrypted_private_key
            if encrypted_private_key is not None
            else _b64(48, 0x33)
        ),
        'private_key_nonce': (
            private_key_nonce if private_key_nonce is not None else _b64(24, 0x44)
        ),
    }


class AccountsAuthTestCase(APITestCase):
    def setUp(self):
        super().setUp()
        cache.clear()

    def tearDown(self):
        cache.clear()
        super().tearDown()

    def test_admin_route_is_not_exposed(self):
        response = self.client.get('/admin/')
        self.assertEqual(response.status_code, 404)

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

    def test_register_success_hashes_argon2_signs_hs256_and_audits(self):
        payload = _register_payload(email='  Alice.Smith@Example.COM  ', username='alice')
        response = self.client.post(
            '/auth/register',
            payload,
            format='json',
            REMOTE_ADDR='172.18.0.2',
            HTTP_X_FORWARDED_FOR='10.0.0.99, 203.0.113.10',
        )

        self.assertEqual(response.status_code, 201)
        data = response.json()
        self.assertIn('access', data)
        self.assertIn('refresh', data)
        self.assertEqual(data['user']['email'], 'alice.smith@example.com')
        self.assertEqual(data['user']['username'], 'alice')
        self.assertEqual(data['user']['public_key'], payload['public_key'])

        # Argon2id hashing check
        user = User.objects.get(email='alice.smith@example.com')
        self.assertTrue(user.password.startswith('argon2$'))
        self.assertNotEqual(user.password, payload['auth_secret'])
        self.assertTrue(user.check_password(payload['auth_secret']))

        # No kdf_salt column by design
        field_names = {f.name for f in User._meta.get_fields()}
        self.assertNotIn('kdf_salt', field_names)

        # JWT HS256 & separate JWT_SIGNING_KEY enforcement
        header = jwt.get_unverified_header(data['access'])
        self.assertEqual(header['alg'], 'HS256')
        decoded = jwt.decode(
            data['access'],
            settings.JWT_SIGNING_KEY,
            algorithms=['HS256'],
        )
        self.assertEqual(str(decoded['user_id']), str(user.pk))
        with self.assertRaises(jwt.InvalidSignatureError):
            jwt.decode(data['access'], settings.SECRET_KEY, algorithms=['HS256'])

        # AuditLog recorded REGISTER + KEY_SET with Caddy client IP
        logs = list(AuditLog.objects.order_by('id'))
        self.assertEqual([log.action for log in logs], ['REGISTER', 'KEY_SET'])
        self.assertEqual(logs[0].ip, '203.0.113.10')
        self.assertEqual(logs[1].ip, '203.0.113.10')
        self.assertEqual(logs[0].prev_hash, GENESIS_HASH)
        self.assertTrue(verify_audit_chain())

    def test_register_rejects_duplicate_normalized_email(self):
        first = self.client.post(
            '/auth/register',
            _register_payload(email='Alice@Example.com', username='alice1'),
            format='json',
        )
        self.assertEqual(first.status_code, 201)

        second = self.client.post(
            '/auth/register',
            _register_payload(email='  ALICE@example.COM ', username='alice2'),
            format='json',
        )
        self.assertEqual(second.status_code, 400)
        self.assertIn('email', second.json())

    def test_register_enforces_strict_standard_base64_and_exact_byte_lengths(self):
        # URL-safe base64 ('-' / '_') must fail
        url_safe_32 = base64.urlsafe_b64encode(bytes([0xFB, 0xFF] * 16)).decode('ascii')
        self.assertTrue('-' in url_safe_32 or '_' in url_safe_32)
        res_urlsafe = self.client.post(
            '/auth/register',
            _register_payload(public_key=url_safe_32),
            format='json',
        )
        self.assertEqual(res_urlsafe.status_code, 400)
        self.assertIn('public_key', res_urlsafe.json())

        # Unpadded base64 must fail
        unpadded_32 = _b64(32, 0x11).rstrip('=')
        res_unpadded = self.client.post(
            '/auth/register',
            _register_payload(auth_secret=unpadded_32),
            format='json',
        )
        self.assertEqual(res_unpadded.status_code, 400)
        self.assertIn('auth_secret', res_unpadded.json())

        # Surrounding whitespace must fail
        res_ws = self.client.post(
            '/auth/register',
            _register_payload(auth_secret=f' {_b64(32, 0x11)} '),
            format='json',
        )
        self.assertEqual(res_ws.status_code, 400)

        # Wrong decoded byte lengths for each crypto field
        bad_lengths = [
            ('auth_secret', _b64(31)),
            ('auth_secret', _b64(33)),
            ('public_key', _b64(31)),
            ('public_key', _b64(33)),
            ('private_key_nonce', _b64(23)),
            ('private_key_nonce', _b64(25)),
            ('encrypted_private_key', _b64(47)),
            ('encrypted_private_key', _b64(49)),
        ]
        for idx, (field, bad_value) in enumerate(bad_lengths):
            cache.clear()
            payload = _register_payload(
                email=f'bad{idx}@example.com',
                username=f'baduser{idx}',
                **{field: bad_value},
            )
            res = self.client.post('/auth/register', payload, format='json')
            self.assertEqual(
                res.status_code,
                400,
                f'Expected 400 for invalid {field} length',
            )
            self.assertIn(field, res.json())

    def test_login_success_and_generic_401_on_failures(self):
        reg = _register_payload(email='bob@example.com', username='bob')
        self.assertEqual(
            self.client.post('/auth/register', reg, format='json').status_code,
            201,
        )

        # Success with differently cased email
        ok_res = self.client.post(
            '/auth/login',
            {'email': '  BOB@Example.COM ', 'auth_secret': reg['auth_secret']},
            format='json',
        )
        self.assertEqual(ok_res.status_code, 200)
        body = ok_res.json()
        self.assertIn('access', body)
        self.assertIn('refresh', body)
        self.assertEqual(body['user']['email'], 'bob@example.com')
        self.assertEqual(body['public_key'], reg['public_key'])
        self.assertEqual(body['encrypted_private_key'], reg['encrypted_private_key'])
        self.assertEqual(body['private_key_nonce'], reg['private_key_nonce'])

        # Wrong auth_secret -> generic 401 + LOGIN_FAILED with actor=bob
        wrong_secret_res = self.client.post(
            '/auth/login',
            {'email': 'bob@example.com', 'auth_secret': _b64(32, 0x99)},
            format='json',
        )
        self.assertEqual(wrong_secret_res.status_code, 401)
        self.assertEqual(wrong_secret_res.json(), {'detail': 'Invalid credentials.'})

        # Unknown email -> identical generic 401 + LOGIN_FAILED with actor=None
        unknown_res = self.client.post(
            '/auth/login',
            {'email': 'Nobody@Example.COM', 'auth_secret': _b64(32, 0x99)},
            format='json',
        )
        self.assertEqual(unknown_res.status_code, 401)
        self.assertEqual(unknown_res.json(), {'detail': 'Invalid credentials.'})

        failed_logs = list(
            AuditLog.objects.filter(action=AuditLog.Action.LOGIN_FAILED).order_by('id')
        )
        self.assertEqual(len(failed_logs), 2)
        self.assertEqual(failed_logs[0].actor.email, 'bob@example.com')
        self.assertEqual(failed_logs[0].details, {'email': 'bob@example.com'})
        self.assertIsNone(failed_logs[1].actor)
        self.assertEqual(failed_logs[1].details, {'email': 'nobody@example.com'})

    def test_login_rejects_ai_agent_and_inactive_accounts(self):
        auth_secret = _b64(32, 0x55)
        owner = User.objects.create_user(
            email='owner@example.com',
            username='owner',
            password=auth_secret,
            public_key=_b64(32, 0x10),
            encrypted_private_key=_b64(48, 0x20),
            private_key_nonce=_b64(24, 0x30),
        )
        agent = User.objects.create_user(
            email='agent@example.com',
            username='agent1',
            password=auth_secret,
            public_key=_b64(32, 0x11),
            encrypted_private_key=_b64(48, 0x21),
            private_key_nonce=_b64(24, 0x31),
            is_agent=True,
            owner=owner,
        )
        inactive = User.objects.create_user(
            email='inactive@example.com',
            username='inactive1',
            password=auth_secret,
            public_key=_b64(32, 0x12),
            encrypted_private_key=_b64(48, 0x22),
            private_key_nonce=_b64(24, 0x32),
            is_active=False,
        )

        agent_res = self.client.post(
            '/auth/login',
            {'email': agent.email, 'auth_secret': auth_secret},
            format='json',
        )
        self.assertEqual(agent_res.status_code, 401)
        self.assertEqual(agent_res.json(), {'detail': 'Invalid credentials.'})

        inactive_res = self.client.post(
            '/auth/login',
            {'email': inactive.email, 'auth_secret': auth_secret},
            format='json',
        )
        self.assertEqual(inactive_res.status_code, 401)
        self.assertEqual(inactive_res.json(), {'detail': 'Invalid credentials.'})

    def test_refresh_rotation_blacklists_previous_token_and_logs_actor(self):
        reg_res = self.client.post('/auth/register', _register_payload(), format='json')
        self.assertEqual(reg_res.status_code, 201)
        first_refresh = reg_res.json()['refresh']
        user_id = reg_res.json()['user']['id']

        refresh_res = self.client.post(
            '/auth/refresh',
            {'refresh': first_refresh},
            format='json',
        )
        self.assertEqual(refresh_res.status_code, 200)
        new_access = refresh_res.json()['access']
        new_refresh = refresh_res.json()['refresh']
        self.assertNotEqual(new_refresh, first_refresh)

        refresh_log = AuditLog.objects.filter(action=AuditLog.Action.TOKEN_REFRESH).last()
        self.assertIsNotNone(refresh_log)
        self.assertEqual(refresh_log.actor_id, user_id)

        # Replaying the rotated-out refresh token must fail with 401 + ACCESS_DENIED
        replay_res = self.client.post(
            '/auth/refresh',
            {'refresh': first_refresh},
            format='json',
        )
        self.assertEqual(replay_res.status_code, 401)
        self.assertTrue(
            AuditLog.objects.filter(action=AuditLog.Action.ACCESS_DENIED).exists()
        )

        # New access token works on authenticated route
        pk_res = self.client.get(
            f'/users/{user_id}/public-key',
            HTTP_AUTHORIZATION=f'Bearer {new_access}',
        )
        self.assertEqual(pk_res.status_code, 200)

    def test_logout_enforces_token_ownership_and_revokes_refresh(self):
        alice_res = self.client.post(
            '/auth/register',
            _register_payload(email='alice@example.com', username='alice'),
            format='json',
        )
        bob_res = self.client.post(
            '/auth/register',
            _register_payload(email='bob@example.com', username='bob'),
            format='json',
        )
        alice_access = alice_res.json()['access']
        alice_refresh = alice_res.json()['refresh']
        bob_refresh = bob_res.json()['refresh']

        # Unauthenticated logout -> 401 + ACCESS_DENIED
        anon_res = self.client.post('/auth/logout', {'refresh': alice_refresh}, format='json')
        self.assertEqual(anon_res.status_code, 401)

        # Alice cannot revoke Bob's refresh token -> 403 + ACCESS_DENIED
        cross_res = self.client.post(
            '/auth/logout',
            {'refresh': bob_refresh},
            format='json',
            HTTP_AUTHORIZATION=f'Bearer {alice_access}',
        )
        self.assertEqual(cross_res.status_code, 403)
        self.assertEqual(
            AuditLog.objects.filter(action=AuditLog.Action.ACCESS_DENIED).count(),
            2,
        )

        # Bob's refresh token is still valid
        bob_refresh_res = self.client.post(
            '/auth/refresh',
            {'refresh': bob_refresh},
            format='json',
        )
        self.assertEqual(bob_refresh_res.status_code, 200)

        # Alice logs out her own token -> 204 + LOGOUT + token revoked
        logout_res = self.client.post(
            '/auth/logout',
            {'refresh': alice_refresh},
            format='json',
            HTTP_AUTHORIZATION=f'Bearer {alice_access}',
        )
        self.assertEqual(logout_res.status_code, 204)
        self.assertTrue(
            AuditLog.objects.filter(
                action=AuditLog.Action.LOGOUT,
                actor__email='alice@example.com',
            ).exists()
        )

        # Revoked refresh token cannot be reused
        reuse_res = self.client.post(
            '/auth/refresh',
            {'refresh': alice_refresh},
            format='json',
        )
        self.assertEqual(reuse_res.status_code, 401)

    def test_public_key_endpoint_requires_auth_and_works_under_api_prefix(self):
        payload = _register_payload(email='carol@example.com', username='carol')
        reg_res = self.client.post('/api/auth/register', payload, format='json')
        self.assertEqual(reg_res.status_code, 201)
        user_id = reg_res.json()['user']['id']
        access = reg_res.json()['access']

        # Unauthenticated -> 401 + ACCESS_DENIED
        unauth_res = self.client.get(f'/users/{user_id}/public-key')
        self.assertEqual(unauth_res.status_code, 401)
        denied = AuditLog.objects.filter(action=AuditLog.Action.ACCESS_DENIED).last()
        self.assertIsNotNone(denied)
        self.assertIsNone(denied.actor)
        self.assertEqual(denied.details['status_code'], 401)

        # Authenticated -> 200 on both root and /api prefix
        for path in (f'/users/{user_id}/public-key', f'/api/users/{user_id}/public-key'):
            ok_res = self.client.get(path, HTTP_AUTHORIZATION=f'Bearer {access}')
            self.assertEqual(ok_res.status_code, 200)
            self.assertEqual(
                ok_res.json(),
                {
                    'id': user_id,
                    'username': 'carol',
                    'public_key': payload['public_key'],
                },
            )

        # Unknown user -> 404
        missing_res = self.client.get(
            '/users/999999/public-key',
            HTTP_AUTHORIZATION=f'Bearer {access}',
        )
        self.assertEqual(missing_res.status_code, 404)

    def test_current_user_profile_requires_auth_and_returns_only_public_fields(self):
        payload = _register_payload(email='dana@example.com', username='dana')
        reg_res = self.client.post('/api/auth/register', payload, format='json')
        self.assertEqual(reg_res.status_code, 201)
        user_id = reg_res.json()['user']['id']
        access = reg_res.json()['access']

        # Unauthenticated -> 401
        self.assertEqual(self.client.get('/api/user/').status_code, 401)

        # Role and photo start empty; both paths and both prefixes work.
        for path in ('/user', '/user/', '/api/user', '/api/user/'):
            res = self.client.get(path, HTTP_AUTHORIZATION=f'Bearer {access}')
            self.assertEqual(res.status_code, 200, path)
            self.assertEqual(
                res.json(),
                {
                    'id': user_id,
                    'username': 'dana',
                    'email': 'dana@example.com',
                    'public_key': payload['public_key'],
                    'role': '',
                    'image_url': '',
                    'team': None,
                },
            )

        # Set values come back, and no key backup or secret ever does.
        User.objects.filter(pk=user_id).update(
            role='UX/UI Designer', image_url='https://example.com/dana.png'
        )
        body = self.client.get('/api/user/', HTTP_AUTHORIZATION=f'Bearer {access}').json()
        self.assertEqual(body['role'], 'UX/UI Designer')
        self.assertEqual(body['image_url'], 'https://example.com/dana.png')
        for secret in ('encrypted_private_key', 'private_key_nonce', 'password', 'auth_secret'):
            self.assertNotIn(secret, body)

    def test_caddy_x_forwarded_for_throttling_num_proxies_1(self):
        # 10 login attempts per minute per real client IP (rightmost XFF entry behind Caddy)
        bad_login = {'email': 'nobody@example.com', 'auth_secret': _b64(32, 0xAA)}
        for i in range(10):
            # Attacker tries spoofing leftmost X-Forwarded-For on every request,
            # while Caddy appends the real client IP 203.0.113.77 on the right.
            res = self.client.post(
                '/auth/login',
                bad_login,
                format='json',
                REMOTE_ADDR='172.18.0.2',
                HTTP_X_FORWARDED_FOR=f'198.51.100.{i + 1}, 203.0.113.77',
            )
            self.assertEqual(res.status_code, 401)

        # 11th request from same real client IP must be throttled (429)
        throttled = self.client.post(
            '/auth/login',
            bad_login,
            format='json',
            REMOTE_ADDR='172.18.0.2',
            HTTP_X_FORWARDED_FOR='198.51.100.250, 203.0.113.77',
        )
        self.assertEqual(throttled.status_code, 429)

        # A different real client IP behind the same Caddy container is NOT throttled
        other_client = self.client.post(
            '/auth/login',
            bad_login,
            format='json',
            REMOTE_ADDR='172.18.0.2',
            HTTP_X_FORWARDED_FOR='198.51.100.250, 203.0.113.88',
        )
        self.assertEqual(other_client.status_code, 401)

        # Register endpoint also enforces 10/min per IP
        cache.clear()
        for i in range(10):
            res = self.client.post(
                '/auth/register',
                _register_payload(
                    email=f'rate{i}@example.com',
                    username=f'rateuser{i}',
                ),
                format='json',
                REMOTE_ADDR='172.18.0.2',
                HTTP_X_FORWARDED_FOR=f'10.0.0.{i}, 203.0.113.99',
            )
            self.assertEqual(res.status_code, 201)

        throttled_reg = self.client.post(
            '/auth/register',
            _register_payload(email='rate10@example.com', username='rateuser10'),
            format='json',
            REMOTE_ADDR='172.18.0.2',
            HTTP_X_FORWARDED_FOR='10.0.0.99, 203.0.113.99',
        )
        self.assertEqual(throttled_reg.status_code, 429)

    def test_audit_log_hash_chain_tamper_detection_and_zero_secret_leakage(self):
        payload = _register_payload(email='dave@example.com', username='dave')
        reg = self.client.post('/auth/register', payload, format='json').json()
        login = self.client.post(
            '/auth/login',
            {'email': 'dave@example.com', 'auth_secret': payload['auth_secret']},
            format='json',
        ).json()
        refreshed = self.client.post(
            '/auth/refresh',
            {'refresh': login['refresh']},
            format='json',
        ).json()
        self.client.get('/users/1/public-key')  # 401 ACCESS_DENIED
        self.client.post(
            '/auth/logout',
            {'refresh': refreshed['refresh']},
            format='json',
            HTTP_AUTHORIZATION=f"Bearer {refreshed['access']}",
        )

        entries = list(AuditLog.objects.order_by('id'))
        self.assertGreaterEqual(len(entries), 6)
        self.assertEqual(entries[0].prev_hash, GENESIS_HASH)
        for prev, curr in zip(entries, entries[1:]):
            self.assertEqual(curr.prev_hash, compute_audit_entry_hash(prev))
        self.assertTrue(verify_audit_chain())

        # Zero secret leakage across every audit entry
        forbidden_values = [
            payload['auth_secret'],
            payload['encrypted_private_key'],
            payload['private_key_nonce'],
            reg['access'],
            reg['refresh'],
            login['access'],
            login['refresh'],
            refreshed['access'],
            refreshed['refresh'],
        ]
        for entry in entries:
            serialized = json.dumps(entry.details)
            for secret in forbidden_values:
                self.assertNotIn(secret, serialized)

        # Direct call with sensitive key must be rejected
        with self.assertRaises(ValueError):
            log_audit_event(
                action=AuditLog.Action.LOGIN_FAILED,
                details={'auth_secret': payload['auth_secret']},
            )

        # Tampering with a historical row breaks chain verification
        first_entry = entries[0]
        AuditLog.objects.filter(pk=first_entry.pk).update(details={'email': 'tampered@evil.com'})
        self.assertFalse(verify_audit_chain())

    @override_settings(DEBUG=False)
    def test_audit_log_handles_malformed_x_forwarded_for_gracefully(self):
        res = self.client.post(
            '/auth/login',
            {'email': 'badxff@example.com', 'auth_secret': _b64(32, 0x01)},
            format='json',
            REMOTE_ADDR='127.0.0.1',
            HTTP_X_FORWARDED_FOR='not-a-valid-ip',
        )
        self.assertEqual(res.status_code, 401)
        last_log = AuditLog.objects.order_by('id').last()
        self.assertIsNotNone(last_log)
        self.assertEqual(last_log.ip, '127.0.0.1')

    def test_task_e2ee_validators_match_api_task_and_taskkey_columns(self):
        valid_nonce = _b64(24, 0x11)
        valid_ciphertext = _b64(48, 0x22)
        valid_wrapped_key = _b64(48, 0x33)
        valid_key_nonce = _b64(24, 0x44)

        self.assertEqual(len(valid_nonce), 32)
        self.assertEqual(len(valid_wrapped_key), 64)
        self.assertEqual(len(valid_key_nonce), 32)

        self.assertEqual(validate_task_nonce(valid_nonce), valid_nonce)
        self.assertEqual(validate_task_ciphertext(valid_ciphertext), valid_ciphertext)
        self.assertEqual(validate_wrapped_task_key(valid_wrapped_key), valid_wrapped_key)
        self.assertEqual(validate_wrapped_task_key_nonce(valid_key_nonce), valid_key_nonce)

        # Reject short ciphertext (< 16B Poly1305 tag), wrong nonce/key sizes, and URL-safe Base64
        with self.assertRaises(drf_serializers.ValidationError):
            validate_task_ciphertext(_b64(15, 0x01))
        with self.assertRaises(drf_serializers.ValidationError):
            validate_task_nonce(_b64(16, 0x01))
        with self.assertRaises(drf_serializers.ValidationError):
            validate_wrapped_task_key(_b64(32, 0x01))
        with self.assertRaises(drf_serializers.ValidationError):
            validate_wrapped_task_key_nonce(_b64(23, 0x01))

    def test_registered_accounts_integrate_with_api_teams_tasks_branching_and_keys(self):
        # Register users X, Y, Z, T via /auth/register (simulating real E2EE onboarding)
        users = {}
        tokens = {}
        for idx, name in enumerate(('userx', 'usery', 'userz', 'usert')):
            res = self.client.post(
                '/api/auth/register',
                _register_payload(
                    email=f'{name}@example.com',
                    username=name,
                    auth_secret=_b64(32, 0x10 + idx),
                    public_key=_b64(32, 0x20 + idx),
                    encrypted_private_key=_b64(48, 0x30 + idx),
                    private_key_nonce=_b64(24, 0x40 + idx),
                ),
                format='json',
            )
            self.assertEqual(res.status_code, 201)
            body = res.json()
            users[name] = User.objects.get(pk=body['user']['id'])
            tokens[name] = body['access']

        # X fetches Y's public key over the authenticated endpoint to wrap TaskKey
        pk_res = self.client.get(
            f"/api/users/{users['usery'].pk}/public-key",
            HTTP_AUTHORIZATION=f"Bearer {tokens['userx']}",
        )
        self.assertEqual(pk_res.status_code, 200)
        self.assertEqual(pk_res.json()['public_key'], users['usery'].public_key)

        # Create Team, Task, branching delegation chain (X -> Y -> Z and T), TaskKeys, Notification, TaskLog
        team = Team.objects.create(name='Core Security', created_by=users['userx'])
        for name, role in (
            ('userx', TeamMembership.Role.OWNER),
            ('usery', TeamMembership.Role.MEMBER_1),
            ('userz', TeamMembership.Role.MEMBER_1),
            ('usert', TeamMembership.Role.MEMBER_1),
        ):
            TeamMembership.objects.create(user=users[name], team=team, role=role)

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
        TaskKey.objects.create(
            task=task,
            user=users['userz'],
            wrapped_by=users['usery'],
            encrypted_key=_b64(48, 0xCE),
            key_nonce=_b64(24, 0xDE),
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
        self.assertEqual(task.keys.count(), 2)
        self.assertTrue(verify_audit_chain())

    def test_verify_audit_chain_management_command_valid_and_tampered(self):
        payload = _register_payload(email='cli@example.com', username='cliuser')
        reg = self.client.post('/auth/register', payload, format='json')
        self.assertEqual(reg.status_code, 201)

        out = io.StringIO()
        err = io.StringIO()
        call_command('verify_audit_chain', stdout=out, stderr=err)
        self.assertIn('VALID', out.getvalue())
        self.assertIn(str(AuditLog.objects.count()), out.getvalue())
        self.assertEqual(err.getvalue(), '')

        # Tamper with an existing AuditLog entry -> command must report TAMPERED and raise CommandError (exit 1)
        first = AuditLog.objects.order_by('id').first()
        AuditLog.objects.filter(pk=first.pk).update(details={'email': 'tampered@evil.com'})

        out_tampered = io.StringIO()
        err_tampered = io.StringIO()
        with self.assertRaises(CommandError):
            call_command('verify_audit_chain', stdout=out_tampered, stderr=err_tampered)
        self.assertIn('TAMPERED', err_tampered.getvalue())
