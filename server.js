const express = require("express");
const cors = require("cors");
const dotenv = require("dotenv");
const connectDB = require("./config/db");
const userRoutes = require("./routes/userRoutes");
const bookRoutes = require("./routes/bookRoutes");
const journeyRoutes = require("./routes/journeyRoutes");
const { search } = require("./controllers/searchController");
const { profile } = require("./controllers/publicController");
const { showcase, cover } = require("./controllers/showcaseController");
const { searchRateLimit } = require("./middleware/rateLimit");
const { notFound, errorHandler } = require("./middleware/errorMiddleware");

dotenv.config({ quiet: true });

const app = express();

const normalizeOrigin = (value) => {
  const origin = value.trim().replace(/\/+$/, "");
  return /^https?:\/\//i.test(origin) ? origin : `https://${origin}`;
};

const allowedFrontendOrigins = (process.env.FRONTEND_URL || "http://localhost:3000")
  .split(",")
  .map(normalizeOrigin);

app.set("trust proxy", 1);
app.use(cors({
  origin(origin, callback) {
    if (!origin || allowedFrontendOrigins.includes(origin)) {
      return callback(null, true);
    }
    return callback(new Error("Origin is not allowed by CORS"));
  },
}));
app.use(express.json({ limit: "200kb" }));
app.use(async (req, res, next) => {
  try {
    await connectDB();
    next();
  } catch (error) {
    next(error);
  }
});
app.use("/api/users", userRoutes);
app.use("/api/books", bookRoutes);
app.use("/api/me", journeyRoutes);
app.get("/api/search", searchRateLimit, search);
app.get("/api/u/:username", profile);
app.get("/api/showcase", showcase);
app.get("/api/cover", cover);

app.get("/", (req, res) => res.send("Bookgram API running"));
app.use(notFound);
app.use(errorHandler);

const PORT = process.env.PORT || 5000;

const startServer = async () => {
  await connectDB();
  return app.listen(PORT, () => console.log(`Server running on port ${PORT}`));
};

if (require.main === module) startServer();

// Vercel expects the Express app itself to be the exported function.
module.exports = app;
module.exports.startServer = startServer;
