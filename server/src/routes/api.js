import { Router } from "express";
import { v4 as uuidv4 } from "uuid";
import { db, getSetting, setSetting } from "../db.js";
import { logger } from "../logger.js";
import { importActivityRemoteMedia, syncTargetMediaOntoCorrectOption } from "../mediaImport.js";
import { applySoundChoice, listSoundSlots } from "../soundSlots.js";

const router = Router();

function parseActivity(row) {
  if (!row) return null;
  const payload = JSON.parse(row.payload);
  const synced = syncTargetMediaOntoCorrectOption({
    ...payload,
    activityId: row.id,
    sectionId: row.section_id,
    title: row.title,
  });
  return {
    ...synced,
    activityId: row.id,
    sectionId: row.section_id,
    title: row.title,
    active: Boolean(row.active),
    sortOrder: row.sort_order,
    updatedAt: row.updated_at,
  };
}

function validateActivityPayload(body) {
  const required = [
    "activityId",
    "sectionId",
    "title",
    "instructions",
    "notebookTask",
    "media",
    "steps",
    "teacherVerification",
  ];
  for (const key of required) {
    if (body[key] == null) {
      return `Missing required field: ${key}`;
    }
  }
  if (!Array.isArray(body.steps) || body.steps.length < 1) {
    return "steps must be a non-empty array";
  }
  const allowedTypes = new Set([
    "tap_identify",
    "tap_audio_listen",
    "tap_card_explore",
    "story_sequence",
    "notebook_write_spell",
    "notebook_sentence_copy",
    "audio_fact_quiz",
  ]);
  for (const [index, step] of body.steps.entries()) {
    if (!step || typeof step !== "object") {
      return `steps[${index}] must be an object`;
    }
    if (!step.interactionType || !allowedTypes.has(step.interactionType)) {
      return `steps[${index}].interactionType is missing or unsupported`;
    }
    if (!Array.isArray(step.options) || step.options.length < 1) {
      return `steps[${index}].options must be a non-empty array`;
    }
  }
  return null;
}

router.get("/health", (_req, res) => {
  res.json({
    status: "success",
    data: {
      ok: true,
      service: "early-minds",
      time: new Date().toISOString(),
    },
  });
});

router.get("/settings", (_req, res) => {
  res.json({
    status: "success",
    data: {
      theme: getSetting("theme", "unicorn"),
      preferredViewport: getSetting("preferredViewport", "ipad-landscape"),
      appName: getSetting("appName", "Early Minds"),
      speechRate: getSetting("speechRate", "slow"),
      // PINs are checked server-side; never expose raw admin pin in kid mode clients —
      // admin UI still needs to know default for local-only use; we expose presence only.
      hasAdminPin: Boolean(getSetting("adminPin")),
      teacherPinHint: "Ask a grown-up",
    },
  });
});

router.put("/settings", (req, res) => {
  const allowed = ["theme", "adminPin", "teacherPin", "preferredViewport", "appName", "speechRate"];
  const updates = {};
  for (const key of allowed) {
    if (req.body[key] != null) {
      if (key === "speechRate" && !["slow", "medium", "fast"].includes(String(req.body[key]))) {
        return res.status(400).json({ detail: "speechRate must be slow, medium, or fast" });
      }
      setSetting(key, req.body[key]);
      updates[key] = key.toLowerCase().includes("pin") ? "***" : req.body[key];
    }
  }
  logger.info("Settings updated", updates);
  res.json({ status: "success", data: updates });
});

router.post("/auth/verify-pin", (req, res) => {
  const { pin, purpose = "admin" } = req.body || {};
  const expected =
    purpose === "teacher"
      ? String(getSetting("teacherPin", "1234"))
      : String(getSetting("adminPin", "1234"));
  const ok = String(pin || "") === expected;
  if (!ok) {
    return res.status(401).json({ detail: "Incorrect passcode" });
  }
  res.json({ status: "success", data: { ok: true, purpose } });
});

