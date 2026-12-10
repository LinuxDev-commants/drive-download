const GRAPHQL_URL = 'https://api.github.com/graphql';
const MAX_COMMENT_LENGTH = 700;
const MAX_REQUEST_BYTES = 4096;

function corsHeaders(origin, allowedOrigin) {
  const headers = new Headers({
    'Access-Control-Allow-Methods': 'GET, POST, OPTIONS',
    'Access-Control-Allow-Headers': 'Content-Type, Accept',
    'Access-Control-Max-Age': '86400',
    'Vary': 'Origin'
  });
  if (allowedOrigin === '*') headers.set('Access-Control-Allow-Origin', '*');
  else if (origin && origin === allowedOrigin) headers.set('Access-Control-Allow-Origin', allowedOrigin);
  return headers;
}
function json(data, status, cors) {
  const headers = new Headers(cors);
  headers.set('Content-Type', 'application/json; charset=utf-8');
  headers.set('Cache-Control', 'no-store');
  headers.set('X-Content-Type-Options', 'nosniff');
  return new Response(JSON.stringify(data), { status, headers });
}
async function githubGraphQL(env, query, variables) {
  if (!env.GITHUB_TOKEN) throw new Error('Secret GITHUB_TOKEN belum dipasang.');
  const response = await fetch(GRAPHQL_URL, {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${env.GITHUB_TOKEN}`,
      'Content-Type': 'application/json',
      Accept: 'application/vnd.github+json',
      'User-Agent': 'minecraft-patch-comments'
    },
    body: JSON.stringify({ query, variables })
  });
  let result;
  try { result = await response.json(); }
  catch { throw new Error('Respons GitHub tidak valid.'); }
  if (!response.ok || result.errors?.length) {
    const message = result.errors?.map(item => item.message).join('; ') || `GitHub API merespons ${response.status}.`;
    throw new Error(message);
  }
  return result.data;
}
function repositorySettings(env) {
  const owner = String(env.GITHUB_OWNER || '').trim();
  const name = String(env.GITHUB_REPO || '').trim();
  const number = Number(env.GITHUB_DISCUSSION_NUMBER);
  if (!owner || !name || !Number.isInteger(number) || number < 1) {
    throw new Error('Atur GITHUB_OWNER, GITHUB_REPO, dan GITHUB_DISCUSSION_NUMBER di Worker.');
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
  if (!discussion) throw new Error('Discussion tidak ditemukan. Periksa nomor Discussion dan akses token.');
  return { comments: [...discussion.comments.nodes].reverse() };
}
async function handlePost(env, request) {
  const repo = repositorySettings(env);
  const declaredLength = Number(request.headers.get('Content-Length') || 0);
  if (declaredLength > MAX_REQUEST_BYTES) throw new Error('Ukuran permintaan terlalu besar.');
  let rawBody;
  try { rawBody = await request.text(); }
  catch { throw new Error('Isi permintaan tidak bisa dibaca.'); }
  if (new TextEncoder().encode(rawBody).byteLength > MAX_REQUEST_BYTES) throw new Error('Ukuran permintaan terlalu besar.');
  let payload;
  try { payload = JSON.parse(rawBody); }
  catch { throw new Error('Format JSON tidak valid.'); }
  const body = typeof payload.body === 'string' ? payload.body.trim() : '';
  if (!body) throw new Error('Komentar tidak boleh kosong.');
  if (body.length > MAX_COMMENT_LENGTH) throw new Error(`Komentar maksimal ${MAX_COMMENT_LENGTH} karakter.`);

  const lookup = `query DiscussionId($owner: String!, $name: String!, $number: Int!) {
    repository(owner: $owner, name: $name) { discussion(number: $number) { id } }
  }`;
  const lookupData = await githubGraphQL(env, lookup, repo);
  const discussionId = lookupData.repository?.discussion?.id;
  if (!discussionId) throw new Error('Discussion tidak ditemukan. Pastikan Discussions sudah diaktifkan.');
  const mutation = `mutation AddComment($discussionId: ID!, $body: String!) {
    addDiscussionComment(input: { discussionId: $discussionId, body: $body }) {
      comment { id body createdAt author { login avatarUrl } }
    }
  }`;
  const data = await githubGraphQL(env, mutation, { discussionId, body });
  return { comment: data.addDiscussionComment.comment };
}
export default {
  async fetch(request, env) {
    const origin = request.headers.get('Origin') || '';
    const allowedOrigin = String(env.ALLOWED_ORIGIN || '').trim();
    const cors = corsHeaders(origin, allowedOrigin);
    if (request.method === 'OPTIONS') {
      if (allowedOrigin !== '*' && origin !== allowedOrigin) return new Response(null, { status: 403 });
      return new Response(null, { status: 204, headers: cors });
    }
    if (allowedOrigin !== '*' && origin !== allowedOrigin) return json({ error: 'Origin tidak diizinkan.' }, 403, cors);
    const url = new URL(request.url);
    try {
      if (url.pathname === '/api/comments' && request.method === 'GET') return json(await handleGet(env), 200, cors);
      if (url.pathname === '/api/comments' && request.method === 'POST') {
        if (!(request.headers.get('Content-Type') || '').toLowerCase().includes('application/json')) {
          return json({ error: 'Gunakan Content-Type application/json.' }, 415, cors);
        }
        return json(await handlePost(env, request), 201, cors);
      }
      return json({ error: 'Endpoint tidak ditemukan.' }, 404, cors);
    } catch (error) {
      return json({ error: error.message || 'Terjadi kesalahan pada backend.' }, 400, cors);
    }
  }
};
