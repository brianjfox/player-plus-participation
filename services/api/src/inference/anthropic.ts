/** Claude through the official Anthropic SDK. */
import Anthropic from '@anthropic-ai/sdk';
import { betaZodOutputFormat } from '@anthropic-ai/sdk/helpers/beta/zod';
import type { Provider } from '../settings.ts';
import { InferenceError, SCREENING_PROMPT, ScreeningSchema, type Frame, type ProviderClient, type Screening } from './types.ts';

/** Used when an administrator has not chosen a model. */
export const DEFAULT_CLAUDE_MODEL = 'claude-opus-5-5';

function explain(error: unknown): InferenceError {
  if (error instanceof Anthropic.AuthenticationError) return new InferenceError('The API key was rejected');
  if (error instanceof Anthropic.PermissionDeniedError) return new InferenceError('This API key is not allowed to use that model');
  if (error instanceof Anthropic.NotFoundError) return new InferenceError('That model was not found');
  if (error instanceof Anthropic.RateLimitError) return new InferenceError('Rate limited by Anthropic; try again shortly');
  if (error instanceof Anthropic.APIConnectionError) return new InferenceError('Could not reach the Anthropic API');
  if (error instanceof Anthropic.APIError) return new InferenceError(`Anthropic API error ${error.status ?? ''}: ${error.message}`);
  return new InferenceError(error instanceof Error ? error.message : String(error));
}

export function anthropicClient(provider: Provider): ProviderClient {
  const client = new Anthropic({ apiKey: provider.apiKey, ...(provider.baseUrl ? { baseURL: provider.baseUrl } : {}), timeout: 120_000 });
  return {
    async test(model) {
      try {
        // Reads model metadata; uses no tokens.
        const m = await client.models.retrieve(model || DEFAULT_CLAUDE_MODEL);
        return `Connected. ${m.display_name} is available.`;
      } catch (e) {
        throw explain(e);
      }
    },
    async listModels() {
      try {
        const ids: string[] = [];
        for await (const m of client.models.list()) ids.push(m.id);
        return ids;
      } catch (e) {
        throw explain(e);
      }
    },
    async screenClip(model, frames): Promise<Screening> {
      try {
        const response = await client.beta.messages.parse({
          model: model || DEFAULT_CLAUDE_MODEL,
          max_tokens: 4000,
          // If a safety classifier declines, the API retries on a fallback model in the same call.
          betas: ['server-side-fallback-2026-07-01'],
          fallbacks: 'default',
          output_config: { effort: 'low', format: betaZodOutputFormat(ScreeningSchema) },
          messages: [
            {
              role: 'user',
              content: [
                ...frames.map((f) => ({ type: 'image' as const, source: { type: 'base64' as const, media_type: 'image/jpeg' as const, data: f.jpeg.toString('base64') } })),
                { type: 'text' as const, text: SCREENING_PROMPT },
              ],
            },
          ],
        });
        if (response.stop_reason === 'refusal') throw new InferenceError('The model declined to assess this clip');
        if (!response.parsed_output) throw new InferenceError(`No usable answer (stopped: ${response.stop_reason})`);
        return response.parsed_output;
      } catch (e) {
        throw e instanceof InferenceError ? e : explain(e);
      }
    },
  };
}
