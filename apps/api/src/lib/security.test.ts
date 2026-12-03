import { describe, expect, it } from 'vitest';
import { signSessionToken, verifySessionToken } from './crypto.js';
import { OAuthStateStore } from './oauthState.js';
import { isOwnerEmailAllowed } from '../middleware/auth.js';
import { matchCategoryRule } from '../integrations/core/enrichment.js';

describe('session token signing & verification', () => {
  it('signs and verifies valid tokens and rejects tampered or expired ones', () => {
    const nowMs = Date.UTC(2026, 11, 3, 12, 0, 0);
    const exp = Math.floor(nowMs / 1000) + 3600;
    const token = signSessionToken({ email: 'owner@example.com', name: 'Owner', exp });

    const verified = verifySessionToken(token, nowMs);
    expect(verified).toEqual({ email: 'owner@example.com', name: 'Owner', exp });

    // Tampered token fails verification
    const [body, sig] = token.split('.');
    expect(verifySessionToken(`${body}x.${sig}`, nowMs)).toBeNull();

    // Expired token fails verification
    expect(verifySessionToken(token, (exp + 10) * 1000)).toBeNull();
  });

  it('enforces exact case-insensitive owner email allowlist', () => {
    expect(isOwnerEmailAllowed('Will@Example.com', ['will@example.com'])).toBe(true);
    expect(isOwnerEmailAllowed('other@example.com', ['will@example.com'])).toBe(false);
    expect(isOwnerEmailAllowed('will@example.com', [])).toBe(false);
  });
});

describe('OAuthStateStore', () => {
  it('consumes states once and expires stale entries automatically', () => {
    const store = new OAuthStateStore<{ flow: string }>(1000);
    const s1 = store.create({ flow: 'login' }, 10_000);
    expect(store.consume(s1, 10_500)).toEqual({ flow: 'login' });
    // Single-use: second consume returns null
    expect(store.consume(s1, 10_600)).toBeNull();

    const s2 = store.create({ flow: 'gmail' }, 20_000);
    expect(store.consume(s2, 21_500)).toBeNull();
    expect(store.size).toBe(0);
  });
});

describe('matchCategoryRule', () => {
  it('matches case-insensitively against raw or clean payee', () => {
    const rules = [
      { matchPattern: 'robinhood', categoryId: 'cat-inv', cleanPayeeOverride: 'Robinhood' },
      { matchPattern: 'trader joe', categoryId: 'cat-groc', cleanPayeeOverride: null },
    ];
    expect(matchCategoryRule(rules, 'ACH DEBIT ROBINHOOD FUNDS', 'Robinhood')?.categoryId).toBe(
      'cat-inv'
    );
    expect(matchCategoryRule(rules, 'WHOLE FOODS', 'Whole Foods')).toBeUndefined();
  });
});
