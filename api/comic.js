const axios = require('axios');
const cheerio = require('cheerio');

const KOMIKINDO_BASE = 'https://komikindo.ch';
const BACAKOMIK_BASE = 'https://bacakomik.my';
const MANGADEX_API = 'https://api.mangadex.org';
const UPLOADS_URL = 'https://uploads.mangadex.org';

const HEADERS = {
  'User-Agent':
    'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36',
  Accept: 'text/html,application/xhtml+xml,application/xml;q=0.9,*/*;q=0.8',
  'Accept-Language': 'id-ID,id;q=0.9,en-US;q=0.8,en;q=0.7'
};

function formatTimeAgo(isoDate) {
  if (!isoDate) return 'Baru';
  const diffSec = Math.floor((Date.now() - new Date(isoDate).getTime()) / 1000);
  if (diffSec < 60) return 'Baru saja';
  const diffMin = Math.floor(diffSec / 60);
  if (diffMin < 60) return `${diffMin} mnt`;
  const diffHour = Math.floor(diffMin / 60);
  if (diffHour < 24) return `${diffHour} jam`;
  const diffDay = Math.floor(diffHour / 24);
  if (diffDay < 30) return `${diffDay} hari`;
  return `${Math.floor(diffDay / 30)} bln`;
}

function cleanComicTitle(raw) {
  return String(raw || '')
    .replace(/\s+/g, ' ')
    .replace(/^(Komik|Manhua|Manhwa|Manga)\s+/i, '')
    .trim();
}

function normalizeType(rawType, url = '') {
  const combined = `${rawType || ''} ${url || ''}`.toLowerCase();
  if (combined.includes('manhwa')) return 'Manhwa';
  if (combined.includes('manhua')) return 'Manhua';
  return 'Manga';
}

async function fetchHtml(url, referer = KOMIKINDO_BASE) {
  const res = await axios.get(url, {
    headers: { ...HEADERS, Referer: referer },
    timeout: 10000,
    maxRedirects: 5
  });
  return { html: res.data, finalUrl: res.request?.res?.responseUrl || url };
}

function parseCards($, defaultType = '') {
  const items = [];
  $('.animepost').each((_, el) => {
    const a = $(el).find('.animposx > a').first();
    const href = a.attr('href') || '';
    const rawTitle =
      a.attr('title') ||
      $(el).find('.tt h3 a, .tt h4, .tt').first().text().trim() ||
      a.text().trim();
    const title = cleanComicTitle(rawTitle);

    const imgEl = $(el).find('img').first();
    const rawCover = imgEl.attr('data-src') || imgEl.attr('src') || '';
    const cover = rawCover
      ? `/api/comic?action=image&url=${encodeURIComponent(rawCover)}&ref=${encodeURIComponent(href || KOMIKINDO_BASE)}`
      : '';

    const typeClass = $(el).find('.typeflag').attr('class') || '';
    const typeMatch = typeClass.match(/typeflag\s+(\w+)/i);
    const rawType = typeMatch ? typeMatch[1] : $(el).find('.typeflag').text().trim();
    const type = defaultType || normalizeType(rawType, href);

    const latestA = $(el).find('.lsch a').first();
    const latestChapterLabel = latestA.text().replace(/\s+/g, ' ').trim() || 'Baca';
    const latestChapterUrl = latestA.attr('href') || '';

    const timeAgo =
      $(el).find('.lsch .datech, .datech, .time').first().text().replace(/\s+/g, ' ').trim() ||
      'Update';

    if (title && href) {
      items.push({
        id: href,
        title,
        type,
        status: 'Ongoing',
        cover,
        latestChapterId: latestChapterUrl || null,
        latestChapterLabel,
        timeAgo
      });
    }
  });
  return items;
}

