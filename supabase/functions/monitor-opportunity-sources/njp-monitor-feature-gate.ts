export const NJP_APPROVED_DOMAIN = "www.njp.gov.pk";
export const NJP_APPROVED_LISTING_URL = "https://www.njp.gov.pk/jobs/live";

export type NJPMonitorSource = {
  official_domain: string;
  listing_url: string;
};

/**
 * Private intake is opt-in and runs only when the exact approved NJP source
 * appears in the due-source batch. This does not activate a registry row.
 */
export function shouldRunNJPPrivateIntake(
  enabled: boolean,
  dueSources: readonly NJPMonitorSource[],
): boolean {
  return enabled && dueSources.some((source) =>
    source.official_domain === NJP_APPROVED_DOMAIN &&
    source.listing_url === NJP_APPROVED_LISTING_URL
  );
}
