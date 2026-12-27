// ID: ext_mikoroku
// NAME: MikoRoku
// TYPE: comic
// VERSION: 1.0.0
// COLOR: #7C3AED
// ICON: https://www.google.com/s2/favicons?domain=mikoroku.top&sz=64
// REFERER: https://mikoroku.top/

const BASE = 'https://mikoroku.top';
const defaultHeaders = {
  'User-Agent': 'Mozilla/5.0 (Linux; Android 13) AppleWebKit/537.36 Chrome/124.0 Mobile Safari/537.36',
  'Accept': 'text/html,application/xhtml+xml',
  'Referer': `${BASE}/`
};
async function fetchHtml(url) {
  const res = await fetch(url, { headers: defaultHeaders });
  if (!res.ok) throw new Error(`HTTP ${res.status} ${url}`);
  return await res.text();
}
function cleanText(s) {
  return String(s || '').replace(/<[^>]+>/g, ' ')
    .replace(/&amp;/g, '&').replace(/&quot;/g, '"')
    .replace(/\s+/g, ' ').trim();
}
function attr(tag, name) {
  const m = String(tag).match(new RegExp(`${name}\\s*=\\s*["']([^"']+)["']`, 'i'));
  return m ? m[1].replace(/&amp;/g, '&') : '';
}
function titleFromSlug(slug) {
  return slug.split('-').map(w => w ? w[0].toUpperCase() + w.slice(1) : w).join(' ');
}
function parseList(html) {
  const out = [], seen = new Set();
  const re = /<a[^>]+href="([^"]*\/series\/([a-z0-9-]+)[^"]*)"[^>]*>([\s\S]*?)<\/a>/gi;
  let m;
  while ((m = re.exec(html))) {
    const slug = m[2];
    if (seen.has(slug)) continue;
    const inner = m[3];
    const img = inner.match(/<img[^>]+>/i);
    const cover = img ? (attr(img[0], 'src') || attr(img[0], 'data-src')) : '';
    let title = (img ? attr(img[0], 'alt') : '') || cleanText(inner);
    title = title.replace(/^(Cover|Baca)\s+/i, '').trim();
    if (!title || title.length < 2 || /^chapter/i.test(title)) {
      title = titleFromSlug(slug);
    }
    const around = html.slice(m.index, m.index + 1200);
    const ep = cleanText((around.match(/(?:Chapter|Ch\.?)\s*[\d.]+/i) || [])[0]);
    seen.add(slug);
    out.push({ id: slug, title: title, cover_url: cover,
      latest_chapter: ep, rating: '-', views: '-' });
  }
  return out;
}
async function listFromSitemap(page, query) {
  const xml = await fetchHtml(`${BASE}/sitemap.xml`);
  let slugs = [...new Set((xml.match(/\/series\/[a-z0-9-]+/gi) || [])
    .map(s => s.replace('/series/', '')))];
  if (query && query.trim()) {
    const q = query.trim().toLowerCase().replace(/\s+/g, '-');
    slugs = slugs.filter(s => s.includes(q));
  }
  return slugs.slice((page - 1) * 24, page * 24).map(slug => ({
    id: slug, title: titleFromSlug(slug), cover_url: '',
    latest_chapter: '', rating: '-', views: '-'
  }));
}

var KonmikExtension = {
  async getList(page = 1, query = '', filters = {}) {
    const p = page || 1;
    try {
      if ((query && query.trim()) || p > 1) {
        return { manga_list: await listFromSitemap(p, query) };
      }
      const html = await fetchHtml(`${BASE}/`);
      const list = parseList(html);
      if (list.length) return { manga_list: list };
      return { manga_list: await listFromSitemap(1, '') };
    } catch (e) {
      return { manga_list: [{ id: 'debug', title: 'ERR ' + e.message,
        cover_url: '', latest_chapter: '', rating: '-', views: '-' }] };
    }
  },

    async getList(page = 1, query = '', filters = {}) {
    const html = await fetchHtml(`${BASE}/`);
    const vars = [...new Set(html.match(/initial[A-Za-z]+/g) || [])];
    const imgs = [...new Set((html.replace(/\\\//g, '/')
      .match(/https?:\/\/[^"'\s<>\\]+\.(?:jpg|jpeg|png|webp)/gi) || []))].slice(0, 10);
    return { manga_list: [
      { id: 'debug', title: `DEBUG len=${html.length}`, cover_url: '',
        latest_chapter: '', rating: '-', views: '-' },
      ...vars.map(v => ({ id: 'debug', title: 'VAR: ' + v, cover_url: '',
        latest_chapter: '', rating: '-', views: '-' })),
      ...imgs.map(u => ({ id: 'debug', title: u, cover_url: u,
        latest_chapter: '', rating: '-', views: '-' }))
    ] };
  },
  async getChapterImages(endpoint) {
    return [];
  }
};
