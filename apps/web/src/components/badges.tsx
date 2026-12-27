import { type ComplaintStatus, type Severity, type SlaState, STATUS_LABELS } from '@civicsense/shared-types';
import { Check, CircleDot, Clock, Flag, FlaskConical, TriangleAlert, X } from 'lucide-react';
import type { ReactNode } from 'react';
import { cn } from '@/lib/utils';

const base = 'inline-flex items-center gap-1.5 rounded-md px-2 py-0.5 text-[0.95rem] font-semibold [&_svg]:size-4';
const tone = { neutral: 'text-ink', good: 'text-good', warn: 'text-warn', serious: 'text-serious', critical: 'text-critical', brand: 'text-[color-mix(in_oklab,var(--series-1),var(--ink)_25%)]' };
const Badge = ({ t, icon, children }: { t: keyof typeof tone; icon: ReactNode; children: ReactNode }) => <span className={cn(base, 'bg-raised', tone[t])}>{icon}{children}</span>;

export function StatusBadge({ status }: { status: ComplaintStatus }) {
  const label = STATUS_LABELS[status];
  if (status === 'RESOLVED' || status === 'CLOSED') return <Badge t="good" icon={<Check aria-hidden />}>{label}</Badge>;
  if (status === 'REJECTED' || status === 'DUPLICATE') return <Badge t="neutral" icon={<X aria-hidden />}>{label}</Badge>;
  if (status === 'ESCALATED' || status === 'REOPENED') return <Badge t="serious" icon={<Flag aria-hidden />}>{label}</Badge>;
  return <Badge t="brand" icon={<CircleDot aria-hidden />}>{label}</Badge>;
}
const SEVERITY: Record<Severity, [keyof typeof tone, string]> = { LOW: ['neutral', 'Low'], MEDIUM: ['neutral', 'Medium'], HIGH: ['serious', 'High'], CRITICAL: ['critical', 'Critical'] };
export const SeverityBadge = ({ severity }: { severity: Severity }) => <Badge t={SEVERITY[severity][0]} icon={<TriangleAlert aria-hidden />}>{SEVERITY[severity][1]}</Badge>;
export function SlaBadge({ state }: { state: SlaState }) {
  if (state === 'BREACHED') return <Badge t="critical" icon={<Clock aria-hidden />}>Overdue</Badge>;
  if (state === 'AT_RISK') return <Badge t="warn" icon={<Clock aria-hidden />}>Due soon</Badge>;
  if (state === 'MISSED') return <Badge t="neutral" icon={<Clock aria-hidden />}>Fixed late</Badge>;
  if (state === 'MET') return <Badge t="good" icon={<Clock aria-hidden />}>Fixed on time</Badge>;
  return null;
}
export const SimulatedBadge = ({ children = 'Simulated AI' }: { children?: ReactNode }) => <Badge t="warn" icon={<FlaskConical aria-hidden />}>{children}</Badge>;
export const DemoBadge = () => <SimulatedBadge>Demo data</SimulatedBadge>;
