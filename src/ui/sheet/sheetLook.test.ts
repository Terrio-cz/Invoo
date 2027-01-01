import { describe, expect, it } from 'vitest';
import { defaultAppearance, type InvoiceAppearance } from '../../domain/invoiceAppearance';
import { sheetLook } from './sheetLook';

const look = (change: Partial<InvoiceAppearance>) => sheetLook({ ...defaultAppearance(), ...change });

// The expected values are the rules of the printed invoice (paper.css, invoicePaper.css).
describe('sheetLook', () => {
  it('fills the sum of the Invoo template with the orange and the ink of the paper', () => {
    expect(look({})).toMatchObject({ meta: 'fill', sum: 'fill', accent: '#ff5b1f', onAccent: '#111413' });
    expect(look({}).stamp).toMatchObject({ color: '#14532d', eyes: true });
  });

  it('writes white on a dark accent and black on a light one', () => {
    expect(look({ accent: '#10204f' })).toMatchObject({ accent: '#10204f', onAccent: '#ffffff' });
    expect(look({ accent: '#ffe27a' })).toMatchObject({ accent: '#ffe27a', onAccent: '#000000' });
  });

  it('keeps Klasik black with lines, whatever accent the invoice has', () => {
    const klasik = look({ template: 'klasik', accent: '#10204f' });
    expect(klasik).toMatchObject({ meta: 'rules', sum: 'rules', accent: '#000', ink: '#000', grayLogo: true });
    expect(klasik.title).toMatchObject({ upper: true });
    expect(klasik.stamp).toMatchObject({ round: false, tilted: false, eyes: false });
  });

  it('gives Minimal no fills: the accent is only the line above the sum', () => {
    const minimal = look({ template: 'minimal', accent: '#10204f' });
    expect(minimal).toMatchObject({ meta: 'none', sum: 'rule-top', accent: '#10204f', onAccent: '#111413' });
    expect(minimal.stamp.eyes).toBe(false);
    expect(look({ template: 'minimal' }).accent).toBe('#111413');
  });
});
