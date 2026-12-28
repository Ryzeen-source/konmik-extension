// ID: ext_mikoroku5
// NAME: MikoRoku5
// TYPE: comic
// VERSION: 1.2.2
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
    const srcs = [...new Set(
      (html.match(/src="([^"]+\.js[^"]*)"/g) || []).map(s => s.slice(5, -1))
    )];
    const domains = {};
    const hits = [];
    await Promise.all(srcs.map(async src => {
      try {
        const js = await fetchHtml(src.startsWith('http') ? src : BASE + src);
        for (const m of js.match(/https?:\/\/[a-z0-9.-]+/gi) || []) {
          domains[m] = (domains[m] || 0) + 1;
        }
        for (const kw of ['github', '/api/']) {
          let i = js.indexOf(kw), n = 0;
          while (i !== -1 && n < 2) {
            hits.push(kw + ': ' + js.slice(Math.max(0, i - 60), i + 140));
            i = js.indexOf(kw, i + kw.length);
            n++;
          }
        }
      } catch (e) {}
    }));
    const domList = Object.entries(domains)
      .sort((a, b) => b[1] - a[1]).slice(0, 25)
      .map(([d, n]) => d + ' x' + n).join('\n');
    return {
      title: api.title || titleFromSlug(id),
      cover_url: api.img || api.cover || '',
      description: 'SCRIPTS=' + srcs.length + '\n' + domList +
        '\n\n' + hits.join('\n\n'),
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
