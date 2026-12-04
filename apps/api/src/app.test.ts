import { afterEach, describe, expect, it } from 'vitest';
import { createApp } from './app.js';
import { signSessionToken } from './lib/crypto.js';

describe('API routes & owner auth middleware', () => {
  const originalAuthMode = process.env.AUTH_MODE;
  const originalAllowed = process.env.ALLOWED_OWNER_EMAIL;

  afterEach(() => {
    if (originalAuthMode === undefined) delete process.env.AUTH_MODE;
    else process.env.AUTH_MODE = originalAuthMode;

    if (originalAllowed === undefined) delete process.env.ALLOWED_OWNER_EMAIL;
    else process.env.ALLOWED_OWNER_EMAIL = originalAllowed;
  });

  it('exposes public /api/health and passes through in local AUTH_MODE=none', async () => {
    process.env.AUTH_MODE = 'none';
    const app = createApp();

    const health = await app.request('/api/health');
    expect(health.status).toBe(200);
    const healthJson = (await health.json()) as { ok: boolean; authMode: string };
    expect(healthJson.ok).toBe(true);
    expect(healthJson.authMode).toBe('none');

    const me = await app.request('/api/auth/me');
    expect(me.status).toBe(200);
    expect(await me.json()).toMatchObject({ authRequired: false, authenticated: true });

    const syncStatus = await app.request('/api/sync/status');
    expect(syncStatus.status).toBe(200);
  });

  it('blocks unauthenticated requests and admits signed allowlisted cookie in AUTH_MODE=google', async () => {
    process.env.AUTH_MODE = 'google';
    process.env.ALLOWED_OWNER_EMAIL = 'owner@example.com';
    const app = createApp();

    const unauthMe = await app.request('/api/auth/me');
    expect(unauthMe.status).toBe(200);
    expect(await unauthMe.json()).toMatchObject({ authRequired: true, authenticated: false });

    const blocked = await app.request('/api/sync/status');
    expect(blocked.status).toBe(401);

    const token = signSessionToken({
      email: 'owner@example.com',
      name: 'Owner',
      exp: Math.floor(Date.now() / 1000) + 3600,
    });

    const allowed = await app.request('/api/sync/status', {
      headers: { Cookie: `ledger_session=${token}` },
    });
    expect(allowed.status).toBe(200);

    const authedMe = await app.request('/api/auth/me', {
      headers: { Cookie: `ledger_session=${token}` },
    });
    expect(await authedMe.json()).toMatchObject({
      authRequired: true,
      authenticated: true,
      email: 'owner@example.com',
    });

    // Admin backup/restore endpoints are also strictly gated by owner auth
    const unauthRestore = await app.request('/api/admin/restore-db', {
      method: 'POST',
      body: new Uint8Array(200),
    });
    expect(unauthRestore.status).toBe(401);

    const badRestore = await app.request('/api/admin/restore-db', {
      method: 'POST',
      headers: { Cookie: `ledger_session=${token}` },
      body: new Uint8Array(200),
    });
    expect(badRestore.status).toBe(400);
  });
});
