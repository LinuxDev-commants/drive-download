const GRAPHQL_URL = 'https://api.github.com/graphql';
const MAX_COMMENT_LENGTH = 700;
const MAX_REQUEST_BYTES = 4096;

class HttpError extends Error {
  constructor(message, status = 400) {
    super(message);
    this.name = 'HttpError';
    this.status = status;
  }
}

function corsHeaders(origin, allowedOrigin) {
  const headers = new Headers({
    'Access-Control-Allow-Methods': 'GET, POST, OPTIONS',
    'Access-Control-Allow-Headers': 'Content-Type, Accept',
    'Access-Control-Max-Age': '86400',
    'Vary': 'Origin'
  });
  if (origin && allowedOrigin && origin === allowedOrigin) {
    headers.set('Access-Control-Allow-Origin', allowedOrigin);
  }
  return headers;
}

function json(data, status, cors) {
  const headers = new Headers(cors);
  headers.set('Content-Type', 'application/json; charset=utf-8');
  headers.set('Cache-Control', 'no-store');
  headers.set('X-Content-Type-Options', 'nosniff');
  headers.set('Referrer-Policy', 'no-referrer');
  return new Response(JSON.stringify(data), { status, headers });
}

async function githubGraphQL(env, query, variables) {
  if (!env.GITHUB_TOKEN) {
    throw new HttpError('Secret GITHUB_TOKEN belum dipasang pada Cloudflare Worker.', 503);
  }
  let response;
  try {
    response = await fetch(GRAPHQL_URL, {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${env.GITHUB_TOKEN}`,
        'Content-Type': 'application/json',
        Accept: 'application/vnd.github+json',
        'User-Agent': 'minecraft-patch-comments'
      },
      body: JSON.stringify({ query, variables })
    });
  } catch {
    throw new HttpError('Tidak dapat menghubungi GitHub API.', 502);
  }

  let result;
  try { result = await response.json(); }
  catch { throw new HttpError('GitHub mengirim respons yang tidak valid.', 502); }

  if (!response.ok || result.errors?.length) {
    const message = result.errors?.map(item => item.message).join('; ')
      || `GitHub API merespons HTTP ${response.status}.`;
    throw new HttpError(message.slice(0, 220), response.status === 401 || response.status === 403 ? 502 : 503);
  }
  return result.data;
}

function repositorySettings(env) {
  const owner = String(env.GITHUB_OWNER || '').trim();
  const name = String(env.GITHUB_REPO || '').trim();
  const number = Number(env.GITHUB_DISCUSSION_NUMBER);
  if (!owner || !name || !Number.isInteger(number) || number < 1) {
    throw new HttpError('Konfigurasi GITHUB_OWNER, GITHUB_REPO, atau GITHUB_DISCUSSION_NUMBER belum benar.', 503);
  }
  return { owner, name, number };
}

async function handleGet(env) {
  const repo = repositorySettings(env);
  const query = `query Comments($owner: String!, $name: String!, $number: Int!) {
    repository(owner: $owner, name: $name) {
      discussion(number: $number) {
        comments(last: 50) {
          nodes { id body createdAt author { login avatarUrl } }
        }
      }
    }
  }`;
  const data = await githubGraphQL(env, query, repo);
  const discussion = data.repository?.discussion;
  if (!discussion) {
    throw new HttpError('Discussion tidak ditemukan. Periksa nomor Discussion dan izin token.', 404);
  }
  return { comments: [...(discussion.comments?.nodes || [])].reverse() };
}

async function handlePost(env, request) {
  const repo = repositorySettings(env);
  const declaredLength = Number(request.headers.get('Content-Length') || 0);
  if (declaredLength > MAX_REQUEST_BYTES) {
    throw new HttpError('Ukuran permintaan terlalu besar.', 413);
  }

  let rawBody;
  try { rawBody = await request.text(); }
  catch { throw new HttpError('Isi permintaan tidak bisa dibaca.', 400); }
  if (new TextEncoder().encode(rawBody).byteLength > MAX_REQUEST_BYTES) {
    throw new HttpError('Ukuran permintaan terlalu besar.', 413);
  }

  let payload;
  try { payload = JSON.parse(rawBody); }
  catch { throw new HttpError('Format JSON tidak valid.', 400); }

  const body = typeof payload?.body === 'string' ? payload.body.trim() : '';
  if (!body) throw new HttpError('Komentar tidak boleh kosong.', 400);
  if (body.length > MAX_COMMENT_LENGTH) {
    throw new HttpError(`Komentar maksimal ${MAX_COMMENT_LENGTH} karakter.`, 400);
  }

  const lookup = `query DiscussionId($owner: String!, $name: String!, $number: Int!) {
    repository(owner: $owner, name: $name) {
      discussion(number: $number) { id }
    }
  }`;
  const lookupData = await githubGraphQL(env, lookup, repo);
  const discussionId = lookupData.repository?.discussion?.id;
  if (!discussionId) {
    throw new HttpError('Discussion tidak ditemukan. Aktifkan Discussions dan periksa nomornya.', 404);
  }

  const mutation = `mutation AddComment($discussionId: ID!, $body: String!) {
    addDiscussionComment(input: { discussionId: $discussionId, body: $body }) {
      comment { id body createdAt author { login avatarUrl } }
    }
  }`;
  const data = await githubGraphQL(env, mutation, { discussionId, body });
  const comment = data.addDiscussionComment?.comment;
  if (!comment) throw new HttpError('GitHub tidak mengembalikan komentar yang dibuat.', 502);
  return { comment };
}

export default {
  async fetch(request, env) {
    const origin = request.headers.get('Origin') || '';
    const allowedOrigin = String(env.ALLOWED_ORIGIN || '').trim();
    const cors = corsHeaders(origin, allowedOrigin);

    if (!allowedOrigin || !origin || origin !== allowedOrigin) {
      return json({ error: 'Origin tidak diizinkan atau ALLOWED_ORIGIN belum dikonfigurasi.' }, 403, cors);
    }

    if (request.method === 'OPTIONS') {
      return new Response(null, { status: 204, headers: cors });
    }

    const url = new URL(request.url);
    if (url.pathname !== '/api/comments') {
      return json({ error: 'Endpoint tidak ditemukan.' }, 404, cors);
    }

    try {
      if (request.method === 'GET') {
        return json(await handleGet(env), 200, cors);
      }
      if (request.method === 'POST') {
        if (!(request.headers.get('Content-Type') || '').toLowerCase().includes('application/json')) {
          throw new HttpError('Gunakan Content-Type application/json.', 415);
        }
        return json(await handlePost(env, request), 201, cors);
      }
      return json({ error: 'Metode tidak didukung.' }, 405, cors);
    } catch (error) {
      const status = error instanceof HttpError ? error.status : 500;
      return json({ error: error?.message || 'Terjadi kesalahan pada backend.' }, status, cors);
    }
  }
};
