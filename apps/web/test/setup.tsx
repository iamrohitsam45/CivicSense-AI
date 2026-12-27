import '@testing-library/jest-dom/vitest';
import { cleanup } from '@testing-library/react';
import { afterEach, vi } from 'vitest';
import { useAuth } from '../src/lib/auth-store';

vi.mock('next/navigation', () => ({
  useRouter: () => ({ push: vi.fn(), replace: vi.fn() }),
  usePathname: () => '/app',
  useSearchParams: () => new URLSearchParams(),
}));
vi.mock('@/features/map', () => ({ LeafletMap: ({ onPick, label }: { onPick?: (p: object) => void; label: string }) => <button aria-label={label} onClick={() => onPick?.({ lat: 12.97, lng: 77.59 })} /> }));
class RO { observe() {} unobserve() {} disconnect() {} }
vi.stubGlobal('ResizeObserver', RO);
Element.prototype.scrollIntoView = () => {};
URL.createObjectURL = () => 'blob:x';
URL.revokeObjectURL = () => {};
afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
  vi.stubGlobal('ResizeObserver', RO);
  useAuth.setState({ status: 'out', user: null, token: null });
});
