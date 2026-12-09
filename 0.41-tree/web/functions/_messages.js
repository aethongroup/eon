import { validEntityId } from './_relations.js';
export function normalizeMessageInput(body) {
  if (!body || typeof body !== 'object' || Array.isArray(body)) return { error: 'bad_payload' };
  if (!validEntityId(body.sender) || !validEntityId(body.recipient) || body.sender === body.recipient || typeof body.body !== 'string')
    return { error: 'bad_payload' };
  const message = body.body.trim();
  if (!message || message.length > 2000) return { error: 'bad_message' };
  return { value: { sender: body.sender, recipient: body.recipient, body: message } };
}
