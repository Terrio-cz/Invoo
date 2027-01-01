import { describe, expect, it } from 'vitest';
import { isFileSaved, type LinkedFileSnapshot } from './linkedFileState';

const NOW = new Date('2026-09-09T08:00:00.000Z');
const offline: LinkedFileSnapshot = {
  link: { kind: 'problem', name: 'x', problem: 'offline', text: null },
  place: 'drive',
  email: null,
  savedAt: '2026-09-02T08:00:01.000Z',
  replaced: null,
};

describe('isFileSaved', () => {
  it.each<[string, Partial<LinkedFileSnapshot>, boolean]>([
    ['Google Drive out of reach for less than a week', {}, true],
    ['Google Drive out of reach for a week', { savedAt: '2026-09-02T08:00:00.000Z' }, false],
    ['Google Drive that never got the data', { savedAt: null }, false],
    ['a date far in the future', { savedAt: '2027-09-02T08:00:00.000Z' }, false],
    ['a file on the disk that cannot be written', { place: 'file' }, false],
    ['a saved file', { place: 'file', savedAt: null, link: { kind: 'saved', name: 'x', savedAt: null } }, true],
  ])('for %s', (_case, change, expected) => {
    expect(isFileSaved({ ...offline, ...change }, NOW)).toBe(expected);
  });
});
