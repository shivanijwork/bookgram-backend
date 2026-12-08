const mongoose = require("mongoose");
const ReadingLog = require("../models/ReadingLog");
const Book = require("../models/Book");
const { streakFor, statsFor, validDay, dayString } = require("../services/journey");

const today = (req) => (validDay(req.query.today || req.body?.today) ? (req.query.today || req.body.today) : dayString(new Date()));

// Log reading. Either { pages } directly, or { bookId, currentPage } ("I'm on page 142 now") and the pages are worked out.
exports.logReading = async (req, res, next) => {
  try {
    const day = validDay(req.body.day) ? req.body.day : today(req);
    let pages = Number.isFinite(Number(req.body.pages)) ? Math.max(0, Math.round(Number(req.body.pages))) : 0;
    const minutes = Number.isFinite(Number(req.body.minutes)) ? Math.max(0, Math.round(Number(req.body.minutes))) : 0;
    let book = null;
    if (req.body.bookId) {
      if (!mongoose.Types.ObjectId.isValid(req.body.bookId)) return res.status(404).json({ status: false, message: "Book not found", errors: [] });
      book = await Book.findOne({ _id: req.body.bookId, user: req.user._id });
      if (!book) return res.status(404).json({ status: false, message: "Book not found", errors: [] });
      if (req.body.currentPage !== undefined) {
        let page = Math.max(0, Math.round(Number(req.body.currentPage) || 0));
        if (book.pageCount) page = Math.min(page, book.pageCount);
        pages = Math.max(0, page - (book.currentPage || 0));
        book.currentPage = page;
      } else {
        book.currentPage = Math.min((book.currentPage || 0) + pages, book.pageCount || Infinity);
      }
      if (book.status === "tbr") { book.status = "reading"; book.startedAt = new Date(); }
      await book.save();
    }
    if (pages > 2000 || minutes > 1440) return res.status(400).json({ status: false, message: "That's a lot of reading for one day!", errors: [] });
    if (!pages && !minutes && !book) return res.status(400).json({ status: false, message: "Add pages or minutes", errors: [] });
    await ReadingLog.create({ user: req.user._id, book: book?._id || null, day, pages, minutes });
    const streak = await streakFor(req.user._id, today(req));
    return res.status(201).json({ status: true, message: "Logged", data: { streak, book } });
  } catch (error) {
    return next(error);
  }
};

exports.getStreak = async (req, res, next) => {
  try {
    return res.json({ status: true, message: "Streak", data: await streakFor(req.user._id, today(req)) });
  } catch (error) {
    return next(error);
  }
};

exports.getStats = async (req, res, next) => {
  try {
    const year = Number.parseInt(req.query.year, 10) || new Date().getUTCFullYear();
    return res.json({ status: true, message: "Stats", data: await statsFor(req.user, year) });
  } catch (error) {
    return next(error);
  }
};

exports.getLogs = async (req, res, next) => {
  try {
    const logs = await ReadingLog.find({ user: req.user._id }).sort({ day: -1, createdAt: -1 }).limit(30)
      .populate("book", "title coverUrl");
    return res.json({ status: true, message: "Logs", data: { logs } });
  } catch (error) {
    return next(error);
  }
};
