import { assertEquals } from "jsr:@std/assert";
import { createMonitorRequestGateResponse } from "./monitor-request-guard.ts";

const compare = (provided: string, expected: string) => provided === expected;
const json = (data: unknown, status = 200) =>
  new Response(JSON.stringify(data), {
    status,
    headers: { "content-type": "application/json; charset=utf-8" },
  });

Deno.test("HTTP request gate returns 405 for non-POST before checking auth", async () => {
  const request = new Request("https://example.test/monitor", { method: "GET" });
  const response = createMonitorRequestGateResponse(request, "secret", compare, json);
  assertEquals(response?.status, 405);
  assertEquals(await response?.json(), { error: "POST required." });
});

Deno.test("HTTP request gate fails closed when monitor secret is not configured", async () => {
  const request = new Request("https://example.test/monitor", {
    method: "POST",
    headers: { "x-monitor-secret": "secret" },
  });
  const response = createMonitorRequestGateResponse(request, undefined, compare, json);
  assertEquals(response?.status, 401);
  assertEquals(await response?.json(), { error: "Unauthorized monitor request." });
});

Deno.test("HTTP request gate rejects an incorrect supplied secret", async () => {
  const request = new Request("https://example.test/monitor", {
    method: "POST",
    headers: { "x-monitor-secret": "wrong" },
  });
  const response = createMonitorRequestGateResponse(request, "secret", compare, json);
  assertEquals(response?.status, 401);
  assertEquals(await response?.json(), { error: "Unauthorized monitor request." });
});

Deno.test("HTTP request gate allows POST with the configured secret", () => {
  const request = new Request("https://example.test/monitor", {
    method: "POST",
    headers: { "x-monitor-secret": "secret" },
  });
  assertEquals(
    createMonitorRequestGateResponse(request, "secret", compare, json),
    null,
  );
});
