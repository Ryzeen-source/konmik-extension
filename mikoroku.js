// ID: ext_mikoroku5
// NAME: MikoRoku5
// TYPE: comic
// VERSION: 1.0.6
// COLOR: #7C3AED
// ICON: https://www.google.com/s2/favicons?domain=mikoroku.top&sz=64
// REFERER: https://mikoroku.top/

const BASE = 'https://mikoroku.top';
const defaultHeaders = {
  'User-Agent': 'Mozilla/5.0 (Linux; Android 13) AppleWebKit/537.36 Chrome/124.0 Mobile Safari/537.36',
  'Accept': 'application/json, text/plain, */*',
  'Referer': `${BASE}/`,
  'Origin': BASE
};
let slugCache = null;
async function fetchHtml(url) {
  const res = await fetch(url, { headers: defaultHeaders });
  if (!res.ok) throw new Error(`HTTP ${res.status} ${url}`);
  return await res.text();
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
async function enrich(slug) {
  const item = { id: slug, title: titleFromSlug(slug), cover_url: '',
    latest_chapter: '', rating: '-', views: '-' };
  try {
    const html = await fetchHtml(`${BASE}/series/${slug}`);
    const data = extractBalanced(html, 'initialManga', '{') || {};
    if (data.title) item.title = data.title;
    item.cover_url = data.img || data.cover || data.thumbnail || '';
    if (!item.cover_url) {
      const clean = html.replace(/\\\//g, '/');
      const urls = [...clean.matchAll(/"(?:img|cover|thumbnail|image|cover_url|coverUrl)"\s*:\s*"(https?:[^"]+)"/g)]
        .map(x => x[1]);
      item.cover_url = urls.find(u => /cover|thumb|poster/i.test(u) && !/chapter|page/i.test(u)) || '';
    }
    if (data.rating) item.rating = String(data.rating);
    const chapters = extractBalanced(html, 'initialChapters', '[') || [];
    if (chapters.length && chapters[0].num != null) {
      item.latest_chapter = `Ch. ${chapters[0].num}`;
    }
    if (!item.cover_url) {
      item.title = 'DBG' + html.length +
        ' M' + html.indexOf('initialManga') +
        ' N' + html.indexOf('__NEXT_DATA__') +
        ' I' + html.indexOf('\\"img\\"') +
        ' ' + slug;
    }
  } catch (e) {
    item.title = 'ERR ' + e.message + ' ' + item.title;
  }
  return item;
}

var KonmikExtension = {
  async getList(page = 1, query = '', filters = {}) {
    const p = page || 1;
    try {
      if (!slugCache) {
        const xml = await fetchHtml(`${BASE}/sitemap.xml`);
        slugCache = [...new Set((xml.match(/\/series\/[a-z0-9-]+/gi) || [])
          .map(s => s.replace('/series/', '')))];
      }
      let slugs = slugCache;
      if (query && query.trim()) {
        const q = query.trim().toLowerCase().replace(/\s+/g, '-');
        slugs = slugs.filter(s => s.includes(q));
      }
      const slice = slugs.slice((p - 1) * 24, p * 24);
      const out = await Promise.all(slice.map(enrich));
      return { manga_list: out };
    } catch (e) {
      return { manga_list: [{ id: 'debug', title: 'ERR ' + e.message,
        cover_url: '', latest_chapter: '', rating: '-', views: '-' }] };
    }
  },

  async getDetail(id) {
    return { title: '', cover_url: '', description: 'Tahap 2 belum dibuat',
      author: '-', artist: '-', rating: '-', views: '-',
      genres: [], chapters: [] };
  },

  async getChapterImages(endpoint) {
    return [];
  }
};
