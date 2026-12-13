const axios = require('axios');

const SHINIGAMI_SOURCE = 'https://s1.shinigami.mx/';
const SHINIGAMI_API = 'https://api.shinigami.io/v1';
const BLOCKED_TITLES = ['shinigami news'];

const HEADERS = {
  Accept: 'application/json, text/plain, */*',
  'Accept-Language': 'id-ID,id;q=0.9,en-US;q=0.8,en;q=0.7',
  'Content-Type': 'application/json',
  Origin: 'https://s1.shinigami.mx',
  Referer: SHINIGAMI_SOURCE,
  'User-Agent':
    'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/137.0.0.0 Safari/537.36'
};

function formatTimeAgo(dateInput) {
  if (!dateInput) return 'Baru';
  const ts = new Date(dateInput).getTime();
  if (Number.isNaN(ts)) return String(dateInput);
  const diffSec = Math.max(0, Math.floor((Date.now() - ts) / 1000));
  if (diffSec < 60) return 'Baru saja';
  const diffMin = Math.floor(diffSec / 60);
  if (diffMin < 60) return `${diffMin} mnt`;
  const diffHour = Math.floor(diffMin / 60);
  if (diffHour < 24) return `${diffHour} jam`;
  const diffDay = Math.floor(diffHour / 24);
  if (diffDay < 30) return `${diffDay} hari`;
  return `${Math.floor(diffDay / 30)} bln`;
}

function normalizeType(rawType, countryId = '') {
  const t = String(rawType || '').toLowerCase();
  const c = String(countryId || '').toUpperCase();
  if (t.includes('manhwa') || c === 'KR' || c === 'KO') return 'Manhwa';
  if (t.includes('manhua') || c === 'CN' || c === 'ZH' || c === 'HK') return 'Manhua';
  if (t.includes('manga') || c === 'JP' || c === 'JA') return 'Manga';
  return 'Manga';
}

function normalizeStatus(rawStatus) {
  if (rawStatus === 2) return 'Completed';
  if (rawStatus === 3) return 'Hiatus';
  const s = String(rawStatus || '').toLowerCase();
  if (s.includes('end') || s.includes('complet')) return 'Completed';
  if (s.includes('hiatus')) return 'Hiatus';
  return 'Ongoing';
}

function getTaxArray(taxObj, key) {
  if (!taxObj || typeof taxObj !== 'object') return [];
  const val =
    taxObj[key] ||
    taxObj[key.toLowerCase()] ||
    taxObj[key.charAt(0).toUpperCase() + key.slice(1)];
  return Array.isArray(val) ? val : [];
}

function extractNames(arr) {
  if (!Array.isArray(arr)) return [];
  return arr
    .map((entry) => {
      if (typeof entry === 'string') return entry.trim();
      if (entry && typeof entry === 'object') {
        return String(entry.name || entry.title || entry.label || '').trim();
      }
      return '';
    })
    .filter(Boolean);
}

