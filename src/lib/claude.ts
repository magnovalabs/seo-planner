// One place that talks to the Claude API. The key is the user's own, kept in this browser only.
import type Anthropic from '@anthropic-ai/sdk';

export const CLAUDE_MODELS = [
  { id: 'claude-opus-5-5', label: 'Claude Opus 5.5', note: 'Best balance for briefs, outlines and audits' },
  { id: 'claude-sonnet-5-5', label: 'Claude Sonnet 5.5', note: 'Faster and cheaper, good for bulk titles and metas' },
  { id: 'claude-haiku-5-5', label: 'Claude Haiku 5.5', note: 'Cheapest, for simple bulk jobs' },
  { id: 'claude-fable-5-2', label: 'Claude Fable 5.2', note: 'Most capable, highest price' }
] as const;
export const DEFAULT_MODEL = 'claude-opus-5-5';

export interface ClaudeOptions {
  apiKey: string;
  model?: string;
  system?: string;
  maxTokens?: number;
  signal?: AbortSignal;
}

/** Send one prompt, get the answer text. Streams under the hood so long answers do not time out. */
export async function callClaude(prompt: string, { apiKey, model = DEFAULT_MODEL, system, maxTokens = 16000, signal }: ClaudeOptions): Promise<string> {
  // the API library is fetched on first use, so the app opens without it
  let SDK: typeof import('@anthropic-ai/sdk').default;
  try {
    ({ default: SDK } = await import('@anthropic-ai/sdk'));
  } catch {
    throw new Error('Could not load the Claude library. Check your connection and reload the page.');
  }
  const client = new SDK({ apiKey, dangerouslyAllowBrowser: true });
  const params: Record<string, unknown> = {
    model,
    max_tokens: maxTokens,
    output_config: { effort: 'medium' },
    messages: [{ role: 'user', content: prompt }]
  };
  if (system) params.system = system;
  // If a safety check declines the request, the API retries it on another model in the same call.
  // Haiku has no such retry on the server.
  if (!/haiku/.test(model)) {
    params.betas = ['server-side-fallback-2026-07-01'];
    params.fallbacks = 'default';
  }
  let message: Anthropic.Beta.BetaMessage;
  try {
    message = await client.beta.messages.stream(params as never, { signal }).finalMessage();
  } catch (error) {
    if (error instanceof SDK.AuthenticationError) throw new Error('Claude did not accept this API key. Check it in Settings.');
    if (error instanceof SDK.PermissionDeniedError) throw new Error('This API key is not allowed to use the chosen model.');
    if (error instanceof SDK.RateLimitError) throw new Error('Claude is rate limiting this key right now. Wait a minute and try again.');
    if (error instanceof SDK.APIConnectionError) throw new Error('Could not reach the Claude API. Check your internet connection.');
    if (error instanceof SDK.APIError) throw new Error(error.message || `Claude API error ${error.status}`);
    throw error;
  }
  if (message.stop_reason === 'refusal') throw new Error('Claude declined this request. Try rephrasing it.');
  const text = message.content
    .map(block => (block.type === 'text' ? block.text : ''))
    .join('\n')
    .trim();
  if (!text) throw new Error('Claude returned an empty answer.');
  if (message.stop_reason === 'max_tokens') return text + '\n\n[The answer was cut off at the length limit.]';
  return text;
}

/** Pull the first JSON value out of an answer that may wrap it in prose or a code fence. */
export function parseJsonAnswer<T = unknown>(text: string): T {
  const fenced = text.match(/```(?:json)?\s*([\s\S]*?)```/);
  const body = (fenced ? fenced[1] : text).trim();
  const start = body.search(/[[{]/);
  if (start < 0) throw new Error('Claude did not return the expected list.');
  const open = body[start],
    close = open === '[' ? ']' : '}';
  const end = body.lastIndexOf(close);
  if (end <= start) throw new Error('Claude did not return the expected list.');
  return JSON.parse(body.slice(start, end + 1)) as T;
}
