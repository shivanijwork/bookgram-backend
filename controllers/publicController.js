const User = require("../models/User");
const Book = require("../models/Book");
const { streakFor, dayString } = require("../services/journey");

// A reader's shelf, open to anyone, but only if they switched "public profile" on.
exports.profile = async (req, res, next) => {
  try {
    const username = String(req.params.username || "").toLowerCase();
    const user = await User.findOne({ username, isPublic: true });
    if (!user) return res.status(404).json({ status: false, message: "This shelf is private or doesn't exist", errors: [] });
    const books = await Book.find({ user: user._id })
      .select("title author coverUrl spineColor textColor pageCount status favourite rating currentPage finishedAt")
      .sort({ updatedAt: -1 }).limit(500).lean();
    const streak = await streakFor(user._id, dayString(new Date()));
    const year = new Date().getUTCFullYear();
    const readThisYear = books.filter((b) => b.status === "read" && b.finishedAt && new Date(b.finishedAt).getUTCFullYear() === year).length;
    return res.json({
      status: true,
      message: "Profile",
      data: {
        user: { name: user.name, username: user.username, bio: user.bio, readingGoal: user.readingGoal, joined: user.createdAt },
        books,
        streak: { current: streak.current, longest: streak.longest, week: streak.week.map((d) => ({ day: d.day, done: d.done })) },
        readThisYear,
      },
    });
  } catch (error) {
    return next(error);
  }
};
