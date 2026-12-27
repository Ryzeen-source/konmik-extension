// ID: ext_bacakomik_cx
// NAME: BacaKomik (ID)
// TYPE: comic
// VERSION: 1.0.0
// COLOR: #1E88E5
// ICON: https://www.google.com/s2/favicons?domain=bacakomik.cx&sz=64
// REFERER: https://bacakomik.cx/

const BASE_URL = "https://bacakomik.cx";
const DEFAULT_HEADERS = {
  "User-Agent":
    "Mozilla/5.0 (Linux; Android 13; Mobile) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/126.0.0.0 Mobile Safari/537.36",
  "Referer": `${BASE_URL}/`,
  "Accept": "text/html,application/xhtml+xml,application/xml;q=0.9,*/*;q=0.8",
};

function decodeHtml(str = "") {
  return String(str)
    .replace(/&#038;|&amp;/g, "&")
    .replace(/&#039;|&apos;/g, "'")
    .replace(/&quot;/g, '"')
    .replace(/&lt;/g, "<")
    .replace(/&gt;/g, ">")
    .replace(/&#(\d+);/g, (_, code) => String.fromCharCode(Number(code)))
    .trim();
}

function stripTags(str = "") {
  return decodeHtml(String(str).replace(/<[^>]*>/g, " ").replace(/\s+/g, " "));
}

function absUrl(url = "") {
  const clean = decodeHtml(url).trim();
  if (!clean) return "";
  if (clean.startsWith("http://") || clean.startsWith("https://")) return clean;
  if (clean.startsWith("//")) return `https:${clean}`;
  return `${BASE_URL}${clean.startsWith("/") ? "" : "/"}${clean}`;
}

function pickAttr(tagHtml, attrs = ["data-src", "data-lazy-src", "src"]) {
  for (const attr of attrs) {
    const m = tagHtml.match(new RegExp(`${attr}\\s*=\\s*["']([^"']+)["']`, "i"));
    if (m && m[1] && !m[1].startsWith("data:image")) {
      return absUrl(m[1]);
    }
  }
  return "";
}

function buildListUrl(page = 1, query = "", filters = {}) {
  const p = Math.max(1, Number(page) || 1);
  const q = (query || "").trim();

  if (q) {
    const encoded = encodeURIComponent(q);
    return p > 1
      ? `${BASE_URL}/page/${p}/?s=${encoded}`
      : `${BASE_URL}/?s=${encoded}`;
  }

  const sort = filters && filters.sort ? String(filters.sort).toLowerCase() : "latest";
  if (sort === "popular") {
    return p > 1
      ? `${BASE_URL}/daftar-komik/page/${p}/?order=popular`
      : `${BASE_URL}/daftar-komik/?order=popular`;
  }

  return p > 1
    ? `${BASE_URL}/daftar-komik/page/${p}/`
    : `${BASE_URL}/daftar-komik/`;
}

function parseMangaList(html = "") {
  const items = [];
  const seen = new Set();

  // Pola kartu umum tema manga/komik (bisa disesuaikan setelah cek HTML asli)
  const cardRegex =
    /<(?:article|div)[^>]*class=["'][^"']*(?:animpost|bsx|utao|list-update_item|manga-item|item)[^"']*["'][^>]*>([\s\S]*?)<\/(?:article|div)>/gi;

  let match;
  while ((match = cardRegex.exec(html)) !== null) {
    const block = match[1];

    const linkMatch =
      block.match(/<a[^>]*href=["']([^"']*(?:\/komik\/|\/manga\/|\/series\/)[^"']*)["'][^>]*>/i) ||
      block.match(/<a[^>]*href=["']([^"']+)["'][^>]*>/i);
    if (!linkMatch) continue;

    const id = absUrl(linkMatch[1]);
    if (!id || seen.has(id)) continue;

    const imgMatch = block.match(/<img[^>]*>/i);
    const cover_url = imgMatch ? pickAttr(imgMatch[0]) : "";

    const titleMatch =
      block.match(/<(?:h2|h3|h4|div)[^>]*class=["'][^"']*(?:title|tt|judul|series-title)[^"']*["'][^>]*>([\s\S]*?)<\/(?:h2|h3|h4|div)>/i) ||
      block.match(/title=["']([^"']+)["']/i) ||
      (imgMatch ? imgMatch[0].match(/alt=["']([^"']+)["']/i) : null);
    const title = titleMatch ? stripTags(titleMatch[1]) : "";
    if (!title) continue;

    const chapMatch = block.match(
      /(?:ch\.?|chapter|episode)\s*([0-9]+(?:\.[0-9]+)?)/i
    );
    const latest_chapter = chapMatch ? `Ch. ${chapMatch[1]}` : "";

    const ratingMatch = block.match(
      /(?:rating|score)[^>]*>\s*([0-9]+(?:\.[0-9]+)?)/i
    );
    const rating = ratingMatch ? ratingMatch[1] : "";

    const viewsMatch = block.match(
      /([0-9]+(?:\.[0-9]+)?\s*[KMB]?)\s*(?:views?|pembaca)/i
    );
    const views = viewsMatch ? viewsMatch[1].replace(/\s+/g, "") : "";

    seen.add(id);
    items.push({
      id,
      title,
      cover_url,
      latest_chapter,
      rating,
      views,
    });
  }

  return items;
}

var KonmikExtension = {
  async getList(page = 1, query = "", filters = {}) {
    const url = buildListUrl(page, query, filters);
    const response = await fetch(url, {
      method: "GET",
      headers: DEFAULT_HEADERS,
    });

    if (!response || !response.ok) {
      const status = response ? response.status : "unknown";
      throw new Error(`Gagal memuat daftar komik dari bacakomik.cx (HTTP ${status})`);
    }

    const html = await response.text();
    const manga_list = parseMangaList(html);

    return { manga_list };
  },
};
