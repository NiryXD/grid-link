// DEVELOPMENT/DEMO ONLY. An in-memory stand-in for the Phoenix API so the client (and Grid Link)
// can be driven in a browser on machines without Elixir and PostgreSQL. It performs NO signature
// verification, keeps no data across restarts and has no WebSocket channel (clients fall back to
// their 15-second polling). Never use it for anything but local demos and screenshots.
import { createServer } from 'node:http';
import { randomUUID } from 'node:crypto';

const profiles = new Map();
const challenges = new Map();
const sessions = new Map();
const messages = [];

function reply(res, status, body) {
  res.writeHead(status, { 'content-type': 'application/json' });
  res.end(JSON.stringify(body));
}
async function readJson(req) {
  let text = '';
  for await (const chunk of req) text += chunk;
  return text ? JSON.parse(text) : {};
}

createServer(async (req, res) => {
  const url = new URL(req.url, 'http://localhost');
  const path = url.pathname;
  const identity = sessions.get((req.headers.authorization || '').replace('Bearer ', ''));
  try {
    if (path === '/api/health') return reply(res, 200, { status: 'ok' });
    if (path === '/api/_dev/profiles') return reply(res, 200, [...profiles.keys()]);
    if (path === '/api/profiles' && req.method === 'POST') {
      const body = await readJson(req);
      const fingerprint = JSON.parse(body.document).identityFingerprint;
      if (profiles.has(fingerprint)) return reply(res, 422, { error: 'already_registered' });
      const profile = { fingerprint, ...body };
      profiles.set(fingerprint, profile);
      return reply(res, 201, profile);
    }
    if (path === '/api/profiles/search') return reply(res, 200, { profiles: [] });
    const profileMatch = path.match(/^\/api\/profiles\/([A-F0-9]{40})$/);
    if (profileMatch) {
      const profile = profiles.get(profileMatch[1]);
      return profile ? reply(res, 200, profile) : reply(res, 404, { error: 'not_found' });
    }
    if (path === '/api/auth/challenge') {
      const { fingerprint } = await readJson(req);
      const id = randomUUID();
      const document = JSON.stringify({
        type: 'messenger.auth',
        version: 1,
        fingerprint,
        nonce: id,
        expiresAt: Math.floor(Date.now() / 1000) + 300,
      });
      challenges.set(id, fingerprint);
      return reply(res, 200, { id, document });
    }
    if (path === '/api/auth/session') {
      const { id } = await readJson(req);
      const fingerprint = challenges.get(id);
      challenges.delete(id);
      if (!fingerprint) return reply(res, 401, { error: 'unauthorized' });
      const token = randomUUID();
      sessions.set(token, fingerprint);
      return reply(res, 200, { token, expires_in: 3600 });
    }
    if (path === '/api/messages') {
      if (!identity) return reply(res, 401, { error: 'unauthorized' });
      if (req.method === 'POST') {
        const body = await readJson(req);
        const existing = messages.find(
          (m) => m.sender === identity && m.message_id === body.message_id,
        );
        if (existing) return reply(res, 201, { cursor: existing.cursor });
        const row = {
          cursor: String(messages.length + 1),
          sender: identity,
          recipient: body.recipient,
          message_id: body.message_id,
          ciphertext: body.ciphertext,
        };
        messages.push(row);
        return reply(res, 201, { cursor: row.cursor });
      }
      const after = BigInt(url.searchParams.get('after') || '0');
      const page = messages
        .filter(
          (m) => BigInt(m.cursor) > after && (m.sender === identity || m.recipient === identity),
        )
        .slice(0, 100);
      return reply(res, 200, {
        messages: page,
        next_cursor: page.length ? page.at(-1).cursor : String(after),
        has_more: page.length === 100,
      });
    }
    reply(res, 404, { error: 'not_found' });
  } catch (error) {
    reply(res, 400, { error: String(error.message || error) });
  }
}).listen(4000, '127.0.0.1', () => console.log('Mock API (demo only) on http://127.0.0.1:4000'));
