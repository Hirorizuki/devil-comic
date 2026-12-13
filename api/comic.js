const axios = require('axios');
const shinigamiScraper = require('./scrapers/shinigami');

function resolveImgUrl(rawUrl, referer = shinigamiScraper.SHINIGAMI_SOURCE) {
  if (!rawUrl) return '';
  const trimmed = String(rawUrl).trim();
  if (!/^https?:\/\//i.test(trimmed)) return '';
  return `/api/comic?action=image&url=${encodeURIComponent(trimmed)}&ref=${encodeURIComponent(referer)}`;
}

module.exports = async (req, res) => {
  res.setHeader('Access-Control-Allow-Origin', '*');
  res.setHeader('Access-Control-Allow-Methods', 'GET, OPTIONS');
  if (req.method === 'OPTIONS') {
    return res.status(200).end();
  }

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

      const refererHeader = ref ? decodeURIComponent(String(ref)) : shinigamiScraper.SHINIGAMI_SOURCE;
      try {
        const imgRes = await axios.get(targetImg, {
          responseType: 'arraybuffer',
          headers: {
            Accept: 'image/avif,image/webp,image/apng,image/svg+xml,image/*,*/*;q=0.8',
            'User-Agent': shinigamiScraper.HEADERS['User-Agent'],
            Referer: refererHeader,
            Origin: 'https://s1.shinigami.mx'
          },
          timeout: 15000
        });

        const contentType = imgRes.headers['content-type'] || 'image/jpeg';
        res.setHeader('Content-Type', contentType);
        res.setHeader('Cache-Control', 'public, max-age=86400');
        return res.status(200).send(Buffer.from(imgRes.data));
      } catch (_) {
        return res.redirect(302, targetImg);
      }
    }

    if (action === 'list' || !action) {
      const pageNum = Math.max(1, parseInt(page, 10) || 1);
      const result = await shinigamiScraper.fetchList({ type, q, page: pageNum }, resolveImgUrl);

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
      const decodedId = decodeURIComponent(String(id));
      const detail = await shinigamiScraper.fetchDetail(decodedId, resolveImgUrl);

      return res.status(200).json({
        status: 'ok',
        source: 'shinigami',
        data: detail
      });
    }

    if (action === 'chapter') {
      if (!id) {
        return res.status(400).json({ status: 'error', message: 'Parameter id chapter wajib ada' });
      }
      const decodedId = decodeURIComponent(String(id));
      const pages = await shinigamiScraper.fetchChapterPages(decodedId, resolveImgUrl);

      return res.status(200).json({
        status: 'ok',
        source: 'shinigami',
        pages
      });
    }

    return res.status(400).json({ status: 'error', message: 'Action tidak valid' });
  } catch (err) {
    const statusCode = err?.response?.status && err.response.status >= 400 && err.response.status < 600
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
