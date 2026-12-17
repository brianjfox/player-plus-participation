/**
 * Any server that speaks the OpenAI chat-completions protocol: OpenAI itself,
 * or a self-hosted or third-party endpoint such as Ollama, LM Studio or vLLM.
 * Plain HTTP, no SDK. Claude is never called through this file.
 */
import type { Provider } from '../settings.ts';
import { InferenceError, SCREENING_PROMPT, ScreeningSchema, type Frame, type ProviderClient, type Screening } from './types.ts';

const OPENAI_BASE = 'https://api.openai.com/v1';

export function openAiCompatibleClient(provider: Provider): ProviderClient {
  const base = provider.baseUrl || OPENAI_BASE;
  const headers: Record<string, string> = { 'content-type': 'application/json', ...(provider.apiKey ? { authorization: `Bearer ${provider.apiKey}` } : {}) };

  async function call(path: string, init?: RequestInit): Promise<any> {
    let res: Response;
    try {
      res = await fetch(`${base}${path}`, { ...init, headers, signal: AbortSignal.timeout(120_000) });
    } catch (e) {
      throw new InferenceError(`Could not reach ${base}: ${e instanceof Error ? e.message : e}`);
    }
    const text = await res.text();
    if (res.status === 401 || res.status === 403) throw new InferenceError('The API key was rejected');
    if (!res.ok) throw new InferenceError(`${base} answered ${res.status}: ${text.slice(0, 200)}`);
    try {
      return JSON.parse(text);
    } catch {
      throw new InferenceError(`${base} did not answer with JSON`);
    }
  }

  const listModels = async (): Promise<string[]> => {
    const body = await call('/models');
    return Array.isArray(body?.data) ? body.data.map((m: { id: string }) => m.id).filter(Boolean) : [];
  };

  return {
    listModels,
    async test(model) {
      const models = await listModels();
      if (model && !models.includes(model)) return `Connected, but ${model} is not in the ${models.length} models this server lists.`;
      return `Connected. ${models.length} models available.`;
    },
    async screenClip(model, frames: Frame[]): Promise<Screening> {
      if (!model) throw new InferenceError('No model chosen');
      const body = await call('/chat/completions', {
        method: 'POST',
        body: JSON.stringify({
          model,
          response_format: { type: 'json_object' },
          messages: [
            {
              role: 'user',
              content: [
                ...frames.map((f) => ({ type: 'image_url', image_url: { url: `data:image/jpeg;base64,${f.jpeg.toString('base64')}` } })),
                {
                  type: 'text',
                  text: `${SCREENING_PROMPT}\n\nAnswer with one JSON object and nothing else, with exactly these keys: "looksUsable" (boolean), "summary" (string), "concerns" (array of strings), "subjects" (array of strings).`,
                },
              ],
            },
          ],
        }),
      });
      const content = body?.choices?.[0]?.message?.content;
      if (typeof content !== 'string') throw new InferenceError('The model returned no text');
      let json: unknown;
      try {
        json = JSON.parse(content.replace(/^```(?:json)?\s*|\s*```$/g, ''));
      } catch {
        throw new InferenceError('The model did not return JSON');
      }
      const parsed = ScreeningSchema.safeParse(json);
      if (!parsed.success) throw new InferenceError('The model returned JSON in the wrong shape');
      return parsed.data;
    },
  };
}
