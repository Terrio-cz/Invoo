import { DARK_ON_ACCENT, type InvoiceAppearance, type TemplateId } from '../../domain/invoiceAppearance';
import { paperAppearance } from '../paperAppearance';

const HEAD = "'Baloo 2 Variable', sans-serif";
export const BODY = "'Nunito Variable', sans-serif";

/**
 * What differs between the templates on the drawn sheet. The values are the ones of invoicePaper.css and paper.css
 * (`data-template`), in pixels of an invoice 794 wide.
 */
export interface SheetLook {
  template: TemplateId;
  ink: string;
  /** The colour of the small labels. */
  muted: string;
  title: { font: string; upper: boolean; tracking: string };
  /** The row of dates and numbers: a filled box, lines above and below, or nothing. */
  meta: 'fill' | 'rules' | 'none';
  /** The sum to pay: a filled box, lines above and below, or one thick line above. */
  sum: 'fill' | 'rules' | 'rule-top';
  /** The fill or line of the sum. */
  accent: string;
  /** The text of the sum. */
  onAccent: string;
  /** The font of the amount to pay. */
  amountFont: string;
  stamp: { color: string; round: boolean; tilted: boolean; eyes: boolean };
  qrBorder: string;
  grayLogo: boolean;
}

const INK = '#111413';
const MUTED = '#636a66';
const LINE = '#d6d9d1';
const PAPER_2 = '#e7e9e3';
const ORANGE = '#ff5b1f';
const OK_INK = '#14532d';
const BLACK = '#000';

export function sheetLook(appearance: InvoiceAppearance): SheetLook {
  const { template, style } = paperAppearance(appearance);
  const chosen = style['--paper-accent'];
  if (template === 'klasik') {
    return {
      template,
      ink: BLACK,
      muted: BLACK,
      title: { font: `800 33.8px ${BODY}`, upper: true, tracking: '1.35px' },
      meta: 'rules',
      sum: 'rules',
      accent: BLACK,
      onAccent: BLACK,
      amountFont: `800 27px ${BODY}`,
      stamp: { color: BLACK, round: false, tilted: false, eyes: false },
      qrBorder: BLACK,
      grayLogo: true,
    };
  }
  if (template === 'minimal') {
    return {
      template,
      ink: INK,
      muted: MUTED,
      title: { font: `700 33.8px ${BODY}`, upper: false, tracking: '0px' },
      meta: 'none',
      sum: 'rule-top',
      accent: chosen ?? INK,
      onAccent: INK,
      amountFont: `600 27px ${HEAD}`,
      stamp: { color: BLACK, round: true, tilted: true, eyes: false },
      qrBorder: PAPER_2,
      grayLogo: false,
    };
  }
  return {
    template,
    ink: INK,
    muted: MUTED,
    title: { font: `600 41.6px ${HEAD}`, upper: false, tracking: '0px' },
    meta: 'fill',
    sum: 'fill',
    accent: chosen ?? ORANGE,
    // The default orange carries the ink of the paper; a chosen colour the better of black and white.
    onAccent: chosen ? (style['--paper-on-accent'] ?? DARK_ON_ACCENT) : INK,
    amountFont: `600 27px ${HEAD}`,
    stamp: { color: OK_INK, round: true, tilted: true, eyes: true },
    qrBorder: LINE,
    grayLogo: false,
  };
}
