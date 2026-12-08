const mongoose = require("mongoose");
const Book = require("../models/Book");
const { addToShelf, importTitles } = require("../services/shelf");
const { validateBookInput, normalizeBookInput, applyStatusDates, STATUSES } = require("../utils/bookValidation");

const invalidId = (id) => !mongoose.Types.ObjectId.isValid(id);
const notFound = (res) => res.status(404).json({ status: false, message: "Book not found", errors: [] });
const fail = (res, errors, code = 400) => res.status(code).json({ status: false, message: errors[0]?.message || "Please check the details", errors });
const escapeRegex = (value) => value.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");

// Add a book from a search result ({ sourceKey, title, authors, coverUrl, ... }) or, as a fallback, by hand ({ title, author }).
exports.createBook = async (req, res, next) => {
  try {
    const status = STATUSES.includes(req.body.status) ? req.body.status : "tbr";
    const { result } = req.body;
    if (result && typeof result.sourceKey === "string" && /^(gb|ol|ap):/.test(result.sourceKey) && result.title) {
      const { book, created } = await addToShelf(req.user, result, status);
      return res.status(created ? 201 : 200).json({
        status: true, message: created ? "Added to your shelf" : "Already on your shelf", data: { book, created },
      });
    }
    // manual entry (for books the search can't find)
    const input = { title: req.body.title, author: req.body.author || "", coverUrl: req.body.coverUrl || "", status };
    const errors = validateBookInput(input);
    if (!input.title) errors.push({ field: "title", message: "Title is required" });
    if (errors.length) return fail(res, errors);
    const book = new Book({ ...normalizeBookInput(input), user: req.user._id });
    applyStatusDates(book, status);
    await book.save();
    return res.status(201).json({ status: true, message: "Added to your shelf", data: { book, created: true } });
  } catch (error) {
    return next(error);
  }
};

exports.importBooks = async (req, res, next) => {
  try {
    const titles = (Array.isArray(req.body.titles) ? req.body.titles : [])
      .filter((t) => typeof t === "string").map((t) => t.trim().slice(0, 200)).filter(Boolean);
    if (!titles.length) return fail(res, [{ field: "titles", message: "Add at least one book name" }]);
    if (titles.length > 60) return fail(res, [{ field: "titles", message: "Import up to 60 books at a time" }]);
    const status = STATUSES.includes(req.body.status) ? req.body.status : "read";
    const data = await importTitles(req.user, [...new Set(titles)], status);
    return res.json({ status: true, message: `Added ${data.added.length} books`, data });
  } catch (error) {
    return next(error);
  }
};

exports.getBooks = async (req, res, next) => {
  try {
    const limit = Math.min(500, Math.max(1, Number.parseInt(req.query.limit, 10) || 200));
    const filter = { user: req.user._id };
    if (STATUSES.includes(req.query.status)) filter.status = req.query.status;
    if (req.query.favourite === "true") filter.favourite = true;
    if (req.query.search?.trim()) {
      const search = new RegExp(escapeRegex(req.query.search.trim()), "i");
      filter.$or = [{ title: search }, { author: search }];
    }
    const sorts = { newest: { createdAt: -1 }, oldest: { createdAt: 1 }, title: { title: 1 }, finished: { finishedAt: -1 }, rating: { rating: -1 } };
    const books = await Book.find(filter).select("-spineImage -quotes -description").sort(sorts[req.query.sort] || sorts.newest).limit(limit);
    return res.json({ status: true, message: "Books fetched", data: { books } });
  } catch (error) {
    return next(error);
  }
};

exports.getBook = async (req, res, next) => {
  try {
    if (invalidId(req.params.id)) return notFound(res);
    const book = await Book.findOne({ _id: req.params.id, user: req.user._id }).select("-spineImage");
    if (!book) return notFound(res);
    return res.json({ status: true, message: "Book fetched", data: { book } });
  } catch (error) {
    return next(error);
  }
};

exports.updateBook = async (req, res, next) => {
  try {
    if (invalidId(req.params.id)) return notFound(res);
    const errors = validateBookInput(req.body);
    if (errors.length) return fail(res, errors);
    const book = await Book.findOne({ _id: req.params.id, user: req.user._id });
    if (!book) return notFound(res);
    const input = normalizeBookInput(req.body);
    const statusChanged = input.status && input.status !== book.status;
    Object.assign(book, input);
    if (statusChanged) applyStatusDates(book, input.status);
    if (book.pageCount && book.currentPage > book.pageCount) book.currentPage = book.pageCount;
    await book.save();
    return res.json({ status: true, message: "Saved", data: { book } });
  } catch (error) {
    return next(error);
  }
};

exports.updateBookStatus = (req, res, next) => {
  req.body = { status: req.body.status };
  return exports.updateBook(req, res, next);
};

exports.addQuote = async (req, res, next) => {
  try {
    if (invalidId(req.params.id)) return notFound(res);
    const text = typeof req.body.text === "string" ? req.body.text.trim() : "";
    if (!text || text.length > 1000) return fail(res, [{ field: "text", message: "Write a quote (up to 1000 characters)" }]);
    const page = Number.isInteger(Number(req.body.page)) && req.body.page !== "" && req.body.page !== null ? Number(req.body.page) : null;
    const book = await Book.findOneAndUpdate(
      { _id: req.params.id, user: req.user._id, "quotes.49": { $exists: false } },
      { $push: { quotes: { text, page } } },
      { new: true }
    ).select("-spineImage");
    if (!book) return notFound(res);
    return res.status(201).json({ status: true, message: "Quote saved", data: { book } });
  } catch (error) {
    return next(error);
  }
};

exports.deleteQuote = async (req, res, next) => {
  try {
    if (invalidId(req.params.id) || invalidId(req.params.quoteId)) return notFound(res);
    const book = await Book.findOneAndUpdate(
      { _id: req.params.id, user: req.user._id },
      { $pull: { quotes: { _id: req.params.quoteId } } },
      { new: true }
    ).select("-spineImage");
    if (!book) return notFound(res);
    return res.json({ status: true, message: "Quote removed", data: { book } });
  } catch (error) {
    return next(error);
  }
};

exports.deleteBook = async (req, res, next) => {
  try {
    if (invalidId(req.params.id)) return notFound(res);
    const book = await Book.findOneAndDelete({ _id: req.params.id, user: req.user._id });
    if (!book) return notFound(res);
    return res.json({ status: true, message: "Removed from your shelf", data: null });
  } catch (error) {
    return next(error);
  }
};

exports.getSummary = async (req, res, next) => {
  try {
    const [summary] = await Book.aggregate([
      { $match: { user: req.user._id } },
      { $group: {
        _id: null,
        total: { $sum: 1 },
        tbr: { $sum: { $cond: [{ $eq: ["$status", "tbr"] }, 1, 0] } },
        reading: { $sum: { $cond: [{ $eq: ["$status", "reading"] }, 1, 0] } },
        read: { $sum: { $cond: [{ $eq: ["$status", "read"] }, 1, 0] } },
        favourites: { $sum: { $cond: ["$favourite", 1, 0] } },
      } },
      { $project: { _id: 0 } },
    ]);
    return res.json({ status: true, message: "Summary fetched", data: summary || { total: 0, tbr: 0, reading: 0, read: 0, favourites: 0 } });
  } catch (error) {
    return next(error);
  }
};
