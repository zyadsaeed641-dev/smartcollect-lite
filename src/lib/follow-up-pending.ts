import { validateFollowUp, type FollowUpRequest } from "./follow-ups.ts";

type TabStorage = Pick<Storage, "length" | "key" | "getItem" | "setItem" | "removeItem">;
const prefix = (scope: string) => `smartcollect:pending-reminder:v1:${scope}:`;

// Only submitted operations are kept, in this tab, scoped to Auth user/company.
// This is recovery data, never an authorization source. The server rechecks all
// fields. Unsaved drafts and credentials are not stored here.
export function pendingReminders(storage: TabStorage, scope: string): FollowUpRequest[] {
  const requests: FollowUpRequest[] = [];
  for (let index = 0; index < storage.length; index++) {
    const key = storage.key(index);
    if (!key?.startsWith(prefix(scope))) continue;
    const request = validateFollowUp(JSON.parse(storage.getItem(key) ?? "null"));
    if (!request || key !== prefix(scope) + request.invoiceId) throw new Error("Pending reminder recovery data is unavailable.");
    requests.push(request);
  }
  return requests;
}

export function keepPendingReminder(storage: TabStorage, scope: string, request: FollowUpRequest) {
  const key = prefix(scope) + request.invoiceId;
  const previous = storage.getItem(key);
  if (previous && validateFollowUp(JSON.parse(previous))?.requestId !== request.requestId)
    throw new Error("Resume the existing reminder before starting another.");
  storage.setItem(key, JSON.stringify(request));
}

export function clearPendingReminder(storage: TabStorage, scope: string, request: FollowUpRequest) {
  const key = prefix(scope) + request.invoiceId;
  const previous = storage.getItem(key);
  if (previous && validateFollowUp(JSON.parse(previous))?.requestId === request.requestId) storage.removeItem(key);
}
