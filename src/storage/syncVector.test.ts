import { describe, expect, it } from 'vitest';
import { fixtureInvoice, fixtureProfile } from '../test/invoiceFixture';
import { olderAppData } from '../test/olderAppData';
import { CURRENT_VERSION, emptyAppData, type AppData } from './appData';
import { parseAppData } from './appDataSchema';
import { backupText } from './backupFile';
import {
  covers,
  join,
  linkedFileText,
  nextCount,
  nextVector,
  readVector,
  versionOf,
  type SyncVector,
} from './syncVector';

const HERE = 'aaaaaaaa';
const THERE = 'bbbbbbbb';
const UUID = '3f2b8c1e-5d4a-4c6b-9e7f-0a1b2c3d4e5f';
const data: AppData = { ...emptyAppData(), supplier: fixtureProfile(), invoices: [fixtureInvoice()] };
const many = (count: number): SyncVector =>
  Object.fromEntries(Array.from({ length: count }, (_, i) => [String(i).padStart(8, '0'), 1]));
const fileWith = (sync: unknown) => JSON.stringify({ sync, ...data });

describe('the text of the linked file', () => {
  it('carries the vector', () => {
    const vector = { [HERE]: 3, [UUID]: 1 };
    expect(readVector(linkedFileText(data, vector))).toEqual(vector);
  });

  it('is read as the same data as a backup, without the vector', () => {
    const read = parseAppData(linkedFileText(data, { [HERE]: 3 }));
    expect(read).toEqual(parseAppData(backupText(data)));
    expect(read.version).toBe(CURRENT_VERSION);
    expect(Object.keys(read)).not.toContain('sync');
  });

  it.each([2, 3, 4, 5, 6, 7] as const)('is read without the vector also in the schema version %i', (version) => {
    const older = olderAppData(data, version);
    const linked = JSON.stringify({ sync: { [HERE]: 3 }, ...(JSON.parse(older) as object) });
    expect(parseAppData(linked)).toEqual(parseAppData(older));
  });

  it('is the only text with a vector: a backup made of the data has none', () => {
    expect(readVector(backupText(parseAppData(linkedFileText(data, { [HERE]: 3 }))))).toBeNull();
  });
});

describe('readVector', () => {
  it.each<[string, string]>([
    ['no vector', backupText(data)],
    ['a text that is not JSON', '{'],
    ['a list instead of the file', '[]'],
    ['a list instead of the vector', fileWith([1])],
    ['a number instead of the vector', fileWith(3)],
    ['no writer', fileWith({})],
    ['more writers than a file may name', fileWith(many(501))],
    ['a writer named as a prototype', `{"sync":{"__proto__":1},"version":${CURRENT_VERSION}}`],
    ['a writer named constructor', fileWith({ constructor: 1 })],
    ['a writer with a short name', fileWith({ abc: 1 })],
    ['a writer with a name of 37 characters', fileWith({ [`${UUID}0`]: 1 })],
    ['a negative count', fileWith({ [HERE]: -1 })],
    ['a count of no write at all', fileWith({ [HERE]: 0 })],
    ['a fraction', fileWith({ [HERE]: 1.5 })],
    ['a count as text', fileWith({ [HERE]: '1' })],
    ['a count with no room to count on', fileWith({ [HERE]: Number.MAX_SAFE_INTEGER })],
    ['a count beyond safe integers', `{"sync":{"${HERE}":1e300},"version":${CURRENT_VERSION}}`],
    ['one bad count among good ones', fileWith({ [HERE]: 1, [THERE]: null })],
  ])('finds no vector in a file with %s', (_case, text) => {
    expect(readVector(text)).toBeNull();
  });

  it('reads as many writers as a file may name', () => {
    expect(readVector(fileWith(many(500)))).toEqual(many(500));
  });
});

describe('covers', () => {
  it.each<[string, SyncVector, SyncVector, boolean]>([
    ['the same', { [HERE]: 2 }, { [HERE]: 2 }, true],
    ['a later write of the same writer', { [HERE]: 3 }, { [HERE]: 2 }, true],
    ['another writer more', { [HERE]: 2, [THERE]: 1 }, { [HERE]: 2 }, true],
    ['an earlier write', { [HERE]: 1, [THERE]: 9 }, { [HERE]: 2 }, false],
    ['a writer it does not name', { [THERE]: 9 }, { [HERE]: 1 }, false],
  ])('for %s', (_case, vector, seen, expected) => {
    expect(covers(vector, seen)).toBe(expected);
  });
});

describe('join', () => {
  it('takes the later write of every writer', () => {
    expect(join({ [HERE]: 2, [THERE]: 1 }, { [THERE]: 4, [UUID]: 1 })).toEqual({ [HERE]: 2, [THERE]: 4, [UUID]: 1 });
  });

  it('of a version and a file without a vector is that version', () => {
    expect(join({ [HERE]: 2 }, null)).toEqual({ [HERE]: 2 });
  });
});

describe('nextVector', () => {
  it('follows what was seen and the file it replaces, with one more write of its own', () => {
    expect(nextVector({ [HERE]: 2, [THERE]: 1 }, { [THERE]: 3, [UUID]: 1 }, HERE, 5)).toEqual({
      [HERE]: 5,
      [THERE]: 3,
      [UUID]: 1,
    });
  });

  it('of a new writer over a file without a vector names only that writer', () => {
    expect(nextVector({}, null, HERE, 1)).toEqual({ [HERE]: 1 });
  });

  it('stays readable when the file already names as many writers as it may', () => {
    const next = nextVector(many(500), null, HERE, 8);
    expect(next).toEqual({ [HERE]: 8 });
    expect(readVector(fileWith(next))).toEqual(next);
  });
});

describe('nextCount', () => {
  it('moves on by a step the id decides, so that two holders of one writer id take different numbers', () => {
    const one = nextCount(4, '3f2b8c1e-7a4d-4e2b-9c1a-5d6e7f8091a2');
    const other = nextCount(4, '3f2b8c1e-7a4d-4e2b-9c1a-5d6e7f80c3b4');
    expect(one).toBe(4 + 1 + 0x091a2);
    expect(other).toBe(4 + 1 + 0x0c3b4);
  });

  it('moves on by one at least, also with an id that says nothing', () => {
    expect(nextCount(4, '00000000-0000-4000-8000-000000000000')).toBe(5);
    expect(nextCount(4, 'x')).toBe(5);
  });

  it('stays a number the file may hold after a million writes', () => {
    let count = 0;
    for (let i = 0; i < 1_000; i += 1) count = nextCount(count, 'fffff');
    expect(Number.isSafeInteger(count * 1_000)).toBe(true);
    expect(readVector(fileWith({ [HERE]: count * 1_000 }))).toEqual({ [HERE]: count * 1_000 });
  });
});

describe('versionOf', () => {
  it('is the vector of the file when it has one', () => {
    expect(versionOf({ [HERE]: 2 }, 'content')).toEqual({ [HERE]: 2 });
  });

  it('of a file without a vector is a version a file can carry', () => {
    const version = versionOf(null, 'content');
    expect(readVector(fileWith(version))).toEqual(version);
  });
});
