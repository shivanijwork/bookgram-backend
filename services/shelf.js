// Adding books to a reader's shelf from search results (shared by "add one" and "import a list").
const Work = require("../models/Work");
const Book = require("../models/Book");
const { enrich, searchBooks, bestMatch } = require("../utils/bookSources");
const { applyStatusDates } = require("../utils/bookValidation");

// Find or create the shared Work for a search result. The cover and spine colours are worked out only once per book.
async function workFor(result) {
  const existing = await Work.findOne({ sourceKey: result.sourceKey });
  if (existing) return existing;
  const full = await enrich(result);
  try {
    return await Work.create({
      sourceKey: full.sourceKey,
      title: full.title.slice(0, 300),
      subtitle: (full.subtitle || "").slice(0, 300),
      authors: (full.authors || []).slice(0, 6),
      coverUrl: full.coverUrl,
      pageCount: full.pageCount,
      publishedYear: full.publishedYear,
      description: full.description || "",
      categories: (full.categories || []).slice(0, 5).map((c) => c.slice(0, 80)),
      isbn: (full.isbn || "").slice(0, 20),
      spineColor: full.spineColor,
      textColor: full.textColor,
    });
  } catch (error) {
    if (error.code === 11000) return Work.findOne({ sourceKey: result.sourceKey }); // added by someone else at the same moment
    throw error;
  }
}

// Put a book on the reader's shelf. Returns { book, created } (created=false when it was already there).
async function addToShelf(user, result, status = "tbr") {
  const work = await workFor(result);
  const already = await Book.findOne({ user: user._id, work: work._id });
  if (already) return { book: already, created: false };
  const book = new Book({
    user: user._id,
    work: work._id,
    title: work.title,
    author: work.authors.join(", "),
    genre: (work.categories[0] || "").split("/")[0].trim(),
    coverUrl: work.coverUrl,
    spineColor: work.spineColor,
    textColor: work.textColor,
    pageCount: work.pageCount,
    publishedYear: work.publishedYear,
    description: work.description,
    status,
  });
  applyStatusDates(book, status);
  await book.save();
  return { book, created: true };
}

// Import a list of names (e.g. copied from Kindle, or rows from a Goodreads export): best match for each.
async function importTitles(user, titles, status) {
  const added = [], skipped = [], missing = [];
  const queue = [...titles];
  const worker = async () => {
    while (queue.length) {
      const title = queue.shift();
      try {
        const best = bestMatch(title, await searchBooks(title, 8));
        if (!best) { missing.push(title); continue; }
        const { book, created } = await addToShelf(user, best, status);
        (created ? added : skipped).push(book.title);
      } catch {
        missing.push(title);
      }
    }
  };
  await Promise.all([worker(), worker(), worker()]);
  return { added, skipped, missing };
}

module.exports = { addToShelf, importTitles };
