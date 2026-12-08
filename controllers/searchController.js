const { searchBooks } = require("../utils/bookSources");

exports.search = async (req, res, next) => {
  try {
    const q = typeof req.query.q === "string" ? req.query.q.trim() : "";
    if (q.length < 2) return res.json({ status: true, message: "Type a little more", data: { results: [] } });
    const limit = Math.min(20, Math.max(1, Number.parseInt(req.query.limit, 10) || 12));
    return res.json({ status: true, message: "Results", data: { results: await searchBooks(q, limit) } });
  } catch (error) {
    return next(error);
  }
};
