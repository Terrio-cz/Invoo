import { RECEIVER_PAGE } from '../../move/receiverPage';

/** The way to the transfer for somebody whose invoices stayed at the address Invoo ran at before. */
export function OldAddressLink() {
  return (
    <p className="old-address">
      Měl jsi Invoo na staré adrese? <a href={`./${RECEIVER_PAGE}`}>Přenes si faktury sem.</a>
    </p>
  );
}
