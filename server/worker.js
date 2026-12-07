const pagesOrigin = 'https://gyfy113.github.io';
const commentLength = 280;

function json(value, status = 200) {
  return Response.json(value, {
    status,
    headers: {
      'Access-Control-Allow-Origin': pagesOrigin,
      'Cache-Control': 'no-store',
      'X-Content-Type-Options': 'nosniff',
    },
  });
}

function toHex(bytes) {
  return Array.from(bytes, (byte) => byte.toString(16).padStart(2, '0')).join('');
}

function randomHex(size) {
  return toHex(crypto.getRandomValues(new Uint8Array(size)));
}

async function tokenDigest(token) {
  const bytes = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(token));
  return toHex(new Uint8Array(bytes));
}

async function readVisitor(request, db) {
  const token = request.headers.get('Authorization')?.match(/^Bearer ([a-f0-9]{64})$/)?.[1];
  if (!token) return null;
  return db.prepare('SELECT digest, name FROM visitors WHERE digest = ?').bind(await tokenDigest(token)).first();
}

async function startSession(request, db) {
  const visitor = await readVisitor(request, db);
  if (visitor) return json({ name: visitor.name });
  const token = randomHex(32);
  const name = `匿名 ${randomHex(6).toUpperCase()}`;
  await db.prepare('INSERT INTO visitors (digest, name) VALUES (?, ?)').bind(await tokenDigest(token), name).run();
  return json({ name, token }, 201);
}

async function readMessage(request) {
  const type = request.headers.get('Content-Type')?.split(';')[0].trim();
  if (type !== 'application/json' || !request.body) return '';
  const reader = request.body.getReader();
  const decoder = new TextDecoder();
  let size = 0;
  let value = '';
  for (;;) {
    const { done, value: chunk } = await reader.read();
    if (done) break;
    size += chunk.byteLength;
    if (size > 8192) {
      await reader.cancel();
      return '';
    }
    value += decoder.decode(chunk, { stream: true });
  }
  try {
    const data = JSON.parse(value + decoder.decode());
    return typeof data?.text === 'string' ? data.text.trim() : '';
  } catch {
    return '';
  }
}

async function addComment(request, db) {
  const visitor = await readVisitor(request, db);
  if (!visitor) return json({ error: '请刷新留言板，重新建立匿名身份。' }, 401);
  const text = await readMessage(request);
  if (!text || text.length > commentLength || text.includes('\0')) {
    return json({ error: '请输入 1 到 280 字的留言。' }, 400);
  }
  const now = Date.now();
  const result = await db.prepare(`
    INSERT INTO comments (visitor, text, created)
    SELECT ?, ?, ? WHERE NOT EXISTS (
      SELECT 1 FROM comments WHERE visitor = ? AND created > ?
    )
  `).bind(visitor.digest, text, now, visitor.digest, now - 3000).run();
  if (!result.meta.changes) return json({ error: '留言发得太快了，请等几秒再试。' }, 429);
  return json({ ok: true }, 201);
}

export default {
  async fetch(request, env) {
    const { pathname } = new URL(request.url);
    const origin = request.headers.get('Origin');
    if (request.method === 'OPTIONS' && origin === pagesOrigin) {
      return new Response(null, {
        status: 204,
        headers: {
          'Access-Control-Allow-Origin': pagesOrigin,
          'Access-Control-Allow-Methods': 'GET, POST, OPTIONS',
          'Access-Control-Allow-Headers': 'Authorization, Content-Type',
          'Access-Control-Max-Age': '600',
        },
      });
    }
    if (request.method === 'POST' && origin !== pagesOrigin) return json({ error: '请求来源无效。' }, 403);
    try {
      if (pathname === '/api/session' && request.method === 'POST') return await startSession(request, env.DB);
      if (pathname === '/api/comments' && request.method === 'POST') return await addComment(request, env.DB);
      if (pathname === '/api/comments' && request.method === 'GET') {
        const { results } = await env.DB.prepare(`
          SELECT visitors.name, comments.text, comments.created FROM comments
          JOIN visitors ON visitors.digest = comments.visitor
          ORDER BY comments.id DESC LIMIT 50
        `).all();
        return json({ messages: results });
      }
      return json({ error: '找不到这个接口。' }, 404);
    } catch (error) {
      console.error(error);
      return json({ error: '留言服务暂时不可用。' }, 500);
    }
  },
};