function resolveImgUrl(rawUrl, referer = SHINIGAMI_SOURCE) {
  if (!rawUrl) return '';
  const trimmed = String(rawUrl).trim();
  if (!/^https?:\/\//i.test(trimmed)) return '';
  return `/api/comic?action=image&url=${encodeURIComponent(trimmed)}&ref=${encodeURIComponent(referer)}`;
}

async function callShinigami(route, params = {}) {
  const res = await axios.get(`${SHINIGAMI_API}${route}`, {
    params,
    headers: HEADERS,
    timeout: 12000
  });

  if (!res.data || typeof res.data !== 'object') {
    throw new Error(`Respons Shinigami tidak valid (${route})`);
  }
  if (res.data.retcode !== 0) {
    throw new Error(res.data.message || `Shinigami retcode ${res.data.retcode} pada ${route}`);
  }
  return res.data;
}

function mapShinigamiItem(item, forcedType = '') {
  const taxFormat = extractNames(getTaxArray(item.taxonomy, 'Format'))[0] || item.format || '';
  const type = forcedType || normalizeType(taxFormat, item.country_id);
  const rawCover = item.cover_image_url || item.cover_portrait_url || '';
  const chNum = item.latest_chapter_number;

  return {
    id: item.manga_id || item.id,
    title: item.title || 'Tanpa Judul',
    altTitle: item.alternative_title || '',
    type,
    status: normalizeStatus(item.status),
    rating: item.user_rate ?? null,
    views: item.view_count ?? null,
    bookmarks: item.bookmark_count ?? null,
    releaseYear: item.release_year || '',
    cover: resolveImgUrl(rawCover, SHINIGAMI_SOURCE),
    synopsis: item.description || 'Belum ada sinopsis.',
    latestChapterId: item.latest_chapter_id || null,
    latestChapterLabel:
      chNum !== undefined && chNum !== null && String(chNum) !== '' ? `Ch. ${chNum}` : 'Baca',
    timeAgo: formatTimeAgo(item.latest_chapter_time || item.updated_at)
  };
}

async function fetchList({ type = 'ALL', q = '', page = 1 }) {
  const pageNum = Math.max(1, parseInt(page, 10) || 1);
  const limit = 20;
  const offset = (pageNum - 1) * limit;

  const formatParam =
    type === 'Manhwa'
      ? 'manhwa'
      : type === 'Manhua'
      ? 'manhua'
      : type === 'Manga'
      ? 'manga'
      : undefined;

  const params = {
    limit,
    offset,
    page: pageNum,
    page_size: limit,
    sort: 'latest',
    sort_order: 'desc'
  };

  if (q && q.trim()) params.q = q.trim();
  if (formatParam) params.format = formatParam;

  const body = await callShinigami('/manga/list', params);
  const rows = Array.isArray(body.data) ? body.data : [];
  const meta = body.meta || {};

  const seen = new Set();
  const items = [];
  for (const row of rows) {
    if (!row || row.deleted_at) continue;
    const titleLower = String(row.title || '').toLowerCase();
    if (!titleLower || BLOCKED_TITLES.includes(titleLower)) continue;

    const mapped = mapShinigamiItem(row, type !== 'ALL' ? type : '');
    const uniqueKey = String(mapped.id || titleLower);
    if (seen.has(uniqueKey)) continue;
    seen.add(uniqueKey);
    items.push(mapped);
  }

  const hasNext = typeof meta.has_next === 'boolean' ? meta.has_next : rows.length >= limit;
  return { items, hasNext, totalPages: null };
}

async function fetchDetail(uuid) {
  const detailBody = await callShinigami(`/manga/detail/${uuid}`);
  const info = detailBody.data;
  if (!info) throw new Error('Detail komik tidak ditemukan.');

  const chapBody = await callShinigami(`/chapter/${uuid}/list`, {
    page: 1,
    page_size: 100,
    limit: 100,
    offset: 0,
    sort_by: 'chapter_number',
    sort_order: 'desc'
  });

  const rawChaps = Array.isArray(chapBody.data) ? chapBody.data : [];
  const chapters = rawChaps.map((ch) => ({
    id: ch.chapter_id || ch.id,
    title: ch.chapter_title
      ? `Ch. ${ch.chapter_number} - ${ch.chapter_title}`
      : `Chapter ${ch.chapter_number}`,
    lang: 'ID',
    group: 'Shinigami',
    date: formatTimeAgo(ch.release_date || ch.created_at)
  }));

  const taxObj = info.taxonomy && typeof info.taxonomy === 'object' ? info.taxonomy : {};
  const rawGenres = [
    ...extractNames(getTaxArray(taxObj, 'Genre')),
    ...extractNames(getTaxArray(taxObj, 'Tag')),
    ...extractNames(info.genres)
  ];
  const genres = Array.from(new Set(rawGenres));
  const rawCover = info.cover_image_url || info.cover_portrait_url || '';

  return {
    id: info.manga_id || info.id || uuid,
    title: info.title || 'Tanpa Judul',
    altTitle: info.alternative_title || '',
    type: normalizeType(extractNames(getTaxArray(taxObj, 'Format'))[0] || '', info.country_id),
    status: normalizeStatus(info.status),
    rating: info.user_rate ?? null,
    views: info.view_count ?? null,
    bookmarks: info.bookmark_count ?? null,
    releaseYear: info.release_year || '',
    genres,
    cover: resolveImgUrl(rawCover, SHINIGAMI_SOURCE),
    synopsis: info.description || 'Sinopsis belum tersedia.',
    chapters
  };
}

async function fetchChapterPages(chapterUuid) {
  const body = await callShinigami(`/chapter/detail/${chapterUuid}`);
  const info = body.data || {};
  const chapterObj = info.chapter || {};
  const files = Array.isArray(chapterObj.data) ? chapterObj.data : [];
  const baseUrl = info.base_url || '';
  const path = chapterObj.path || '';

  return files.map((file) => {
    const fullUrl = /^https?:\/\//i.test(String(file)) ? String(file) : `${baseUrl}${path}${file}`;
    return resolveImgUrl(fullUrl, SHINIGAMI_SOURCE);
  });
}

module.exports = async (req, res) => {
  res.setHeader('Access-Control-Allow-Origin', '*');
  res.setHeader('Access-Control-Allow-Methods', 'GET, OPTIONS');
  if (req.method === 'OPTIONS') return res.status(200).end();

  const query = req.query || {};
  const { action, id, q, type = 'ALL', page = 1, url, ref } = query;

  try {
    if (action === 'image') {
      if (!url) {
        return res.status(400).json({ status: 'error', message: 'Parameter url wajib ada' });
      }
      const targetImg = decodeURIComponent(String(url));
      if (!/^https?:\/\//i.test(targetImg)) {
        return res.status(400).json({ status: 'error', message: 'URL gambar tidak valid' });
      }

      const refererHeader = ref ? decodeURIComponent(String(ref)) : SHINIGAMI_SOURCE;
      try {
        const imgRes = await axios.get(targetImg, {
          responseType: 'arraybuffer',
          headers: {
            Accept: 'image/avif,image/webp,image/apng,image/svg+xml,image/*,*/*;q=0.8',
            'User-Agent': HEADERS['User-Agent'],
            Referer: refererHeader,
            Origin: 'https://s1.shinigami.mx'
          },
          timeout: 15000
        });

        res.setHeader('Content-Type', imgRes.headers['content-type'] || 'image/jpeg');
        res.setHeader('Cache-Control', 'public, max-age=86400');
        return res.status(200).send(Buffer.from(imgRes.data));
      } catch (_) {
        return res.redirect(302, targetImg);
      }
    }

    if (action === 'list' || !action) {
      const pageNum = Math.max(1, parseInt(page, 10) || 1);
      const result = await fetchList({ type, q, page: pageNum });
      return res.status(200).json({
        status: 'ok',
        source: 'shinigami',
        page: pageNum,
        totalPages: result.totalPages,
        hasNext: result.hasNext,
        data: result.items
      });
    }

    if (action === 'detail') {
      if (!id) {
        return res.status(400).json({ status: 'error', message: 'Parameter id wajib ada' });
      }
      const detail = await fetchDetail(decodeURIComponent(String(id)));
      return res.status(200).json({ status: 'ok', source: 'shinigami', data: detail });
    }

    if (action === 'chapter') {
      if (!id) {
        return res.status(400).json({ status: 'error', message: 'Parameter id chapter wajib ada' });
      }
      const pages = await fetchChapterPages(decodeURIComponent(String(id)));
      return res.status(200).json({ status: 'ok', source: 'shinigami', pages });
    }

    return res.status(400).json({ status: 'error', message: 'Action tidak valid' });
  } catch (err) {
    const statusCode =
      err?.response?.status && err.response.status >= 400 && err.response.status < 600
        ? err.response.status
        : 500;
    const detailMsg = err?.response?.data?.message || err?.message || 'Internal server error';
    return res.status(statusCode).json({
      status: 'error',
      source: 'shinigami',
      message: detailMsg
    });
  }
};
