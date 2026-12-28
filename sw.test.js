const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const vm = require("node:vm");

function loadFetchHandler({ fetchImpl, cacheImpl = async () => "cached-response" }) {
  let fetchHandler;
  const cacheCalls = [];
  const putCalls = [];
  const cache = {
    addAll: async () => {},
    match: async (request) => {
      cacheCalls.push(request.url);
      return cacheImpl(request);
    },
    put: async (request) => { putCalls.push(request.url); }
  };
  const context = {
    URL,
    Promise,
    fetch: fetchImpl,
    caches: {
      match: async (request) => {
        cacheCalls.push(request.url);
        return cacheImpl(request);
      },
      open: async () => cache,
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
    putCalls,
    async dispatch(request) {
      let responsePromise;
      const background = [];
      fetchHandler({
        request,
        respondWith(promise) { responsePromise = promise; },
        waitUntil(promise) { background.push(promise); }
      });
      assert.ok(responsePromise, "GET request should be handled");
      const response = await responsePromise;
      await Promise.all(background);
      return response;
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

function response(value) {
  return { value, ok: true, type: "basic", clone() { return this; } };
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

test("same-origin static assets are served from cache before network", async () => {
  let networkCalls = 0;
  const harness = loadFetchHandler({
    fetchImpl: async () => { networkCalls += 1; return response("fresh"); }
  });
  assert.equal(await harness.dispatch(request("https://ilmconnect.example/style.css")), "cached-response");
  assert.equal(networkCalls, 1, "cache hit should still refresh in the background");
  assert.deepEqual(harness.cacheCalls, ["https://ilmconnect.example/style.css"]);
});

test("same-origin static assets fall back to cache when offline", async () => {
  const harness = loadFetchHandler({ fetchImpl: async () => { throw new Error("offline"); } });
  assert.equal(await harness.dispatch(request("https://ilmconnect.example/style.css")), "cached-response");
  assert.deepEqual(harness.cacheCalls, ["https://ilmconnect.example/style.css"]);
});

test("uncached same-origin static assets use network and are cached", async () => {
  const fresh = response("fresh-public-asset");
  const harness = loadFetchHandler({
    cacheImpl: async () => null,
    fetchImpl: async () => fresh
  });
  assert.equal(await harness.dispatch(request("https://ilmconnect.example/script.js")), fresh);
  assert.deepEqual(harness.putCalls, ["https://ilmconnect.example/script.js"]);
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
  assert.deepEqual(harness.putCalls, []);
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

test("HTML navigation remains network-first", async () => {
  const fresh = response("fresh-html");
  const harness = loadFetchHandler({
    cacheImpl: async () => "cached-html",
    fetchImpl: async () => fresh
  });
  assert.equal(await harness.dispatch(request("https://ilmconnect.example/index.html")), fresh);
  assert.deepEqual(harness.cacheCalls, []);
});


test("translator modules are precached and receive a fresh offline cache version", () => {
  const sw = fs.readFileSync("sw.js", "utf8");
  assert.match(sw, /CACHE_NAME = "ilmconnect-v21"/);
  assert.match(sw, /"\.\/translator-core\.js"/);
  assert.match(sw, /"\.\/translator\.js"/);
});


test("service worker precache deduplicates asset URLs before Cache.addAll", async () => {
  let installHandler;
  let precachedAssets;
  const context = {
    URL,
    Promise,
    fetch: async () => response("ok"),
    caches: {
      open: async () => ({
        addAll: async (assets) => { precachedAssets = assets; }
      }),
      keys: async () => [],
      delete: async () => true
    },
    self: {
      location: { origin: "https://ilmconnect.example" },
      addEventListener(type, handler) {
        if (type === "install") installHandler = handler;
      },
      skipWaiting() {},
      clients: { claim() {} }
    }
  };
  vm.runInNewContext(fs.readFileSync("sw.js", "utf8"), context, { filename: "sw.js" });
  assert.equal(typeof installHandler, "function");
  let installPromise;
  installHandler({ waitUntil(promise) { installPromise = promise; } });
  await installPromise;
  assert.ok(Array.isArray(precachedAssets), "install should precache the asset list");
  assert.equal(new Set(precachedAssets).size, precachedAssets.length, "precache URLs must be unique");
  assert.equal(precachedAssets.filter((asset) => asset === "./theme.css").length, 1);
});


test("activation removes only obsolete IlmConnect caches and preserves unrelated origin caches", async () => {
  let activateHandler;
  const deleted = [];
  const keys = ["ilmconnect-v19", "ilmconnect-v20", "other-app-cache", "shared-assets"];
  const context = {
    URL,
    Promise,
    caches: {
      keys: async () => keys,
      delete: async (key) => { deleted.push(key); return true; }
    },
    self: {
      location: { origin: "https://ilmconnect.example" },
      addEventListener(type, handler) {
        if (type === "activate") activateHandler = handler;
      },
      skipWaiting() {},
      clients: { claim() {} }
    }
  };
  vm.runInNewContext(fs.readFileSync("sw.js", "utf8"), context, { filename: "sw.js" });
  assert.equal(typeof activateHandler, "function");
  let activationPromise;
  activateHandler({ waitUntil(promise) { activationPromise = promise; } });
  await activationPromise;
  assert.deepEqual(deleted, ["ilmconnect-v19", "ilmconnect-v20"]);
});
