import {
  constantTimeEqual,
  isSourceDue,
  validateSourceUrl,
} from "./monitor-utils.ts";

Deno.test("constantTimeEqual compares matching and different secrets", () => {
  if (!constantTimeEqual("ilmconnect-secret", "ilmconnect-secret")) {
    throw new Error("Expected equal values to match.");
  }
  if (constantTimeEqual("ilmconnect-secret", "ilmconnect-secreT")) {
    throw new Error("Expected different values not to match.");
  }
  if (constantTimeEqual("short", "much-longer")) {
    throw new Error("Expected different-length values not to match.");
  }
});

Deno.test("isSourceDue handles missing, elapsed, recent and malformed timestamps", () => {
  const now = Date.parse("2026-12-22T12:00:00.000Z");
  if (!isSourceDue(null, 360, now)) throw new Error("Missing timestamp should be due.");
  if (!isSourceDue("not-a-date", 360, now)) throw new Error("Malformed timestamp should be due.");
  if (!isSourceDue("2026-12-22T05:59:59.000Z", 360, now)) {
    throw new Error("Elapsed interval should be due.");
  }
  if (isSourceDue("2026-12-22T11:00:00.000Z", 360, now)) {
    throw new Error("Recent check should not be due.");
  }
});

Deno.test("validateSourceUrl accepts exact HTTPS host without credentials or port", () => {
  const url = validateSourceUrl({
    listing_url: "https://njp.gov.pk/jobs",
    official_domain: "njp.gov.pk",
  });
  if (url.hostname !== "njp.gov.pk") throw new Error("Unexpected validated hostname.");
});

Deno.test("validateSourceUrl rejects HTTP, lookalike hosts, credentials and explicit ports", () => {
  const invalid = [
    "http://njp.gov.pk/jobs",
    "https://njp.gov.pk.attacker.example/jobs",
    "https://user@njp.gov.pk/jobs",
    "https://njp.gov.pk:8443/jobs",
  ];
  for (const listing_url of invalid) {
    let rejected = false;
    try {
      validateSourceUrl({ listing_url, official_domain: "njp.gov.pk" });
    } catch {
      rejected = true;
    }
    if (!rejected) throw new Error(`Expected URL to be rejected: ${listing_url}`);
  }
});
