// Streaks and yearly stats, worked out from reading logs and finished books.
const ReadingLog = require("../models/ReadingLog");
const Book = require("../models/Book");

const dayString = (d) => d.toISOString().slice(0, 10);
const shiftDay = (day, n) => {
  const d = new Date(`${day}T00:00:00Z`);
  d.setUTCDate(d.getUTCDate() + n);
  return dayString(d);
};
const validDay = (day) => typeof day === "string" && /^\d{4}-\d{2}-\d{2}$/.test(day) && !Number.isNaN(new Date(`${day}T00:00:00Z`).getTime());

// `today` is the reader's local date, sent by their browser
async function streakFor(userId, today) {
  const logs = await ReadingLog.aggregate([
    { $match: { user: userId } },
    { $group: { _id: "$day", pages: { $sum: "$pages" }, minutes: { $sum: "$minutes" } } },
  ]);
  const byDay = new Map(logs.map((l) => [l._id, { pages: l.pages, minutes: l.minutes }]));
  const days = [...byDay.keys()].sort();

  // current streak: today counts if logged; if not yet, the streak is still alive from yesterday
  let current = 0;
  let cursor = byDay.has(today) ? today : shiftDay(today, -1);
  while (byDay.has(cursor)) { current += 1; cursor = shiftDay(cursor, -1); }

  let longest = 0, run = 0, prev = null;
  days.forEach((d) => {
    run = prev && shiftDay(prev, 1) === d ? run + 1 : 1;
    longest = Math.max(longest, run);
    prev = d;
  });

  const week = Array.from({ length: 7 }, (_, i) => {
    const day = shiftDay(today, i - 6);
    return { day, ...(byDay.get(day) || { pages: 0, minutes: 0 }), done: byDay.has(day) };
  });
  const since = shiftDay(today, -364);
  const heatmap = days.filter((d) => d >= since).map((d) => ({ day: d, pages: byDay.get(d).pages }));

  return { current, longest, readToday: byDay.has(today), totalDays: days.length, week, heatmap };
}

async function statsFor(user, year) {
  const start = new Date(Date.UTC(year, 0, 1)), end = new Date(Date.UTC(year + 1, 0, 1));
  const finished = await Book.find({ user: user._id, status: "read", finishedAt: { $gte: start, $lt: end } })
    .select("title author coverUrl spineColor textColor pageCount genre finishedAt rating").lean();
  const logs = await ReadingLog.aggregate([
    { $match: { user: user._id, day: { $gte: `${year}-01-01`, $lte: `${year}-12-31` } } },
    { $group: { _id: null, pages: { $sum: "$pages" }, minutes: { $sum: "$minutes" }, days: { $addToSet: "$day" } } },
  ]);
  const genres = new Map();
  finished.forEach((b) => { if (b.genre) genres.set(b.genre, (genres.get(b.genre) || 0) + 1); });
  const monthly = Array(12).fill(0);
  finished.forEach((b) => { monthly[new Date(b.finishedAt).getUTCMonth()] += 1; });
  const rated = finished.filter((b) => b.rating);
  return {
    year,
    booksRead: finished.length,
    goal: user.readingGoal || 0,
    pagesFromBooks: finished.reduce((s, b) => s + (b.pageCount || 0), 0),
    pagesLogged: logs[0]?.pages || 0,
    minutesLogged: logs[0]?.minutes || 0,
    daysRead: logs[0]?.days.length || 0,
    topGenre: [...genres.entries()].sort((a, b) => b[1] - a[1])[0]?.[0] || null,
    longestBook: finished.filter((b) => b.pageCount).sort((a, b) => b.pageCount - a.pageCount)[0] || null,
    averageRating: rated.length ? +(rated.reduce((s, b) => s + b.rating, 0) / rated.length).toFixed(1) : null,
    monthly,
    books: finished.sort((a, b) => new Date(a.finishedAt) - new Date(b.finishedAt)),
  };
}

module.exports = { streakFor, statsFor, validDay, dayString };