async function scrapeListPrimary(type, q, page = 1) {
  const pageNum = Math.max(1, parseInt(page) || 1);
  if (q && q.trim()) {
    const { html } = await fetchHtml(`${KOMIKINDO_BASE}/?s=${encodeURIComponent(q.trim())}`);
    let list = parseCards(cheerio.load(html));
    if (!list.length) {
      const alt = await fetchHtml(`${BACAKOMIK_BASE}/?s=${encodeURIComponent(q.trim())}`, BACAKOMIK_BASE);
      list = parseCards(cheerio.load(alt.html));
    }
    if (type && type !== 'ALL') {
      const filtered = list.filter((item) => item.type.toLowerCase() === type.toLowerCase());
      if (filtered.length) list = filtered;
    }
    return list;
  }

  let targetUrl = `${KOMIKINDO_BASE}/komik-terbaru/`;
  let forcedType = '';
  if (type === 'Manhwa') {
    forcedType = 'Manhwa';
    targetUrl = pageNum > 1 ? `${KOMIKINDO_BASE}/manhwa/page/${pageNum}/` : `${KOMIKINDO_BASE}/manhwa/`;
  } else if (type === 'Manhua') {
    forcedType = 'Manhua';
    targetUrl = pageNum > 1 ? `${KOMIKINDO_BASE}/manhua/page/${pageNum}/` : `${KOMIKINDO_BASE}/manhua/`;
  } else if (type === 'Manga') {
    forcedType = 'Manga';
    targetUrl = pageNum > 1 ? `${KOMIKINDO_BASE}/manga/page/${pageNum}/` : `${KOMIKINDO_BASE}/manga/`;
  } else if (pageNum > 1) {
    targetUrl = `${KOMIKINDO_BASE}/komik-terbaru/page/${pageNum}/`;
  }

  const { html } = await fetchHtml(targetUrl);
  return parseCards(cheerio.load(html), forcedType);
}

