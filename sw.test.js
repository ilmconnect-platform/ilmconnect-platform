const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const vm = require("node:vm");

function loadFetchHandler({ fetchImpl, cacheImpl = async () => "cached-response" }) {
  let fetchHandler;
  const cacheCalls = [];
  const context = {
    URL,
    Promise,
    fetch: fetchImpl,
    caches: {
      match: async (request) => {
        cacheCalls.push(request.url);
        return cacheImpl(request);
      },
      open: async () => ({ addAll: async () => {} }),
      keys: async () => [],
      delete: async () => true
    },
    self: {
      location: { origin: "https://ilmconnect.example" },
      addEventListener(type, handler) {
        if (type === "fetch") fetchHandler = handler;
      },
      skipWaiting() {},
      clients: { claim() {} }
    }
  };

  vm.runInNewContext(fs.readFileSync("sw.js", "utf8"), context, { filename: "sw.js" });
  assert.equal(typeof fetchHandler, "function");
  return {
    cacheCalls,
    async dispatch(request) {
      let responsePromise;
      fetchHandler({
        request,
        respondWith(promise) { responsePromise = promise; }
      });
      assert.ok(responsePromise, "GET request should be handled");
      return responsePromise;
    }
  };
}

function request(url, { authorization = false } = {}) {
  return {
    method: "GET",
    url,
    headers: { has: (name) => name.toLowerCase() === "authorization" && authorization }
  };
}

test("signed Storage media bypasses cache even when network fails", async () => {
  const harness = loadFetchHandler({ fetchImpl: async () => { throw new Error("offline"); } });
  await assert.rejects(harness.dispatch(request(
    "https://project.supabase.co/storage/v1/object/sign/lecture-pdfs/private/file.pdf"
  )));
  assert.deepEqual(harness.cacheCalls, []);
});

test("tokenized and Authorization requests bypass cache", async () => {
  for (const req of [
    request("https://project.supabase.co/media/file?token=secret"),
    request("https://project.supabase.co/media/file", { authorization: true })
  ]) {
    const harness = loadFetchHandler({ fetchImpl: async () => { throw new Error("offline"); } });
    await assert.rejects(harness.dispatch(req));
    assert.deepEqual(harness.cacheCalls, []);
  }
});

test("same-origin public GET may use offline cache fallback", async () => {
  const harness = loadFetchHandler({ fetchImpl: async () => { throw new Error("offline"); } });
  assert.equal(await harness.dispatch(request("https://ilmconnect.example/style.css")), "cached-response");
  assert.deepEqual(harness.cacheCalls, ["https://ilmconnect.example/style.css"]);
});

test("cross-origin public GET never falls back to local cache", async () => {
  const harness = loadFetchHandler({ fetchImpl: async () => { throw new Error("offline"); } });
  await assert.rejects(harness.dispatch(request("https://cdn.example/style.css")), /Offline/);
  assert.deepEqual(harness.cacheCalls, []);
});

test("signed media is fetched directly and never written through cache APIs", async () => {
  let networkCalls = 0;
  const harness = loadFetchHandler({
    fetchImpl: async () => {
      networkCalls += 1;
      return "fresh-private-media";
    }
  });
  assert.equal(
    await harness.dispatch(request("https://project.supabase.co/storage/v1/object/sign/lecture-pdfs/private/file.pdf")),
    "fresh-private-media"
  );
  assert.equal(networkCalls, 1);
  assert.deepEqual(harness.cacheCalls, []);
});

test("non-GET requests are left to the browser network stack", () => {
  let fetchHandler;
  const context = {
    URL,
    Promise,
    fetch: async () => { throw new Error("must not be called"); },
    caches: {},
    self: {
      location: { origin: "https://ilmconnect.example" },
      addEventListener(type, handler) { if (type === "fetch") fetchHandler = handler; },
      skipWaiting() {},
      clients: { claim() {} }
    }
  };
  vm.runInNewContext(fs.readFileSync("sw.js", "utf8"), context, { filename: "sw.js" });
  let responded = false;
  fetchHandler({
    request: { method: "POST", url: "https://ilmconnect.example/api", headers: { has: () => false } },
    respondWith() { responded = true; }
  });
  assert.equal(responded, false);
});

test("same-origin successful network response is returned without cache lookup", async () => {
  let networkCalls = 0;
  const harness = loadFetchHandler({
    fetchImpl: async () => {
      networkCalls += 1;
      return "fresh-public-asset";
    }
  });
  assert.equal(
    await harness.dispatch(request("https://ilmconnect.example/style.css")),
    "fresh-public-asset"
  );
  assert.equal(networkCalls, 1);
  assert.deepEqual(harness.cacheCalls, []);
});

test("cross-origin successful network response is allowed without local cache lookup", async () => {
  let networkCalls = 0;
  const harness = loadFetchHandler({
    fetchImpl: async () => {
      networkCalls += 1;
      return "fresh-cross-origin-asset";
    }
  });
  assert.equal(
    await harness.dispatch(request("https://cdn.example/style.css")),
    "fresh-cross-origin-asset"
  );
  assert.equal(networkCalls, 1);
  assert.deepEqual(harness.cacheCalls, []);
});
