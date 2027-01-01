import { IconCheck } from './Icons';
import { QrCode } from './QrCode';

export type Fact = 'qr' | 'vat' | 'ico' | 'reminder';

/** A small scene beside a sentence on the landing page. Everything in it is invented; the words say the same. */
export function FactPicture({ fact }: { fact: Fact }) {
  return (
    <div className={`pic pic--${fact}`} aria-hidden="true">
      {fact === 'qr' ? (
        <>
          <QrCode text="Ukázka QR platby z Invoo" />
          <span className="pic__tag">
            <IconCheck size={16} /> 8 500 Kč
          </span>
        </>
      ) : null}
      {fact === 'vat' ? (
        <dl>
          <dt>Základ</dt>
          <dd>8 500 Kč</dd>
          <dt>DPH 21 %</dt>
          <dd>1 785 Kč</dd>
          <dt>Celkem</dt>
          <dd>10 285 Kč</dd>
        </dl>
      ) : null}
      {fact === 'ico' ? (
        <>
          <span className="pic__field">900 01 010</span>
          <span className="pic__card">
            <strong>Zrnko a Pára s.r.o.</strong>
            Vymyšlená 12, Praha
          </span>
        </>
      ) : null}
      {fact === 'reminder' ? (
        <span className="pic__card">
          <strong>Dobrý den,</strong>
          dovoluji si Vám připomenout fakturu, u které zatím chybí úhrada…
        </span>
      ) : null}
    </div>
  );
}
