// api/stream.js

const https = require('https');
const http = require('http');

module.exports = async (req, res) => {
  res.setHeader('Access-Control-Allow-Origin', '*');
  res.setHeader('Access-Control-Allow-Methods', 'GET, OPTIONS');
  res.setHeader('Access-Control-Allow-Headers', 'Content-Type');

  if (req.method === 'OPTIONS') return res.status(200).end();
  if (req.method !== 'GET') return res.status(405).json({ status: false, message: 'Method not allowed' });

  const query = (req.query.q || '').trim();
  if (!query) return res.status(400).json({ status: false, message: 'Parameter q wajib diisi' });

  try {
    const apiUrl = 'https://api.nexray.eu.cc/downloader/ytplay?q=' + encodeURIComponent(query);

    const result = await new Promise((resolve) => {
      const client = apiUrl.startsWith('https') ? https : http;
      client.get(apiUrl, {
        headers: { 'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 Chrome/149.0.0.0 Safari/537.36' },
        rejectUnauthorized: false,
        timeout: 30000
      }, (response) => {
        let data = '';
        response.on('data', chunk => data += chunk);
        response.on('end', () => {
          try { resolve(JSON.parse(data)); } catch { resolve(null); }
        });
      }).on('error', () => resolve(null)).on('timeout', function () { this.destroy(); resolve(null); });
    });

    if (!result) return res.status(500).json({ status: false, message: 'Gagal fetch dari upstream' });

    function isUrl(u) { try { return typeof u === 'string' && (u.startsWith('http://') || u.startsWith('https://')); } catch { return false; } }

    function findAudioUrl(obj, depth = 0) {
      if (depth > 10 || !obj || typeof obj !== 'object') return '';
      if (Array.isArray(obj)) {
        for (const it of obj) { const f = findAudioUrl(it, depth + 1); if (f) return f; }
        return '';
      }
      for (const k of Object.keys(obj)) {
        const v = obj[k];
        if (typeof v === 'string' && isUrl(v) && (v.includes('.mp3') || v.includes('audio') || v.includes('stream') || v.includes('googlevideo'))) return v;
        if (typeof v === 'object') { const f = findAudioUrl(v, depth + 1); if (f) return f; }
      }
      return '';
    }

    let audioUrl = findAudioUrl(result);
    if (!audioUrl) {
      const r = result.result || result.data || result;
      audioUrl = r.download || r.url || r.audio || r.mp3 || r.link || r.stream || '';
    }
    if (!isUrl(audioUrl)) return res.status(500).json({ status: false, message: 'URL audio tidak ditemukan' });

    const r = result.result || result.data || result;
    return res.status(200).json({
      status: true,
      result: {
        url: audioUrl,
        type: 'mp3',
        title: r.title || r.judul || '',
        thumbnail: r.thumbnail || r.thumb || '',
        duration: r.duration || '',
        creator: 'Epann'
      }
    });
  } catch (error) {
    return res.status(500).json({ status: false, message: 'Error: ' + error.message });
  }
};
