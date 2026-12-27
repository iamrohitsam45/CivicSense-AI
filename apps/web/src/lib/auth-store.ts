import type { AuthResult, UserDto } from '@civicsense/shared-types';
import { create } from 'zustand';

interface AuthState {
  /** loading until the first silent refresh finishes, so guarded pages do not flash the sign-in form. */
  status: 'loading' | 'in' | 'out';
  user: UserDto | null;
  /** Kept in memory only. The refresh token lives in an httpOnly cookie that scripts cannot read. */
  token: string | null;
  signIn: (r: Pick<AuthResult, 'user' | 'accessToken'>) => void;
  setUser: (u: UserDto) => void;
  signOut: () => void;
}
export const useAuth = create<AuthState>((set) => ({
  status: 'loading',
  user: null,
  token: null,
  signIn: (r) => set({ status: 'in', user: r.user, token: r.accessToken }),
  setUser: (user) => set({ user }),
  signOut: () => set({ status: 'out', user: null, token: null }),
}));

export const homeFor = (role?: string) => (role === 'ADMIN' || role === 'SUPER_ADMIN' ? '/app/admin' : role === 'FIELD_WORKER' ? '/app/tasks' : '/app');
/** Only same-site paths are followed after sign-in, so a crafted link cannot bounce people elsewhere. */
export const safeNext = (next: string | null, fallback: string) => (next && /^\/(?![/\\])/.test(next) ? next : fallback);
