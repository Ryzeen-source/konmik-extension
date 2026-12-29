// ID: ext_mikoroku5
// NAME: MikoRoku5
// TYPE: comic
// VERSION: 1.6.0
// COLOR: #7C3AED
// ICON: https://www.google.com/s2/favicons?domain=mikoroku.top&sz=64
// REFERER: https://mikoroku.top/

const BASE = 'https://mikoroku.top';
const PER_PAGE = 30;
const CONCURRENCY = 6;
const CACHE_TTL = 10 * 60 * 1000; // 10 menit
const defaultHeaders = {
  'User-Agent': 'Mozilla/5.0 (Linux; Android 13) AppleWebKit/537.36 Chrome/124.0 Mobile Safari/537.36',
  'Accept': 'application/json, text/html, */*',
  'Referer': `${BASE}/`,
  'Origin': BASE
};
let slugCache = null;
let slugCacheAt = 0;
const mangaCache = new Map();
const pageStarts = new Map(); // "query|halaman" -> posisi awal di daftar slug

async function fetchHtml(url, retry = 1) {
  try {
    const res = await fetch(url, { headers: defaultHeaders });
    if (!res.ok) throw new Error(`HTTP ${res.status} ${url}`);
    return await res.text();
  } catch (e) {
    // jangan ulangi error 4xx (kecuali 429)
    if (retry > 0 && !/HTTP 4(?!29)/.test(e.message)) return fetchHtml(url, retry - 1);
    throw e;
  }
}
function titleFromSlug(slug) {
  return slug.split('-').map(w => w ? w[0].toUpperCase() + w.slice(1) : w).join(' ');
}
function extractBalanced(html, key, open) {
  const sources = [html, html.replace(/\\(["\\])/g, '$1')];
  for (const text of sources) {
    const re = new RegExp(`"?${key}"?\\s*[:=]\\s*\\${open}`, 'g');
    let m;
    while ((m = re.exec(text))) {
      const start = m.index + m[0].length - 1;
      let depth = 0, inStr = false, esc = false;
      for (let i = start; i < text.length; i++) {
        const c = text[i];
        if (inStr) {
          if (esc) esc = false;
          else if (c === '\\') esc = true;
          else if (c === '"') inStr = false;
        } else if (c === '"') inStr = true;
        else if (c === '{' || c === '[') depth++;
        else if ((c === '}' || c === ']') && --depth === 0) {
          try { return JSON.parse(text.slice(start, i + 1)); } catch (e) {}
          break;
        }
      }
    }
  }
  return null;
}
function decodeEntities(s) {
  const named = { amp: '&', lt: '<', gt: '>', quot: '"', apos: "'", nbsp: ' ',
    hellip: '…', mdash: '—', ndash: '–', rsquo: '’', lsquo: '‘', ldquo: '“', rdquo: '”' };
  return String(s).replace(/&(#x[0-9a-f]+|#\d+|[a-z]+);/gi, (all, e) => {
    if (e[0] !== '#') return named[e.toLowerCase()] || all;
    const code = e[1].toLowerCase() === 'x' ? parseInt(e.slice(2), 16) : parseInt(e.slice(1), 10);
    return code <= 0x10ffff ? String.fromCodePoint(code) : all;
  });
}
function cleanText(s) {
  return decodeEntities(String(s || '')
    .replace(/<\/p>/gi, '\n\n')
    .replace(/<br\s*\/?>/gi, '\n')
    .replace(/<[^>]+>/g, ''))
    .replace(/\n{3,}/g, '\n\n')
    .trim();
}
function absUrl(u) {
  if (!u) return '';
  if (u.startsWith('//')) return `https:${u}`;
  return u.startsWith('/') ? BASE + u : u;
}
function pick(obj, keys) {
  for (const k of keys) {
    let v = obj && obj[k];
    if (v && typeof v === 'object') v = v.url || v.src;
    if (typeof v === 'string' && v.trim()) return v.trim();
  }
  return '';
}
const COVER_KEYS = ['cover', 'img', 'cover_url', 'coverUrl', 'image', 'thumbnail', 'thumb', 'poster'];
const DESC_KEYS = ['desc', 'description', 'synopsis', 'sinopsis', 'summary'];
// gambar/teks bawaan situs, bukan milik seri
function validCover(u) {
  return u && !/mikoroku\.png|MIKOROKU|placeholder/i.test(u) ? absUrl(decodeEntities(u)) : '';
}
function validDesc(d) {
  const t = cleanText(d);
  return t && t !== '-' && !/^(Mikoroku - )?Platform baca manga/i.test(t) ? t : '';
}
function metaContent(html, name) {
  for (const tag of html.match(/<meta\b[^>]*>/gi) || []) {
    const key = tag.match(/(?:property|name)\s*=\s*["']([^"']+)["']/i);
    if (!key || key[1].toLowerCase() !== name) continue;
    const val = tag.match(/content\s*=\s*(?:"([^"]*)"|'([^']*)')/i);
    if (val) return val[1] || val[2] || '';
  }
  return '';
}
function pageInfo(html) {
  const data = extractBalanced(html, 'initialManga', '{') || extractBalanced(html, 'initialSeries', '{') || {};
  return {
    cover: validCover(pick(data, COVER_KEYS)) || validCover(metaContent(html, 'og:image'))
      || validCover(metaContent(html, 'twitter:image')),
    desc: validDesc(pick(data, DESC_KEYS)) || validDesc(metaContent(html, 'og:description'))
      || validDesc(metaContent(html, 'description'))
  };
}
async function getManga(slug) {
  const hit = mangaCache.get(slug);
  if (hit && Date.now() - hit.at < CACHE_TTL) return hit.data;
  const json = JSON.parse(await fetchHtml(`${BASE}/api/manga/${slug}`));
  const data = (json && (json.data || json.manga)) || json; // kalau dibungkus
  if (!data || data.error) throw new Error((data && data.error) || 'Data kosong'); // jangan di-cache
  mangaCache.set(slug, { data, at: Date.now() });
  return data;
}
async function getSlugs() {
  if (slugCache && Date.now() - slugCacheAt < CACHE_TTL) return slugCache;
  try {
    const xml = await fetchHtml(`${BASE}/sitemap.xml`);
    const found = new Map(); // slug -> lastmod
    for (const block of xml.match(/<url>[\s\S]*?<\/url>/gi) || []) {
      const slug = block.match(/\/series\/([a-z0-9_-]+)/i);
      if (!slug) continue;
      const mod = block.match(/<lastmod>\s*([^<\s]+)/i);
      found.set(slug[1], mod ? Date.parse(mod[1]) || 0 : 0);
    }
    if (!found.size) throw new Error('Sitemap kosong / format berubah');
    // terbaru di atas; tanpa lastmod, urutan asli dipertahankan
    slugCache = [...found.keys()].sort((a, b) => found.get(b) - found.get(a));
    slugCacheAt = Date.now();
  } catch (e) {
    if (!slugCache) throw e; // pakai cache lama kalau ada
  }
  return slugCache;
}
async function mapLimit(list, limit, fn) {
  const out = new Array(list.length);
  let next = 0;
  await Promise.all(Array.from({ length: Math.min(limit, list.length) }, async () => {
    while (next < list.length) {
      const i = next++;
      out[i] = await fn(list[i]);
    }
  }));
  return out;
}
async function enrich(slug) {
  const item = { id: slug, title: titleFromSlug(slug), cover_url: '',
    latest_chapter: '', rating: '-', views: '-' };
  try {
    const api = await getManga(slug);
    if (api.title) item.title = decodeEntities(api.title);
    item.cover_url = validCover(pick(api, COVER_KEYS));
    if (api.rating) item.rating = String(api.rating);
    const last = api.lastChapter || api.chapterCount;
    if (last) item.latest_chapter = `Ch. ${last}`;
  } catch (e) {}
  if (!item.cover_url) {
    try {
      item.cover_url = pageInfo(await fetchHtml(`${BASE}/series/${slug}`)).cover;
    } catch (e) {}
  }
  return item;
}
function normalizeChapters(id, raw) {
  const seen = new Map();
  for (const c of raw) {
    let num = c && c.num;
    if (num === undefined || num === null || num === '') {
      num = c && c.url ? c.url.replace(/\/+$/, '').split('/').pop() : null;
    }
    if (num === null || num === '') continue;
    seen.set(String(num), {
      title: decodeEntities(c.title || `Chapter ${num}`),
      endpoint: `${id}/${num}`,
      date: c.date || ''
    });
  }
  // chapter terbaru di atas
  return [...seen.entries()]
    .sort((a, b) => (parseFloat(b[0]) || 0) - (parseFloat(a[0]) || 0))
    .map(e => e[1]);
}

function imageList(arr) {
  if (!Array.isArray(arr)) return [];
  const urls = arr
    .map(x => typeof x === 'string' ? x : pick(x, ['url', 'src', 'image', 'img']))
    .filter(u => /^(https?:)?\/\/|^\//.test(u))
    .map(u => absUrl(decodeEntities(u)));
  return [...new Set(urls)];
}
function imagesFromHtml(html) {
  for (const key of ['initialImages', 'chapterImages', 'images', 'pages']) {
    const found = imageList(extractBalanced(html, key, '['));
    if (found.length) return found;
  }
  // cadangan: tag <img>, buang logo/ikon/iklan
  const tags = (html.match(/<img\b[^>]*>/gi) || []).map(tag => {
    const m = tag.match(/\sdata-(?:src|lazy-src)\s*=\s*["']([^"']+)["']/i)
      || tag.match(/\ssrc\s*=\s*["']([^"']+)["']/i);
    return m ? m[1] : '';
  });
  return imageList(tags.filter(u => /\.(jpe?g|png|webp|avif)(\?|$)/i.test(u)
    && !/logo|icon|avatar|favicon|banner|\/ads?\/|mikoroku\.png/i.test(u)));
}

var KonmikExtension = {
    async getList(page = 1, query = '', filters = {}) {
    const p = Math.max(1, parseInt(page, 10) || 1);
    try {
      let slugs = await getSlugs();
      const words = String(query || '').toLowerCase().match(/[a-z0-9]+/g) || [];
      if (words.length) {
        slugs = slugs.filter(s => {
          const flat = s.toLowerCase();
          return words.every(w => flat.includes(w));
        });
      } else if (String(query || '').trim()) {
        slugs = []; // kata kunci tanpa huruf/angka latin
      }

      const key = words.join(' ');
      let pos = pageStarts.get(`${key}|${p}`);
      if (pos === undefined) pos = (p - 1) * PER_PAGE;

      const seenIds = new Set();
      const list = [];

      for (let n = 0; n < 4 && list.length < PER_PAGE && pos < slugs.length; n++) {
        const needed = PER_PAGE - list.length;
        const batch = slugs.slice(pos, pos + needed);
        pos += batch.length;

        const items = await mapLimit(batch, CONCURRENCY, enrich);
        for (const m of items) {
          if (!m || !m.cover_url || !String(m.cover_url).trim()) continue;
          if (seenIds.has(m.id)) continue;
          seenIds.add(m.id);
          list.push(m);
          if (list.length >= PER_PAGE) break;
        }
      }

      pageStarts.set(`${key}|${p + 1}`, pos);
      return { manga_list: list };
    } catch (e) {
      console.log('getList error:', e.message);
      return { manga_list: [] };
    }
  },

  async getDetail(id) {
    const [apiRes, htmlRes] = await Promise.allSettled([
      getManga(id),
      fetchHtml(`${BASE}/series/${id}`)
    ]);
    if (apiRes.status === 'rejected' && htmlRes.status === 'rejected') throw apiRes.reason;
    const api = apiRes.value || {};
    const html = htmlRes.value || '';
    let raw = extractBalanced(html, 'initialChapters', '[') || [];
    if (!raw.length && Array.isArray(api.chapters)) raw = api.chapters;
    const page = pageInfo(html);
    const genres = Array.isArray(api.genres) ? api.genres : String(api.genres || '').split(',');
    return {
      title: decodeEntities(api.title || titleFromSlug(id)),
      cover_url: validCover(pick(api, COVER_KEYS)) || page.cover,
      description: validDesc(pick(api, DESC_KEYS)) || page.desc
        || (apiRes.status === 'rejected' ? 'Info seri ini sedang tidak tersedia di MikoRoku. Coba lagi nanti.' : '-'),
      author: api.author || '-',
      artist: api.artist || '-',
      rating: api.rating ? String(api.rating) : '-',
      views: '-',
      genres: genres.map(g => decodeEntities((g && g.name) || g || '').trim()).filter(Boolean),
      chapters: normalizeChapters(id, raw)
    };
  },

  async getChapterImages(endpoint) {
    const cleanEndpoint = String(endpoint || '').replace(/^\/+|\/+$/g, '');
    const parts = cleanEndpoint.split('/');
    const slug = parts[0] || '';
    const num = parts.slice(1).join('/');
    if (!slug) return [];

    // 1. Cek data chapter dari series HTML / API bila ada
    let seriesHtml = '';
    let apiData = null;
    const [htmlRes, apiRes] = await Promise.allSettled([
      fetchHtml(`${BASE}/series/${slug}`),
      getManga(slug)
    ]);
    if (htmlRes.status === 'fulfilled') seriesHtml = htmlRes.value || '';
    if (apiRes.status === 'fulfilled') apiData = apiRes.value || null;

    const rawChapters = [
      ...(extractBalanced(seriesHtml, 'initialChapters', '[') || []),
      ...(apiData && Array.isArray(apiData.chapters) ? apiData.chapters : [])
    ];

    const matchChapter = ch => {
      if (!ch || !num) return false;
      const chNum = ch.num !== undefined && ch.num !== null ? String(ch.num) : '';
      const chUrlTail = ch.url ? String(ch.url).replace(/\/+$/, '').split('/').pop() : '';
      return chNum === num || chUrlTail === num;
    };
    const ch = rawChapters.find(matchChapter) || {};

    let images = imageList(ch.images || ch.pages || ch.panel_urls || ch.panels);
    if (images.length) return images;

    // 2. Coba endpoint API chapter umum (jika situs menyediakannya)
    if (num) {
      const apiCandidates = [
        `${BASE}/api/manga/${slug}/${num}`,
        `${BASE}/api/chapter/${slug}/${num}`,
        `${BASE}/api/chapters/${slug}/${num}`
      ];
      for (const apiUrl of apiCandidates) {
        try {
          const text = await fetchHtml(apiUrl);
          const json = JSON.parse(text);
          const payload = (json && (json.data || json.chapter)) || json;
          const found = imageList(
            payload && (payload.images || payload.pages || payload.panels || payload.chapterImages)
          );
          if (found.length) return found;
        } catch (e) {}
      }
    }

    // 3. Scrape halaman reader (prioritaskan URL chapter asli jika ada)
    const candidateUrls = [
      ch.url,
      num ? `/series/${slug}/${num}` : '',
      num ? `/manga/${slug}/${num}` : '',
      num ? `/read/${slug}/${num}` : '',
      num ? `/chapter/${slug}-${num}` : ''
    ].filter(Boolean).map(absUrl);

    for (const url of [...new Set(candidateUrls)]) {
      try {
        const html = await fetchHtml(url);
        images = imagesFromHtml(html);
        if (images.length) return images;

        // Cadangan tambahan: tangkap URL gambar panel yang tersembunyi di script/JSON string
        const escapedMatches = [...html.matchAll(/https?:\\?\/\\?\/[^"'\\\s<>]+\.(?:jpe?g|png|webp|avif)(?:\?[^"'\\\s<>]*)?/gi)]
          .map(m => m[0].replace(/\\\//g, '/'))
          .filter(u => !/logo|icon|avatar|favicon|banner|\/ads?\/|mikoroku\.png/i.test(u));
        const fallback = imageList(escapedMatches);
        if (fallback.length) return fallback;
      } catch (e) {}
    }

    // 4. Fallback terakhir jika semua gagal
    if (ch.thumbnail) return [absUrl(ch.thumbnail)];
    return [];
  }
