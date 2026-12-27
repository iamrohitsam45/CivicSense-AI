import { type AiProvider, AiProviderError, type AiRequest } from '../provider';

interface GeminiResponse {
  candidates?: { content?: { parts?: { text?: string; thought?: boolean }[] }; finishReason?: string }[];
  usageMetadata?: { promptTokenCount?: number; candidatesTokenCount?: number; thoughtsTokenCount?: number };
}

export class GeminiProvider implements AiProvider {
  readonly name = 'gemini';
  readonly simulated = false;
  constructor(
    readonly model: string,
    private apiKey: string,
    private baseUrl = 'https://generativelanguage.googleapis.com',
  ) {}

  async complete(req: AiRequest) {
    let res: Response;
    try {
      res = await fetch(`${this.baseUrl}/v1beta/models/${encodeURIComponent(this.model)}:generateContent`, {
        method: 'POST',
        headers: { 'content-type': 'application/json', 'x-goog-api-key': this.apiKey },
        signal: req.signal,
        body: JSON.stringify({
          systemInstruction: { parts: [{ text: req.system }] },
          contents: [
            {
              role: 'user',
              parts: [
                ...(req.images ?? []).flatMap((i) => [
                  { text: `${i.label}:` },
                  { inlineData: { mimeType: 'image/jpeg', data: i.jpeg.toString('base64') } },
                ]),
                { text: req.prompt },
              ],
            },
          ],
          generationConfig: {
            responseMimeType: 'application/json',
            responseJsonSchema: req.schema,
            maxOutputTokens: req.maxTokens,
          },
        }),
      });
    } catch (e) {
      throw new AiProviderError(`Gemini request failed: ${(e as Error).name}`, true);
    }
    if (!res.ok) throw new AiProviderError(`Gemini API error ${res.status}`, res.status === 429 || res.status >= 500);
    const body = (await res.json()) as GeminiResponse;
    const c = body.candidates?.[0];
    if (!c || (c.finishReason && c.finishReason !== 'STOP')) {
      throw new AiProviderError(`Gemini stopped early: ${c?.finishReason ?? 'no candidate'}`, false);
    }
    const text = c.content?.parts?.filter((p) => !p.thought).map((p) => p.text ?? '').join('') ?? '';
    try {
      const u = body.usageMetadata;
      return {
        json: JSON.parse(text) as unknown,
        usage: {
          inputTokens: u?.promptTokenCount ?? 0,
          outputTokens: (u?.candidatesTokenCount ?? 0) + (u?.thoughtsTokenCount ?? 0),
        },
      };
    } catch {
      throw new AiProviderError('The model returned malformed JSON', true);
    }
  }
}
