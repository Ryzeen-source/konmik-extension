// ID: ext_mikoroku5
// NAME: MikoRoku5
// TYPE: comic
// VERSION: 1.2.1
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
    const api = JSON.parse(await fetchHtml(`${BASE}/api/manga/${slug}`));
    if (api.title) item.title = api.title;
    item.cover_url = api.img || api.cover || '';
    if (api.rating) item.rating = String(api.rating);
    if (api.chapterCount) item.latest_chapter = `Ch. ${api.chapterCount}`;
  } catch (e) {}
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
      const slice = slugs.slice((p - 1) * 30, p * 30);
      const out = (await Promise.all(slice.map(enrich)))
        .filter(x => x.cover_url);
      return { manga_list: out };
    } catch (e) {
      return { manga_list: [] };
    }
  },

  async getDetail(id) {
    const api = JSON.parse(await fetchHtml(`${BASE}/api/manga/${id}`));
    const html = await fetchHtml(`${BASE}/series/${id}`);
    const raw = extractBalanced(html, 'initialChapters', '[') || [];
    const chapters = raw.map(c => ({
      title: c.title || `Chapter ${c.num}`,
      endpoint: (c.url || `/manga/${id}/${c.num}`)
        .replace('/manga/', '').replace(/\/$/, ''),
      date: c.date || ''
    }));
    const first = chapters.length ? chapters[chapters.length - 1].endpoint : id + '/1';
    const urls = [
      `/api/manga/${first}`,
      `/api/read/${first}`,
      `/api/chapter/${first}`,
      `/api/manga/${id}/chapter/1`,
      `/api/images/${first}`
    ];
    const results = await Promise.all(urls.map(async u => {
      try {
        const r = await fetch(BASE + u, { headers: defaultHeaders });
        const t = await r.text();
        const isJson = t.trim().startsWith('{') || t.trim().startsWith('[');
        return u + ' => ' + r.status + ' len' + t.length +
          (isJson ? ' JSON ' + t.slice(0, 250) : ' HTML');
      } catch (e) {
        return u + ' => ERR ' + e.message;
      }
    }));
    let keys = '';
    try {
      const chHtml = await fetchHtml(`${BASE}/manga/${first}`);
      keys = [...new Set(chHtml.match(/initial[A-Za-z]+/g) || [])].join(',');
    } catch (e) {}
    return {
      title: api.title || titleFromSlug(id),
      cover_url: api.img || api.cover || '',
      description: 'KEYS=' + keys + '\n\n' + results.join('\n\n'),
      author: api.author || '-',
      artist: api.artist || '-',
      rating: api.rating ? String(api.rating) : '-',
      views: '-',
      genres: api.genres || [],
      chapters: chapters
    };
  },

  async getChapterImages(endpoint) {
    return [];
  }
};