async function fetchMangaDexList(type, q, page = 1) {
  const limit = 20;
  const pageNum = Math.max(1, parseInt(page) || 1);

  if (q && q.trim()) {
    const params = {
      limit,
      offset: (pageNum - 1) * limit,
      title: q.trim(),
      'includes[]': ['cover_art'],
      'availableTranslatedLanguage[]': ['id'],
      'contentRating[]': ['safe', 'suggestive'],
      'order[relevance]': 'desc'
    };
    if (type === 'Manhwa') params['originalLanguage[]'] = ['ko'];
    if (type === 'Manhua') params['originalLanguage[]'] = ['zh', 'zh-hk'];
    if (type === 'Manga') params['originalLanguage[]'] = ['ja'];

    const res = await axios.get(`${MANGADEX_API}/manga`, { params, timeout: 12000 });
    return (res.data?.data || []).map((item) => {
      const attr = item.attributes || {};
      const titles = attr.title || {};
      const title = titles.id || titles.en || titles['ja-ro'] || Object.values(titles)[0] || 'Tanpa Judul';
      const coverRel = (item.relationships || []).find((r) => r.type === 'cover_art');
      const fileName = coverRel?.attributes?.fileName;
      const rawCover = fileName ? `${UPLOADS_URL}/covers/${item.id}/${fileName}.512.jpg` : '';
      const cover = rawCover ? `/api/comic?action=image&url=${encodeURIComponent(rawCover)}` : '';
      const origLang = attr.originalLanguage;
      const comicType = origLang === 'ko' ? 'Manhwa' : origLang === 'zh' || origLang === 'zh-hk' ? 'Manhua' : 'Manga';

      return {
        id: item.id,
        title,
        type: comicType,
        status: attr.status === 'completed' ? 'Completed' : 'Ongoing',
        cover,
        latestChapterId: null,
        latestChapterLabel: attr.lastChapter ? `Ch. ${attr.lastChapter}` : 'Baca',
        timeAgo: formatTimeAgo(attr.updatedAt)
      };
    });
  }

  if (type === 'Manhwa' || type === 'Manhua' || type === 'Manga') {
    const langMap = { Manhwa: ['ko'], Manhua: ['zh', 'zh-hk'], Manga: ['ja'] };
    const mangaRes = await axios.get(`${MANGADEX_API}/manga`, {
      params: {
        limit,
        offset: (pageNum - 1) * limit,
        'originalLanguage[]': langMap[type],
        'availableTranslatedLanguage[]': ['id'],
        'includes[]': ['cover_art'],
        'contentRating[]': ['safe', 'suggestive'],
        'order[latestUploadedChapter]': 'desc'
      },
      timeout: 12000
    });

    const rawManga = mangaRes.data?.data || [];
    const comics = [];
    await Promise.all(
      rawManga.map(async (item, idx) => {
        const attr = item.attributes || {};
        const titles = attr.title || {};
        const title = titles.id || titles.en || titles['ja-ro'] || Object.values(titles)[0] || 'Tanpa Judul';
        const coverRel = (item.relationships || []).find((r) => r.type === 'cover_art');
        const fileName = coverRel?.attributes?.fileName;
        const rawCover = fileName ? `${UPLOADS_URL}/covers/${item.id}/${fileName}.512.jpg` : '';
        const cover = rawCover ? `/api/comic?action=image&url=${encodeURIComponent(rawCover)}` : '';

        let latestChapterId = null;
        let latestChapterLabel = attr.lastChapter ? `Ch. ${attr.lastChapter}` : 'Baca';
        let timeAgo = formatTimeAgo(attr.updatedAt);

        try {
          const feedRes = await axios.get(`${MANGADEX_API}/manga/${item.id}/feed`, {
            params: { limit: 1, 'translatedLanguage[]': ['id'], 'order[publishAt]': 'desc' },
            timeout: 6000
          });
          const ch = feedRes.data?.data?.[0];
          if (ch) {
            latestChapterId = ch.id;
            latestChapterLabel = ch.attributes?.chapter ? `Ch. ${ch.attributes.chapter}` : 'Oneshot';
            timeAgo = formatTimeAgo(ch.attributes?.publishAt || ch.attributes?.readableAt);
          }
        } catch (_) {}

        comics[idx] = {
          id: item.id,
          title,
          type,
          status: attr.status === 'completed' ? 'Completed' : 'Ongoing',
          cover,
          latestChapterId,
          latestChapterLabel,
          timeAgo
        };
      })
    );
    return comics.filter(Boolean);
  }

  const chapRes = await axios.get(`${MANGADEX_API}/chapter`, {
    params: {
      limit: 80,
      offset: (pageNum - 1) * 80,
      'translatedLanguage[]': ['id'],
      'contentRating[]': ['safe', 'suggestive'],
      includeFutureUpdates: '0',
      'order[publishAt]': 'desc'
    },
    timeout: 12000
  });

  const latestByManga = new Map();
  for (const ch of chapRes.data?.data || []) {
    const mangaId = (ch.relationships || []).find((r) => r.type === 'manga')?.id;
    if (!mangaId || latestByManga.has(mangaId)) continue;
    const cAttr = ch.attributes || {};
    latestByManga.set(mangaId, {
      chapterId: ch.id,
      chapterLabel: cAttr.chapter ? `Ch. ${cAttr.chapter}` : 'Oneshot',
      timeAgo: formatTimeAgo(cAttr.publishAt || cAttr.readableAt || cAttr.createdAt)
    });
  }

  const mangaIds = Array.from(latestByManga.keys());
  if (!mangaIds.length) return [];

  const mangaRes = await axios.get(`${MANGADEX_API}/manga`, {
    params: {
      limit: mangaIds.length,
      'ids[]': mangaIds,
      'includes[]': ['cover_art'],
      'contentRating[]': ['safe', 'suggestive']
    },
    timeout: 12000
  });

  const mangaMap = new Map();
  (mangaRes.data?.data || []).forEach((m) => mangaMap.set(m.id, m));

  const comics = [];
  for (const [mangaId, chapInfo] of latestByManga.entries()) {
    const item = mangaMap.get(mangaId);
    if (!item) continue;
    const attr = item.attributes || {};
    const titles = attr.title || {};
    const title = titles.id || titles.en || titles['ja-ro'] || Object.values(titles)[0] || 'Tanpa Judul';
    const coverRel = (item.relationships || []).find((r) => r.type === 'cover_art');
    const fileName = coverRel?.attributes?.fileName;
    const rawCover = fileName ? `${UPLOADS_URL}/covers/${item.id}/${fileName}.512.jpg` : '';
    const cover = rawCover ? `/api/comic?action=image&url=${encodeURIComponent(rawCover)}` : '';
    const origLang = attr.originalLanguage;
    const comicType = origLang === 'ko' ? 'Manhwa' : origLang === 'zh' || origLang === 'zh-hk' ? 'Manhua' : 'Manga';

    comics.push({
      id: item.id,
      title,
      type: comicType,
      status: attr.status === 'completed' ? 'Completed' : 'Ongoing',
      cover,
      latestChapterId: chapInfo.chapterId,
      latestChapterLabel: chapInfo.chapterLabel,
      timeAgo: chapInfo.timeAgo
    });
    if (comics.length >= limit) break;
  }
  return comics;
}

