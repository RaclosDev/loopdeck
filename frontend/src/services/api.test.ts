import { beforeEach, describe, expect, it, vi } from 'vitest';
import api from '../api/client';
import { accountApi, aiApi, decksApi, notesApi, passkeysApi, templatesApi } from './api';

vi.mock('../api/client', () => ({
  default: { post: vi.fn(), put: vi.fn(), delete: vi.fn(), get: vi.fn() },
  SLOW_REQUEST_TIMEOUT_MS: 120_000,
}));
vi.mock('../lib/webauthn', () => ({
  createPasskey: vi.fn().mockResolvedValue({ id: 'credencial' }),
  getPasskey: vi.fn(),
  deviceName: () => 'Mi móvil',
}));

beforeEach(() => {
  vi.mocked(api.post).mockReset();
  vi.mocked(api.put).mockReset();
  vi.mocked(api.delete).mockReset();
});

describe('adding a passkey proves who you are first', () => {
  const ceremony = { data: { requestId: 'r1', options: { publicKey: {} } } };

  it('sends the password in the body of the options request', async () => {
    vi.mocked(api.post)
      .mockResolvedValueOnce(ceremony)
      .mockResolvedValueOnce({ data: { id: 1 } });
    await passkeysApi.addOnThisDevice({ password: 'secreta' });
    expect(api.post).toHaveBeenNthCalledWith(1, '/users/me/passkeys/options', {
      password: 'secreta',
    });
  });

  it('sends the Google credential for accounts without a password', async () => {
    vi.mocked(api.post)
      .mockResolvedValueOnce(ceremony)
      .mockResolvedValueOnce({ data: { id: 1 } });
    await passkeysApi.addOnThisDevice({ googleCredential: 'token-de-google' });
    expect(api.post).toHaveBeenNthCalledWith(1, '/users/me/passkeys/options', {
      googleCredential: 'token-de-google',
    });
  });

  it('does not repeat the password in the request that stores the passkey', async () => {
    vi.mocked(api.post)
      .mockResolvedValueOnce(ceremony)
      .mockResolvedValueOnce({ data: { id: 1 } });
    await passkeysApi.addOnThisDevice({ password: 'secreta' });
    expect(JSON.stringify(vi.mocked(api.post).mock.calls[1])).not.toContain('secreta');
  });
});

describe('account security calls', () => {
  it('changes the password and returns the new session token', async () => {
    vi.mocked(api.put).mockResolvedValue({ data: { token: 'jwt-nuevo', user: {} } });
    await expect(accountApi.renewSession('vieja', 'nueva-123', true)).resolves.toBe('jwt-nuevo');
    expect(api.put).toHaveBeenCalledWith('/users/me/password', {
      currentPassword: 'vieja',
      newPassword: 'nueva-123',
      removePasskeys: true,
    });
  });

  it('asks the server to close every session', async () => {
    vi.mocked(api.delete).mockResolvedValue({ status: 204 });
    await accountApi.logoutEverywhere(true);
    expect(api.delete).toHaveBeenCalledWith('/users/me/sessions', {
      params: { removePasskeys: true },
    });
  });

  it('sends the proof of identity when deleting the account', async () => {
    vi.mocked(api.delete).mockResolvedValue({ status: 204 });
    await accountApi.deleteAccount({ password: 'secreta' });
    expect(api.delete).toHaveBeenCalledWith('/users/me', { data: { password: 'secreta' } });
  });
});

describe('creating something carries its idempotency key', () => {
  it.each([
    ['a deck', () => decksApi.create({ name: 'Mazo' }, 'clave')],
    ['a note', () => notesApi.create({ deckId: 'd', fieldsJson: '{}' }, 'clave')],
    ['a template', () => templatesApi.import('capitals', 'clave')],
  ])('%s', async (_name, create) => {
    vi.mocked(api.post).mockResolvedValue({ data: {} });
    await create();
    expect(vi.mocked(api.post).mock.calls[0][2]).toEqual({
      headers: { 'Idempotency-Key': 'clave' },
    });
  });
});

it('reports an AI reply within what the server accepts, without an empty reason', async () => {
  vi.mocked(api.post).mockResolvedValue({ status: 204 });
  await aiApi.report('x'.repeat(9000), '  ');
  expect(api.post).toHaveBeenCalledWith('/ai/reports', {
    message: 'x'.repeat(8000),
    reason: undefined,
  });
});
