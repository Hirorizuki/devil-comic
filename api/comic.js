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

    // 2. DAFTAR KOMIK BERDASARKAN CHAPTER BAHASA INDONESIA ('id') TERBARU
    if (action === 'list' || !action) {
      const limit = 20;
      const pageNum = Math.max(1, parseInt(page) || 1);

      // Mode Pencarian Judul
      if (q && q.trim()) {
        const offset = (pageNum - 1) * limit;
        const params = {
          limit,
          offset,
          title: q.trim(),
          'includes[]': ['cover_art'],
          'availableTranslatedLanguage[]': ['id'],
          'contentRating[]': ['safe', 'suggestive'],
          'order[relevance]': 'desc'
        };
        if (type === 'Manhwa') params['originalLanguage[]'] = ['ko'];
        if (type === 'Manhua') params['originalLanguage[]'] = ['zh', 'zh-hk'];
        if (type === 'Manga') params['originalLanguage[]'] = ['ja'];

        const response = await axios.get(`${MANGADEX_API}/manga`, { params, timeout: 12000 });
        const rawList = response.data?.data || [];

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

          return {
            id: item.id,
            title,
            type: comicType,
            status: attr.status === 'completed' ? 'Completed' : 'Ongoing',
            cover,
            synopsis,
            latestChapterId: null,
            latestChapterLabel: attr.lastChapter ? `Ch. ${attr.lastChapter}` : 'Lihat Ch.',
            timeAgo: formatTimeAgo(attr.updatedAt)
          };
        });

        return res.status(200).json({
          status: 'ok',
          total: response.data?.total || comics.length,
          page: pageNum,
          data: comics
        });
      }

      // Jika difilter Manhwa / Manhua / Manga: ambil daftar manga bahasa asal + 'id' yang paling baru diupdate, lalu cek chapter 'id' terbarunya
      if (type === 'Manhwa' || type === 'Manhua' || type === 'Manga') {
        const langMap = {
          Manhwa: ['ko'],
          Manhua: ['zh', 'zh-hk'],
          Manga: ['ja']
        };
        const offset = (pageNum - 1) * limit;
        const mangaRes = await axios.get(`${MANGADEX_API}/manga`, {
          params: {
            limit,
            offset,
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

        // Ambil chapter 'id' terbaru tiap manga secara paralel (maksimal 20 judul)
        await Promise.all(
          rawManga.map(async (item, idx) => {
            const attr = item.attributes || {};
            const titles = attr.title || {};
            const title = titles.id || titles.en || titles['ja-ro'] || Object.values(titles)[0] || 'Tanpa Judul';
            const descObj = attr.description || {};
            const synopsis = descObj.id || descObj.en || 'Belum ada sinopsis.';

            const coverRel = (item.relationships || []).find(r => r.type === 'cover_art');
            const fileName = coverRel?.attributes?.fileName;
            const rawCover = fileName ? `${UPLOADS_URL}/covers/${item.id}/${fileName}.512.jpg` : '';
            const cover = rawCover ? `/api/comic?action=image&url=${encodeURIComponent(rawCover)}` : '';

            let latestChapterId = null;
            let latestChapterLabel = attr.lastChapter ? `Ch. ${attr.lastChapter}` : 'Baca';
            let timeAgo = formatTimeAgo(attr.updatedAt);

            try {
              const feedRes = await axios.get(`${MANGADEX_API}/manga/${item.id}/feed`, {
                params: {
                  limit: 1,
                  'translatedLanguage[]': ['id'],
                  'order[publishAt]': 'desc'
                },
                timeout: 6000
              });
              const ch = feedRes.data?.data?.[0];
              if (ch) {
                latestChapterId = ch.id;
                latestChapterLabel = ch.attributes?.chapter ? `Ch. ${ch.attributes.chapter}` : 'Oneshot';
                timeAgo = formatTimeAgo(ch.attributes?.publishAt || ch.attributes?.readableAt);
              }
            } catch (e) {}

            comics[idx] = {
              id: item.id,
              title,
              type,
              status: attr.status === 'completed' ? 'Completed' : 'Ongoing',
              cover,
              synopsis,
              latestChapterId,
              latestChapterLabel,
              timeAgo
            };
          })
        );

        return res.status(200).json({
          status: 'ok',
          total: mangaRes.data?.total || comics.length,
          page: pageNum,
          data: comics.filter(Boolean)
        });
      }

      // Mode Terbaru (ALL): ambil langsung dari /chapter bahasa 'id' yang baru terbit
      const chapLimit = 80;
      const chapOffset = (pageNum - 1) * chapLimit;

      const chapRes = await axios.get(`${MANGADEX_API}/chapter`, {
        params: {
          limit: chapLimit,
          offset: chapOffset,
          'translatedLanguage[]': ['id'],
          'contentRating[]': ['safe', 'suggestive'],
          'includeFutureUpdates': '0',
          'order[publishAt]': 'desc'
        },
        timeout: 12000
      });

      const chapters = chapRes.data?.data || [];
      const latestByManga = new Map();
      for (const ch of chapters) {
        const mangaRel = (ch.relationships || []).find(r => r.type === 'manga');
        const mangaId = mangaRel?.id;
        if (!mangaId || latestByManga.has(mangaId)) continue;

        const cAttr = ch.attributes || {};
        latestByManga.set(mangaId, {
          chapterId: ch.id,
          chapterLabel: cAttr.chapter ? `Ch. ${cAttr.chapter}` : 'Oneshot',
          timeAgo: formatTimeAgo(cAttr.publishAt || cAttr.readableAt || cAttr.createdAt)
        });
      }

      const mangaIds = Array.from(latestByManga.keys());
      if (mangaIds.length === 0) {
        return res.status(200).json({ status: 'ok', total: 0, page: pageNum, data: [] });
      }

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
      (mangaRes.data?.data || []).forEach(m => mangaMap.set(m.id, m));

      const comics = [];
      for (const [mangaId, chapInfo] of latestByManga.entries()) {
        const item = mangaMap.get(mangaId);
        if (!item) continue;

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

        comics.push({
          id: item.id,
          title,
          type: comicType,
          status: attr.status === 'completed' ? 'Completed' : 'Ongoing',
          cover,
          synopsis,
          latestChapterId: chapInfo.chapterId,
          latestChapterLabel: chapInfo.chapterLabel,
          timeAgo: chapInfo.timeAgo
        });

        if (comics.length >= limit) break;
      }

      return res.status(200).json({
        status: 'ok',
        total: chapRes.data?.total || comics.length,
        page: pageNum,
        data: comics
      });
    }

    // 3. DETAIL KOMIK & DAFTAR CHAPTER KHUSUS BAHASA INDONESIA ('id')
    if (action === 'detail' && id) {
      const [mangaRes, feedRes] = await Promise.all([
        axios.get(`${MANGADEX_API}/manga/${id}`, {
          params: { 'includes[]': ['cover_art', 'author', 'artist'] },
          timeout: 12000
        }),
        axios.get(`${MANGADEX_API}/manga/${id}/feed`, {
          params: {
            limit: 100,
            'translatedLanguage[]': ['id'],
            'order[chapter]': 'desc',
            'order[publishAt]': 'desc',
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
      const seenChap = new Set();
      const chapters = [];

      for (const ch of rawChapters) {
        const cAttr = ch.attributes || {};
        const chNum = cAttr.chapter || '0';
        if (seenChap.has(chNum)) continue;
        seenChap.add(chNum);

        const groupRel = (ch.relationships || []).find(r => r.type === 'scanlation_group');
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
