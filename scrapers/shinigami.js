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

function mapShinigamiItem(item, forcedType = '', buildImgUrl) {
  const taxObj = item.taxonomy && typeof item.taxonomy === 'object' ? item.taxonomy : {};
  const taxFormat = extractNames(getTaxArray(taxObj, 'Format'))[0] || item.format || '';
  const type = forcedType || normalizeType(taxFormat, item.country_id);
  const rawCover = item.cover_image_url || item.cover_portrait_url || '';
  const chNum = item.latest_chapter_number;

  const authors = Array.from(new Set(extractNames(getTaxArray(taxObj, 'Author'))));
  const artists = Array.from(new Set(extractNames(getTaxArray(taxObj, 'Artist'))));
  const genres = Array.from(
    new Set([
      ...extractNames(getTaxArray(taxObj, 'Genre')),
      ...extractNames(getTaxArray(taxObj, 'Tag'))
    ])
  );
  const releaseType = extractNames(getTaxArray(taxObj, 'Type'))[0] || '';

  return {
    id: item.manga_id || item.id,
    title: item.title || 'Tanpa Judul',
    altTitle: item.alternative_title || '',
    type,
    countryId: item.country_id || '',
    releaseType,
    status: normalizeStatus(item.status),
    rank: item.rank ?? null,
    rankingScore: item._rankingScore ?? null,
    badgeText: item.badge_text || null,
    isRecommended: Boolean(item.is_recommended),
    rating: item.user_rate ?? null,
    views: item.view_count ?? null,
    bookmarks: item.bookmark_count ?? null,
    releaseYear: item.release_year || '',
    authors,
    artists,
    genres,
    cover: buildImgUrl ? buildImgUrl(rawCover, SHINIGAMI_SOURCE) : rawCover,
    synopsis: item.description || 'Belum ada sinopsis.',
    latestChapterId: item.latest_chapter_id || null,
    latestChapterLabel:
      chNum !== undefined && chNum !== null && String(chNum) !== '' ? `Ch. ${chNum}` : 'Baca',
    timeAgo: formatTimeAgo(item.latest_chapter_time || item.updated_at),
    createdAt: item.created_at || null
  };
}

async function fetchList({ type = 'ALL', q = '', page = 1 }, buildImgUrl) {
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

    const mapped = mapShinigamiItem(row, type !== 'ALL' ? type : '', buildImgUrl);
    const uniqueKey = String(mapped.id || titleLower);
    if (seen.has(uniqueKey)) continue;
    seen.add(uniqueKey);
    items.push(mapped);
  }

  const hasNext = typeof meta.has_next === 'boolean' ? meta.has_next : rows.length >= limit;

  return {
    items,
    hasNext,
    totalPages: null,
    processTime: meta.process_time || null,
    facets: body.facet && typeof body.facet === 'object' ? body.facet : null
  };
}

async function fetchDetail(uuid, buildImgUrl) {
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
  const authors = Array.from(new Set(extractNames(getTaxArray(taxObj, 'Author'))));
  const artists = Array.from(new Set(extractNames(getTaxArray(taxObj, 'Artist'))));
  const genres = Array.from(
    new Set([
      ...extractNames(getTaxArray(taxObj, 'Genre')),
      ...extractNames(getTaxArray(taxObj, 'Tag')),
      ...extractNames(info.genres)
    ])
  );
  const releaseType = extractNames(getTaxArray(taxObj, 'Type'))[0] || '';
  const rawCover = info.cover_image_url || info.cover_portrait_url || '';

  return {
    id: info.manga_id || info.id || uuid,
    title: info.title || 'Tanpa Judul',
    altTitle: info.alternative_title || '',
    type: normalizeType(extractNames(getTaxArray(taxObj, 'Format'))[0] || '', info.country_id),
    countryId: info.country_id || '',
    releaseType,
    status: normalizeStatus(info.status),
    rank: info.rank ?? null,
    rankingScore: info._rankingScore ?? null,
    badgeText: info.badge_text || null,
    isRecommended: Boolean(info.is_recommended),
    rating: info.user_rate ?? null,
    views: info.view_count ?? null,
    bookmarks: info.bookmark_count ?? null,
    releaseYear: info.release_year || '',
    authors,
    artists,
    genres,
    cover: buildImgUrl ? buildImgUrl(rawCover, SHINIGAMI_SOURCE) : rawCover,
    synopsis: info.description || 'Sinopsis belum tersedia.',
    chapters,
    createdAt: info.created_at || null
  };
}

async function fetchChapterPages(chapterUuid, buildImgUrl) {
  const body = await callShinigami(`/chapter/detail/${chapterUuid}`);
  const info = body.data || {};
  const chapterObj = info.chapter || {};
  const files = Array.isArray(chapterObj.data) ? chapterObj.data : [];
  const baseUrl = info.base_url || '';
  const path = chapterObj.path || '';

  return files.map((file) => {
    const fullUrl = /^https?:\/\//i.test(String(file)) ? String(file) : `${baseUrl}${path}${file}`;
    return buildImgUrl ? buildImgUrl(fullUrl, SHINIGAMI_SOURCE) : fullUrl;
  });
}

module.exports = {
  SHINIGAMI_SOURCE,
  SHINIGAMI_API,
  HEADERS,
  formatTimeAgo,
  fetchList,
  fetchDetail,
  fetchChapterPages
};
