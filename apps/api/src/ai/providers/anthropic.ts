import Anthropic from '@anthropic-ai/sdk';
import { type AiProvider, AiProviderError, type AiRequest } from '../provider';

export class AnthropicProvider implements AiProvider {
  readonly name = 'anthropic';
  readonly simulated = false;
  private client: Anthropic;

  constructor(
    readonly model: string,
    apiKey: string,
    baseURL?: string,
  ) {
    // Retries are handled once, in the gateway.
    this.client = new Anthropic({ apiKey, maxRetries: 0, ...(baseURL ? { baseURL } : {}) });
  }

  async complete(req: AiRequest) {
    try {
      const res = await this.client.messages.create(
        {
          model: this.model,
          max_tokens: req.maxTokens,
          system: req.system,
          output_config: { format: { type: 'json_schema', schema: req.schema } },
          messages: [
            {
              role: 'user',
              content: [
                ...(req.images ?? []).flatMap((i) => [
                  { type: 'text' as const, text: `${i.label}:` },
                  {
                    type: 'image' as const,
                    source: { type: 'base64' as const, media_type: 'image/jpeg' as const, data: i.jpeg.toString('base64') },
                  },
                ]),
                { type: 'text' as const, text: req.prompt },
              ],
            },
          ],
        },
        { signal: req.signal },
      );
      if (res.stop_reason === 'refusal') throw new AiProviderError('The model declined this request', false);
      if (res.stop_reason === 'max_tokens') throw new AiProviderError('The model response was cut off', false);
      const text = res.content.find((b) => b.type === 'text');
      if (!text || text.type !== 'text') throw new AiProviderError('The model returned no text', true);
      return {
        json: JSON.parse(text.text) as unknown,
        usage: { inputTokens: res.usage.input_tokens, outputTokens: res.usage.output_tokens },
      };
    } catch (e) {
      if (e instanceof AiProviderError) throw e;
      if (e instanceof SyntaxError) throw new AiProviderError('The model returned malformed JSON', true);
      if (e instanceof Anthropic.APIError) {
        const s = e.status;
        throw new AiProviderError(`Anthropic API error ${s ?? 'network'}`, s === undefined || s === 429 || s >= 500);
      }
      throw new AiProviderError((e as Error).message, true);
    }
  }
}
