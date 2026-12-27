import type { Metadata } from 'next';
import { AssistantPanel } from '@/features/assistant/assistant-panel';

export const metadata: Metadata = { title: 'Assistant' };
export default function Page() {
  return (
    <div className="mx-auto max-w-3xl">
      <h1 className="text-3xl">Civic assistant</h1>
      <p className="mb-5 mt-1 text-muted">Ask in English, Kannada or Hindi. It answers from a small reviewed knowledge base and can look up your own tickets. For emergencies call 112.</p>
      <AssistantPanel />
    </div>
  );
}
