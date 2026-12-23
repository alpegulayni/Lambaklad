import { assertEquals } from "https://deno.land/std@0.224.0/assert/mod.ts";
import { REQUIRED_FACE_DESCRIPTORS, isEnrollmentComplete } from "./face-attendance-logic.js";

Deno.test("requires five face descriptors", () => {
  assertEquals(REQUIRED_FACE_DESCRIPTORS, 5);
});

Deno.test("incomplete or invalid descriptor collections are not ready", () => {
  assertEquals(isEnrollmentComplete(undefined), false);
  assertEquals(isEnrollmentComplete([]), false);
  assertEquals(isEnrollmentComplete([1, 2, 3, 4]), false);
  assertEquals(isEnrollmentComplete([1, 2, 3, 4, 5, 6]), false);
});

Deno.test("exactly five descriptors are ready for attendance", () => {
  assertEquals(isEnrollmentComplete([1, 2, 3, 4, 5]), true);
});
