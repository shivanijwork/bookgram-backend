const mongoose = require("mongoose");

// One reading session. The streak and the stats are calculated from these.
// `day` is the reader's local date (YYYY-MM-DD) so streaks follow their own midnight, not the server's.
const readingLogSchema = new mongoose.Schema(
  {
    user: { type: mongoose.Schema.Types.ObjectId, ref: "User", required: true },
    book: { type: mongoose.Schema.Types.ObjectId, ref: "Book", default: null },
    day: { type: String, required: true, match: /^\d{4}-\d{2}-\d{2}$/ },
    pages: { type: Number, min: 0, max: 2000, default: 0 },
    minutes: { type: Number, min: 0, max: 1440, default: 0 },
  },
  { timestamps: true }
);

readingLogSchema.index({ user: 1, day: -1 });

module.exports = mongoose.model("ReadingLog", readingLogSchema);
