import assert from "node:assert/strict";
import { test } from "node:test";

import { snackKind } from "../src/lib/snack-kind.ts";

test("jenis camilan dibaca dari nama produk", () => {
  assert.equal(snackKind("Basreng"), "basreng");
  assert.equal(snackKind("Kacang Atom"), "kacang");
  assert.equal(snackKind("Keripik Singkong Balado"), "keripik");
  assert.equal(snackKind("Kerupuk"), "kerupuk");
  assert.equal(snackKind("Makaroni Pedas"), "makaroni");
});

test("ejaan lain dan huruf besar kecil tetap dikenali", () => {
  assert.equal(snackKind("KRIPIK pisang"), "keripik");
  assert.equal(snackKind("krupuk udang"), "kerupuk");
  assert.equal(snackKind("Bakso Goreng Pedas"), "basreng");
});

test("jenis yang disebut lebih dulu dipakai bila nama memuat dua jenis", () => {
  assert.equal(snackKind("Keripik Kacang"), "keripik");
  assert.equal(snackKind("Kacang Keripik"), "kacang");
});

test("nama yang tidak dikenal memakai gambar umum", () => {
  assert.equal(snackKind("Seblak"), "camilan");
  assert.equal(snackKind("Kacangan"), "camilan");
  assert.equal(snackKind(""), "camilan");
});
