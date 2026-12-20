import assert from "node:assert/strict";
import test from "node:test";
import { defaultRoom, findRoom, rooms } from "../src/rooms.ts";

test("resolves fixed MVP rooms and rejects invalid identifiers", () => {
  assert.deepEqual(rooms.map(room => room.id), ["kitchen", "bathroom", "living", "other"]);
  assert.equal(defaultRoom, "other");
  assert.equal(findRoom("kitchen")?.label, "Küche");
  for (const invalid of ["", "garage", "Küche", null, undefined, 123, "__proto__", "toString"]) {
    assert.equal(findRoom(invalid), undefined);
  }
});