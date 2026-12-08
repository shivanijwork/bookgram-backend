// Validation for the fields a reader can change on their own copy of a book.
const STATUSES = ["tbr", "reading", "read"];
const EDITABLE = ["title", "author", "genre", "tags", "status", "coverUrl", "rating", "notes", "favourite",
  "currentPage", "startedAt", "finishedAt"];

const isHttpUrl = (value) => {
  if (!value) return true;
  try {
    const url = new URL(value);
    return url.protocol === "http:" || url.protocol === "https:";
  } catch {
    return false;
  }
};
const isDateOrNull = (v) => v === null || v === "" || !Number.isNaN(new Date(v).getTime());

const normalizeTags = (tags) => {
  const unique = new Map();
  (Array.isArray(tags) ? tags : []).forEach((tag) => {
    if (typeof tag !== "string") return;
    const cleaned = tag.trim();
    if (cleaned) unique.set(cleaned.toLowerCase(), cleaned);
  });
  return [...unique.values()];
};

function validateBookInput(input) {
  const errors = [];
  const has = (f) => Object.prototype.hasOwnProperty.call(input, f);
  const str = (f, max) => {
    if (has(f) && (typeof input[f] !== "string" || input[f].length > max)) errors.push({ field: f, message: `${f} must be text up to ${max} characters` });
  };
  if (has("title") && (typeof input.title !== "string" || !input.title.trim())) errors.push({ field: "title", message: "Title is required" });
  str("title", 300); str("author", 300); str("genre", 80); str("notes", 5000);
  if (has("tags") && (!Array.isArray(input.tags) || input.tags.length > 20)) errors.push({ field: "tags", message: "Use up to 20 tags" });
  if (has("status") && !STATUSES.includes(input.status)) errors.push({ field: "status", message: "Choose Want to read, Reading, or Finished" });
  if (has("coverUrl") && (typeof input.coverUrl !== "string" || input.coverUrl.length > 2048 || !isHttpUrl(input.coverUrl))) errors.push({ field: "coverUrl", message: "Enter a valid image URL" });
  if (has("rating") && input.rating !== null && input.rating !== "" && (!Number.isInteger(Number(input.rating)) || Number(input.rating) < 1 || Number(input.rating) > 5)) errors.push({ field: "rating", message: "Rating must be 1 to 5" });
  if (has("favourite") && typeof input.favourite !== "boolean") errors.push({ field: "favourite", message: "Favourite must be true or false" });
  if (has("currentPage") && (!Number.isInteger(Number(input.currentPage)) || Number(input.currentPage) < 0 || Number(input.currentPage) > 20000)) errors.push({ field: "currentPage", message: "Enter a valid page number" });
  ["startedAt", "finishedAt"].forEach((f) => { if (has(f) && !isDateOrNull(input[f])) errors.push({ field: f, message: "Enter a valid date" }); });
  return errors;
}

function normalizeBookInput(input) {
  const out = {};
  EDITABLE.forEach((f) => {
    if (!Object.prototype.hasOwnProperty.call(input, f)) return;
    const v = input[f];
    if (f === "tags") out.tags = normalizeTags(v);
    else if (f === "rating") out.rating = v === "" || v === null ? null : Number(v);
    else if (f === "currentPage") out.currentPage = Number(v);
    else if (f === "startedAt" || f === "finishedAt") out[f] = v ? new Date(v) : null;
    else if (typeof v === "string") out[f] = v.trim();
    else out[f] = v;
  });
  return out;
}

// moving a book between shelves fills in the dates a reader would expect
function applyStatusDates(book, status) {
  if (status === "reading" && !book.startedAt) book.startedAt = new Date();
  if (status === "read") {
    if (!book.finishedAt) book.finishedAt = new Date();
    if (!book.startedAt) book.startedAt = book.finishedAt;
    if (book.pageCount) book.currentPage = book.pageCount;
  }
  if (status === "tbr") { book.startedAt = null; book.finishedAt = null; book.currentPage = 0; }
  if (status === "reading") book.finishedAt = null;
}

module.exports = { STATUSES, EDITABLE, validateBookInput, normalizeBookInput, applyStatusDates };
