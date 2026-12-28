// ID: ext_mikoroku5
// NAME: MikoRoku5
// TYPE: comic
// VERSION: 1.1.5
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
    item.cover_url = data.img || data.cover || '';
    if (data.rating) item.rating = String(data.rating);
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
    const srcs = [...new Set(
      (html.match(/src="([^"]+\.js[^"]*)"/g) || [])
        .map(s => s.slice(5, -1))
    )];
    const hits = [];
    await Promise.all(srcs.map(async src => {
      try {
        const url = src.startsWith('http') ? src : BASE + src;
        const js = await fetchHtml(url);
        for (const kw of ['raw.githubusercontent', 'githubSlug',
          'initialChapters', '/api/']) {
          let i = js.indexOf(kw);
          let n = 0;
          while (i !== -1 && n < 3) {
            hits.push(kw + ' @' + src.split('/').pop() + ': ' +
              js.slice(Math.max(0, i - 80), i + 160));
            i = js.indexOf(kw, i + kw.length);
            n++;
          }
        }
      } catch (e) {}
    }));
    return {
      title: api.title || titleFromSlug(id),
      cover_url: api.img || api.cover || '',
      description: 'SCRIPTS=' + srcs.length + '\n\n' +
        (hits.join('\n\n') || 'NO HITS'),
      author: api.author || '-',
      artist: api.artist || '-',
      rating: api.rating ? String(api.rating) : '-',
      views: '-',
      genres: api.genres || [],
      chapters: []
    };
  },

  async getChapterImages(endpoint) {
    return [];
  }
};
