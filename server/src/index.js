import express from "express";
import cors from "cors";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { migrate, PROJECT_ROOT, DATA_DIR } from "./db.js";
import { seedDatabase } from "./seed.js";
import apiRouter from "./routes/api.js";
import { logger } from "./logger.js";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const PORT = Number(process.env.PORT || 3100);
const HOST = process.env.HOST || "127.0.0.1";

migrate();
seedDatabase({ force: false });

const app = express();
app.use(cors());
app.use(express.json({ limit: "2mb" }));

const uploadsDir = path.join(PROJECT_ROOT, "target/uploads");
fs.mkdirSync(uploadsDir, { recursive: true });
app.use("/media", express.static(uploadsDir));
app.use("/media", express.static(path.join(PROJECT_ROOT, "public/media")));

app.use("/api", apiRouter);

const clientDist = path.join(PROJECT_ROOT, "client/dist");
if (fs.existsSync(clientDist)) {
  app.use(express.static(clientDist));
  app.get("*", (req, res, next) => {
    if (req.path.startsWith("/api") || req.path.startsWith("/media")) return next();
    res.sendFile(path.join(clientDist, "index.html"));
  });
}

app.use((err, _req, res, _next) => {
  logger.error("Unhandled error", { message: err.message });
  res.status(500).json({ detail: err.message || "Internal server error" });
});

const server = app.listen(PORT, HOST, () => {
  logger.success(`Early Minds API listening on http://${HOST}:${PORT}`, {
    dataDir: DATA_DIR,
  });
  if (process.env.LOG_CONSOLE === "1") {
    console.log(`Early Minds API → http://${HOST}:${PORT}`);
  }
});

server.on("error", (err) => {
  if (err?.code === "EADDRINUSE") {
    logger.error(`Port ${HOST}:${PORT} already in use — run em_stop, then em_start`, {
      code: err.code,
    });
    process.exit(1);
  }
  logger.error("Server listen failed", { message: err.message, code: err.code });
  process.exit(1);
});
