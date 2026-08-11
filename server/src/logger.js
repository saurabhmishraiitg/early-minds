import fs from "node:fs";
import path from "node:path";

const LOG_DIR = process.env.LOG_DIR || path.join(process.env.HOME || ".", "workspace/logs/early-minds");
const LOG_FILE = path.join(LOG_DIR, "server.log");

try {
  fs.mkdirSync(LOG_DIR, { recursive: true });
} catch {
  // Fall back to console-only if log dir is unavailable.
}

function stamp() {
  return new Date().toISOString().replace("T", " ").slice(0, 19);
}

function write(level, message, extra) {
  const line = extra
    ? `${stamp()} | ${level} | ${message} | ${JSON.stringify(extra)}`
    : `${stamp()} | ${level} | ${message}`;
  try {
    fs.appendFileSync(LOG_FILE, `${line}\n`);
  } catch {
    // ignore disk errors in logger
  }
  if (process.env.LOG_CONSOLE !== "0") {
    console.log(line);
  }
}

export const logger = {
  info: (msg, extra) => write("INFO", msg, extra),
  warn: (msg, extra) => write("WARN", msg, extra),
  error: (msg, extra) => write("ERROR", msg, extra),
  success: (msg, extra) => write("OK", msg, extra),
};
