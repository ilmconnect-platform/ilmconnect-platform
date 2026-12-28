import { assertEquals } from "jsr:@std/assert";
import { hasNJPIntakeFailures, summarizeNJPIntakeOutcomes } from "./njp-intake-metrics.ts";

Deno.test("NJP intake metrics distinguish queued, duplicate, rejected and failed outcomes", () => {
  assertEquals(summarizeNJPIntakeOutcomes([
    { status: "verification_pending" },
    { status: "quarantined" },
    { status: "duplicate" },
    { status: "discovery_rejected" },
    { status: "intake_failed" },
  ]), {
    candidates_discovered: 5, queued: 2, duplicates: 1, discovery_rejected: 1, intake_failed: 1,
  });
});

Deno.test("empty NJP intake reports zero outcomes", () => {
  assertEquals(summarizeNJPIntakeOutcomes([]), {
    candidates_discovered: 0, queued: 0, duplicates: 0, discovery_rejected: 0, intake_failed: 0,
  });
});

Deno.test("NJP intake failure detection flags any failed candidate without flagging safe outcomes", () => {
  assertEquals(hasNJPIntakeFailures([{ status: "verification_pending" }, { status: "quarantined" }, { status: "duplicate" }, { status: "discovery_rejected" }]), false);
  assertEquals(hasNJPIntakeFailures([{ status: "verification_pending" }, { status: "intake_failed" }]), true);
  assertEquals(hasNJPIntakeFailures([]), false);
});
