import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const __dirname = path.dirname(fileURLToPath(import.meta.url));

const KNOWN_INTERACTION_TYPES = new Set([
  "tap_identify",
  "tap_audio_listen",
  "tap_card_explore",
  "story_sequence",
  "notebook_write_spell",
  "notebook_sentence_copy",
  "audio_fact_quiz",
]);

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
    assert.ok(act.teacherVerification?.required !== false);
    assert.ok(act.teacherVerification?.verificationType);
    for (const step of act.steps) {
      assert.ok(KNOWN_INTERACTION_TYPES.has(step.interactionType), step.interactionType);
      assert.ok(Array.isArray(step.options) && step.options.length >= 1);
      if (step.interactionType !== "story_sequence") {
        assert.ok(
          step.scaffoldedHint?.prerequisitePracticeTask,
          `${act.activityId} step ${step.stepIndex} needs scaffoldedHint`,
        );
      }
    }
  }
});

test("plant life cycle sample uses story_sequence then check-ins", () => {
  const activities = JSON.parse(
    fs.readFileSync(path.join(__dirname, "../data/activities.json"), "utf8"),
  );
  const plant = activities.find((a) => a.activityId === "act-flora-plant-life-cycle");
  assert.ok(plant, "expected act-flora-plant-life-cycle in seed data");
  assert.equal(plant.sectionId, "flora");
  assert.equal(plant.steps[0].interactionType, "story_sequence");
  assert.ok(plant.steps[0].options.length >= 4);
  assert.ok(plant.steps.length >= 3, "story plus at least two check-in steps");
  assert.equal(plant.steps[1].interactionType, "tap_card_explore");
  assert.ok(plant.steps[1].options.some((o) => o.isCorrect));
});
