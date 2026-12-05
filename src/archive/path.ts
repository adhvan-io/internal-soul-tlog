/**
 * Derives the archive path sth/{YYYY-MM-DD}/{treeSize}.json. Pure: given the same (sth, repoRoot), always the same path, no I/O.
 *
 * F5b contract (2026-12-05). This port used to reproduce three quirks of the original JavaScript implementation (scripts/sign-sth.js, kept unmodified as the
 * parity oracle for everything else). They are now refused, because the path is built from fields of a response the witness reads from the API, and an
 * unvalidated value could name a folder or file anywhere under (or, with "..", outside) the archive:
 *
 *   - a timestamp that is not an ISO 8601 date-time (YYYY-MM-DDTHH...), or whose date does not exist, throws ArchivePathError (was: the whole string became the
 *     folder name, so a timestamp of "../../x" escaped the archive);
 *   - a treeSize that is not a positive safe integer throws ArchivePathError (was: interpolated as-is);
 *   - a missing or non-string timestamp throws ArchivePathError (was: a raw TypeError from .split()).
 *
 * The oracle keeps the old behaviour on purpose: test/witness.unit.test.js still labels those three as defects of the original. The two implementations agree on
 * every valid STH (path.test.ts) and differ only on the inputs above, where this one refuses.
 */

import * as path from 'node:path';
import type { SignedTreeHead } from '../protocol/types.js';

export class ArchivePathError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'ArchivePathError';
  }
}

const DATE_TIME = /^\d{4}-\d{2}-\d{2}T/;

export function archivePathFor(sth: SignedTreeHead, repoRoot: string): string {
  const timestamp: unknown = sth.timestamp;
  if (typeof timestamp !== 'string' || !DATE_TIME.test(timestamp)) {
    throw new ArchivePathError('archive path: the timestamp must be an ISO 8601 date-time (YYYY-MM-DDTHH:MM:SS...)');
  }
  const dateStr = timestamp.slice(0, 10);
  const parsed = new Date(`${dateStr}T00:00:00Z`);
  if (Number.isNaN(parsed.getTime()) || parsed.toISOString().slice(0, 10) !== dateStr) {
    throw new ArchivePathError('archive path: the timestamp\'s date does not exist');
  }
  const size: unknown = sth.treeSize;
  if (typeof size !== 'number' || !Number.isSafeInteger(size) || size < 1) {
    throw new ArchivePathError('archive path: treeSize must be a positive integer');
  }
  return path.join(repoRoot, 'sth', dateStr, `${size}.json`);
}
