import type { Ref } from 'react';
import { canStillOptOut } from '../../domain/salesRecords';
import { todayIso } from '../clock';
import './salesRecords.css';

// Act 180/2026 Sb. § 5, 6, 16 and these pages, checked 2027-01-02:
// eet.gov.cz/cs/koho-se-eet-tyka/kdo-musi-evidovat-trzby (what is recorded)
// eet.gov.cz/cs/zacinam-s-eet/webova-aplikace-moje-eet (the free state app)
// eet.gov.cz/cs/eet-off/jak-a-kdy-se-prihlasit-k-rezimu-eet-off (who may pay instead, and until when)
const MOJE_EET_URL = 'https://eet.gov.cz/cs/zacinam-s-eet/webova-aplikace-moje-eet';
const WHO_URL = 'https://eet.gov.cz/cs/koho-se-eet-tyka/kdo-musi-evidovat-trzby';
const EET_OFF_URL = 'https://eet.gov.cz/cs/eet-off/jak-a-kdy-se-prihlasit-k-rezimu-eet-off';

function OutsideLink({ href, label }: { href: string; label: string }) {
  return (
    <a href={href} target="_blank" rel="noopener noreferrer">
      {label}
    </a>
  );
}

interface SalesRecordAdviceProps {
  /** The level under the heading of the place it stands in. */
  heading: 'h2' | 'h3';
  headingId?: string;
  headingRef?: Ref<HTMLHeadingElement>;
}

/** What to do about payments taken in person. */
export function SalesRecordAdvice({ heading: Heading, headingId, headingRef }: SalesRecordAdviceProps) {
  const optOut = canStillOptOut(todayIso());
  return (
    <>
      <Heading className="card__title" id={headingId} ref={headingRef} tabIndex={-1}>
        Platby na místě patří do EET
      </Heading>
      <p>
        Každou hotovost a při osobním setkání i kartu nebo QR platbu zaeviduj nejpozději, když ti zákazník platí. Jde to
        zdarma ve státní aplikaci MOJE eet, Invoo úřadu nic neposílá.
      </p>
      <p className="sales-record__links">
        <OutsideLink href={MOJE_EET_URL} label="Jak začít s MOJE eet" />
        <OutsideLink href={WHO_URL} label="Koho se EET týká a kdo má výjimku" />
      </p>
      <p className="field__hint">Fakturu, kterou ti někdo zaplatí převodem z domova, evidovat nemusíš.</p>
      <p>
        S příplatkem EET OFF k paušální dani evidovat nemusíš.
        {optOut
          ? ' Jsi v prvním pásmu a máš příjmy do milionu ročně? Oznam ho finančnímu úřadu do 11. ledna 2027, později to pro letošek nejde.'
          : null}
      </p>
      {optOut ? (
        <p className="sales-record__links">
          <OutsideLink href={EET_OFF_URL} label="Jak na EET OFF" />
        </p>
      ) : null}
    </>
  );
}
