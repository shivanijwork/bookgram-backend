const mongoose = require("mongoose");

// A reader's own copy of a book: where it sits on their shelf and their notes about it.
// Display fields (title, cover, spine colours…) are copied from the shared Work so shelves load in one query.
const quoteSchema = new mongoose.Schema(
  { text: { type: String, trim: true, maxlength: 1000, required: true }, page: { type: Number, min: 0, default: null } },
  { timestamps: true }
);

const bookSchema = new mongoose.Schema(
  {
    user: { type: mongoose.Schema.Types.ObjectId, ref: "User", required: true, index: true },
    work: { type: mongoose.Schema.Types.ObjectId, ref: "Work", default: null },
    title: { type: String, required: true, trim: true, maxlength: 300 },
    author: { type: String, trim: true, maxlength: 300, default: "" },
    genre: { type: String, trim: true, maxlength: 80, default: "" },
    tags: [{ type: String, trim: true, maxlength: 40 }],
    status: { type: String, enum: ["tbr", "reading", "read"], default: "tbr" },
    coverUrl: { type: String, trim: true, maxlength: 2048, default: "" },
    spineColor: { type: String, default: "#2f3a56" },
    textColor: { type: String, default: "#fbf6ec" },
    pageCount: { type: Number, min: 0, default: null },
    publishedYear: { type: Number, default: null },
    description: { type: String, maxlength: 2000, default: "" },
    currentPage: { type: Number, min: 0, default: 0 },
    favourite: { type: Boolean, default: false },
    startedAt: { type: Date, default: null },
    finishedAt: { type: Date, default: null },
    quotes: [quoteSchema],
    // legacy: spine photos from version 1 (no longer required)
    spineImage: { type: String, maxlength: 3000000, default: "" },
    rating: { type: Number, min: 1, max: 5, default: null },
    notes: { type: String, trim: true, maxlength: 5000, default: "" },
  },
  { timestamps: true }
);

bookSchema.index({ user: 1, status: 1 });
bookSchema.index({ user: 1, createdAt: -1 });
bookSchema.index({ user: 1, work: 1 });

module.exports = mongoose.model("Book", bookSchema);
