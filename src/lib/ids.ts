export interface BaseRecord {
  id: string;
  createdAt: string;
  updatedAt: string;
  deletedAt?: string;
}

export function newId(): string {
  return crypto.randomUUID();
}

export function nowIso(): string {
  return new Date().toISOString();
}

/** Fresh id + timestamps for a new record. */
export function baseRecord(now: Date = new Date()): BaseRecord {
  const iso = now.toISOString();
  return { id: newId(), createdAt: iso, updatedAt: iso };
}
