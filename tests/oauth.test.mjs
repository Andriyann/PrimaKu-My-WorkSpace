import test from 'node:test';
import assert from 'node:assert/strict';
import workspace from '../api/workspace.js';
import { ADMIN_EMAIL } from '../lib/config.js';
import { session } from '../lib/security.js';

process.env.APP_URL = 'https://workspace.example.com';
process.env.GOOGLE_CLIENT_ID = 'test-client';
process.env.GOOGLE_CLIENT_SECRET = 'test-secret';
process.env.SESSION_SECRET = 'x'.repeat(64);
process.env.ADDITIONAL_ADMIN_EMAILS = ' Additional.Admin@gmail.com ';

async function get(query, cookie = '') {
  const headers = new Map();
  const res = {
    setHeader(name, value) { headers.set(name, value); },
    end() {},
  };
  await workspace({ method: 'GET', query, headers: { cookie } }, res);
  return { status: res.statusCode, headers };
}

test('Google OAuth issues admin sessions only for verified, allowed accounts', async t => {
  const additional = 'additional.admin@gmail.com';
  let profile;
  t.mock.method(globalThis, 'fetch', async url => {
    if (url === 'https://oauth2.googleapis.com/token') {
      return Response.json({ access_token: 'test-access-token' });
    }
    assert.equal(url, 'https://openidconnect.googleapis.com/v1/userinfo');
    return Response.json(profile);
  });

  const login = await get({ action: 'login' });
  assert.equal(login.status, 302);
  const authorization = new URL(login.headers.get('Location'));
  assert.equal(authorization.searchParams.get('login_hint'), null);
  assert.equal(authorization.searchParams.get('redirect_uri'), process.env.APP_URL + '/api/auth/callback');
  const state = authorization.searchParams.get('state');
  const oauthCookie = login.headers.get('Set-Cookie').split(';')[0];

  for (const email of [ADMIN_EMAIL, additional]) {
    profile = { email: email.toUpperCase(), email_verified: true };
    const callback = await get({ action: 'callback', state, code: 'test-code' }, oauthCookie);
    assert.equal(callback.headers.get('Location'), '/');
    const cookie = callback.headers.get('Set-Cookie')[0].split(';')[0];
    assert.deepEqual(session({ headers: { cookie } }), { role: 'admin', email });
  }

  for (const rejected of [
    { email: additional, email_verified: false },
    { email: 'outsider@gmail.com', email_verified: true },
  ]) {
    profile = rejected;
    const callback = await get({ action: 'callback', state, code: 'test-code' }, oauthCookie);
    assert.equal(callback.headers.get('Location'), '/?auth=denied');
    assert.match(callback.headers.get('Set-Cookie'), /^mw_oauth=;/);
  }
});
