const mongoose = require("mongoose");

// One shared record per real-world book (from Google Books / Open Library).
// Saved the first time anyone adds the book, so the next reader gets it instantly without another API call.
const workSchema = new mongoose.Schema(
  {
    sourceKey: { type: String, required: true, unique: true }, // "gb:<id>" or "ol:/works/<id>"
    title: { type: String, required: true, trim: true, maxlength: 300 },
    subtitle: { type: String, trim: true, maxlength: 300, default: "" },
    authors: [{ type: String, trim: true, maxlength: 160 }],
    coverUrl: { type: String, maxlength: 2048, default: "" },
    pageCount: { type: Number, min: 0, default: null },
    publishedYear: { type: Number, default: null },
    description: { type: String, maxlength: 2000, default: "" },
    categories: [{ type: String, trim: true, maxlength: 80 }],
    isbn: { type: String, trim: true, maxlength: 20, default: "" },
    spineColor: { type: String, default: "#2f3a56" },
    textColor: { type: String, default: "#fbf6ec" },
  },
  { timestamps: true }
);

module.exports = mongoose.model("Work", workSchema);
