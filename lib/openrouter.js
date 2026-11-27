import { config } from 'hatchable';
import { getSetting } from 'lib/settings.js';

export const OPENROUTER_BASE = 'https://openrouter.ai/api/v1';

export async function getOpenRouterKey() {
  try {
    const value = await config.get('OPENROUTER_API_KEY');
    return typeof value === 'string' && value.trim() ? value.trim() : null;
  } catch (error) {
    // The secret is optional until the project owner connects it in Setup.
    if (/setup_required|not configured|missing/i.test(String(error && error.message || error))) return null;
    throw error;
  }
}

export async function getOpenRouterModel() {
  return String(await getSetting('openrouter_model', 'openai/gpt-4o-mini') || 'openai/gpt-4o-mini').trim();
}

function normaliseContent(content) {
  if (!Array.isArray(content)) return content == null ? '' : String(content);
  const parts = content.map(part => {
    if (!part || typeof part !== 'object') return { type: 'text', text: String(part ?? '') };
    if (part.type === 'image' && typeof part.image === 'string') {
      return { type: 'image_url', image_url: { url: part.image } };
    }
    if (part.type === 'image_url') return part;
    if (part.type === 'text') return { type: 'text', text: String(part.text || '') };
    return { type: 'text', text: JSON.stringify(part) };
  });
  // OpenRouter's vision guide recommends text before image content parts.
  return [...parts.filter(part => part.type === 'text'), ...parts.filter(part => part.type !== 'text')];
}

export async function openRouterChat({ apiKey, model, messages, maxTokens = 1500, temperature = 0.2 }) {
  if (!apiKey) throw new Error('OpenRouter is not connected. Add OPENROUTER_API_KEY in the project Setup screen.');
  const selectedModel = String(model || await getOpenRouterModel()).trim();
  const body = {
    model: selectedModel,
    messages: (messages || []).map(message => ({
      role: message.role === 'system' || message.role === 'assistant' ? message.role : 'user',
      content: normaliseContent(message.content)
    })),
    max_tokens: Math.max(64, Math.min(12000, Number(maxTokens) || 1500)),
    temperature: Math.max(0, Math.min(1, Number(temperature) || 0.2))
  };
  const response = await fetch(OPENROUTER_BASE + '/chat/completions', {
    method: 'POST',
    headers: {
      Authorization: 'Bearer ' + apiKey,
      'Content-Type': 'application/json',
      'HTTP-Referer': 'https://autointel.hatchable.site',
      'X-OpenRouter-Title': 'AutoIntel'
    },
    body: JSON.stringify(body),
    signal: typeof AbortSignal !== 'undefined' && AbortSignal.timeout ? AbortSignal.timeout(55000) : undefined
  });
  const payload = await response.json().catch(() => ({}));
  if (!response.ok) {
    const message = String(payload && payload.error && payload.error.message || payload && payload.message || 'OpenRouter request failed').slice(0, 220);
    const error = new Error(message);
    error.openRouter = true;
    error.status = response.status;
    error.code = payload && payload.error && payload.error.code || null;
    throw error;
  }
  const choice = payload && payload.choices && payload.choices[0];
  if (!choice || !choice.message) {
    const error = new Error('OpenRouter returned no assistant message.');
    error.openRouter = true;
    error.status = 502;
    throw error;
  }
  const content = choice.message.content;
  const text = typeof content === 'string'
    ? content
    : Array.isArray(content)
      ? content.map(part => typeof part === 'string' ? part : String(part && (part.text || part.content) || '')).join('')
      : '';
  if (!text.trim()) {
    const error = new Error('OpenRouter returned an empty response.');
    error.openRouter = true;
    error.status = 502;
    throw error;
  }
  return {
    text,
    finishReason: choice.finish_reason === 'length' || choice.finish_reason === 'max_tokens' ? 'length' : choice.finish_reason || 'stop',
    model: payload.model || selectedModel,
    usage: payload.usage || null,
    id: payload.id || null
  };
}