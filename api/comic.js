const axios = require('axios');

const SHINIGAMI_SOURCE = 'https://s1.shinigami.mx/';
const SHINIGAMI_API = 'https://api.shinigami.io/v1';
const MANGADEX_API = 'https://api.mangadex.org';
const UPLOADS_URL = 'https://uploads.mangadex.org';
const BLOCKED_TITLES = ['shinigami news'];

const HEADERS = {
  Accept: 'application/json',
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
  const diffSec = Math.floor((Date.now() - ts) / 1000);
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
  const c = String(countryId || '').toLowerCase();
  if (t.includes('manhwa') || c === 'kr' || c === 'ko') return 'Manhwa';
  if (t.includes('manhua') || c === 'cn' || c === 'zh' || c === 'hk') return 'Manhua';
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
  const val = taxObj[key] || taxObj[key.toLowerCase()] || taxObj[key.charAt(0).toUpperCase() + key.slice(1)];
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

function proxyImg(rawUrl, referer = SHINIGAMI_SOURCE) {
  if (!rawUrl || !/^https?:\/\//i.test(String(rawUrl).trim())) return '';
  return `/api/comic?action=image&url=${encodeURIComponent(String(rawUrl).trim())}&ref=${encodeURIComponent(referer)}`;
}

async function callShinigami(route, params = {}) {
  const res = await axios.get(`${SHINIGAMI_API}${route}`, {
    params,
    headers: HEADERS,
    timeout: 12000
  });
  if (res.data?.retcode !== 0) {
    throw new Error(res.data?.message || `Shinigami API error (${route})`);
  }
  return res.data;
}

function mapShinigamiItem(item, forcedType = '') {
  const taxFormat = extractNames(getTaxArray(item.taxonomy, 'Format'))[0] || item.format || '';
  const type = forcedType || normalizeType(taxFormat, item.country_id);
  const rawCover = item.cover_portrait_url || item.cover_image_url || '';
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
    cover: proxyImg(rawCover, SHINIGAMI_SOURCE),
    synopsis: item.description || 'Belum ada sinopsis.',
    latestChapterId: item.latest_chapter_id || null,
    latestChapterLabel:
      chNum !== undefined && chNum !== null && String(chNum) !== '' ? `Ch. ${chNum}` : 'Baca',
    timeAgo: formatTimeAgo(item.latest_chapter_time || item.updated_at)
  };
}

async function fetchShinigamiList(type, q, page = 1) {
  const pageNum = Math.max(1, parseInt(page) || 1);
  const limit = 20;
  const offset = (pageNum - 1) * limit;

  const formatParam =
    type === 'Manhwa' ? 'manhwa' : type === 'Manhua' ? 'manhua' : type === 'Manga' ? 'manga' : undefined;

  const params = {
    limit,
    offset,
    page: pageNum,
    page_size: limit,
    sort: 'latest',
    sort_order: 'desc'
  };

  if (q && q.trim()) {
    params.q = q.trim();
  }
  if (formatParam) {
    params.format = formatParam;
  }

  const body = await callShinigami('/manga/list', params);
  const rows = Array.isArray(body?.data) ? body.data : [];
  const meta = body?.meta || {};

  const seen = new Set();
  const items = [];
  for (const row of rows) {
    const titleLower = String(row?.title || '').toLowerCase();
    if (!titleLower || BLOCKED_TITLES.includes(titleLower)) continue;

    const mapped = mapShinigamiItem(row, type !== 'ALL' ? type : '');
    const uniqueKey = String(mapped.id || titleLower);
    if (seen.has(uniqueKey)) continue;
    seen.add(uniqueKey);
    items.push(mapped);
  }

  const hasNext = typeof meta.has_next === 'boolean' ? meta.has_next : items.length >= limit;

  return { items, hasNext, totalPages: null };
}

async function fetchShinigamiDetail(uuid) {
  const detailBody = await callShinigami(`/manga/detail/${uuid}`);
  const info = detailBody?.data;
  if (!info) throw new Error('Detail komik tidak ditemukan.');

  const chapBody = await callShinigami(`/chapter/${uuid}/list`, {
    page: 1,
    page_size: 100,
    limit: 100,
    offset: 0,
    sort_by: 'chapter_number',
    sort_order: 'desc'
  });

  const rawChaps = Array.isArray(chapBody?.data) ? chapBody.data : [];
  const chapters = rawChaps.map((ch) => ({
    id: ch.chapter_id,
    title: ch.chapter_title
      ? `Ch. ${ch.chapter_number} - ${ch.chapter_title}`
      : `Chapter ${ch.chapter_number}`,
    lang: 'ID',
    group: 'Shinigami',
    date: formatTimeAgo(ch.release_date)
  }));

  const taxObj = info.taxonomy && typeof info.taxonomy === 'object' ? info.taxonomy : {};
  const rawGenres = [
    ...extractNames(getTaxArray(taxObj, 'Genre')),
    ...extractNames(getTaxArray(taxObj, 'Tag')),
    ...extractNames(info.genres)
  ];
  const genres = Array.from(new Set(rawGenres));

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
    cover: proxyImg(info.cover_portrait_url || info.cover_image_url, SHINIGAMI_SOURCE),
    synopsis: info.description || 'Sinopsis belum tersedia.',
    chapters
  };
}

