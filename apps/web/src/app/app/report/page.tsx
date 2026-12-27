import type { Metadata } from 'next';
import { ReportFlow } from '@/features/report/report-flow';

export const metadata: Metadata = { title: 'Report an issue' };
export default function Page() {
  return <ReportFlow />;
}
