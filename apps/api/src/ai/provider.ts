export interface AiUsageInfo {
  inputTokens: number;
  outputTokens: number;
}
export interface AiImage {
  label: string;
  jpeg: Buffer;
}
export type AiTask = 'analyze' | 'verify' | 'chat';

export interface AiRequest {
  task: AiTask;
  system: string;
  prompt: string;
  images?: AiImage[];
  /** JSON Schema the answer must follow. */
  schema: Record<string, unknown>;
  maxTokens: number;
  signal: AbortSignal;
  /** Structured inputs for the mock provider only. Real providers ignore this. */
  mock: unknown;
}

export interface AiProvider {
  readonly name: 'mock' | 'anthropic' | 'gemini';
  readonly model: string;
  /** True when results are rule-based stand-ins, which the UI must label as simulated. */
  readonly simulated: boolean;
  complete(req: AiRequest): Promise<{ json: unknown; usage: AiUsageInfo }>;
}

export class AiProviderError extends Error {
  constructor(
    message: string,
    readonly retryable: boolean,
  ) {
    super(message);
  }
}

/** Provider schema dialects reject numeric and length limits, so those go into descriptions; Zod enforces them after. */
export function toProviderSchema(node: unknown): Record<string, unknown> {
  const LIMITS = ['minimum', 'maximum', 'minLength', 'maxLength', 'minItems', 'maxItems', 'pattern', 'format'];
  const walk = (n: unknown): unknown => {
    if (Array.isArray(n)) return n.map(walk);
    if (!n || typeof n !== 'object') return n;
    const out: Record<string, unknown> = {};
    const notes: string[] = [];
    for (const [k, v] of Object.entries(n)) {
      if (k === '$schema') continue;
      if (LIMITS.includes(k) && typeof v !== 'object') notes.push(`${k}: ${String(v)}`);
      else out[k] = walk(v);
    }
    if (notes.length) out.description = [out.description, notes.join(', ')].filter(Boolean).join('. ');
    return out;
  };
  return walk(node) as Record<string, unknown>;
}
