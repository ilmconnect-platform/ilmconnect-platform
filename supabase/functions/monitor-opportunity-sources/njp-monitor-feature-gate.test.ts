import { assertEquals } from "jsr:@std/assert";
import {
  shouldRunNJPPrivateIntake,
  NJP_APPROVED_DOMAIN,
  NJP_APPROVED_LISTING_URL,
} from "./njp-monitor-feature-gate.ts";

const njpSource = {
  official_domain: NJP_APPROVED_DOMAIN,
  listing_url: NJP_APPROVED_LISTING_URL,
};

Deno.test("NJP private intake stays disabled unless explicitly enabled", () => {
  assertEquals(shouldRunNJPPrivateIntake(false, [njpSource]), false);
  assertEquals(shouldRunNJPPrivateIntake(false, []), false);
});

Deno.test("enabled NJP private intake waits until the exact registered source is due", () => {
  assertEquals(shouldRunNJPPrivateIntake(true, []), false);
  assertEquals(shouldRunNJPPrivateIntake(true, [{
    official_domain: "njp.gov.pk",
    listing_url: NJP_APPROVED_LISTING_URL,
  }]), false);
  assertEquals(shouldRunNJPPrivateIntake(true, [{
    official_domain: NJP_APPROVED_DOMAIN,
    listing_url: "https://www.njp.gov.pk/jobs",
  }]), false);
  assertEquals(shouldRunNJPPrivateIntake(true, [njpSource]), true);
});
