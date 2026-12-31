// Sends the notifications waiting in the database. The database calls this after each move.
// It takes no input, so there is nothing for a stranger to misuse: it only sends what is already due.
import { makeKeys, send, type Keys } from './webpush.ts'

const url = Deno.env.get('SUPABASE_URL')!
const key = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!
const SITE = 'https://amateurboss.github.io/tablero/'

const db = (path: string, init: RequestInit = {}) =>
  fetch(`${url}/rest/v1/${path}`, { ...init, headers: { apikey: key, authorization: `Bearer ${key}`, 'content-type': 'application/json', prefer: 'return=representation' } })
    .then(async r => { const t = await r.text(); if (!r.ok) throw new Error(`${path}: ${r.status} ${t}`); return t ? JSON.parse(t) : null })

const words: Record<string, Record<string, string>> = {
  en: { turn: "It's your turn against {0}", double: '{0} offers a double', joined: '{0} joined your game', rematch: '{0} wants a rematch', next: 'The next game against {0} has started', over: 'Your game against {0} is over', chat: '{0} sent you a message' },
  es: { turn: 'Te toca jugar contra {0}', double: '{0} te propone doblar', joined: '{0} se unió a tu partida', rematch: '{0} quiere la revancha', next: 'Empezó la siguiente partida contra {0}', over: 'Terminó tu partida contra {0}', chat: '{0} te mandó un mensaje' },
}

async function keys(): Promise<Keys> {
  const [config] = await db('push_config?select=public_key,private_key')
  if (config.public_key) return config
  // First run: make the keys. The filter keeps two first runs from replacing each other's.
  await db('push_config?public_key=is.null', { method: 'PATCH', body: JSON.stringify(await makeKeys()) })
  return keys()
}

Deno.serve(async () => {
  try {
    const mine = await keys()
    // Give someone who is looking at the board time to answer first.
    await new Promise(r => setTimeout(r, 9000))
    const due = await db('rpc/claim_notices', { method: 'POST', body: '{}' })
    const results = await Promise.allSettled(due.map(async (n: Record<string, string>) => {
      const text = (words[n.lang] ?? words.en)[n.kind].replace('{0}', n.who ?? '?')
      const r = await send(n as never, JSON.stringify({ body: text, url: `${SITE}#/game/${n.game_id}`, tag: n.game_id }), mine, SITE)
      // The browser has dropped this subscription.
      if (r.status === 404 || r.status === 410) await db(`push_subscriptions?endpoint=eq.${encodeURIComponent(n.endpoint)}`, { method: 'DELETE' })
      else if (!r.ok) throw new Error(`push ${r.status}`)
    }))
    const failed = results.filter(r => r.status === 'rejected')
    if (failed.length) console.error('failed', failed.map(f => String((f as PromiseRejectedResult).reason)))
    return Response.json({ sent: results.length - failed.length })
  } catch (e) {
    console.error(e)
    return Response.json({ error: 'failed' }, { status: 500 })
  }
})
