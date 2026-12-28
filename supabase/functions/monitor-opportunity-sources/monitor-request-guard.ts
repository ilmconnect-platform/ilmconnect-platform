export type MonitorRequestRejection = {
  status: 401 | 405;
  error: string;
};

type JsonResponse = (data: unknown, status?: number) => Response;

/**
 * Apply the monitor's method/authentication gate at the HTTP boundary.
 * Method rejection precedes authentication; missing configuration fails closed.
 */
export function createMonitorRequestGateResponse(
  request: Request,
  expectedSecret: string | null | undefined,
  compareSecrets: (provided: string, expected: string) => boolean,
  json: JsonResponse,
): Response | null {
  if (request.method !== "POST") {
    return json({ error: "POST required." }, 405);
  }
  if (
    !expectedSecret ||
    !compareSecrets(request.headers.get("x-monitor-secret") ?? "", expectedSecret)
  ) {
    return json({ error: "Unauthorized monitor request." }, 401);
  }
  return null;
}
