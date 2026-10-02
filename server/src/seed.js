import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { db, migrate, setSetting, getSetting, withTransaction } from "./db.js";
import { logger } from "./logger.js";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const DATA_DIR = path.join(__dirname, "../data");

const DEFAULT_SETTINGS = {
  theme: "unicorn",
  adminPin: "1234",
  teacherPin: "1234",
  preferredViewport: "ipad-landscape",
  appName: "Early Minds",
  speechRate: "slow",
};

export function seedDatabase({ force = false } = {}) {
  migrate();

  const existing = db.prepare("SELECT COUNT(*) AS c FROM sections").get().c;
  if (existing > 0 && !force) {
    logger.info("Seed skipped — sections already present");
    for (const [key, value] of Object.entries(DEFAULT_SETTINGS)) {
      if (getSetting(key) == null) setSetting(key, value);
    }
    ensureMissingSeedActivities();
    return { seeded: false };
  }

  if (force) {
    db.exec("DELETE FROM progress_logs; DELETE FROM activities; DELETE FROM sections; DELETE FROM settings;");
  }

  const sections = JSON.parse(fs.readFileSync(path.join(DATA_DIR, "sections.json"), "utf8"));
  const activities = JSON.parse(fs.readFileSync(path.join(DATA_DIR, "activities.json"), "utf8"));

  const insertSection = db.prepare(
    `INSERT INTO sections (id, title, icon, sort_order, active) VALUES (?, ?, ?, ?, 1)`,
  );
  const insertActivity = db.prepare(
    `INSERT INTO activities (id, section_id, title, payload, active, sort_order)
     VALUES (?, ?, ?, ?, 1, ?)`,
  );

  withTransaction(() => {
    for (const [key, value] of Object.entries(DEFAULT_SETTINGS)) {
      setSetting(key, value);
    }
    for (const section of sections) {
      insertSection.run(section.id, section.title, section.icon, section.sort_order);
    }
    activities.forEach((activity, index) => {
      insertActivity.run(
        activity.activityId,
        activity.sectionId,
        activity.title,
        JSON.stringify(activity),
        index + 1,
      );
    });
  });

  logger.success("Database seeded", {
    sections: sections.length,
    activities: activities.length,
  });
  return { seeded: true, sections: sections.length, activities: activities.length };
}

/** Insert any new activities.json rows that are missing from an already-seeded DB. */
export function ensureMissingSeedActivities() {
  const activities = JSON.parse(fs.readFileSync(path.join(DATA_DIR, "activities.json"), "utf8"));
  const maxSort =
    db.prepare("SELECT COALESCE(MAX(sort_order), 0) AS m FROM activities").get().m || 0;
  const insert = db.prepare(
    `INSERT OR IGNORE INTO activities (id, section_id, title, payload, active, sort_order)
     VALUES (?, ?, ?, ?, 1, ?)`,
  );
  let added = 0;
  activities.forEach((activity, index) => {
    const info = insert.run(
      activity.activityId,
      activity.sectionId,
      activity.title,
      JSON.stringify(activity),
      maxSort + index + 1,
    );
    if (info.changes > 0) added += 1;
  });
  if (added > 0) {
    logger.success("Added missing seed activities", { added });
  }
  return { added };
}

const isDirect = process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url);
if (isDirect) {
  const force = process.argv.includes("--force");
  const result = seedDatabase({ force });
  console.log(JSON.stringify(result));
}
