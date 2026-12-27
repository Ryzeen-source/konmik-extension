// ID: ext_bacakomik
// NAME: BacaKomik (ID)
// TYPE: comic
// VERSION: 1.0.1
// COLOR: #E11D48
// ICON: https://www.google.com/s2/favicons?domain=bacakomik.cx&sz=64
// REFERER: https://bacakomik.cx/

const BASE = 'https://bacakomik.cx';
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
    .replace(/&amp;/g, '&').replace(/&#8217;|&rsquo;/g, "'")
    .replace(/&quot;/g, '"').replace(/\s+/g, ' ').trim();
}
function attr(tag, name) {
  const m = String(tag).match(new RegExp(`${name}\\s*=\\s*["']([^"']+)["']`, 'i'));
  return m ? m[1].replace(/&amp;/g, '&') : '';
}
function parseList(html) {
  const out = [], seen = new Set();
  const blocks = html.split(/class="bsx"/i).slice(1);
  for (const block of blocks) {
    const chunk = block.slice(0, 2500);
    const a = chunk.match(/<a[^>]+href="([^"]+)"[^>]*>/i);
    if (!a) continue;
    const href = a[1];
    if (!href.includes('/komik/') || seen.has(href)) continue;
    seen.add(href);
    const img = chunk.match(/<img[^>]+>/i);
    const title = attr(a[0], 'title')
      || (img ? attr(img[0], 'alt') : '')
      || cleanText((chunk.match(/class="tt"[^>]*>([\s\S]*?)<\/div>/i) || [])[1]);
    const cover = img ? (attr(img[0], 'data-src') || attr(img[0], 'src')) : '';
    const ep = cleanText((chunk.match(/class="epxs"[^>]*>([\s\S]*?)<\/div>/i) || [])[1]);
    const rating = cleanText((chunk.match(/class="numscore"[^>]*>([\s\S]*?)<\/div>/i) || [])[1]);
    if (!title) continue;
    out.push({ id: href, title: title, cover_url: cover,
      latest_chapter: ep, rating: rating || '-', views: '-' });
  }
  return out;
}

var KonmikExtension = {
  async getList(page = 1, query = '', filters = {}) {
    const p = page || 1;
    let url;
    if (query && query.trim()) {
      url = `${BASE}/page/${p}/?s=${encodeURIComponent(query.trim())}`;
    } else {
      url = p > 1 ? `${BASE}/page/${p}/` : `${BASE}/`;
    }
    let html;
    try {
      html = await fetchHtml(url);
    } catch (e) {
      return { manga_list: [{ id: 'debug', title: 'ERR ' + e.message,
        cover_url: '', latest_chapter: url, rating: '-', views: '-' }] };
    }
        const list = parseList(html);
    if (list.length) return { manga_list: list };
    const hrefs = [...new Set((html.match(/href="([^"]+)"/g) || [])
      .map(h => h.slice(6, -1)))];
    const komik = hrefs.filter(h => h.includes('komik')).slice(0, 12);
    const classes = [...new Set((html.match(/class="([^"]+)"/g) || [])
      .map(c => c.slice(7, -1)))].slice(0, 12);
    return { manga_list: [
      { id: 'debug', title: `DEBUG len=${html.length} href=${hrefs.length}`,
        cover_url: '', latest_chapter: '', rating: '-', views: '-' },
      ...komik.map(h => ({ id: h, title: h, cover_url: '',
        latest_chapter: '', rating: '-', views: '-' })),
      ...classes.map(c => ({ id: 'debug', title: 'CLASS: ' + c, cover_url: '',
        latest_chapter: '', rating: '-', views: '-' }))
    ] };

  async getDetail(id) {
    return { title: '', cover_url: '', description: 'Tahap 2 belum dibuat',
      author: '-', artist: '-', rating: '-', views: '-',
      genres: [], chapters: [] };
  },

  async getChapterImages(endpoint) {
    return [];
  }
};
