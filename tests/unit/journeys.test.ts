// The owner judges the app by the journeys of the demo. So nothing there is to see may be missing
// from them: every scene, which is every screen, state and movement, is shown in one.
import { expect, test } from "vitest";
import { JOURNEYS } from "@web/components/demo-journeys";
import { SCENES } from "@web/components/demo-scenes";

const steps = JOURNEYS.flatMap((journey) => journey.steps);
const scenes = new Set(SCENES.flatMap(([, all]) => all.map((scene) => scene.name)));
const shown = (only: "phone" | "computer") =>
  new Set(steps.filter((s) => !s.only || s.only === only).flatMap((s) => s.shows ?? []));

test("every screen, state and movement is in a journey", () => {
  expect([...scenes].filter((name) => !shown("phone").has(name))).toEqual([]);
  // A finger pulls and flicks. A computer has no finger.
  expect([...scenes].filter((name) => !shown("computer").has(name))).toEqual([
    "Pulled down, and let go",
    "Pulled a little, and it springs back",
    "Pulled down with a finger",
  ]);
});
test("a journey shows only what there is, and says what happens in a few words", () => {
  expect(steps.flatMap((s) => s.shows ?? []).filter((name) => !scenes.has(name))).toEqual([]);
  // Two lines over the app on a phone.
  expect(steps.map((s) => s.says).filter((says) => says.length > 92)).toEqual([]);
  expect(new Set(JOURNEYS.map((j) => j.name)).size).toBe(JOURNEYS.length);
});
