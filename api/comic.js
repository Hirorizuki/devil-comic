const axios = require('axios');
const cheerio = require('cheerio');

const KOMIKINDO_BASE = 'https://komikindo.ch';
const BACAKOMIK_BASE = 'https://bacakomik.my';
const ANILIST_API = 'https://graphql.anilist.co';

const HEADERS = {
  'User-Agent':
    'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36',
  Accept: 'text/html,application/xhtml+xml,application/xml;q=0.9,*/*;q=0.8',
  'Accept-Language': 'id-ID,id;q=0.9,en-US;q=0.8,en;q=0.7'
};

function cleanComicTitle(raw) {
  return String(raw || '')
    .replace(/\s+/g, ' ')
    .replace(/^(Komik|Manhua|Manhwa|Manga)\s+/i, '')
    .trim();
}

function cleanSynopsis(text) {
  return String(text || '')
    .replace(/<[^>]+>/g, ' ')
    .replace(/\s+/g, ' ')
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
    timeout: 15000,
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

async function scrapeList(type, q, page = 1) {
  const pageNum = Math.max(1, parseInt(page) || 1);

  if (q && q.trim()) {
    const searchUrl = `${KOMIKINDO_BASE}/?s=${encodeURIComponent(q.trim())}`;
    const { html } = await fetchHtml(searchUrl, KOMIKINDO_BASE);
    const $ = cheerio.load(html);
    let list = parseCards($);

    if (!list.length) {
      const altUrl = `${BACAKOMIK_BASE}/?s=${encodeURIComponent(q.trim())}`;
      const altRes = await fetchHtml(altUrl, BACAKOMIK_BASE);
      const $alt = cheerio.load(altRes.html);
      list = parseCards($alt);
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

  const { html } = await fetchHtml(targetUrl, KOMIKINDO_BASE);
  const $ = cheerio.load(html);
  return parseCards($, forcedType);
}

async function scrapeDetail(url) {
  const decodedUrl = decodeURIComponent(url);
  const { html, finalUrl } = await fetchHtml(decodedUrl, KOMIKINDO_BASE);
  const $ = cheerio.load(html);

  const title = cleanComicTitle($('h1.entry-title').first().text().trim()) || 'Tanpa Judul';
  const imgEl = $('.thumb img').first();
  const rawCover = imgEl.attr('data-src') || imgEl.attr('src') || '';
  const cover = rawCover
    ? `/api/comic?action=image&url=${encodeURIComponent(rawCover)}&ref=${encodeURIComponent(finalUrl)}`
    : '';

  const info = {};
  $('.spe span').each((_, el) => {
    const raw = $(el).text().replace(/\s+/g, ' ').trim();
    const idx = raw.indexOf(':');
    if (idx > 0) {
      const key = raw.slice(0, idx).trim().toLowerCase();
      const val = raw.slice(idx + 1).trim();
      if (key && val) info[key] = val;
    }
  });

  const genres = $('.genre-info a')
    .map((_, el) => $(el).text().trim())
    .get()
    .filter(Boolean);

  const synopsis =
    $('.entry-content.entry-content-single p, .sinopsis p')
      .map((_, el) => $(el).text().trim())
      .get()
      .filter(Boolean)
      .join(' ') || 'Sinopsis belum tersedia.';

  const chapters = [];
  $('#chapter_list li, .eps_lst li').each((_, el) => {
    const a = $(el).find('.lchx a, .eps a').first();
    const chTitle = a.text().replace(/\s+/g, ' ').trim();
    const chUrl = a.attr('href') || '';
    const date = $(el).find('.dt, .date').text().replace(/\s+/g, ' ').trim() || '';
    if (chTitle && chUrl) {
      chapters.push({
        id: chUrl,
        title: chTitle,
        lang: 'ID',
        group: info['pengarang'] || 'Indo',
        date
      });
    }
  });

  return {
    id: finalUrl,
    title,
    type: normalizeType(info['jenis komik'] || info['tipe'] || '', finalUrl),
    status: info['status'] || 'Ongoing',
    genres,
    cover,
    synopsis,
    chapters
  };
}

async function scrapeChapter(url) {
  const decodedUrl = decodeURIComponent(url);
  const { html, finalUrl } = await fetchHtml(decodedUrl, KOMIKINDO_BASE);
  const $ = cheerio.load(html);

  const title = cleanComicTitle($('h1.entry-title').first().text().trim()) || 'Chapter';
  const pages = [];

  $('#chimg-auh img, #readerarea img, .chapter-area img').each((_, el) => {
    const rawSrc = $(el).attr('data-src') || $(el).attr('src') || '';
    if (rawSrc && /^https?:\/\//i.test(rawSrc.trim())) {
      const cleanSrc = rawSrc.trim();
      const proxied = `/api/comic?action=image&url=${encodeURIComponent(cleanSrc)}&ref=${encodeURIComponent(finalUrl)}`;
      if (!pages.includes(proxied)) {
        pages.push(proxied);
      }
    }
  });

  return { title, url: finalUrl, pages };
}

async function searchAniListFallback(query) {
  const gql = `
    query ($search: String) {
      Media(search: $search, type: MANGA) {
        title { romaji english }
        description(asHtml: false)
        coverImage { extraLarge }
      }
    }
  `;
  const res = await axios.post(
    ANILIST_API,
    { query: gql, variables: { search: query } },
    { headers: { 'Content-Type': 'application/json' }, timeout: 8000 }
  );
  return res.data?.data?.Media || null;
}

module.exports = async (req, res) => {
  res.setHeader('Access-Control-Allow-Origin', '*');
  res.setHeader('Access-Control-Allow-Methods', 'GET, OPTIONS');
  if (req.method === 'OPTIONS') return res.status(200).end();

  const { action, id, q, type = 'ALL', page = 1, url, ref } = req.query;

  try {
    // 1. PROXY GAMBAR ANTI-HOTLINK
    if (action === 'image' && url) {
      const targetImg = decodeURIComponent(url);
      const refererHeader = ref ? decodeURIComponent(ref) : new URL(targetImg).origin + '/';

      const imgRes = await axios.get(targetImg, {
        responseType: 'arraybuffer',
        headers: {
          'User-Agent': HEADERS['User-Agent'],
          Referer: refererHeader,
          Accept: 'image/avif,image/webp,image/apng,image/*,*/*;q=0.8'
        },
        timeout: 15000
      });

      res.setHeader('Content-Type', imgRes.headers['content-type'] || 'image/jpeg');
      res.setHeader('Cache-Control', 'public, max-age=86400');
      return res.send(Buffer.from(imgRes.data));
    }

    // 2. DAFTAR KOMIK / PENCARIAN / FILTER MANHWA, MANHUA, MANGA
    if (action === 'list' || !action) {
      const data = await scrapeList(type, q, page);
      return res.status(200).json({
        status: 'ok',
        page: parseInt(page) || 1,
        data
      });
    }

    // 3. DETAIL KOMIK & DAFTAR CHAPTER
    if (action === 'detail' && id) {
      const detail = await scrapeDetail(id);
      if ((!detail.synopsis || detail.synopsis === 'Sinopsis belum tersedia.') && detail.title) {
        const ani = await searchAniListFallback(detail.title).catch(() => null);
        if (ani?.description) {
          detail.synopsis = cleanSynopsis(ani.description);
        }
      }
      return res.status(200).json({ status: 'ok', data: detail });
    }

    // 4. HALAMAN GAMBAR CHAPTER
    if (action === 'chapter' && id) {
      const chapter = await scrapeChapter(id);
      return res.status(200).json({
        status: 'ok',
        title: chapter.title,
        pages: chapter.pages
      });
    }

    return res.status(400).json({ status: 'error', message: 'Action tidak valid' });
  } catch (err) {
    return res.status(500).json({
      status: 'error',
      message: `Gagal mengambil data komik: ${err.message}`
    });
  }
};
