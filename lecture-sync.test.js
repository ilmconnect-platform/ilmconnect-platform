const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const vm = require("node:vm");

function loadCoordinator() {
  const source = fs.readFileSync("script.js", "utf8");
  const start = source.indexOf("function createLectureSyncCoordinator(");
  const end = source.indexOf("\nasync function performLectureSyncFromSupabase()", start);
  assert.notEqual(start, -1, "lecture sync coordinator must exist");
  assert.notEqual(end, -1, "coordinator must end before the Supabase sync implementation");
  const context = {};
  vm.runInNewContext(source.slice(start, end) + "\nglobalThis.createLectureSyncCoordinator = createLectureSyncCoordinator;", context);
  return context.createLectureSyncCoordinator;
}

test("concurrent lifecycle events share one in-flight Supabase sync", async () => {
  const create = loadCoordinator();
  let calls = 0;
  let resolveSync;
  const coordinator = create(() => {
    calls += 1;
    return new Promise((resolve) => { resolveSync = resolve; });
  });
  const first = coordinator();
  const second = coordinator();
  assert.equal(first, second);
  await Promise.resolve();
  assert.equal(calls, 1);
  resolveSync({ ok: true, count: 3 });
  assert.deepEqual(await first, { ok: true, count: 3 });
});

test("successful lifecycle sync applies cooldown to repeated focus and visibility events", async () => {
  const create = loadCoordinator();
  let now = 1000;
  let calls = 0;
  const coordinator = create(async () => ({ ok: true, count: ++calls }), () => now, 15000);
  assert.equal((await coordinator()).count, 1);
  const skipped = await coordinator();
  assert.equal(skipped.skipped, true);
  assert.equal(skipped.reason, "cooldown");
  assert.equal(calls, 1);
  now += 15001;
  assert.equal((await coordinator()).count, 2);
});

test("manual refresh bypasses cooldown but still uses the coordinator", async () => {
  const create = loadCoordinator();
  let calls = 0;
  const coordinator = create(async () => ({ ok: true, count: ++calls }), () => 5000, 15000);
  await coordinator();
  assert.equal((await coordinator({ force: true })).count, 2);
  assert.equal(calls, 2);
});

test("failed sync does not start cooldown and can be retried", async () => {
  const create = loadCoordinator();
  let calls = 0;
  const coordinator = create(async () => {
    calls += 1;
    return calls === 1 ? { ok: false, reason: "query_failed", count: 0 } : { ok: true, count: 4 };
  }, () => 9000, 15000);
  assert.equal((await coordinator()).ok, false);
  assert.equal((await coordinator()).count, 4);
  assert.equal(calls, 2);
});

test("manual force does not create a duplicate request while a sync is in flight", async () => {
  const create = loadCoordinator();
  let calls = 0;
  let resolveSync;
  const coordinator = create(() => {
    calls += 1;
    return new Promise((resolve) => { resolveSync = resolve; });
  });
  const first = coordinator();
  const forced = coordinator({ force: true });
  assert.equal(first, forced);
  await Promise.resolve();
  assert.equal(calls, 1);
  resolveSync({ ok: true, count: 1 });
  await first;
});


test("network status label describes browser connectivity without claiming backend health", () => {
  const source = fs.readFileSync("script.js", "utf8");
  const start = source.indexOf("function updateNetStatus()");
  const end = source.indexOf("\nasync function toggleProfileSettings()", start);
  assert.notEqual(start, -1, "network status updater must exist");
  assert.notEqual(end, -1, "network status updater must end before profile settings");
  const element = { textContent: "" };
  const context = {
    navigator: { onLine: true },
    isOnlineDataAvailable: () => context.navigator.onLine,
    document: { getElementById: (id) => id === "netStatusText" ? element : null }
  };
  vm.runInNewContext(source.slice(start, end) + "\nglobalThis.updateNetStatus = updateNetStatus;", context);
  context.updateNetStatus();
  assert.equal(element.textContent, "Network available");
  context.navigator.onLine = false;
  context.updateNetStatus();
  assert.equal(element.textContent, "Offline");
});


test("network reconnection forces a fresh sync even inside the normal cooldown window", async () => {
  const create = loadCoordinator();
  let calls = 0;
  const coordinator = create(async () => ({ ok: true, count: ++calls }), () => 12000, 15000);
  await coordinator();
  const reconnect = await coordinator({ force: true });
  assert.equal(reconnect.count, 2);
  assert.equal(calls, 2);
});
