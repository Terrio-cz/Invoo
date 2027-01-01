import { describe, expect, it } from 'vitest';
import { renewalStep, type RenewalInput } from './driveRenewal';

const NOW = Date.parse('2026-09-02T08:00:00.000Z');
const SECOND = 1_000;
const MINUTE = 60_000;
const HOUR = 60 * MINUTE;

const ended: RenewalInput = {
  now: NOW,
  left: 0,
  online: true,
  safe: true,
  pending: null,
  off: false,
  triedAt: null,
  refusedAt: null,
};

describe('renewalStep', () => {
  it.each<[string, Partial<RenewalInput>, string]>([
    ['the access is over', {}, 'redirect'],
    ['the access lasts five more minutes', { left: 5 * MINUTE }, 'none'],
    ['the access lasts less', { left: 5 * MINUTE - 1 }, 'redirect'],
    ['the browser is offline', { online: false }, 'none'],
    ['the browser is offline and only the user could help', { online: false, off: true }, 'none'],
    ['a form is open', { safe: false }, 'none'],
    ['a form is open and only the user can help', { safe: false, off: true }, 'button'],
    ['an attempt has just left', { pending: { mode: 'auto', at: NOW - 59 * SECOND } }, 'wait'],
    ['an attempt did not come back in a minute', { pending: { mode: 'auto', at: NOW - MINUTE } }, 'button'],
    ['the user is signing in', { pending: { mode: 'click', at: NOW - 9 * MINUTE } }, 'button'],
    ['the user gave the sign-in up', { pending: { mode: 'click', at: NOW - 10 * MINUTE } }, 'redirect'],
    ['the renewal is switched off', { off: true }, 'button'],
    ['the renewal is switched off and the access still lasts', { off: true, left: MINUTE }, 'none'],
    ['Google refused less than a day ago', { refusedAt: NOW - 24 * HOUR + 1 }, 'button'],
    ['Google refused a day ago', { refusedAt: NOW - 24 * HOUR }, 'redirect'],
    ['the last attempt is under ten minutes old', { triedAt: NOW - 10 * MINUTE + 1 }, 'none'],
    ['the last attempt is ten minutes old', { triedAt: NOW - 10 * MINUTE }, 'redirect'],
    ['the clock was set back since the last attempt', { triedAt: NOW + HOUR }, 'redirect'],
  ])('when %s', (_case, change, step) => {
    expect(renewalStep({ ...ended, ...change })).toBe(step);
  });
});
