export type MonitorRequestRejection = {
  status: 401 | 405;
  error: string;
};

/**
 * Pure request gate shared by the Edge Function and tests.
 * Keep method rejection ahead of authentication, and fail closed when the
 * configured secret is missing.
 */
export function getMonitorRequestRejection(
  method: string,
  providedSecret: string,
  expectedSecret: string | null | undefined,
  compareSecrets: (provided: string, expected: string) => boolean,
): MonitorRequestRejection | null {
  if (method !== "POST") {
    return { status: 405, error: "POST required." };
  }
  if (!expectedSecret || !compareSecrets(providedSecret, expectedSecret)) {
    return { status: 401, error: "Unauthorized monitor request." };
  }
  return null;
}