async function fetchShinigamiChapterPages(chapterUuid) {
  const body = await callShinigami(`/chapter/detail/${chapterUuid}`);
  const info = body?.data;
  const files = info?.chapter?.data || [];
  const baseUrl = info?.base_url || '';
  const path = info?.chapter?.path || '';

  return files.map((file) => proxyImg(`${baseUrl}${path}${file}`, SHINIGAMI_SOURCE));
}

async function fetchMangaDexFallbackList(type, q, page = 1) {
  const limit = 20;
  const pageNum = Math.max(1, parseInt(page) || 1);
  const params = {
    limit,
    offset: (pageNum - 1) * limit,
    'includes[]': ['cover_art'],
    'availableTranslatedLanguage[]': ['id'],
    'contentRating[]': ['safe', 'suggestive'],
    'order[latestUploadedChapter]': 'desc'
  };
  if (q && q.trim()) {
    params.title = q.trim();
    delete params['order[latestUploadedChapter]'];
    params['order[relevance]'] = 'desc';
  }
  if (type === 'Manhwa') params['originalLanguage[]'] = ['ko'];
  if (type === 'Manhua') params['originalLanguage[]'] = ['zh', 'zh-hk'];
  if (type === 'Manga') params['originalLanguage[]'] = ['ja'];

  const res = await axios.get(`${MANGADEX_API}/manga`, { params, timeout: 12000 });
  const rawList = res.data?.data || [];
  const total = Number(res.data?.total) || 0;
  const totalPages = total > 0 ? Math.ceil(total / limit) : null;

  const items = rawList.map((item) => {
    const attr = item.attributes || {};
    const titles = attr.title || {};
    const title = titles.id || titles.en || titles['ja-ro'] || Object.values(titles)[0] || 'Tanpa Judul';
    const coverRel = (item.relationships || []).find((r) => r.type === 'cover_art');
    const fileName = coverRel?.attributes?.fileName;
    const rawCover = fileName ? `${UPLOADS_URL}/covers/${item.id}/${fileName}.512.jpg` : '';
    const origLang = attr.originalLanguage;
    const comicType = origLang === 'ko' ? 'Manhwa' : origLang === 'zh' || origLang === 'zh-hk' ? 'Manhua' : 'Manga';

    return {
      id: item.id,
      title,
      altTitle: '',
      type: comicType,
      status: attr.status === 'completed' ? 'Completed' : 'Ongoing',
      rating: null,
      views: null,
      bookmarks: null,
      releaseYear: attr.year || '',
      cover: proxyImg(rawCover, 'https://mangadex.org/'),
      synopsis: attr.description?.id || attr.description?.en || 'Belum ada sinopsis.',
      latestChapterId: null,
      latestChapterLabel: attr.lastChapter ? `Ch. ${attr.lastChapter}` : 'Baca',
      timeAgo: formatTimeAgo(attr.updatedAt)
    };
  });

  const hasNext = totalPages && pageNum >= totalPages ? false : items.length > 0;
  return { items, hasNext, totalPages };
}

