const axios = require('axios');
const shinigamiScraper = require('./scrapers/shinigami');

const MANGADEX_API = 'https://api.mangadex.org';
const UPLOADS_URL = 'https://uploads.mangadex.org';

function proxyImg(rawUrl, referer = shinigamiScraper.SHINIGAMI_SOURCE) {
  if (!rawUrl || !/^https?:\/\//i.test(String(rawUrl).trim())) return '';
  return `/api/comic?action=image&url=${encodeURIComponent(String(rawUrl).trim())}&ref=${encodeURIComponent(referer)}`;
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
    const comicType =
      origLang === 'ko' ? 'Manhwa' : origLang === 'zh' || origLang === 'zh-hk' ? 'Manhua' : 'Manga';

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
      timeAgo: shinigamiScraper.formatTimeAgo(attr.updatedAt)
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
      const refererHeader = ref ? decodeURIComponent(ref) : shinigamiScraper.SHINIGAMI_SOURCE;
      const imgRes = await axios.get(targetImg, {
        responseType: 'arraybuffer',
        headers: {
          'User-Agent': shinigamiScraper.HEADERS['User-Agent'],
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
        result = await shinigamiScraper.fetchList({ type, q, page: pageNum }, proxyImg);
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
        const detail = await shinigamiScraper.fetchDetail(decodedId, proxyImg);
        return res.status(200).json({ status: 'ok', data: detail });
      }

      const [mangaRes, feedRes] = await Promise.all([
        axios.get(`${MANGADEX_API}/manga/${decodedId}`, {
          params: { 'includes[]': ['cover_art'] },
          timeout: 12000
        }),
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
        date: shinigamiScraper.formatTimeAgo(ch.attributes?.publishAt)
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
        const pages = await shinigamiScraper.fetchChapterPages(decodedId, proxyImg);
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
