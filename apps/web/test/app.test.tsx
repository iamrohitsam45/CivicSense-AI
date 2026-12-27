import type { ComplaintDetailDto, DashboardDto, UserDto } from '@civicsense/shared-types';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import type { ReactElement } from 'react';
import { describe, expect, it, vi } from 'vitest';
import Dashboard from '../src/app/app/admin/page';
import { AssistantPanel } from '../src/features/assistant/assistant-panel';
import { ComplaintDetail } from '../src/features/complaints/complaint-detail';
import { ReportFlow } from '../src/features/report/report-flow';
import { AuthForm } from '../src/features/shell/auth-form';
import { api, ApiError, refreshSession } from '../src/lib/api';
import { homeFor, safeNext, useAuth } from '../src/lib/auth-store';

const user: UserDto = { id: 'u1', name: 'Asha Test', email: 'a@test.example', role: 'CITIZEN', language: 'en', isDemo: false, isActive: true, createdAt: '2026-01-01T00:00:00Z', department: null };
const signIn = (role: UserDto['role'] = 'CITIZEN') => useAuth.setState({ status: 'in', token: 't1', user: { ...user, role } });
const show = (el: ReactElement) => render(<QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}>{el}</QueryClientProvider>);
type Handler = (path: string, init: RequestInit) => [status: number, body: unknown];
function mockApi(h: Handler) {
  const f = vi.fn(async (url: string, init: RequestInit) => {
    const [status, body] = h(url.replace('/api/v1', ''), init);
    return new Response(JSON.stringify(status < 400 ? { success: true, data: body } : { success: false, error: body }), { status });
  });
  vi.stubGlobal('fetch', f);
  return f;
}
const bodyOf = (init: RequestInit) => JSON.parse(String(init.body)) as Record<string, unknown>;

describe('api client', () => {
  it('shares one refresh between parallel requests, then retries them', async () => {
    signIn();
    let refreshes = 0;
    mockApi((p, init) => {
      if (p === '/auth/refresh') { refreshes++; return [200, { user, accessToken: 't2' }]; }
      return (init.headers as Record<string, string>).Authorization === 'Bearer t2' ? [200, 'ok'] : [401, { code: 'INVALID_TOKEN', message: 'x' }];
    });
    expect(await Promise.all([api('/a'), api('/b'), api('/c')])).toEqual(['ok', 'ok', 'ok']);
    expect(refreshes).toBe(1);
  });
  it('does not mistake a wrong confirmation password for an ended session', async () => {
    signIn();
    const f = mockApi(() => [401, { code: 'INVALID_CREDENTIALS', message: 'Password is incorrect' }]);
    await expect(api('/users/me', { method: 'DELETE', json: {} })).rejects.toThrow('Password is incorrect');
    expect(f).toHaveBeenCalledTimes(1);
    expect(useAuth.getState().status).toBe('in');
  });
  it('signs out when the session is over, but not when the network is down', async () => {
    signIn();
    vi.stubGlobal('fetch', vi.fn().mockRejectedValue(new TypeError('offline')));
    await expect(refreshSession()).rejects.toBeInstanceOf(ApiError);
    expect(useAuth.getState().status).toBe('in');
    mockApi(() => [401, { code: 'SESSION_EXPIRED', message: 'x' }]);
    expect(await refreshSession()).toBeNull();
    expect(useAuth.getState().status).toBe('out');
  });
});

describe('navigation safety', () => {
  it('only follows same-site paths', () => {
    expect(safeNext('/app/map', '/x')).toBe('/app/map');
    for (const bad of ['https://evil.example', '//evil.example', '/\\evil.example', 'javascript:alert(1)', null]) expect(safeNext(bad, '/x')).toBe('/x');
  });
  it('sends each role home', () => {
    expect([homeFor('CITIZEN'), homeFor('ADMIN'), homeFor('FIELD_WORKER'), homeFor('SUPER_ADMIN')]).toEqual(['/app', '/app/admin', '/app/tasks', '/app/admin']);
  });
});

