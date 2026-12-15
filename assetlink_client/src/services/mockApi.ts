/**
 * Mock service layer.
 *
 * Every write in the app goes through `request()`, which simulates network latency and
 * returns a Promise — the same contract a real `fetch` call would have. To integrate a
 * backend, replace the body of each function in `services/endpoints.ts` with a REST call
 * and keep the signatures; the UI does not need to change.
 */
export const LATENCY = { fast: 350, normal: 650, slow: 1400 };

export class ApiError extends Error {
  constructor(message: string, public status = 400) {
    super(message);
  }
}

export async function request<T>(fn: () => T, ms: number = LATENCY.normal): Promise<T> {
  await new Promise((r) => setTimeout(r, ms));
  return fn();
}