router.get("/sections", (_req, res) => {
  const rows = db
    .prepare(
      `SELECT s.*,
              (SELECT COUNT(*) FROM activities a WHERE a.section_id = s.id AND a.active = 1) AS activity_count
       FROM sections s
       WHERE s.active = 1
       ORDER BY s.sort_order, s.title`,
    )
    .all();
  res.json({
    status: "success",
    data: rows.map((r) => ({
      id: r.id,
      title: r.title,
      icon: r.icon,
      sortOrder: r.sort_order,
      activityCount: r.activity_count,
    })),
  });
});

router.post("/sections", (req, res) => {
  const id = (req.body.id || req.body.title || uuidv4())
    .toString()
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9_-]+/g, "-")
    .replace(/^-|-$/g, "");
  const title = (req.body.title || "").trim();
  const icon = (req.body.icon || "⭐").trim();
  if (!title) {
    return res.status(400).json({ detail: "title is required" });
  }
  const maxOrder = db.prepare("SELECT COALESCE(MAX(sort_order), 0) AS m FROM sections").get().m;
  try {
    db.prepare(
      `INSERT INTO sections (id, title, icon, sort_order, active) VALUES (?, ?, ?, ?, 1)`,
    ).run(id, title, icon, maxOrder + 1);
  } catch (err) {
    return res.status(400).json({ detail: err.message });
  }
  logger.success("Section created", { id, title });
  res.status(201).json({ status: "success", data: { id, title, icon } });
});

router.put("/sections/:id", (req, res) => {
  const existing = db.prepare("SELECT * FROM sections WHERE id = ?").get(req.params.id);
  if (!existing) return res.status(404).json({ detail: "Section not found" });
  const title = req.body.title ?? existing.title;
  const icon = req.body.icon ?? existing.icon;
  const sortOrder = req.body.sortOrder ?? existing.sort_order;
  const active = req.body.active == null ? existing.active : req.body.active ? 1 : 0;
  db.prepare(
    `UPDATE sections SET title = ?, icon = ?, sort_order = ?, active = ? WHERE id = ?`,
  ).run(title, icon, sortOrder, active, req.params.id);
  res.json({ status: "success", data: { id: req.params.id, title, icon, sortOrder, active: Boolean(active) } });
});

router.get("/activities", (req, res) => {
  const { sectionId } = req.query;
  let rows;
  if (sectionId) {
    rows = db
      .prepare(
        `SELECT * FROM activities WHERE section_id = ? AND active = 1 ORDER BY sort_order, title`,
      )
      .all(sectionId);
  } else {
    rows = db
      .prepare(`SELECT * FROM activities WHERE active = 1 ORDER BY sort_order, title`)
      .all();
  }
  res.json({ status: "success", data: rows.map(parseActivity) });
});

router.get("/activities/:id", (req, res) => {
  const row = db.prepare("SELECT * FROM activities WHERE id = ?").get(req.params.id);
  if (!row) return res.status(404).json({ detail: "Activity not found" });
  res.json({ status: "success", data: parseActivity(row) });
});

router.get("/activities/:id/sounds", (req, res) => {
  const row = db.prepare("SELECT * FROM activities WHERE id = ?").get(req.params.id);
  if (!row) return res.status(404).json({ detail: "Activity not found" });
  const activity = parseActivity(row);
  res.json({
    status: "success",
    data: {
      activityId: activity.activityId,
      title: activity.title,
      slots: listSoundSlots(activity),
    },
  });
});

router.post("/activities/:id/sounds", async (req, res) => {
  const row = db.prepare("SELECT * FROM activities WHERE id = ?").get(req.params.id);
  if (!row) return res.status(404).json({ detail: "Activity not found" });

  const { slot, url, keepCurrentAsAlternate = true, alternateLabel } = req.body || {};
  if (!slot || !url) {
    return res.status(400).json({ detail: "slot and url are required" });
  }

  try {
    const current = parseActivity(row);
    const updated = await applySoundChoice(current, {
      slot,
      url,
      keepCurrentAsAlternate,
      alternateLabel,
    });

    db.prepare(
      `UPDATE activities
       SET section_id = ?, title = ?, payload = ?, updated_at = datetime('now')
       WHERE id = ?`,
    ).run(updated.sectionId, updated.title, JSON.stringify(updated), req.params.id);

    logger.success("Activity sound updated", {
      id: req.params.id,
      slot: slot.kind,
      optionId: slot.optionId,
    });

    res.json({
      status: "success",
      data: {
        activity: updated,
        slots: listSoundSlots(updated),
      },
    });
  } catch (err) {
    logger.error("Sound update failed", { error: err.message });
    res.status(400).json({ detail: err.message });
  }
});

