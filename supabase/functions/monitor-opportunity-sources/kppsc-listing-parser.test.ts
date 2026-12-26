import { assertEquals } from "jsr:@std/assert";
import {
  KPPSC_MAX_LISTING_HTML_BYTES,
  parseKPPSCListingPage,
} from "./kppsc-listing-parser.ts";

const url = "https://www.kppsc.gov.pk/advertisement/";

Deno.test("recognizes the explicit KPPSC no-active-advertisement state", () => {
  assertEquals(
    parseKPPSCListingPage("<main><h2>Advertisement</h2><p>No active advertisement!</p></main>", url).status,
    "no_active_advertisement",
  );
});

Deno.test("ignores empty-state text hidden in scripts and comments", () => {
  const result = parseKPPSCListingPage(
    '<script>const x = "No active advertisement!"</script><!-- No active advertisement! --><main>Advertisement</main>',
    url,
  );
  assertEquals(result.status, "unrecognized_page");
});

Deno.test("detects advertisement numbers but never creates job candidates", () => {
  const result = parseKPPSCListingPage(
    "<main><h2>Advertisement No: 10/2026</h2><p>Online applications are invited.</p></main>",
    url,
  );
  assertEquals(result.status, "advertisement_content_present");
  if (result.status === "advertisement_content_present") {
    assertEquals(result.advertisementNumbers, ["10/2026"]);
    assertEquals(result.requiresManualReview, true);
  }
});

Deno.test("rejects lookalike hosts, HTTP, credentials and custom ports", () => {
  for (const unsafe of [
    "https://kppsc.gov.pk/advertisement/",
    "https://www.kppsc.gov.pk.attacker.example/advertisement/",
    "http://www.kppsc.gov.pk/advertisement/",
    "https://user:pass@www.kppsc.gov.pk/advertisement/",
    "https://www.kppsc.gov.pk:8443/advertisement/",
  ]) {
    assertEquals(
      parseKPPSCListingPage("<p>No active advertisement!</p>", unsafe).status,
      "unrecognized_page",
    );
  }
});

Deno.test("rejects oversized and unrecognized page content", () => {
  assertEquals(
    parseKPPSCListingPage("x".repeat(KPPSC_MAX_LISTING_HTML_BYTES + 1), url).status,
    "unrecognized_page",
  );
  assertEquals(parseKPPSCListingPage("<html><body>Welcome</body></html>", url).status, "unrecognized_page");
});

Deno.test("does not treat conflicting empty and advertisement signals as empty", () => {
  const result = parseKPPSCListingPage(
    "<p>No active advertisement!</p><h2>Advertisement No: 10/2026</h2>",
    url,
  );
  assertEquals(result.status, "unrecognized_page");
});
