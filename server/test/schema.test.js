import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const __dirname = path.dirname(fileURLToPath(import.meta.url));

test("seed activities match required schema fields", () => {
  const activities = JSON.parse(
    fs.readFileSync(path.join(__dirname, "../data/activities.json"), "utf8"),
  );
  assert.ok(activities.length >= 2);
  for (const act of activities) {
    assert.ok(act.activityId);
    assert.ok(act.sectionId);
    assert.ok(act.notebookTask?.taskType);
    assert.ok(Array.isArray(act.steps) && act.steps.length >= 1);
    assert.ok(act.steps[0].scaffoldedHint?.prerequisitePracticeTask);
    assert.ok(act.teacherVerification?.required !== false);
    assert.ok(act.teacherVerification?.verificationType);
  }
});
