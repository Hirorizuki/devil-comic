// api/community.js
// Mendukung Supabase REST (via env SUPABASE_URL & SUPABASE_ANON_KEY)
// atau fallback in-memory store jika env belum dikonfigurasi.

const SUPABASE_URL = process.env.SUPABASE_URL || '';
const SUPABASE_KEY = process.env.SUPABASE_SERVICE_ROLE_KEY || process.env.SUPABASE_ANON_KEY || '';

if (!globalThis.__DC_MEM_DB) {
  globalThis.__DC_MEM_DB = {
    chat: [],
    forum: [],
    leaderboard: [],
    pengumumanReactions: []
  };
}

async function sbFetch(path, options = {}) {
  const res = await fetch(`${SUPABASE_URL}/rest/v1/${path}`, {
    ...options,
    headers: {
      apikey: SUPABASE_KEY,
      Authorization: `Bearer ${SUPABASE_KEY}`,
      'Content-Type': 'application/json',
      Prefer: 'return=representation',
      ...(options.headers || {})
    }
  });
  const text = await res.text();
  let data = null;
  try {
    data = text ? JSON.parse(text) : null;
  } catch (_) {
    data = null;
  }
  if (!res.ok) {
    throw new Error((data && (data.message || data.error)) || `Supabase error ${res.status}`);
  }
  return data;
}

export default async function handler(req, res) {
  res.setHeader('Access-Control-Allow-Origin', '*');
  res.setHeader('Access-Control-Allow-Methods', 'GET, POST, OPTIONS');
  res.setHeader('Access-Control-Allow-Headers', 'Content-Type');

  if (req.method === 'OPTIONS') {
    return res.status(200).end();
  }

  const useSupabase = Boolean(SUPABASE_URL && SUPABASE_KEY);

  try {
    // GET: Ambil semua state komunitas & leaderboard
    if (req.method === 'GET') {
      if (useSupabase) {
        const [chat, forum, leaderboard, meta] = await Promise.all([
          sbFetch('dc_chat?select=*&order=created_at.asc&limit=100'),
          sbFetch('dc_forum?select=*&order=created_at.desc&limit=50'),
          sbFetch('dc_leaderboard?select=*&order=exp.desc&limit=50'),
          sbFetch('dc_meta?key=eq.pengumuman_reactions&select=value')
        ]);

        return res.status(200).json({
          status: 'ok',
          source: 'supabase',
          chat: (chat || []).map((r) => r.payload),
          forum: (forum || []).map((r) => r.payload),
          leaderboard: leaderboard || [],
          pengumumanReactions: (meta && meta[0] && meta[0].value) || []
        });
      }

      const mem = globalThis.__DC_MEM_DB;
      return res.status(200).json({
        status: 'ok',
        source: 'memory',
        chat: mem.chat,
        forum: mem.forum,
        leaderboard: [...mem.leaderboard].sort((a, b) => Number(b.exp || 0) - Number(a.exp || 0)),
        pengumumanReactions: mem.pengumumanReactions
      });
    }

    // POST: Tulis / sinkronkan aksi
    if (req.method === 'POST') {
      const body = typeof req.body === 'string' ? JSON.parse(req.body) : req.body || {};
      const { action, payload } = body;

      if (!action) {
        return res.status(400).json({ status: 'error', message: 'Action wajib diisi' });
      }

      if (useSupabase) {
        if (action === 'chat_send' && payload) {
          await sbFetch('dc_chat', {
            method: 'POST',
            body: JSON.stringify({ id: payload.id, payload })
          });
        } else if (action === 'chat_clear') {
          await sbFetch('dc_chat?id=neq.__none__', { method: 'DELETE' });
        } else if (action === 'forum_create' && payload) {
          await sbFetch('dc_forum', {
            method: 'POST',
            body: JSON.stringify({ id: payload.id, payload })
          });
        } else if (action === 'forum_update' && payload) {
          await sbFetch(`dc_forum?id=eq.${encodeURIComponent(payload.id)}`, {
            method: 'PATCH',
            body: JSON.stringify({ payload })
          });
        } else if (action === 'forum_delete' && payload && payload.id) {
          await sbFetch(`dc_forum?id=eq.${encodeURIComponent(payload.id)}`, {
            method: 'DELETE'
          });
        } else if (action === 'leaderboard_upsert' && payload) {
          await sbFetch('dc_leaderboard?on_conflict=username', {
            method: 'POST',
            headers: { Prefer: 'resolution=merge-duplicates,return=representation' },
            body: JSON.stringify({
              username: payload.username,
              name: payload.name,
              exp: Number(payload.exp || 0),
              level: Number(payload.level || 1),
              role: payload.role || 'member',
              avatar: payload.avatar || ''
            })
          });
        } else if (action === 'leaderboard_reset') {
          await sbFetch('dc_leaderboard?username=neq.__none__', { method: 'DELETE' });
        } else if (action === 'pengumuman_reactions' && Array.isArray(payload)) {
          await sbFetch('dc_meta?on_conflict=key', {
            method: 'POST',
            headers: { Prefer: 'resolution=merge-duplicates,return=representation' },
            body: JSON.stringify({ key: 'pengumuman_reactions', value: payload })
          });
        }

        return res.status(200).json({ status: 'ok', source: 'supabase' });
      }

      // Fallback in-memory
      const mem = globalThis.__DC_MEM_DB;
      if (action === 'chat_send' && payload) {
        mem.chat.push(payload);
        if (mem.chat.length > 100) mem.chat = mem.chat.slice(-100);
      } else if (action === 'chat_clear') {
        mem.chat = [];
      } else if (action === 'forum_create' && payload) {
        mem.forum.unshift(payload);
      } else if (action === 'forum_update' && payload) {
        const idx = mem.forum.findIndex((p) => p.id === payload.id);
        if (idx !== -1) mem.forum[idx] = payload;
      } else if (action === 'forum_delete' && payload && payload.id) {
        mem.forum = mem.forum.filter((p) => p.id !== payload.id);
      } else if (action === 'leaderboard_upsert' && payload) {
        const idx = mem.leaderboard.findIndex((u) => u.username === payload.username);
        if (idx === -1) mem.leaderboard.push(payload);
        else mem.leaderboard[idx] = payload;
      } else if (action === 'leaderboard_reset') {
        mem.leaderboard = [];
      } else if (action === 'pengumuman_reactions' && Array.isArray(payload)) {
        mem.pengumumanReactions = payload;
      }

      return res.status(200).json({ status: 'ok', source: 'memory' });
    }

    return res.status(405).json({ status: 'error', message: 'Method not allowed' });
  } catch (err) {
    return res.status(500).json({ status: 'error', message: err.message || 'Server error' });
  }
}
