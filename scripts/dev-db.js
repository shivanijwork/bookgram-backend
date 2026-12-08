// Local MongoDB for development without installing MongoDB: `npm run db` (data kept in .devdb/).
const fs = require("node:fs");
const { MongoMemoryServer } = require("mongodb-memory-server");

(async () => {
  fs.mkdirSync(".devdb", { recursive: true });
  const server = await MongoMemoryServer.create({ instance: { port: 27017, dbPath: ".devdb", storageEngine: "wiredTiger" } });
  console.log(`Dev MongoDB running at ${server.getUri()}bookgram`);
  const stop = async () => { await server.stop({ doCleanup: false }); process.exit(0); };
  process.on("SIGINT", stop);
  process.on("SIGTERM", stop);
})();
