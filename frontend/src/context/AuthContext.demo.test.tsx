import { render, screen } from '@testing-library/react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { expect, it, vi } from 'vitest';
import { AuthProvider, useAuth } from './AuthContext';
import { adoptAccount } from '../lib/offlineCache';

vi.mock('@react-oauth/google', () => ({ googleLogout: vi.fn() }));
vi.mock('../lib/offlineCache', () => ({ adoptAccount: vi.fn(), clearOfflineApiCache: vi.fn() }));
vi.mock('../demo/mode', () => ({
  DEMO: true,
  DEMO_TOKEN: `e30.${btoa(JSON.stringify({ sub: 'demo', exp: 4102444800 }))}.test`,
  leaveDemo: vi.fn(),
}));

function Probe() {
  return <span>{useAuth().user?.id || 'signed-out'}</span>;
}

it('never touches the pending reviews or offline data of the real account from the demo', async () => {
  render(
    <QueryClientProvider client={new QueryClient()}>
      <AuthProvider>
        <Probe />
      </AuthProvider>
    </QueryClientProvider>,
  );
  await screen.findByText('demo');
  expect(adoptAccount).not.toHaveBeenCalled();
});
