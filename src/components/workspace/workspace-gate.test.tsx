import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';

import { useActiveWorkspaceId, WorkspaceGate } from './workspace-gate';

function answer(status: number, body: unknown) {
  return { ok: status < 400, status, json: async () => body };
}

const PICK = {
  status: 'selection_required',
  candidates: [
    { id: 'tenant-a', displayName: 'Age Care Alpha' },
    { id: 'tenant-b', displayName: 'Age Care Beta' },
  ],
};

function App() {
  return <p>Working in {useActiveWorkspaceId() ?? 'no workspace'}</p>;
}

describe('3796-apps-sso-template:AC-6 workspace picker', () => {
  beforeEach(() => {
    global.fetch = jest.fn();
  });

  it('shows the app straight away for one eligible workspace', async () => {
    (global.fetch as jest.Mock).mockResolvedValue(
      answer(200, { status: 'resolved', activeTenantId: 'tenant-a' }),
    );

    render(
      <WorkspaceGate>
        <App />
      </WorkspaceGate>,
    );

    expect(await screen.findByText('Working in tenant-a')).toBeVisible();
    expect(screen.queryByRole('button')).toBeNull();
    expect((global.fetch as jest.Mock).mock.calls[0][0]).toBe(
      '/api/eai/workspace',
    );
  });

  it('asks a person in several workspaces to choose, and sends the choice', async () => {
    (global.fetch as jest.Mock)
      .mockResolvedValueOnce(answer(200, PICK))
      .mockResolvedValueOnce(
        answer(200, { status: 'resolved', activeTenantId: 'tenant-b' }),
      );

    render(
      <WorkspaceGate>
        <App />
      </WorkspaceGate>,
    );

    await userEvent.click(
      await screen.findByRole('button', { name: 'Age Care Beta' }),
    );

    expect(await screen.findByText('Working in tenant-b')).toBeVisible();
    const [url, init] = (global.fetch as jest.Mock).mock.calls[1];
    expect(url).toBe('/api/eai/workspace');
    expect(init.method).toBe('POST');
    expect(JSON.parse(init.body)).toEqual({ tenantId: 'tenant-b' });
  });

  it('shows the picker again when the choice is refused', async () => {
    (global.fetch as jest.Mock)
      .mockResolvedValueOnce(answer(200, PICK))
      .mockResolvedValueOnce(answer(403, PICK));

    render(
      <WorkspaceGate>
        <App />
      </WorkspaceGate>,
    );
    await userEvent.click(
      await screen.findByRole('button', { name: 'Age Care Alpha' }),
    );

    expect(
      await screen.findByText(
        'That workspace is not available. Choose another.',
      ),
    ).toBeVisible();
    expect(screen.getByRole('button', { name: 'Age Care Beta' })).toBeVisible();
    expect(screen.queryByText(/Working in/)).toBeNull();
  });

  it('leaves a signed-out visitor to the app sign-in', async () => {
    (global.fetch as jest.Mock).mockResolvedValue(answer(401, {}));

    render(
      <WorkspaceGate>
        <App />
      </WorkspaceGate>,
    );

    expect(await screen.findByText('Working in no workspace')).toBeVisible();
  });

  it('shows the no-workspace message', async () => {
    (global.fetch as jest.Mock).mockResolvedValue(
      answer(200, {
        status: 'blocked',
        message: "You haven't been added yet. Ask your admin.",
      }),
    );

    render(
      <WorkspaceGate>
        <App />
      </WorkspaceGate>,
    );

    await waitFor(() =>
      expect(
        screen.getByText("You haven't been added yet. Ask your admin."),
      ).toBeVisible(),
    );
    expect(screen.queryByText(/Working in/)).toBeNull();
  });
});
