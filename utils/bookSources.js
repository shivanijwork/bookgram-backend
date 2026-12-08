// Finds books by name and fills in their details and cover, so nobody has to type them or take photos.
// Google Books first (best search), Open Library as the fallback and for sharper covers.
const sharp = require("sharp");

const GOOGLE = "https://www.googleapis.com/books/v1/volumes";
const OPEN_LIBRARY = "https://openlibrary.org/search.json";
const TIMEOUT_MS = 6000;

// small in-memory cache so typing the same query again doesn't hit the APIs
const cache = new Map();
const CACHE_MS = 30 * 60 * 1000;
const remember = (key, value) => {
  if (cache.size > 500) cache.delete(cache.keys().next().value);
  cache.set(key, { value, at: Date.now() });
  return value;
};
const recall = (key) => {
  const hit = cache.get(key);
  return hit && Date.now() - hit.at < CACHE_MS ? hit.value : undefined;
};

async function getJson(url, timeout = TIMEOUT_MS) {
  const res = await fetch(url, { signal: AbortSignal.timeout(timeout), headers: { "User-Agent": "Bookgram/2.0" } });
  if (!res.ok) throw new Error(`${res.status} from ${new URL(url).host}`);
  return res.json();
}

const https = (url) => (url ? url.replace(/^http:\/\//, "https://") : "");

// Google's thumbnails are tiny; asking for a wider render gives a crisp cover
const googleCover = (links = {}) => {
  const url = https(links.thumbnail || links.smallThumbnail || "");
  if (!url) return "";
  return url.replace("&edge=curl", "").replace(/&zoom=\d/, "&zoom=1") + "&fife=w600";
};

const isbn13 = (ids = []) => (ids.find((i) => i.type === "ISBN_13") || ids.find((i) => i.type === "ISBN_10") || {}).identifier || "";

function fromGoogle(item) {
  const v = item.volumeInfo || {};
  const year = Number.parseInt((v.publishedDate || "").slice(0, 4), 10);
  return {
    sourceKey: `gb:${item.id}`,
    title: v.title || "",
    subtitle: v.subtitle || "",
    authors: v.authors || [],
    coverUrl: googleCover(v.imageLinks),
    pageCount: v.pageCount || null,
    publishedYear: Number.isFinite(year) ? year : null,
    description: (v.description || "").replace(/<[^>]+>/g, "").slice(0, 2000),
    categories: v.categories || [],
    isbn: isbn13(v.industryIdentifiers),
  };
}

function fromOpenLibrary(doc) {
  const cover = doc.cover_i ? `https://covers.openlibrary.org/b/id/${doc.cover_i}-L.jpg` : "";
  return {
    sourceKey: `ol:${doc.key}`,
    title: doc.title || "",
    subtitle: doc.subtitle || "",
    authors: doc.author_name || [],
    coverUrl: cover,
    pageCount: doc.number_of_pages_median || null,
    publishedYear: doc.first_publish_year || null,
    description: "",
    categories: (doc.subject || []).slice(0, 3),
    isbn: (doc.isbn || []).find((i) => i.length === 13) || (doc.isbn || [])[0] || "",
  };
}

// Apple Books search: free, no key, fast, and the covers are large and clean
function fromApple(r) {
  const year = Number.parseInt((r.releaseDate || "").slice(0, 4), 10);
  const isbn = ((r.artworkUrl100 || "").match(/\/(97[89]\d{10})[^/]*\.jpg/) || [])[1] || "";
  return {
    sourceKey: `ap:${r.trackId}`,
    // store titles often carry marketing after a colon ("…: A Novel", "…: A GMA Book Club Pick")
    title: (r.trackName || "").split(": ")[0],
    subtitle: (r.trackName || "").split(": ").slice(1).join(": "),
    authors: r.artistName ? [r.artistName] : [],
    coverUrl: (r.artworkUrl100 || "").replace(/\/\d+x\d+bb\.jpg$/, "/600x900bb.jpg"),
    pageCount: null,
    publishedYear: Number.isFinite(year) ? year : null,
    description: (r.description || "").replace(/<[^>]+>/g, " ").replace(/\s+/g, " ").trim().slice(0, 2000),
    categories: (r.genres || []).filter((g) => g !== "Books").slice(0, 3),
    isbn,
  };
}

async function searchApple(q, limit) {
  const data = await getJson(`https://itunes.apple.com/search?term=${encodeURIComponent(q)}&entity=ebook&limit=${limit}`);
  return (data.results || []).map(fromApple).filter((b) => b.title);
}

async function searchGoogle(q, limit) {
  const key = process.env.GOOGLE_BOOKS_API_KEY ? `&key=${process.env.GOOGLE_BOOKS_API_KEY}` : "";
  const data = await getJson(`${GOOGLE}?q=${encodeURIComponent(q)}&maxResults=${limit}&printType=books&orderBy=relevance${key}`);
  return (data.items || []).map(fromGoogle).filter((b) => b.title);
}

async function searchOpenLibrary(q, limit) {
  const fields = "key,title,subtitle,author_name,cover_i,number_of_pages_median,first_publish_year,subject,isbn";
  // Open Library can be slow, so it gets more time
  const data = await getJson(`${OPEN_LIBRARY}?q=${encodeURIComponent(q)}&limit=${limit}&fields=${fields}`, 15000);
  return (data.docs || []).map(fromOpenLibrary).filter((b) => b.title);
}

// Search by name. Books without a cover go to the end; duplicates (same title + author) are dropped.
async function searchBooks(query, limit = 12) {
  const q = query.trim().slice(0, 120);
  const cacheKey = `${q.toLowerCase()}|${limit}`;
  const cached = recall(cacheKey);
  if (cached) return cached;

  // Google (best details, page counts) and Apple (best covers) at the same time
  const [google, apple] = await Promise.allSettled([searchGoogle(q, limit), searchApple(q, limit)]);
  if (google.status === "rejected") console.warn("Google Books search failed:", google.reason.message);
  if (apple.status === "rejected") console.warn("Apple Books search failed:", apple.reason.message);
  const g = google.value || [], ap = apple.value || [];
  const keyOf = (b) => `${b.title.toLowerCase().replace(/[^a-z0-9]/g, "")}|${(b.authors[0] || "").toLowerCase().replace(/[^a-z]/g, "")}`;
  const appleByKey = new Map(ap.map((b) => [keyOf(b), b]));
  // a Google result borrows Apple's sharper cover (and description) when they are the same book
  let results = g.map((b) => {
    const twin = appleByKey.get(keyOf(b));
    if (!twin) return b;
    appleByKey.delete(keyOf(b));
    return { ...b, coverUrl: twin.coverUrl || b.coverUrl, description: b.description || twin.description, isbn: b.isbn || twin.isbn };
  });
  results = g.length ? results.concat([...appleByKey.values()]) : ap;
  if (results.filter((b) => b.coverUrl).length < 3) {
    try {
      results = results.concat(await searchOpenLibrary(q, limit));
    } catch (error) {
      console.warn("Open Library search failed:", error.message);
    }
  }

  const seen = new Set();
  const unique = results.filter((b) => {
    const k = `${b.title.toLowerCase()}|${(b.authors[0] || "").toLowerCase()}`;
    if (seen.has(k)) return false;
    seen.add(k);
    return true;
  });
  unique.sort((a, b) => Number(Boolean(b.coverUrl)) - Number(Boolean(a.coverUrl)));
  const final = unique.slice(0, limit);
  return final.length ? remember(cacheKey, final) : final; // never cache an outage
}

// Prefer Open Library's large cover (by ISBN) when it exists: it's usually sharper than Google's.
async function bestCover(book) {
  if (book.isbn && !/mzstatic\.com/.test(book.coverUrl || "")) {
    const url = `https://covers.openlibrary.org/b/isbn/${book.isbn}-L.jpg?default=false`;
    try {
      const res = await fetch(url, { method: "HEAD", signal: AbortSignal.timeout(4000), redirect: "follow" });
      if (res.ok) return url.replace("?default=false", "");
    } catch {
      // fall back to the search result's own cover
    }
  }
  return book.coverUrl || "";
}

// The spine is drawn, not photographed: its colour comes from the cover.
// Picks a colour that is common on the cover but not near-white/near-black, then a readable text colour.
async function spineColors(coverUrl) {
  const fallback = { spineColor: "#2f3a56", textColor: "#f6efe3" };
  if (!coverUrl) return fallback;
  try {
    const res = await fetch(coverUrl, { signal: AbortSignal.timeout(TIMEOUT_MS) });
    if (!res.ok) return fallback;
    const input = Buffer.from(await res.arrayBuffer());
    const { data } = await sharp(input).resize(24, 36, { fit: "fill" }).removeAlpha().raw().toBuffer({ resolveWithObject: true });
    const buckets = new Map();
    for (let i = 0; i < data.length; i += 3) {
      const [r, g, b] = [data[i], data[i + 1], data[i + 2]];
      const max = Math.max(r, g, b), min = Math.min(r, g, b);
      const light = (max + min) / 2, sat = max === min ? 0 : (max - min) / (255 - Math.abs(max + min - 255));
      // skip page-white and pure black, prefer colourful pixels
      const weight = (light > 235 || light < 18 ? 0.15 : 1) * (0.5 + sat);
      const key = `${r >> 5},${g >> 5},${b >> 5}`;
      const cur = buckets.get(key) || { r: 0, g: 0, b: 0, n: 0, w: 0 };
      cur.r += r; cur.g += g; cur.b += b; cur.n += 1; cur.w += weight;
      buckets.set(key, cur);
    }
    const top = [...buckets.values()].sort((a, b) => b.w - a.w)[0];
    const [r, g, b] = [top.r / top.n, top.g / top.n, top.b / top.n].map(Math.round);
    const hex = `#${[r, g, b].map((v) => v.toString(16).padStart(2, "0")).join("")}`;
    const luminance = (0.299 * r + 0.587 * g + 0.114 * b) / 255;
    return { spineColor: hex, textColor: luminance > 0.6 ? "#1d1b26" : "#fbf6ec" };
  } catch {
    return fallback;
  }
}

// Apple results have no page count; Open Library usually knows it from the ISBN (used for spine thickness and progress)
async function pagesFor(book) {
  if (book.pageCount || !book.isbn) return book.pageCount || null;
  try {
    const data = await getJson(`https://openlibrary.org/isbn/${book.isbn}.json`, 5000);
    return data.number_of_pages || null;
  } catch {
    return null;
  }
}

// Everything a new shelf book needs, from one search result.
async function enrich(book) {
  const [coverUrl, pageCount] = await Promise.all([bestCover(book), pagesFor(book)]);
  const colors = await spineColors(coverUrl);
  return { ...book, coverUrl, pageCount, ...colors };
}

// Pick the result that is really the book asked for (search ranking can put a lookalike first).
const norm = (t = "") => t.toLowerCase().replace(/[^a-z0-9 ]/g, "").replace(/\s+/g, " ").trim();
function bestMatch(query, results) {
  const q = norm(query);
  const score = (b) => {
    const t = norm(b.title), a = norm(b.authors[0] || "");
    let s = 0;
    if (q.startsWith(t) || q === t) s += 6;
    else if (q.includes(t)) s += 4;
    else if (t.split(" ").every((w) => q.includes(w))) s += 2;
    if (a && a.split(" ").some((w) => w.length > 2 && q.includes(w))) s += 3;
    if (b.coverUrl) s += 1;
    if (/workbook|summary|study guide|analysis of/i.test(b.title)) s -= 5;
    return s;
  };
  return [...results].sort((x, y) => score(y) - score(x))[0];
}

module.exports = { searchBooks, enrich, spineColors, bestMatch };