describe('sign-up form', () => {
  it('explains invalid fields and sends nothing', async () => {
    const f = mockApi(() => [200, {}]);
    show(<AuthForm mode="register" />);
    await userEvent.type(screen.getByLabelText('Email'), 'nope');
    await userEvent.type(screen.getByLabelText('Password'), 'short');
    await userEvent.click(screen.getByRole('button', { name: 'Create account' }));
    expect(await screen.findByText('Use at least 10 characters')).toBeInTheDocument();
    expect(screen.getByLabelText('Email')).toHaveAttribute('aria-invalid', 'true');
    expect(f).not.toHaveBeenCalled();
  });
  it('signs in and shows server errors', async () => {
    let n = 0;
    mockApi(() => (n++ === 0 ? [401, { code: 'INVALID_CREDENTIALS', message: 'Email or password is incorrect' }] : [200, { user, accessToken: 'tok' }]));
    show(<AuthForm mode="login" />);
    await userEvent.type(screen.getByLabelText('Email'), 'a@test.example');
    await userEvent.type(screen.getByLabelText('Password'), 'whatever');
    await userEvent.click(screen.getByRole('button', { name: 'Log in' }));
    expect(await screen.findByRole('alert')).toHaveTextContent('Email or password is incorrect');
    await userEvent.click(screen.getByRole('button', { name: 'Log in' }));
    await waitFor(() => expect(useAuth.getState().token).toBe('tok'));
  });
});

describe('reporting', () => {
  it('goes from words to a labelled draft to a sent report', async () => {
    signIn();
    let sent: Record<string, unknown> = {};
    mockApi((p, init) => {
      if (p === '/ai/analyze-text') return [200, { simulated: true, notice: 'Simulated result from keyword rules.', result: { category: 'ROAD_DAMAGE', title: 'Pothole reported', description: 'Deep pothole near stop', severity: 'HIGH', confidence: 0.7, suggestedDepartment: 'ROAD_MAINTENANCE', requiresHumanReview: true } }];
      if (p === '/ai/detect-duplicates') return [200, [{ score: 0.8, distanceMeters: 40, signals: {}, complaint: { id: 'd1', title: 'Same pothole', status: 'VERIFIED' } }]];
      if (p === '/complaints') { sent = bodyOf(init); return [201, { id: 'c1', ticket: 'CS-2026-000001' }]; }
      return [200, { type: 'FeatureCollection', features: [] }];
    });
    show(<ReportFlow />);
    const next = screen.getByRole('button', { name: 'Choose the location' });
    expect(next).toBeDisabled();
    await userEvent.type(screen.getByLabelText('Describe it'), 'Deep pothole near stop');
    await userEvent.click(next);
    await userEvent.click(await screen.findByLabelText('Choose the location of the issue'));
    await userEvent.click(screen.getByRole('button', { name: 'Draft my report' }));
    expect(await screen.findByText('Simulated AI')).toBeInTheDocument();
    expect(screen.getByText('Same pothole')).toBeInTheDocument();
    await userEvent.selectOptions(screen.getByLabelText('Severity'), 'CRITICAL');
    await userEvent.click(screen.getByRole('button', { name: 'Send report' }));
    await waitFor(() => expect(sent).toMatchObject({ category: 'ROAD_DAMAGE', severity: 'CRITICAL', lat: 12.97, asDraft: false, photosPublic: false }));
    expect(sent.clientRequestId).toMatch(/^[0-9a-f-]{36}$/);
  });
});

