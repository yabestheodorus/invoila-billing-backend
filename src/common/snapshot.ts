import type { Prisma } from '../generated/prisma/client';

/**
 * A billing party as snapshotted (JSON) onto an invoice — `billFromSnapshot` /
 * `billToSnapshot`. Read it through {@link partySnapshot} rather than casting the
 * raw `Prisma.JsonValue` at each call site.
 */
export interface PartySnapshot {
  name?: string;
  email?: string;
  line1?: string;
  line2?: string;
  city?: string;
  postal?: string;
  country?: string;
}

/** Safely read a snapshotted party JSON (handles null/undefined). */
export function partySnapshot(
  json: Prisma.JsonValue | null | undefined,
): PartySnapshot {
  return (json ?? {}) as PartySnapshot;
}

/** The snapshotted party's name, or '' when absent. */
export function snapshotName(
  json: Prisma.JsonValue | null | undefined,
): string {
  return partySnapshot(json).name ?? '';
}
