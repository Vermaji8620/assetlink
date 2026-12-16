import type { Organization, Session, User } from "@/types";

export interface AccountWorkspace {
  user: User;
  session: Session;
  organizations: Organization[];
  members: User[];
  pendingOrgName?: string;
}

export class AccountApiError extends Error {
  constructor(message: string, public code = "UNAVAILABLE", public status = 503) {
    super(message);
  }
}

export async function accountApi<T>(path: string, data?: object, method = data ? "POST" : "GET", orgId?: string, signal?: AbortSignal): Promise<T> {
  try {
    const response = await fetch("/api/v1" + path, {
      method, credentials: "same-origin", cache: "no-store", signal: signal ? AbortSignal.any([signal, AbortSignal.timeout(20000)]) : AbortSignal.timeout(20000),
      headers: {
        ...(data ? { "Content-Type": "application/json" } : {}),
        ...(orgId ? { "X-AssetLink-Workspace": orgId } : {}),
      },
      ...(data ? { body: JSON.stringify(data) } : {}),
    });
    const result = await response.json();
    if (!response.ok) throw new AccountApiError(result.error?.message ?? "Account service is unavailable.", result.error?.code, response.status);
    return result as T;
  } catch (error) {
    if (error instanceof AccountApiError) throw error;
    throw new AccountApiError("Could not reach the account service. Try again.");
  }
}
