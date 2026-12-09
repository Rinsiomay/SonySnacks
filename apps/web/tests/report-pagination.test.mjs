import assert from "node:assert/strict";
import { test } from "node:test";

import { reportPageEnds } from "../src/components/features/reports/report-pagination.ts";

test("pratinjau selalu punya satu lembar dan membagi baris sesuai ruang tiap lembar", () => {
  assert.deepEqual(reportPageEnds([], 100, 180), [0]);
  assert.deepEqual(reportPageEnds([40, 60], 100, 180), [2]);
  assert.deepEqual(reportPageEnds([40, 40, 80, 90, 30], 100, 180), [2, 4, 5]);
});

test("baris yang butuh lebih banyak ruang pindah utuh ke lembar lanjutan", () => {
  assert.deepEqual(reportPageEnds([120, 50, 50], 100, 180), [0, 2, 3]);
  assert.deepEqual(reportPageEnds([210, 50], 100, 180), [0, 1, 2]);
});
