// written by: Derek Oum, Paulen Chhun
// tested by: Kim Seng Srun
// debugged by: Sokhom Sidhisakdeh Chhin
import { describe, expect, it } from 'vitest';
import { ApiError } from './ApiClient';
import { MockApiClient } from './MockApiClient';

const HOOK = 'https://discord.com/api/webhooks/123456789/abcDEF_-xyz';

async function signedIn() {
  const api = new MockApiClient();
  await api.register('tester@example.com', 'password123');
  return api;
}

// The offline client the web app uses in mock mode. It follows the same rules as the
// server, so the pages behave the same with or without the API running.
describe('MockApiClient', () => {
  it('UT-23: refuses a short password and a second account with the same email', async () => {
    const api = new MockApiClient();
    await expect(api.register('a@example.com', 'short')).rejects.toMatchObject({ status: 422 });
    await api.register('a@example.com', 'password123');
    await expect(api.register('A@example.com', 'password123')).rejects.toMatchObject({ status: 409 });
  });

  it('UT-24: log in, use, log out', async () => {
    const api = await signedIn();
    await api.logout();
    expect(await api.me()).toBeNull();
    await expect(api.getChannels()).rejects.toBeInstanceOf(ApiError);
    await expect(api.login('tester@example.com', 'wrong-password')).rejects.toMatchObject({ status: 401 });
    expect((await api.login('tester@example.com', 'password123')).email).toBe('tester@example.com');
  });

  it('UT-21: a channel is verified by its code, and only the masked contact comes back', async () => {
    const api = await signedIn();
    const ch = await api.addChannel('discord', HOOK);
    expect(ch.isVerified).toBe(false);
    expect(ch.maskedContact).toBe('Webhook •••6789');
    const { demoCode } = await api.sendTestCode(ch.channelId);
    const result = await api.confirmCode(ch.channelId, demoCode!);
    expect(result.ok).toBe(true);
    expect(result.channel?.isVerified).toBe(true);
  });

  it('UT-20: three wrong codes, then a new code is needed', async () => {
    const api = await signedIn();
    const ch = await api.addChannel('discord', HOOK);
    const { demoCode } = await api.sendTestCode(ch.channelId);
    const wrong = demoCode === '000000' ? '111111' : '000000';
    expect(await api.confirmCode(ch.channelId, wrong)).toMatchObject({ ok: false, attemptsLeft: 2 });
    expect(await api.confirmCode(ch.channelId, wrong)).toMatchObject({ ok: false, attemptsLeft: 1 });
    expect(await api.confirmCode(ch.channelId, wrong)).toMatchObject({ ok: false, attemptsLeft: 0 });
    // Even the right code no longer works: a new one must be sent.
    await expect(api.confirmCode(ch.channelId, demoCode!)).rejects.toMatchObject({ status: 410 });
  });

  it('UT-26: a contact in the wrong format is refused before anything is saved', async () => {
    const api = await signedIn();
    await expect(api.addChannel('discord', 'https://evil.com/hook')).rejects.toMatchObject({ status: 422 });
    expect(await api.getChannels()).toHaveLength(0);
  });
});