router.post("/activities", async (req, res) => {
  let body = { ...req.body };
  if (!body.activityId) body.activityId = uuidv4();
  const error = validateActivityPayload(body);
  if (error) return res.status(400).json({ detail: error });

  const section = db.prepare("SELECT id FROM sections WHERE id = ?").get(body.sectionId);
  if (!section) return res.status(400).json({ detail: `Unknown sectionId: ${body.sectionId}` });

  let warnings = [];
  try {
    const imported = await importActivityRemoteMedia(body);
    body = imported.activity;
    warnings = imported.warnings || [];
  } catch (err) {
    logger.warn("Media import walk failed", { error: err.message });
    warnings.push(err.message);
  }

  const maxOrder = db
    .prepare("SELECT COALESCE(MAX(sort_order), 0) AS m FROM activities WHERE section_id = ?")
    .get(body.sectionId).m;

  try {
    db.prepare(
      `INSERT INTO activities (id, section_id, title, payload, active, sort_order)
       VALUES (?, ?, ?, ?, 1, ?)`,
    ).run(body.activityId, body.sectionId, body.title, JSON.stringify(body), maxOrder + 1);
  } catch (err) {
    return res.status(400).json({ detail: err.message });
  }
  logger.success("Activity created", { id: body.activityId, title: body.title, warnings: warnings.length });
  res.status(201).json({ status: "success", data: { activity: body, warnings } });
});

router.put("/activities/:id", async (req, res) => {
  const existing = db.prepare("SELECT * FROM activities WHERE id = ?").get(req.params.id);
  if (!existing) return res.status(404).json({ detail: "Activity not found" });

  let body = { ...JSON.parse(existing.payload), ...req.body, activityId: req.params.id };
  const error = validateActivityPayload(body);
  if (error) return res.status(400).json({ detail: error });

  let warnings = [];
  try {
    const imported = await importActivityRemoteMedia(body);
    body = imported.activity;
    warnings = imported.warnings || [];
  } catch (err) {
    logger.warn("Media import walk failed", { error: err.message });
    warnings.push(err.message);
  }

  db.prepare(
    `UPDATE activities
     SET section_id = ?, title = ?, payload = ?, updated_at = datetime('now')
     WHERE id = ?`,
  ).run(body.sectionId, body.title, JSON.stringify(body), req.params.id);

  logger.info("Activity updated", { id: req.params.id, warnings: warnings.length });
  res.json({ status: "success", data: { activity: body, warnings } });
});

router.delete("/activities/:id", (req, res) => {
  const result = db.prepare("DELETE FROM activities WHERE id = ?").run(req.params.id);
  if (result.changes === 0) return res.status(404).json({ detail: "Activity not found" });
  logger.warn("Activity deleted", { id: req.params.id });
  res.json({ status: "success", data: { deleted: true } });
});

router.post("/progress", (req, res) => {
  const { activityId, notes } = req.body || {};
  if (!activityId) return res.status(400).json({ detail: "activityId is required" });
  const info = db
    .prepare(`INSERT INTO progress_logs (activity_id, notes) VALUES (?, ?)`)
    .run(activityId, notes || null);
  res.status(201).json({
    status: "success",
    data: { id: Number(info.lastInsertRowid), activityId },
  });
});

router.get("/progress", (_req, res) => {
  const rows = db
    .prepare(
      `SELECT p.*, a.title AS activity_title
       FROM progress_logs p
       LEFT JOIN activities a ON a.id = p.activity_id
       ORDER BY p.completed_at DESC
       LIMIT 50`,
    )
    .all();
  res.json({ status: "success", data: rows });
});

export default router;
