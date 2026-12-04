'use client';

import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useState,
  type ReactNode,
} from 'react';
import Link from 'next/link';

const BASE_PATH = (process.env.NEXT_PUBLIC_APP_BASE_PATH ?? '').replace(
  /\/+$/,
  '',
);
const ENDPOINT = `${BASE_PATH}/api/eai/workspace`;
const UNAVAILABLE =
  'Your workspace is unavailable right now. Please try again shortly.';
const REFUSED = 'That workspace is not available. Choose another.';

interface Candidate {
  id: string;
  displayName: string;
}

type GateState =
  | { kind: 'loading' }
  | { kind: 'ready'; activeTenantId: string | null }
  | { kind: 'pick'; candidates: Candidate[]; refused: boolean }
  | { kind: 'blocked'; message: string };

const ActiveWorkspace = createContext<string | null>(null);

/** The workspace group mode resolved for this person, or `null` outside group mode. */
export function useActiveWorkspaceId(): string | null {
  return useContext(ActiveWorkspace);
}

function gateState(
  status: number,
  body: unknown,
  afterChoice: boolean,
): GateState {
  const answer = (body ?? {}) as Record<string, unknown>;
  if (
    answer.status === 'resolved' &&
    typeof answer.activeTenantId === 'string'
  ) {
    return { kind: 'ready', activeTenantId: answer.activeTenantId };
  }
  if (
    answer.status === 'selection_required' &&
    Array.isArray(answer.candidates)
  ) {
    return {
      kind: 'pick',
      candidates: answer.candidates as Candidate[],
      refused: afterChoice,
    };
  }
  if (answer.status === 'blocked' && typeof answer.message === 'string') {
    return { kind: 'blocked', message: answer.message };
  }
  // Signed out: the app shows its own sign-in.
  if (status === 401) return { kind: 'ready', activeTenantId: null };
  return { kind: 'blocked', message: UNAVAILABLE };
}

/**
 * Group mode (Issues2025#3796): shows the app only once the person's workspace
 * is known, and a picker for people in several. The app's hooks then use that
 * workspace instead of `NEXT_PUBLIC_EAI_TENANT_ID`, the vendor's own.
 */
export function WorkspaceGate({ children }: { children: ReactNode }) {
  const [state, setState] = useState<GateState>({ kind: 'loading' });

  const load = useCallback(async (choice?: string) => {
    try {
      const response = await fetch(
        ENDPOINT,
        choice
          ? {
              method: 'POST',
              headers: { 'Content-Type': 'application/json' },
              body: JSON.stringify({ tenantId: choice }),
            }
          : undefined,
      );
      const body: unknown = await response.json().catch(() => null);
      setState(gateState(response.status, body, choice !== undefined));
    } catch {
      setState({ kind: 'blocked', message: UNAVAILABLE });
    }
  }, []);

  useEffect(() => {
    void load();
  }, [load]);

  if (state.kind === 'loading') return null;
  if (state.kind === 'ready') {
    return (
      <ActiveWorkspace.Provider value={state.activeTenantId}>
        {children}
      </ActiveWorkspace.Provider>
    );
  }
  return (
    <main className='flex min-h-svh items-center justify-center bg-slate-50 p-6'>
      <section className='w-full max-w-sm rounded-2xl border border-slate-200 bg-white p-8 shadow-sm'>
        {state.kind === 'blocked' ? (
          <>
            <p role='alert' className='text-slate-800'>
              {state.message}
            </p>
            <Link className='mt-4 inline-block underline' href='/auth/signout'>
              Sign out
            </Link>
          </>
        ) : (
          <>
            <h1 className='text-xl font-semibold text-slate-950'>
              Choose a workspace
            </h1>
            {state.refused ? (
              <p role='alert' className='mt-2 text-sm text-red-700'>
                {REFUSED}
              </p>
            ) : null}
            <ul className='mt-4 flex flex-col gap-2'>
              {state.candidates.map((candidate) => (
                <li key={candidate.id}>
                  <button
                    type='button'
                    className='w-full rounded-md border border-slate-300 px-4 py-2 text-left'
                    onClick={() => void load(candidate.id)}
                  >
                    {candidate.displayName}
                  </button>
                </li>
              ))}
            </ul>
          </>
        )}
      </section>
    </main>
  );
}
