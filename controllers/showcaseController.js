const Work = require("../models/Work");
const { searchBooks, enrich, bestMatch } = require("../utils/bookSources");

// Well-known books for the landing page, shown with their real covers and drawn spines.
// Looked up once, saved as shared Works, and kept in memory after that.
const SHOWCASE = [
  "The Midnight Library Matt Haig", "The Seven Husbands of Evelyn Hugo Taylor Jenkins Reid", "Atomic Habits James Clear", "The Alchemist Paulo Coelho",
  "Normal People Sally Rooney", "Pride and Prejudice Jane Austen", "Little Women Louisa May Alcott", "Educated Tara Westover",
  "Sapiens Yuval Noah Harari", "Circe Madeline Miller", "Verity Colleen Hoover", "The Hobbit Tolkien", "Becoming Michelle Obama",
];

let cached = null;
let loading = null;

async function load() {
  const books = [];
  for (const q of SHOWCASE) {
    try {
      // saved from an earlier visit? then no outside API call is needed
      const titleWords = q.split(" ").slice(0, 2).join(" ");
      let work = await Work.findOne({ title: new RegExp(`^${titleWords}`, "i"), "authors.0": new RegExp(q.split(" ").slice(-1)[0], "i"), coverUrl: { $ne: "" } }).lean();
      const hit = work ? null : bestMatch(q, await searchBooks(q, 8));
      if (!work && (!hit || !hit.coverUrl)) continue;
      if (!work) work = await Work.findOne({ sourceKey: hit.sourceKey }).lean();
      if (!work) {
        const full = await enrich(hit);
        work = (await Work.create({
          sourceKey: full.sourceKey, title: full.title.slice(0, 300), subtitle: (full.subtitle || "").slice(0, 300),
          authors: full.authors.slice(0, 6), coverUrl: full.coverUrl, pageCount: full.pageCount, publishedYear: full.publishedYear,
          description: full.description || "", categories: (full.categories || []).slice(0, 5), isbn: (full.isbn || "").slice(0, 20),
          spineColor: full.spineColor, textColor: full.textColor,
        })).toObject();
      }
      books.push({ title: work.title.split(": ")[0], author: work.authors.join(", "), coverUrl: work.coverUrl, spineColor: work.spineColor, textColor: work.textColor, pageCount: work.pageCount });
    } catch (error) {
      console.warn("Showcase lookup failed for", q, error.message);
    }
  }
  return books;
}

exports.showcase = async (req, res, next) => {
  try {
    if (!cached) {
      loading = loading || load().finally(() => { loading = null; });
      const books = await loading;
      if (books.length >= 6) cached = books; // don't keep a half-empty list from a bad network moment
      res.set("Cache-Control", "public, max-age=3600");
      return res.json({ status: true, message: "Showcase", data: { books } });
    }
    res.set("Cache-Control", "public, max-age=3600");
    return res.json({ status: true, message: "Showcase", data: { books: cached } });
  } catch (error) {
    return next(error);
  }
};

// Covers come from other sites; serving them through our own domain lets the browser draw them on a canvas
// (needed to turn the Year-in-books card into an image). Only known cover hosts are allowed.
const COVER_HOSTS = [/\.mzstatic\.com$/, /^books\.google\.com$/, /^books\.googleusercontent\.com$/, /^covers\.openlibrary\.org$/, /\.archive\.org$/];
exports.cover = async (req, res) => {
  try {
    const url = new URL(String(req.query.url || ""));
    if (url.protocol !== "https:" || !COVER_HOSTS.some((h) => h.test(url.hostname))) return res.status(400).end();
    const upstream = await fetch(url, { signal: AbortSignal.timeout(8000), redirect: "follow" });
    const type = upstream.headers.get("content-type") || "";
    if (!upstream.ok || !type.startsWith("image/")) return res.status(404).end();
    res.set("Content-Type", type);
    res.set("Cache-Control", "public, max-age=604800");
    return res.send(Buffer.from(await upstream.arrayBuffer()));
  } catch {
    return res.status(404).end();
  }
};
