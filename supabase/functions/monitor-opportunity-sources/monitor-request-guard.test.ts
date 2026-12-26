import { assertEquals } from "jsr:@std/assert";
import { getMonitorRequestRejection } from "./monitor-request-guard.ts";

const compare = (provided: string, expected: string) => provided === expected;

Deno.test("monitor request guard rejects non-POST methods before auth", () => {
  assertEquals(
    getMonitorRequestRejection("GET", "", "secret", compare),
    { status: 405, error: "POST required." },
  );
});

Deno.test("monitor request guard rejects a missing configured secret", () => {
  assertEquals(
    getMonitorRequestRejection("POST", "secret", undefined, compare),
    { status: 401, error: "Unauthorized monitor request." },
  );
});

Deno.test("monitor request guard rejects an incorrect request secret", () => {
  assertEquals(
    getMonitorRequestRejection("POST", "wrong", "secret", compare),
    { status: 401, error: "Unauthorized monitor request." },
  );
});

Deno.test("monitor request guard accepts POST with the configured secret", () => {
  assertEquals(
    getMonitorRequestRejection("POST", "secret", "secret", compare),
    null,
  );
});
