/* ============================================================
   /api/clap —— 拍手
   ------------------------------------------------------------
     GET  ?p=/blog/xxx/     → { ok, n, total }   某一个页面 / 全站
     GET  （不带 p）        → { ok, total }      只要全站合计（页脚用）
     POST { p:"/blog/xxx/" }→ { ok, n, total }   +1 之后回新值

   拍手跟「点赞」不一样：本来就可以连点，所以不做「一天一次」。
   防刷只挡机器：同一个 ip_hash 每分钟最多 CLAP_PER_MIN 下，
   超过就照常回数字、不再累加（前端看不出区别）。

   跟 hits / notes 一样的两条规矩：
     1. 原始 IP 不落库，只存 sha256(ip + salt) 前 16 位；
     2. 出什么错都别把页面搞崩 —— 回 { ok:false } 就够。

   表结构见 schema.sql 末尾的 claps / clap_rate。
   ============================================================ */

import { corsHeaders, preflight, ipHashOf, nowCN } from './_shared.js';

const PATH_MAX = 200;
const CLAP_PER_MIN = 30;
const BOT = /bot|crawl|spider|slurp|headless|preview|facebookexternalhit|curl|wget|python-requests|httpclient/i;

/* 和 hits 用同一套归一：去 query/hash、补开头斜杠、压重复斜杠、补尾斜杠 */
function cleanPath(raw) {
  let s = String(raw || '').split('?')[0].split('#')[0].trim();
  if (!s) return '';
  if (!s.startsWith('/')) s = '/' + s;
  s = s.replace(/\/{2,}/g, '/');
  if (!s.endsWith('/')) s += '/';
  return s.slice(0, PATH_MAX);
}

function noStore(request, obj) {
  const h = corsHeaders(request);
  h.set('Content-Type', 'application/json; charset=utf-8');
  h.set('Cache-Control', 'no-store');
  return new Response(JSON.stringify(obj), { status: 200, headers: h });
}

async function totalOf(db) {
  const r = await db.prepare('SELECT COALESCE(SUM(n), 0) AS n FROM claps').first();
  return Number((r && r.n) || 0);
}

async function countOf(db, path) {
  if (!path) return 0;
  const r = await db.prepare('SELECT COALESCE(n, 0) AS n FROM claps WHERE path = ?').bind(path).first();
  return Number((r && r.n) || 0);
}

export async function onRequestOptions({ request }) {
  return preflight(request);
}

export async function onRequestGet({ request, env }) {
  if (!env || !env.DB) return noStore(request, { ok: false, error: 'database not bound' });
  const path = cleanPath(new URL(request.url).searchParams.get('p'));
  try {
    const [n, total] = await Promise.all([countOf(env.DB, path), totalOf(env.DB)]);
    return noStore(request, { ok: true, n, total });
  } catch (e) {
    return noStore(request, { ok: false, error: String((e && e.message) || e).slice(0, 160) });
  }
}

export async function onRequestPost({ request, env }) {
  if (!env || !env.DB) return noStore(request, { ok: false, error: 'database not bound' });

  let body = {};
  try { body = await request.json(); } catch { /* 空 body 当没带路径处理 */ }
  const path = cleanPath(body && body.p);
  if (!path) return noStore(request, { ok: false, error: 'missing path' });

  const ua = request.headers.get('user-agent') || '';
  const now = new Date();
  const nowStr = nowCN(now);

  try {
    /* 爬虫照常回数字，但不累加 */
    if (!BOT.test(ua)) {
      const ipHash = await ipHashOf(request, env);
      const bucket = 'm:' + nowStr.slice(0, 16);          // 分钟桶
      const row = await env.DB
        .prepare('SELECT COALESCE(n, 0) AS n FROM clap_rate WHERE ip_hash = ? AND bucket = ?')
        .bind(ipHash, bucket).first();

      if (Number((row && row.n) || 0) < CLAP_PER_MIN) {
        await env.DB
          .prepare('INSERT INTO clap_rate (ip_hash, bucket, n) VALUES (?, ?, 1) ' +
                   'ON CONFLICT(ip_hash, bucket) DO UPDATE SET n = n + 1')
          .bind(ipHash, bucket).run();

        await env.DB
          .prepare('INSERT INTO claps (path, n, updated_at) VALUES (?, 1, ?) ' +
                   'ON CONFLICT(path) DO UPDATE SET n = n + 1, updated_at = excluded.updated_at')
          .bind(path, nowStr).run();

        /* 顺手清掉两小时前的分钟桶，别让表一直长 */
        await env.DB.prepare('DELETE FROM clap_rate WHERE bucket < ?')
          .bind('m:' + nowCN(new Date(now.getTime() - 2 * 3600 * 1000)).slice(0, 16))
          .run();
      }
    }

    const [n, total] = await Promise.all([countOf(env.DB, path), totalOf(env.DB)]);
    return noStore(request, { ok: true, n, total });
  } catch (e) {
    return noStore(request, { ok: false, error: String((e && e.message) || e).slice(0, 160) });
  }
}