module.exports = async (req, res) => {
  res.setHeader('Access-Control-Allow-Origin', '*');
  res.setHeader('Access-Control-Allow-Methods', 'GET, OPTIONS');
  if (req.method === 'OPTIONS') return res.status(200).end();

  const { action, id, q, type = 'ALL', page = 1, url, ref } = req.query;

  try {
    if (action === 'image' && url) {
      const targetImg = decodeURIComponent(url);
      const refererHeader = ref ? decodeURIComponent(ref) : SHINIGAMI_SOURCE;
      const imgRes = await axios.get(targetImg, {
        responseType: 'arraybuffer',
        headers: {
          'User-Agent': HEADERS['User-Agent'],
          Referer: refererHeader,
          Origin: 'https://s1.shinigami.mx'
        },
        timeout: 15000
      });
      res.setHeader('Content-Type', imgRes.headers['content-type'] || 'image/jpeg');
      res.setHeader('Cache-Control', 'public, max-age=86400');
      return res.send(Buffer.from(imgRes.data));
    }

    if (action === 'list' || !action) {
      const pageNum = Math.max(1, parseInt(page) || 1);
      let result = { items: [], hasNext: false, totalPages: null };
      let source = 'shinigami';

      try {
        result = await fetchShinigamiList(type, q, pageNum);
        if (!result.items.length && pageNum === 1) {
          result = await fetchMangaDexFallbackList(type, q, pageNum);
          source = 'mangadex-fallback';
        }
      } catch (_) {
        result = await fetchMangaDexFallbackList(type, q, pageNum);
        source = 'mangadex-fallback';
      }

      return res.status(200).json({
        status: 'ok',
        source,
        page: pageNum,
        totalPages: result.totalPages,
        hasNext: result.hasNext,
        data: result.items
      });
    }

    if (action === 'detail' && id) {
      const decodedId = decodeURIComponent(id);
      if (/^[0-9a-f-]{20,}$/i.test(decodedId)) {
        const detail = await fetchShinigamiDetail(decodedId);
        return res.status(200).json({ status: 'ok', data: detail });
      }

      const [mangaRes, feedRes] = await Promise.all([
        axios.get(`${MANGADEX_API}/manga/${decodedId}`, { params: { 'includes[]': ['cover_art'] }, timeout: 12000 }),
        axios.get(`${MANGADEX_API}/manga/${decodedId}/feed`, {
          params: { limit: 100, 'translatedLanguage[]': ['id'], 'order[chapter]': 'desc' },
          timeout: 12000
        })
      ]);
      const item = mangaRes.data?.data;
      const attr = item?.attributes || {};
      const titles = attr.title || {};
      const title = titles.id || titles.en || Object.values(titles)[0] || 'Tanpa Judul';
      const coverRel = (item?.relationships || []).find((r) => r.type === 'cover_art');
      const fileName = coverRel?.attributes?.fileName;
      const rawCover = fileName ? `${UPLOADS_URL}/covers/${item.id}/${fileName}.512.jpg` : '';
      const chapters = (feedRes.data?.data || []).map((ch) => ({
        id: ch.id,
        title: ch.attributes?.chapter ? `Chapter ${ch.attributes.chapter}` : 'Chapter',
        lang: 'ID',
        group: 'MangaDex',
        date: formatTimeAgo(ch.attributes?.publishAt)
      }));

      return res.status(200).json({
        status: 'ok',
        data: {
          id: item.id,
          title,
          altTitle: '',
          type: 'Manga',
          status: 'Ongoing',
          rating: null,
          views: null,
          bookmarks: null,
          releaseYear: attr.year || '',
          genres: [],
          cover: proxyImg(rawCover, 'https://mangadex.org/'),
          synopsis: attr.description?.id || attr.description?.en || 'Sinopsis belum tersedia.',
          chapters
        }
      });
    }

    if (action === 'chapter' && id) {
      const decodedId = decodeURIComponent(id);
      if (/^[0-9a-f-]{20,}$/i.test(decodedId)) {
        const pages = await fetchShinigamiChapterPages(decodedId);
        return res.status(200).json({ status: 'ok', pages });
      }

      const serverRes = await axios.get(`${MANGADEX_API}/at-home/server/${decodedId}`, { timeout: 12000 });
      const baseUrl = serverRes.data?.baseUrl;
      const hash = serverRes.data?.chapter?.hash;
      const files = serverRes.data?.chapter?.dataSaver || serverRes.data?.chapter?.data || [];
      const folder = serverRes.data?.chapter?.dataSaver ? 'data-saver' : 'data';
      const pages = files.map((file) => proxyImg(`${baseUrl}/${folder}/${hash}/${file}`, 'https://mangadex.org/'));
      return res.status(200).json({ status: 'ok', pages });
    }

    return res.status(400).json({ status: 'error', message: 'Action tidak valid' });
  } catch (err) {
    return res.status(500).json({ status: 'error', message: err.message });
  }
};
