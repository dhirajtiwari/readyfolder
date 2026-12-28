// Optional bring-your-own-key AI client. The key is passed in as an argument, used once for the request,
// and never stored, logged or put in a URL by this module.
import type { RedactedPayload } from './redact';

export type Provider = 'anthropic' | 'xai';

export const PROVIDERS: Record<Provider, { label: string; endpoint: string; defaultModel: string }> = {
  anthropic: { label: 'Anthropic (Claude)', endpoint: 'https://api.anthropic.com/v1/messages', defaultModel: 'claude-sonnet-4-5' },
  xai: { label: 'xAI (Grok)', endpoint: 'https://api.x.ai/v1/chat/completions', defaultModel: 'grok-4' },
};

export interface BuiltRequest {
  url: string;
  init: { method: 'POST'; headers: Record<string, string>; body: string };
}

export function buildProviderRequest(provider: Provider, apiKey: string, model: string, payload: RedactedPayload): BuiltRequest {
  const content = JSON.stringify(payload);
  if (provider === 'anthropic') {
    return {
      url: PROVIDERS.anthropic.endpoint,
      init: {
        method: 'POST',
        headers: {
          'content-type': 'application/json',
          'x-api-key': apiKey,
          'anthropic-version': '2023-06-01',
          'anthropic-dangerous-direct-browser-access': 'true',
        },
        body: JSON.stringify({ model, max_tokens: 800, messages: [{ role: 'user', content }] }),
      },
    };
  }
  return {
    url: PROVIDERS.xai.endpoint,
    init: {
      method: 'POST',
      headers: { 'content-type': 'application/json', authorization: `Bearer ${apiKey}` },
      body: JSON.stringify({ model, messages: [{ role: 'user', content }] }),
    },
  };
}

export function extractText(provider: Provider, json: unknown): string {
  const j = json as Record<string, unknown>;
  if (provider === 'anthropic') {
    const blocks = Array.isArray(j.content) ? (j.content as { type?: string; text?: string }[]) : [];
    return blocks.filter((b) => b.type === 'text' && typeof b.text === 'string').map((b) => b.text).join('\n');
  }
  const choices = Array.isArray(j.choices) ? (j.choices as { message?: { content?: string } }[]) : [];
  return choices.map((c) => c.message?.content ?? '').join('\n');
}

export async function sendToProvider(
  provider: Provider,
  apiKey: string,
  model: string,
  payload: RedactedPayload,
  fetchImpl: typeof fetch = fetch,
): Promise<string> {
  const req = buildProviderRequest(provider, apiKey, model, payload);
  const res = await fetchImpl(req.url, req.init);
  if (!res.ok) throw new Error(`Provider returned HTTP ${res.status}`);
  return extractText(provider, await res.json());
}

/** Deterministic offline "AI review" so the workflow can be inspected with no key and no network. */
export function simulateReview(payload: RedactedPayload): string {
  const lines: string[] = [];
  lines.push('SIMULATED AI REVIEW (synthetic, generated offline by fixed rules, not by an AI model). Advisory only.');
  lines.push(`Checklist: ${payload.packTitle}. Score ${payload.score}/100 as of ${payload.asOfDate}.`, '');
  const order = { core: 0, recommended: 1, optional: 2 } as Record<string, number>;
  const gaps = payload.items
    .filter((i) => i.status === 'missing' || i.status === 'expired')
    .sort((a, b) => (order[a.importance] ?? 3) - (order[b.importance] ?? 3) || a.label.localeCompare(b.label));
  if (gaps.length === 0) lines.push('No missing or expired items were found.');
  gaps.forEach((g, i) => {
    lines.push(`${i + 1}. ${g.label} (${g.importance}) is ${g.status === 'expired' ? `expired since ${g.expiryDate ?? 'an earlier date'}` : 'missing'}: gather or renew this record and attach a copy.`);
  });
  const soon = payload.items.filter((i) => i.status === 'expiring_soon');
  if (soon.length) {
    lines.push('', 'Coming up soon:');
    for (const s of soon) lines.push(`- ${s.label}: due ${s.expiryDate ?? ''}. Plan the renewal.`);
  }
  lines.push('', 'Check current requirements yourself with the relevant official sources or a qualified adviser.');
  return lines.join('\n');
}
