import test from "node:test";
import assert from "node:assert/strict";
import {
  addLectureComment,
  deleteLectureComment,
  getLectureSocialSummary,
  getTeacherSocialSummary,
  listLectureComments,
  listUserNotifications,
  markUserNotificationRead,
  setLectureLike,
  setTeacherFollow
} from "./social-service.js";

function mockSupabase(responses = []) {
  const calls = [];
  return {
    calls,
    rpc(name, args) {
      const call = { type: "rpc", name, args };
      calls.push(call);
      return Promise.resolve(responses.shift() || { data: null, error: null });
    },
    from(table) {
      const call = { table, filters: [], operations: [] };
      calls.push(call);
      const response = responses.shift() || { data: null, error: null, count: 0 };
      const query = {
        select(...args) { call.operations.push(["select", ...args]); return query; },
        insert(value) { call.operations.push(["insert", value]); return query; },
        delete() { call.operations.push(["delete"]); return query; },
        update(value) { call.operations.push(["update", value]); return query; },
        eq(...args) { call.filters.push(args); return query; },
        order(...args) { call.operations.push(["order", ...args]); return query; },
        range(...args) { call.operations.push(["range", ...args]); return query; },
        limit(...args) { call.operations.push(["limit", ...args]); return query; },
        is(...args) { call.filters.push(["is", ...args]); return query; },
        maybeSingle() { return Promise.resolve(response); },
        single() { return Promise.resolve(response); },
        then(resolve, reject) { return Promise.resolve(response).then(resolve, reject); }
      };
      return query;
    }
  };
}

test("teacher summary uses persisted exact count and own follow row", async () => {
  const db = mockSupabase([
    { data: 17, error: null },
    { data: { teacher_id: "teacher-1" }, error: null }
  ]);
  const summary = await getTeacherSocialSummary(db, "student-1", "teacher-1");
  assert.deepEqual(summary, { followersCount: 17, isFollowing: true });
  assert.deepEqual(db.calls[0], {
    type: "rpc",
    name: "approved_teacher_follower_count",
    args: { target_teacher_id: "teacher-1" }
  });
  assert.equal(db.calls[1].table, "teacher_follows");
  assert.deepEqual(db.calls[1].filters, [["follower_id", "student-1"], ["teacher_id", "teacher-1"]]);
});

test("a user cannot follow their own profile", async () => {
  const db = mockSupabase();
  await assert.rejects(setTeacherFollow(db, "same-id", "same-id", true), /own profile/);
  assert.equal(db.calls.length, 0);
});

test("duplicate follow and like inserts are treated as idempotent", async () => {
  const duplicate = { code: "23505", message: "duplicate key" };
  const followDb = mockSupabase([{ error: duplicate }]);
  const likeDb = mockSupabase([{ error: duplicate }]);
  assert.equal(await setTeacherFollow(followDb, "student-1", "teacher-1", true), true);
  assert.equal(await setLectureLike(likeDb, "student-1", "lecture-1", true), true);
});

test("lecture social summary reads database counts, not client-side increments", async () => {
  const db = mockSupabase([
    { count: 4, error: null },
    { count: 3, error: null },
    { data: { lecture_id: "lecture-1" }, error: null }
  ]);
  const summary = await getLectureSocialSummary(db, "student-1", "lecture-1");
  assert.deepEqual(summary, { likesCount: 4, commentsCount: 3, isLiked: true });
});

test("comment creation trims input and persists the authenticated owner", async () => {
  const db = mockSupabase([{ data: { id: "comment-1", body: "Helpful." }, error: null }]);
  const comment = await addLectureComment(db, "student-1", "lecture-1", "  Helpful.  ");
  assert.equal(comment.id, "comment-1");
  assert.deepEqual(db.calls[0].operations[0], [
    "insert",
    { user_id: "student-1", lecture_id: "lecture-1", body: "Helpful." }
  ]);
});

test("empty and oversized comments are rejected before database access", async () => {
  const db = mockSupabase();
  await assert.rejects(addLectureComment(db, "student-1", "lecture-1", "  "), /1 to 1000/);
  await assert.rejects(addLectureComment(db, "student-1", "lecture-1", "x".repeat(1001)), /1 to 1000/);
  assert.equal(db.calls.length, 0);
});

test("comment pagination is bounded and stable", async () => {
  const db = mockSupabase([{ data: [], error: null }]);
  assert.deepEqual(await listLectureComments(db, "lecture-1", 2, 10), []);
  assert.deepEqual(db.calls[0].operations.slice(-3), [
    ["order", "created_at", { ascending: false }],
    ["order", "id", { ascending: false }],
    ["range", 20, 29]
  ]);
  await assert.rejects(listLectureComments(db, "lecture-1", 0, 51), /pageSize/);
});

test("comment deletion is scoped to the requesting user and confirms the deleted row", async () => {
  const db = mockSupabase([{ data: { id: "comment-1" }, error: null }]);
  assert.equal(await deleteLectureComment(db, "student-1", "comment-1"), true);
  assert.deepEqual(db.calls[0].filters, [["id", "comment-1"], ["user_id", "student-1"]]);
  assert.deepEqual(db.calls[0].operations.at(-1), ["select", "id"]);
});

test("comment deletion reports no success when RLS hides a non-owned row", async () => {
  const db = mockSupabase([{ data: null, error: null }]);
  await assert.rejects(
    deleteLectureComment(db, "student-2", "student-1-comment"),
    /not found or you do not have permission/
  );
  assert.deepEqual(db.calls[0].filters, [["id", "student-1-comment"], ["user_id", "student-2"]]);
});


test("notification listing is recipient-scoped, newest-first and bounded", async () => {
  const rows = [{ id: "n-1", event_type: "teacher_follow" }];
  const db = mockSupabase([{ data: rows, error: null }]);
  assert.deepEqual(await listUserNotifications(db, "teacher-1", 10), rows);
  assert.equal(db.calls[0].table, "user_notifications");
  assert.deepEqual(db.calls[0].filters, [["recipient_id", "teacher-1"]]);
  assert.deepEqual(db.calls[0].operations.slice(-3), [["order", "created_at", { ascending: false }], ["order", "id", { ascending: false }], ["limit", 10]]);
});

test("notification listing rejects invalid limits before database access", async () => {
  const db = mockSupabase();
  await assert.rejects(listUserNotifications(db, "teacher-1", 0), /limit/);
  await assert.rejects(listUserNotifications(db, "teacher-1", 51), /limit/);
  assert.equal(db.calls.length, 0);
});

test("marking a notification read is recipient-scoped and only changes read_at", async () => {
  const db = mockSupabase([{ data: { id: "n-1" }, error: null }]);
  assert.equal(await markUserNotificationRead(db, "teacher-1", "n-1"), true);
  assert.deepEqual(db.calls[0].filters, [["id", "n-1"], ["recipient_id", "teacher-1"], ["is", "read_at", null]]);
  const update = db.calls[0].operations.find((operation) => operation[0] === "update");
  assert.deepEqual(Object.keys(update[1]), ["read_at"]);
});

test("marking another user's or already-read notification does not report success", async () => {
  const db = mockSupabase([{ data: null, error: null }]);
  await assert.rejects(markUserNotificationRead(db, "teacher-2", "n-1"), /not found or you do not have permission/);
});
