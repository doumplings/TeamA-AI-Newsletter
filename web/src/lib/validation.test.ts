// written by: Derek Oum, Paulen Chhun
// tested by: Kim Seng Srun
// debugged by: Sokhom Sidhisakdeh Chhin
import { describe, expect, it } from 'vitest';
import { maskContact, validateContact, validateEmail, validatePassword } from './validation';

// The client runs the same checks as the server before sending anything (RegisterPage.validateForm).
describe('form checks', () => {
  it('UT-23: password needs at least 8 characters', () => {
    expect(validatePassword('short')).toBe('Use at least 8 characters.');
    expect(validatePassword('longenough')).toBeNull();
  });

  it('UT-23: email must be present and look like an address', () => {
    expect(validateEmail('')).toBe('Enter your email address.');
    expect(validateEmail('not-an-email')).toBe('That does not look like an email address.');
    expect(validateEmail('a@b.co')).toBeNull();
  });

  it('UT-26: each channel accepts only its own contact format', () => {
    const hook = 'https://discord.com/api/webhooks/123456789/abcDEF_-xyz';
    expect(validateContact('discord', hook)).toBeNull();
    expect(validateContact('discord', 'https://evil.com/api/webhooks/1/x')).toMatch(/Should look like/);
    expect(validateContact('discord', '')).toBe('Paste your Discord webhook URL.');
    expect(validateContact('email', 'someone@example.com')).toBeNull();
    expect(validateContact('email', hook)).not.toBeNull();
  });

  it('UT-33: contacts are shown masked, never in full', () => {
    expect(maskContact('email', 'derek@example.com')).toBe('de•••@example.com');
    expect(maskContact('discord', 'https://discord.com/api/webhooks/123456789/secret')).toBe('Webhook •••6789');
    expect(maskContact('telegram', '987654321')).toBe('Telegram chat •••321');
  });
});
