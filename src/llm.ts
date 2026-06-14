/**
 * llm.ts — Groq LLM client (same model and free tier as bots-agent).
 *
 * Free tier limits (llama-3.3-70b-versatile): 30 RPM, 6 000 TPM, 1 000 RPD.
 * Each exploration cycle costs exactly one request, so a default session
 * (6 cycles + awakening + final report) uses ~8 requests.
 */

import Groq from 'groq-sdk';
import { config } from './config.js';

const client = new Groq({ apiKey: config.groq.apiKey });

export interface ChatOptions {
  json?: boolean;
  maxTokens?: number;
  temperature?: number;
}

/** Send one system+user exchange to Groq and return the reply text. */
export async function chat(
  system: string,
  user: string,
  opts: ChatOptions = {},
): Promise<string> {
  const completion = await client.chat.completions.create({
    model: config.groq.model,
    messages: [
      { role: 'system', content: system },
      { role: 'user', content: user },
    ],
    temperature: opts.temperature ?? 0.7,
    max_tokens: opts.maxTokens ?? 1024,
    ...(opts.json ? { response_format: { type: 'json_object' as const } } : {}),
  });
  return completion.choices[0]?.message?.content ?? '';
}

/**
 * Same as chat() but parses the reply as JSON.
 * Falls back to extracting the first {...} block if the model added prose.
 */
export async function chatJSON<T>(
  system: string,
  user: string,
  opts: ChatOptions = {},
): Promise<T> {
  const raw = await chat(system, user, { ...opts, json: true });
  try {
    return JSON.parse(raw) as T;
  } catch {
    const match = raw.match(/\{[\s\S]*\}/);
    if (match) return JSON.parse(match[0]) as T;
    throw new Error(`LLM returned invalid JSON: ${raw.slice(0, 200)}`);
  }
}
