import type { Provider } from '../settings.ts';
import { anthropicClient } from './anthropic.ts';
import { openAiCompatibleClient } from './openai-compatible.ts';
import type { ProviderClient } from './types.ts';

export * from './types.ts';
export { DEFAULT_CLAUDE_MODEL } from './anthropic.ts';

export type ClientFactory = (provider: Provider) => ProviderClient;

export const clientFor: ClientFactory = (provider) => (provider.kind === 'anthropic' ? anthropicClient(provider) : openAiCompatibleClient(provider));
