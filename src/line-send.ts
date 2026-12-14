import type { Handler } from 'hono'
import { z } from 'zod'
import type { WorkerEnv } from './webhook.ts'

// Sends a text message back into LINE via the Messaging API.
// Authenticated with MCP_ADMIN_TOKEN (same bearer as the admin MCP role).
// Body: { "to": "<userId|groupId|roomId>", "text": "..." } for a push message,
// or { "replyToken": "...", "text": "..." } for a reply message (no quota cost,
// but the reply token expires about a minute after the webhook event).
const input = z
  .object({
    to: z.string().regex(/^[A-Za-z0-9_-]{1,128}$/).optional(),
    replyToken: z.string().min(1).max(512).optional(),
    text: z.string().min(1).max(5000),
  })
  .strict()
  .refine((value) => Boolean(value.to) !== Boolean(value.replyToken), {
    message: 'Provide exactly one of to or replyToken',
  })

export const lineSend: Handler<WorkerEnv> = async (c) => {
  const token = c.env.LINE_CHANNEL_ACCESS_TOKEN
  if (!token) return c.text('Configure LINE_CHANNEL_ACCESS_TOKEN first', 503)
  const data = input.safeParse(await c.req.json().catch(() => null))
  if (!data.success) return c.text('Invalid LINE send request', 400)
  const { to, replyToken, text } = data.data
  const endpoint = replyToken
    ? 'https://api.line.me/v2/bot/message/reply'
    : 'https://api.line.me/v2/bot/message/push'
  const payload = replyToken
    ? { replyToken, messages: [{ type: 'text', text }] }
    : { to, messages: [{ type: 'text', text }] }
  const response = await fetch(endpoint, {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${token}`,
      'Content-Type': 'application/json',
    },
    body: JSON.stringify(payload),
  })
  const body = await response.text()
  return c.body(body || '{}', response.ok ? 200 : 502, {
    'Content-Type': 'application/json',
  })
}
