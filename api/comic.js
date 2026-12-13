const axios = require('axios');

const MANGADEX_API = 'https://api.mangadex.org';
const UPLOADS_URL = 'https://uploads.mangadex.org';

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

module.exports = async (req, res) => {
  res.setHeader('Access-Control-Allow-Origin', '*');
  res.setHeader('Access-Control-Allow-Methods', 'GET, OPTIONS');
  if (req.method === 'OPTIONS') return res.status(200).end();

  const { action, id, q, type, page = 1, url } = req.query;

  try {
    // 1. PROXY GAMBAR
    if (action === 'image' && url) {
      const imgRes = await axios.get(decodeURIComponent(url), {
        responseType: 'arraybuffer',
        headers: {
          'User-Agent': 'DevilComic/1.0',
          'Referer': 'https://mangadex.org/'
        },
        timeout: 15000
      });
      res.setHeader('Content-Type', imgRes.headers['content-type'] || 'image/jpeg');
      res.setHeader('Cache-Control', 'public, max-age=86400');
      return res.send(Buffer.from(imgRes.data));
    }

    // 2. DAFTAR KOMIK TERBARU (Urut dari yang paling baru update + Info Chapter & Waktu)
    if (action === 'list' || !action) {
      const limit = 20;
      const offset = (Math.max(1, parseInt(page)) - 1) * limit;

      const params = {
        limit,
        offset,
        'includes[]': ['cover_art', 'author'],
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

      const response = await axios.get(`${MANGADEX_API}/manga`, { params, timeout: 12000 });
      const rawList = response.data?.data || [];

      // Ambil info chapter terbaru untuk daftar manga tersebut sekaligus (1 request batch)
      const latestChapIds = rawList
        .map(m => m.attributes?.latestUploadedChapter)
        .filter(Boolean);

      const chapterMap = {};
      if (latestChapIds.length > 0) {
        try {
          const chapRes = await axios.get(`${MANGADEX_API}/chapter`, {
            params: {
              'ids[]': latestChapIds,
              limit: latestChapIds.length
            },
            timeout: 8000
          });
          (chapRes.data?.data || []).forEach(ch => {
            chapterMap[ch.id] = {
              id: ch.id,
              chapter: ch.attributes?.chapter || 'Oneshot',
              timeAgo: formatTimeAgo(ch.attributes?.publishAt || ch.attributes?.createdAt)
            };
          });
        } catch (e) {
          // Abaikan jika gagal batch chapter, fallback ke data manga
        }
      }

      const comics = rawList.map(item => {
        const attr = item.attributes || {};
        const titles = attr.title || {};
        const title = titles.id || titles.en || titles['ja-ro'] || Object.values(titles)[0] || 'Tanpa Judul';

        const descObj = attr.description || {};
        const synopsis = descObj.id || descObj.en || 'Belum ada sinopsis.';

        const coverRel = (item.relationships || []).find(r => r.type === 'cover_art');
        const fileName = coverRel?.attributes?.fileName;
        const rawCover = fileName ? `${UPLOADS_URL}/covers/${item.id}/${fileName}.512.jpg` : '';
        const cover = rawCover ? `/api/comic?action=image&url=${encodeURIComponent(rawCover)}` : '';

        const origLang = attr.originalLanguage;
        let comicType = 'Manga';
        if (origLang === 'ko') comicType = 'Manhwa';
        else if (origLang === 'zh' || origLang === 'zh-hk') comicType = 'Manhua';

        const latestInfo = chapterMap[attr.latestUploadedChapter] || null;
        const chNum = latestInfo?.chapter || attr.lastChapter || '1';
        const timeAgo = latestInfo?.timeAgo || formatTimeAgo(attr.updatedAt);

        return {
          id: item.id,
          title,
          type: comicType,
          status: attr.status === 'completed' ? 'Completed' : 'Ongoing',
          cover,
          synopsis,
          latestChapterId: latestInfo?.id || null,
          latestChapterLabel: `Ch. ${chNum}`,
          timeAgo
        };
      });

      return res.status(200).json({
        status: 'ok',
        total: response.data?.total || comics.length,
        page: parseInt(page),
        data: comics
      });
    }

    // 3. DETAIL KOMIK & DAFTAR CHAPTER
    if (action === 'detail' && id) {
      const [mangaRes, feedRes] = await Promise.all([
        axios.get(`${MANGADEX_API}/manga/${id}`, {
          params: { 'includes[]': ['cover_art', 'author', 'artist'] },
          timeout: 12000
        }),
        axios.get(`${MANGADEX_API}/manga/${id}/feed`, {
          params: {
            limit: 100,
            'translatedLanguage[]': ['id', 'en'],
            'order[chapter]': 'desc',
            'includes[]': ['scanlation_group']
          },
          timeout: 12000
        })
      ]);

      const item = mangaRes.data?.data;
      const attr = item?.attributes || {};
      const titles = attr.title || {};
      const title = titles.id || titles.en || Object.values(titles)[0] || 'Tanpa Judul';
      const synopsis = attr.description?.id || attr.description?.en || 'Sinopsis belum tersedia.';

      const coverRel = (item?.relationships || []).find(r => r.type === 'cover_art');
      const fileName = coverRel?.attributes?.fileName;
      const rawCover = fileName ? `${UPLOADS_URL}/covers/${item.id}/${fileName}.512.jpg` : '';
      const cover = rawCover ? `/api/comic?action=image&url=${encodeURIComponent(rawCover)}` : '';

      const origLang = attr.originalLanguage;
      let comicType = 'Manga';
      if (origLang === 'ko') comicType = 'Manhwa';
      else if (origLang === 'zh' || origLang === 'zh-hk') comicType = 'Manhua';

      const genres = (attr.tags || []).map(t => t.attributes?.name?.en).filter(Boolean);

      const rawChapters = feedRes.data?.data || [];
      const idChapters = rawChapters.filter(c => c.attributes?.translatedLanguage === 'id');
      const chosenChapters = idChapters.length > 0 ? idChapters : rawChapters;

      const seenChap = new Set();
      const chapters = [];
      for (const ch of chosenChapters) {
        const cAttr = ch.attributes || {};
        const chNum = cAttr.chapter || '0';
        if (seenChap.has(chNum)) continue;
        seenChap.add(chNum);

        const groupRel = (ch.relationships || []).find(r => r.type === 'scanlation_group');
        chapters.push({
          id: ch.id,
          number: chNum,
          title: cAttr.title ? `Ch. ${chNum} - ${cAttr.title}` : `Chapter ${chNum}`,
          lang: cAttr.translatedLanguage === 'id' ? 'ID' : 'EN',
          group: groupRel?.attributes?.name || 'Mirror',
          date: formatTimeAgo(cAttr.publishAt)
        });
      }

      return res.status(200).json({
        status: 'ok',
        data: {
          id: item.id,
          title,
          type: comicType,
          status: attr.status === 'completed' ? 'Completed' : 'Ongoing',
          genres,
          cover,
          synopsis,
          chapters
        }
      });
    }

    // 4. BACA CHAPTER
    if (action === 'chapter' && id) {
      const serverRes = await axios.get(`${MANGADEX_API}/at-home/server/${id}`, { timeout: 12000 });
      const baseUrl = serverRes.data?.baseUrl;
      const hash = serverRes.data?.chapter?.hash;
      const files = serverRes.data?.chapter?.dataSaver || serverRes.data?.chapter?.data || [];
      const folder = serverRes.data?.chapter?.dataSaver ? 'data-saver' : 'data';

      const pages = files.map(file => {
        const directUrl = `${baseUrl}/${folder}/${hash}/${file}`;
        return `/api/comic?action=image&url=${encodeURIComponent(directUrl)}`;
      });

      return res.status(200).json({ status: 'ok', pages });
    }

    return res.status(400).json({ status: 'error', message: 'Parameter action tidak valid' });
  } catch (err) {
    return res.status(500).json({ status: 'error', message: err.message });
  }
};