const detail = (over: Partial<ComplaintDetailDto> = {}): ComplaintDetailDto => ({
  id: 'c1', ticket: 'CS-2026-000001', title: 'Deep pothole', description: '<img src=x onerror=alert(1)>', category: 'ROAD_DAMAGE', severity: 'HIGH', status: 'RESOLUTION_SUBMITTED',
  location: { lat: 12.9, lng: 77.5, approximate: false }, supportCount: 2, slaState: 'ON_TRACK', isDemo: true, createdAt: '2026-01-01T00:00:00Z', updatedAt: '2026-01-01T00:00:00Z', photos: [], comments: [], photosPublic: false,
  timeline: [{ id: 't', from: null, to: 'SUBMITTED', actorRole: 'CITIZEN', at: '2026-01-01T00:00:00Z' }],
  evidence: [{ id: 'e', notes: 'Filled it', before: [], after: [], submittedByName: 'W', createdAt: '2026-01-01T00:00:00Z', verification: { status: 'COMPLETED', outcome: 'INCONCLUSIVE', simulated: true } }],
  viewer: { isOwner: false, hasSupported: false, allowedTransitions: ['RESOLVED', 'IN_PROGRESS'], canAssign: false, canSubmitResolution: false, canGiveFeedback: false }, ...over,
});
describe('complaint page', () => {
  it('asks for a reason where one is required and renders user text safely', async () => {
    signIn('ADMIN');
    let sent: unknown;
    mockApi((p, init) => { if (p.endsWith('/status')) sent = bodyOf(init); return [200, detail()]; });
    const { container } = show(<ComplaintDetail id="c1" />);
    expect(await screen.findByText('<img src=x onerror=alert(1)>')).toBeInTheDocument();
    expect(container.querySelector('img[src="x"]')).toBeNull();
    expect(screen.getByText('This is advice. You decide whether the work is complete.')).toBeInTheDocument();
    await userEvent.click(screen.getByRole('button', { name: 'Send back' }));
    const dialog = await screen.findByRole('dialog');
    expect(within(dialog).getByRole('button', { name: 'Send back' })).toBeDisabled();
    await userEvent.type(within(dialog).getByLabelText('Reason'), 'Edges are loose');
    await userEvent.click(within(dialog).getByRole('button', { name: 'Send back' }));
    await waitFor(() => expect(sent).toEqual({ status: 'IN_PROGRESS', note: 'Edges are loose' }));
  });
  it('offers signed-out visitors no actions', async () => {
    mockApi(() => [200, detail({ evidence: [], viewer: { isOwner: false, hasSupported: false, allowedTransitions: [], canAssign: false, canSubmitResolution: false, canGiveFeedback: false } })]);
    show(<ComplaintDetail id="c1" />);
    await screen.findByText('Deep pothole');
    expect(screen.queryByRole('button', { name: /support|assign|comment/i })).toBeNull();
  });
});

describe('dashboard', () => {
  const data: DashboardDto = {
    totals: { total: 160, open: 41, resolved: 110, critical: 3, slaBreached: 7, awaitingReview: 5, avgResolutionHours: 96, avgFirstResponseHours: 11, slaCompliancePct: null, satisfaction: null, feedbackCount: 0 },
    byCategory: [{ category: 'GARBAGE', count: 33 }], byStatus: [], trend: [{ date: '2026-01-01', created: 4, resolved: 2 }],
    departments: [{ id: 'd', code: 'SOLID_WASTE', name: 'Solid Waste', total: 9, open: 4, resolved: 5, breached: 1, avgResolutionHours: 50 }], wards: [], workers: [], recommendations: [], recentActivity: [], demoShare: 1,
  };
  it('shows API figures, labels demo data and never invents missing ones', async () => {
    signIn('ADMIN');
    mockApi((p) => [200, p.startsWith('/admin/dashboard') ? data : []]);
    show(<Dashboard />);
    expect(await screen.findByText('Past their target')).toBeInTheDocument();
    expect(screen.getByRole('link', { name: /7 Past their target/ })).toHaveAttribute('href', '/app/admin/queue?slaState=BREACHED');
    expect(screen.getByText('Demo data')).toBeInTheDocument();
    expect(screen.getByText('4.0 days')).toBeInTheDocument();
    expect(screen.getByText('No ratings')).toBeInTheDocument();
    await userEvent.click(screen.getAllByRole('button', { name: 'Show table' })[1]!);
    expect(screen.getByRole('cell', { name: '33' })).toBeInTheDocument();
  });
});

describe('assistant', () => {
  it('shows where an answer came from', async () => {
    signIn();
    mockApi(() => [200, { answer: 'Call 1916.', language: 'en', basis: 'SOURCED', simulated: true, disclaimer: 'd', sources: [{ title: 'Water helpline', url: 'https://example.org/x', kind: 'PUBLIC_INFORMATION', reviewedAt: '2026-12-27T00:00:00Z' }] }]);
    show(<AssistantPanel />);
    await userEvent.type(screen.getByLabelText('Your question'), 'water leak{Enter}');
    expect(await screen.findByText('Call 1916.')).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'Water helpline' })).toHaveAttribute('href', 'https://example.org/x');
    expect(screen.getByText('Simulated assistant')).toBeInTheDocument();
  });
});
