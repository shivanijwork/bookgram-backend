const router = require("express").Router();
const { protect } = require("../middleware/authMiddleware");
const { searchRateLimit } = require("../middleware/rateLimit");
const {
  createBook, importBooks, getBooks, getBook, updateBook, updateBookStatus, deleteBook, getSummary, addQuote, deleteQuote,
} = require("../controllers/bookController");

router.use(protect);
router.get("/summary", getSummary);
router.post("/import", searchRateLimit, importBooks);
router.route("/").get(getBooks).post(createBook);
router.patch("/:id/status", updateBookStatus);
router.post("/:id/quotes", addQuote);
router.delete("/:id/quotes/:quoteId", deleteQuote);
router.route("/:id").get(getBook).patch(updateBook).delete(deleteBook);

module.exports = router;