module.exports = async (req, res) => {
  res.setHeader('Access-Control-Allow-Origin', '*');
  res.setHeader('Access-Control-Allow-Methods', 'GET, OPTIONS');
  if (req.method === 'OPTIONS') return res.status(200).end();

  const { action, id, q, type = 'ALL', page = 1, url, ref } = req.query;

  try {
    // 1. PROXY GAMBAR
    if (action === 'image' && url) {
      const targetImg = decodeURIComponent(url);
      const refererHeader = ref ? decodeURIComponent(ref) : 'https://mangadex.org/';
      const imgRes = await axios.get(targetImg, {
        responseType: 'arraybuffer',
        headers: { 'User-Agent': HEADERS['User-Agent'], Referer: refererHeader },
        timeout: 15000
      });
      res.setHeader('Content-Type', imgRes.headers['content-type'] || 'image/jpeg');
      res.setHeader('Cache-Control', 'public, max-age=86400');
      return res.send(Buffer.from(imgRes.data));
    }

    // 2. LIST KOMIK (Scraper utama -> fallback otomatis ke MangaDex ID jika 403/gagal)
    if (action === 'list' || !action) {
      let data = [];
      let source = 'komikindo';
      try {
        data = await scrapeListPrimary(type, q, page);
        if (!data.length) {
          data = await fetchMangaDexList(type, q, page);
          source = 'mangadex-id';
        }
      } catch (_) {
        data = await fetchMangaDexList(type, q, page);
        source = 'mangadex-id';
      }

      return res.status(200).json({
        status: 'ok',
        source,
        page: parseInt(page) || 1,
        data
      });
    }

    // 3. DETAIL KOMIK (URL scraper -> atau UUID MangaDex)
    if (action === 'detail' && id) {
      const decodedId = decodeURIComponent(id);
      if (/^https?:\/\//i.test(decodedId)) {
        const { html, finalUrl } = await fetchHtml(decodedId);
        const $ = cheerio.load(html);
        const title = cleanComicTitle($('h1.entry-title').first().text().trim()) || 'Tanpa Judul';
        const rawCover = ($('.thumb img').first().attr('data-src') || $('.thumb img').first().attr('src') || '');
        const cover = rawCover ? `/api/comic?action=image&url=${encodeURIComponent(rawCover)}&ref=${encodeURIComponent(finalUrl)}` : '';
        const genres = $('.genre-info a').map((_, el) => $(el).text().trim()).get().filter(Boolean);
        const synopsis = $('.entry-content.entry-content-single p, .sinopsis p').map((_, el) => $(el).text().trim()).get().filter(Boolean).join(' ') || 'Sinopsis belum tersedia.';
        const chapters = [];
        $('#chapter_list li, .eps_lst li').each((_, el) => {
          const a = $(el).find('.lchx a, .eps a').first();
          const chTitle = a.text().replace(/\s+/g, ' ').trim();
          const chUrl = a.attr('href') || '';
          const date = $(el).find('.dt, .date').text().replace(/\s+/g, ' ').trim() || '';
          if (chTitle && chUrl) chapters.push({ id: chUrl, title: chTitle, lang: 'ID', group: 'Indo', date });
        });
        return res.status(200).json({
          status: 'ok',
          data: { id: finalUrl, title, type: normalizeType('', finalUrl), status: 'Ongoing', genres, cover, synopsis, chapters }
        });
      }

      const [mangaRes, feedRes] = await Promise.all([
        axios.get(`${MANGADEX_API}/manga/${decodedId}`, { params: { 'includes[]': ['cover_art'] }, timeout: 12000 }),
        axios.get(`${MANGADEX_API}/manga/${decodedId}/feed`, {
          params: { limit: 100, 'translatedLanguage[]': ['id'], 'order[chapter]': 'desc', 'order[publishAt]': 'desc', 'includes[]': ['scanlation_group'] },
          timeout: 12000
        })
      ]);

      const item = mangaRes.data?.data;
      const attr = item?.attributes || {};
      const titles = attr.title || {};
      const title = titles.id || titles.en || Object.values(titles)[0] || 'Tanpa Judul';
      const synopsis = attr.description?.id || attr.description?.en || 'Sinopsis belum tersedia.';
      const coverRel = (item?.relationships || []).find((r) => r.type === 'cover_art');
      const fileName = coverRel?.attributes?.fileName;
      const rawCover = fileName ? `${UPLOADS_URL}/covers/${item.id}/${fileName}.512.jpg` : '';
      const cover = rawCover ? `/api/comic?action=image&url=${encodeURIComponent(rawCover)}` : '';
      const origLang = attr.originalLanguage;
      const comicType = origLang === 'ko' ? 'Manhwa' : origLang === 'zh' || origLang === 'zh-hk' ? 'Manhua' : 'Manga';
      const genres = (attr.tags || []).map((t) => t.attributes?.name?.en).filter(Boolean);

      const seenChap = new Set();
      const chapters = [];
      for (const ch of feedRes.data?.data || []) {
        const cAttr = ch.attributes || {};
        const chNum = cAttr.chapter || '0';
        if (seenChap.has(chNum)) continue;
        seenChap.add(chNum);
        const groupRel = (ch.relationships || []).find((r) => r.type === 'scanlation_group');
        chapters.push({
          id: ch.id,
          number: chNum,
          title: cAttr.title ? `Ch. ${chNum} - ${cAttr.title}` : `Chapter ${chNum}`,
          lang: 'ID',
          group: groupRel?.attributes?.name || 'Sub Indo',
          date: formatTimeAgo(cAttr.publishAt || cAttr.readableAt)
        });
      }

      return res.status(200).json({
        status: 'ok',
        data: { id: item.id, title, type: comicType, status: attr.status === 'completed' ? 'Completed' : 'Ongoing', genres, cover, synopsis, chapters }
      });
    }

    // 4. HALAMAN CHAPTER (URL scraper -> atau UUID MangaDex)
    if (action === 'chapter' && id) {
      const decodedId = decodeURIComponent(id);
      if (/^https?:\/\//i.test(decodedId)) {
        const { html, finalUrl } = await fetchHtml(decodedId);
        const $ = cheerio.load(html);
        const pages = [];
        $('#chimg-auh img, #readerarea img, .chapter-area img').each((_, el) => {
          const rawSrc = $(el).attr('data-src') || $(el).attr('src') || '';
          if (rawSrc && /^https?:\/\//i.test(rawSrc.trim())) {
            const proxied = `/api/comic?action=image&url=${encodeURIComponent(rawSrc.trim())}&ref=${encodeURIComponent(finalUrl)}`;
            if (!pages.includes(proxied)) pages.push(proxied);
          }
        });
        return res.status(200).json({ status: 'ok', pages });
      }

      const serverRes = await axios.get(`${MANGADEX_API}/at-home/server/${decodedId}`, { timeout: 12000 });
      const baseUrl = serverRes.data?.baseUrl;
      const hash = serverRes.data?.chapter?.hash;
      const files = serverRes.data?.chapter?.dataSaver || serverRes.data?.chapter?.data || [];
      const folder = serverRes.data?.chapter?.dataSaver ? 'data-saver' : 'data';
      const pages = files.map((file) => `/api/comic?action=image&url=${encodeURIComponent(`${baseUrl}/${folder}/${hash}/${file}`)}`);
      return res.status(200).json({ status: 'ok', pages });
    }

    return res.status(400).json({ status: 'error', message: 'Action tidak valid' });
  } catch (err) {
    return res.status(500).json({ status: 'error', message: `Gagal mengambil data komik: ${err.message}` });
  }
};
