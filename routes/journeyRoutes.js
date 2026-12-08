const router = require("express").Router();
const { protect } = require("../middleware/authMiddleware");
const { logReading, getStreak, getStats, getLogs } = require("../controllers/journeyController");

router.use(protect);
router.route("/logs").get(getLogs).post(logReading);
router.get("/streak", getStreak);
router.get("/stats", getStats);

module.exports = router;
