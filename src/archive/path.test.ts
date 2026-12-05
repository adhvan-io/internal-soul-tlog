import test from 'node:test';
import assert from 'node:assert/strict';
import * as path from 'node:path';

import { archivePathFor, ArchivePathError } from './path.js';
import { archivePathFor as archivePathForJs } from '../../scripts/sign-sth.js';
import { FIXED_STH } from '../../test/fixtures/synthetic.js';
import { STH_MALFORMED_TIMESTAMP_NO_T, STH_MALFORMED_TREESIZE } from '../../test/fixtures/api-responses.js';
import type { SignedTreeHead } from '../protocol/types.js';

const REPO_ROOT = '/fake/repo/root';
const sthWith = (over: Record<string, unknown>) => ({ ...FIXED_STH, ...over }) as unknown as SignedTreeHead;
const refused = (sth: SignedTreeHead) => assert.throws(() => archivePathFor(sth, REPO_ROOT), ArchivePathError);

test('path: expected path for the fixed STH', () => {
  const p = archivePathFor(FIXED_STH, REPO_ROOT);
  assert.equal(path.relative(REPO_ROOT, p), 'sth/2020-01-01/42.json');
});

// F5b: the three quirks the original JavaScript implementation has are refused here, with an explicit error (contract in path.ts).

test('path: a timestamp that is not an ISO date-time is refused (it used to become the whole date folder)', () => {
  refused(STH_MALFORMED_TIMESTAMP_NO_T as SignedTreeHead);
  for (const timestamp of ['', 'T', '2020-01-01', '2020-1-1T00:00:00Z', 'yesterdayT00', '2020-01-01 00:00:00']) refused(sthWith({ timestamp }));
});

test('path: a timestamp whose date does not exist is refused', () => {
  for (const timestamp of ['2020-02-30T00:00:00Z', '2021-13-01T00:00:00Z', '2020-00-10T00:00:00Z', '2020-01-32T00:00:00Z']) refused(sthWith({ timestamp }));
  assert.equal(path.relative(REPO_ROOT, archivePathFor(sthWith({ timestamp: '2020-02-29T23:59:59.999Z' }), REPO_ROOT)), 'sth/2020-02-29/42.json');
});

test('path: a treeSize that is not a positive safe integer is refused (it used to be interpolated as-is)', () => {
  refused(STH_MALFORMED_TREESIZE as SignedTreeHead);
  for (const treeSize of [0, -1, 1.5, Number.NaN, Number.POSITIVE_INFINITY, 2 ** 53, '42', '../../x', null, undefined, {}, [1]]) refused(sthWith({ treeSize }));
  assert.equal(path.relative(REPO_ROOT, archivePathFor(sthWith({ treeSize: 1 }), REPO_ROOT)), 'sth/2020-01-01/1.json');
});

test('path: a missing or non-string timestamp is an ArchivePathError, not a TypeError', () => {
  for (const timestamp of [undefined, null, 20200101, {}, ['2020-01-01T00:00:00Z']]) refused(sthWith({ timestamp }));
  refused({ root: 'x', treeSize: 42, nodeId: 'n' } as unknown as SignedTreeHead);
});

test('path: no value can name a place outside sth/ under the repo root', () => {
  const inside = (sth: SignedTreeHead) => {
    const rel = path.relative(REPO_ROOT, archivePathFor(sth, REPO_ROOT));
    assert.ok(rel.startsWith(`sth${path.sep}`) && !rel.split(path.sep).includes('..'), rel);
  };
  for (const timestamp of ['../../x', '..T', '../../../etcT00', '/abs/T', 'a/b/c/dT']) refused(sthWith({ timestamp }));
  for (const treeSize of ['../../../x', '/etc/passwd', '..']) refused(sthWith({ treeSize }));
  inside(FIXED_STH);
  inside(sthWith({ timestamp: '2020-12-31T23:59:59.999Z', treeSize: 9_007_199_254_740_991 }));
});

// Cross-implementation parity (the unmodified JavaScript oracle): the same path for every valid STH; the oracle's three quirks are where this port refuses.
test('parity: archivePathFor matches the JS oracle for valid STHs', () => {
  for (const sth of [FIXED_STH, sthWith({ timestamp: '2026-12-05T10:11:12.123Z', treeSize: 1 }), sthWith({ timestamp: '2024-02-29T00:00:00Z', treeSize: 123456 })]) {
    assert.equal(archivePathFor(sth, REPO_ROOT), archivePathForJs(sth, REPO_ROOT));
  }
});

test('parity: the JS oracle still has the three quirks (path.ts: refused here)', () => {
  assert.equal(path.relative(REPO_ROOT, archivePathForJs(STH_MALFORMED_TIMESTAMP_NO_T, REPO_ROOT)), 'sth/20200101/42.json');
  assert.equal(path.relative(REPO_ROOT, archivePathForJs(STH_MALFORMED_TREESIZE, REPO_ROOT)), 'sth/2020-01-01/not-a-number.json');
  assert.throws(() => archivePathForJs({ root: 'x', treeSize: 42, nodeId: 'n' }, REPO_ROOT), /Cannot read properties of undefined/);
  assert.ok(path.relative(REPO_ROOT, archivePathForJs(sthWith({ timestamp: '../../x' }), REPO_ROOT)).startsWith('..'), 'the oracle escapes the archive');
  refused(STH_MALFORMED_TIMESTAMP_NO_T as SignedTreeHead);
  refused(STH_MALFORMED_TREESIZE as SignedTreeHead);
});
