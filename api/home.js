// api/home.js

const https = require('https');
const API_KEY = 'AIzaSyAO_FJ2SlqU8Q4STEHLGCilw_Y9_11qcW8';

function getRunsText(runs) { return Array.isArray(runs) ? runs.map(r => r.text || '').join('') : ''; }
function pickThumb(thumbs) { return thumbs?.length ? thumbs[thumbs.length - 1].url : ''; }

function makeRequest(options, payload) {
  return new Promise((resolve, reject) => {
    const req = https.request(options, r => { let d = ''; r.on('data', c => d += c); r.on('end', () => { try { resolve(JSON.parse(d)); } catch { resolve(d); } }); });
    req.on('error', reject); req.on('timeout', () => { req.destroy(); reject(new Error('Timeout')); });
    if (payload) req.write(JSON.stringify(payload)); req.end();
  });
}

function parseTwoRow(it) {
  const t = it.musicTwoRowItemRenderer; if (!t) return null;
  return {
    title: getRunsText(t.title?.runs || []),
    subtitle: getRunsText(t.subtitle?.runs || []),
    browseId: t.navigationEndpoint?.browseEndpoint?.browseId || '',
    videoId: t.navigationEndpoint?.watchEndpoint?.videoId || '',
    playlistId: t.navigationEndpoint?.watchEndpoint?.playlistId || '',
    thumbnail: pickThumb(t.thumbnailRenderer?.musicThumbnailRenderer?.thumbnail?.thumbnails || [])
  };
}
function parseResponsive(it) {
  const r = it.musicResponsiveListItemRenderer; if (!r) return null;
  const cols = r.flexColumns || [];
  const title = getRunsText(cols[0]?.musicResponsiveListItemFlexColumnRenderer?.text?.runs || []);
  const subRuns = cols[1]?.musicResponsiveListItemFlexColumnRenderer?.text?.runs || [];
  return {
    title,
    subtitle: getRunsText(subRuns),
    videoId: r.playlistItemData?.videoId || '',
    thumbnail: pickThumb(r.thumbnail?.musicThumbnailRenderer?.thumbnail?.thumbnails || [])
  };
}

module.exports = async (req, res) => {
  res.setHeader('Access-Control-Allow-Origin', '*');
  if (req.method === 'OPTIONS') return res.status(200).end();

  try {
    const data = await makeRequest({
      hostname: 'music.youtube.com', path: '/youtubei/v1/browse?key=' + API_KEY, method: 'POST',
      headers: { 'Content-Type': 'application/json', 'User-Agent': 'Mozilla/5.0 Chrome/120.0.0.0', 'Origin': 'https://music.youtube.com' },
      rejectUnauthorized: false, timeout: 15000
    }, { context: { client: { clientName: 'WEB_REMIX', clientVersion: '1.20240101.00.00', hl: 'id', gl: 'ID' } }, browseId: 'FEmusic_home' });

    const sections = [];
    const tabs = data?.contents?.singleColumnBrowseResultsRenderer?.tabs || [];
    for (const tab of tabs) {
      const contents = tab?.tabRenderer?.content?.sectionListRenderer?.contents || [];
      for (const sec of contents) {
        if (sec.musicCarouselShelfRenderer) {
          const c = sec.musicCarouselShelfRenderer;
          const title = getRunsText(c.header?.musicCarouselShelfBasicHeaderRenderer?.title?.runs || []);
          const items = (c.contents || []).map(parseTwoRow).filter(Boolean);
          if (items.length) sections.push({ title, items });
        } else if (sec.musicShelfRenderer) {
          const s = sec.musicShelfRenderer;
          const title = getRunsText(s.title?.runs || []);
          const items = (s.contents || []).map(parseResponsive).filter(Boolean);
          if (items.length) sections.push({ title, items });
        }
      }
    }

    res.status(200).json({ status: true, result: { sections } });
  } catch (e) {
    res.status(500).json({ status: false, message: e.message });
  }
};
