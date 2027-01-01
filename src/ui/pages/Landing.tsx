import { useEffect, useMemo, useRef, useState, type FormEvent, type MouseEvent } from 'react';
import { flushSync } from 'react-dom';
import { addDays } from '../../domain/dates';
import type { Invoice } from '../../domain/invoice';
import { parseItemPrice } from '../../domain/itemInput';
import { LIMITS } from '../../domain/limits';
import { createBlankInvoice } from '../../domain/newInvoice';
import { hasSentence, isEmptySentence, withSentence, type Sentence } from '../../domain/sentenceDraft';
import { emptyProfile, savedProfile } from '../../domain/supplierProfile';
import { newRowId, todayIso } from '../clock';
import { Clouds } from '../components/Clouds';
import { DecimalInput } from '../components/DecimalInput';
import { DrivePrivacyLink } from '../components/DrivePrivacyLink';
import { DriveReturning } from '../components/DriveReturning';
import { FactPicture, type Fact } from '../components/FactPicture';
import { Grow } from '../components/Grow';
import { Plane } from '../components/Plane';
import { Story } from '../components/Story';
import { writeEmptyPrices } from '../emptyPrices';
import { useLinkedFile, useLoadHold } from '../linkedFileContext';
import { previewInvoice } from '../previewInvoice';
import { NEW_INVOICE_DRAFT, raisedInvoices } from '../raisedInvoices';
import { navigate, toHash } from '../router';
import { priceText } from '../sayText';
import { useStore } from '../StoreProvider';
import { useDocumentTitle } from '../useDocumentTitle';
import { readUnsent, writeUnsent } from '../unsentSentence';
import { useTone } from '../useTone';

const FACTS: { picture: Fact; title: string; text: string }[] = [
  {
    picture: 'qr',
    title: 'QR platba na každé faktuře',
    text: 'Zákazník ji naskenuje v aplikaci své banky. Účet, částka i variabilní symbol se vyplní samy.',
  },
  {
    picture: 'vat',
    title: 'Plátci i neplátci DPH',
    text: 'Zvolíš to jednou v nastavení. Sazby, základ i daň pak Invoo počítá za tebe.',
  },
  {
    picture: 'ico',
    title: 'Vyplnění podle IČO',
    text: 'Stačí osm číslic. Název a adresu firmy doplní veřejný registr.',
  },
  {
    picture: 'reminder',
    title: 'Připomínka bez trapného psaní',
    text: 'Když se platba zpozdí, čeká na tebe hotový zdvořilý text. Jen ho pošleš.',
  },
];

const FAQ: { q: string; a: string; withDrive?: string }[] = [
  {
    q: 'Je Invoo opravdu zdarma?',
    a: 'Ano. Vystavování faktur, QR platba i záloha dat jsou zdarma a bez registrace.',
  },
  {
    q: 'Kde jsou moje faktury uložené?',
    a: 'V prohlížeči na tvém zařízení, a když chceš, i v souboru, který si připojíš v nastavení. Invoo faktury nikam neposílá. Když si vyžádáš údaje z ARES, odejde do tohoto registru zadané IČO a nic jiného.',
    withDrive:
      'V prohlížeči na tvém zařízení. Když si v nastavení připojíš svůj Google Disk, ukládají se i tam, do tvého účtu u Googlu, a nikam jinam. Invoo žádný vlastní server nemá. Když si vyžádáš údaje z ARES, odejde do tohoto registru zadané IČO a nic jiného.',
  },
  {
    q: 'Co když změním počítač nebo prohlížeč?',
    a: 'Stáhni si v nastavení zálohu do souboru a v novém prohlížeči ji obnov. V Chromu a Edgi na počítači si můžeš připojit soubor ve složce synchronizované s cloudem a data se přenášejí sama. Stejně se chráníš i pro případ, že si smažeš data prohlížeče.',
    withDrive:
      'Připoj si v nastavení Google Disk. Na novém počítači nebo v telefonu se pak přihlásíš ke stejnému účtu Google a faktury se načtou samy. Stejně se chráníš i pro případ, že si smažeš data prohlížeče. Kdo Google nechce, stáhne si v nastavení zálohu do souboru a v novém prohlížeči ji obnoví.',
  },
  {
    q: 'Jsem plátce DPH. Poradí si s tím?',
    a: 'Ano. V nastavení zvolíš, že jsi plátce, a na faktuře budou sazby, rozpis daně i datum zdanitelného plnění.',
  },
];

// An invented supplier with the public sample account. The sheet's QR code holds a sentence, the flat invoice has none.
const SAMPLE = {
  ...emptyProfile(),
  party: { name: 'Eliška Smyšlená', street: 'Náhledová 7', city: 'Praha 3', zip: '130 00', ico: '', dic: '' },
  accountPrefix: '19',
  accountNumber: '2000145399',
  bankCode: '0800',
};
/** On the landing page a price of 0 is one nobody wrote. */
const writtenPrice = (cents: number) => (cents === 0 ? '' : priceText(cents));

const EXAMPLE: Sentence = {
  customer: 'Kavárna Smyšlenka',
  description: 'Návrh letní nabídky',
  unitPriceCents: 850_000,
};

/** What was written and not yet turned into a draft: another page, back or a reload does not lose it. */
let unsent: Sentence = { customer: '', description: '', unitPriceCents: 0 };

export function Landing() {
  const { data, loadDraft, saveDraft } = useStore();
  const hasInvoices = data.invoices.length > 0;
  const vatPayer = savedProfile(data)?.vatPayer ?? false;
  const [sentence, setSentence] = useState(() => readUnsent() ?? unsent);
  /** The customer of the stored draft the user is asked about, null while nothing is asked. */
  const [asked, setAsked] = useState<string | null>(null);
  const form = useRef<HTMLFormElement>(null);
  const question = useRef<HTMLDivElement>(null);
  const offered = useLinkedFile().drive !== null;
  /** A price left in its field that cannot be read: typed text which never reaches the sentence. */
  const [unread, setUnread] = useState(false);
  useDocumentTitle('');
  // The way back from Google leads to the list: a sentence not yet sent, and its question, must not be left for it.
  useLoadHold(!isEmptySentence(sentence) || unread || asked !== null);
  useTone('pending');
  useEffect(() => {
    unsent = sentence;
    writeUnsent(sentence);
  }, [sentence]);

  // The sheet beside the sentence shows an example until its place is taken by what the user writes.
  const typed = !isEmptySentence(sentence);
  const invoice = useMemo<Invoice>(() => {
    const base = previewInvoice(SAMPLE, todayIso());
    const shown = isEmptySentence(sentence) ? EXAMPLE : sentence;
    const [first] = base.items;
    const example = shown === EXAMPLE;
    return {
      ...base,
      dueDate: addDays(base.issueDate, 14),
      customer: {
        ...base.customer,
        name: shown.customer,
        street: example ? 'Vymyšlená 3' : '',
        zip: example ? '110 00' : '',
        city: example ? 'Praha' : '',
      },
      items: first
        ? [
            {
              ...first,
              quantity: '1',
              unit: 'ks',
              description: shown.description,
              unitPriceCents: shown.unitPriceCents,
            },
          ]
        : [],
    };
  }, [sentence]);

  const change = (changes: Partial<Sentence>) => setSentence((before) => ({ ...before, ...changes }));

  /** Writes the sentence into the draft and opens it; nothing the user has written in either place is dropped. */
  const openWith = (draft: Invoice) => {
    const written = withSentence(draft, sentence, data.customers);
    saveDraft(written);
    const [first] = written.items;
    writeEmptyPrices(first && sentence.unitPriceCents === 0 ? [first.id] : []);
    unsent = { customer: '', description: '', unitPriceCents: 0 };
    writeUnsent(unsent);
    navigate({ name: 'nova' });
  };
  const blankDraft = () => {
    // The mark of raised VAT rates belongs to the draft that is being replaced.
    raisedInvoices.delete(NEW_INVOICE_DRAFT);
    return createBlankInvoice(data, todayIso(), newRowId);
  };

  const start = () => {
    const unreadable = form.current?.querySelector<HTMLElement>('[data-invalid-number]');
    if (unreadable) {
      unreadable.focus();
      return;
    }
    if (!typed) {
      navigate({ name: 'nova' });
      return;
    }
    const draft = loadDraft();
    if (draft && hasSentence(draft)) {
      flushSync(() => setAsked(draft.customer.name.trim()));
      question.current?.focus();
      return;
    }
    openWith(draft ?? blankDraft());
  };

  const submit = (event: FormEvent) => {
    event.preventDefault();
    start();
  };
  // The closing call leads to the same place through the form, which also keeps a price it cannot read.
  const startFromBelow = (event: MouseEvent) => {
    // A click that opens another tab or window is the browser's.
    if (event.ctrlKey || event.metaKey || event.shiftKey) return;
    event.preventDefault();
    start();
  };

  const opening = (
    <div className="hero">
      <h1>Napiš jednu větu. Faktura je hotová.</h1>
      <form
        className="hero__say"
        ref={form}
        onSubmit={submit}
        onBlur={(event) => setUnread(event.currentTarget.querySelector('[data-invalid-number]') !== null)}
        noValidate
      >
        <p className="say say--card">
          <span className="say__word">Fakturuju </span>
          <Grow text={sentence.customer || 'komu'}>
            <input
              className="input"
              aria-label="Komu fakturuješ"
              placeholder="komu"
              autoComplete="off"
              maxLength={LIMITS.text}
              value={sentence.customer}
              onChange={(event) => change({ customer: event.target.value })}
            />
          </Grow>{' '}
          <span className="say__keep">
            <Grow text={writtenPrice(sentence.unitPriceCents) || 'kolik'}>
              <DecimalInput
                id="hero-price"
                aria-label={vatPayer ? 'Kolik korun bez DPH' : 'Kolik korun'}
                placeholder="kolik"
                value={sentence.unitPriceCents}
                format={writtenPrice}
                parse={(text) => (text.trim() === '' ? 0 : parseItemPrice(text))}
                onCommit={(unitPriceCents) => change({ unitPriceCents })}
                invalidHint="Napiš částku číslem, třeba 8 500."
              />
            </Grow>
            <span className="say__word"> Kč{vatPayer ? ' bez DPH' : ''}</span>
          </span>
          <span className="say__word"> za </span>
          <Grow text={sentence.description || 'co'}>
            <input
              className="input"
              aria-label="Za co fakturuješ"
              placeholder="co"
              autoComplete="off"
              maxLength={LIMITS.text}
              value={sentence.description}
              onChange={(event) => change({ description: event.target.value })}
            />
          </Grow>
        </p>
        <div className="hero__actions">
          <button type="submit" className="btn btn--primary btn--lg">
            {typed ? 'Dokončit fakturu' : 'Vystavit fakturu'}
          </button>
          {hasInvoices ? (
            <a className="btn btn--light btn--lg" href={toHash({ name: 'faktury' })}>
              Moje faktury
            </a>
          ) : null}
        </div>
        {asked !== null && typed ? (
          <div className="hero__ask" ref={question} tabIndex={-1} role="group" aria-labelledby="hero-ask">
            <p id="hero-ask">
              {/* A company name often ends with its own full stop ("s.r.o."). */}
              Máš rozepsanou fakturu{asked ? ` pro ${asked.replace(/\.$/, '')}` : ''}. Co s ní?
            </p>
            <div className="hero__ask-actions">
              <button type="button" className="btn btn--light" onClick={() => navigate({ name: 'nova' })}>
                Otevřít rozepsanou
              </button>
              <button type="button" className="btn btn--outline" onClick={() => openWith(blankDraft())}>
                Zahodit ji a začít touhle větou
              </button>
            </div>
          </div>
        ) : null}
      </form>
      <DriveReturning />
      <p className="hero__points">
        Zdarma a bez registrace. Faktury zůstávají {offered ? 'u tebe' : 'v tvém prohlížeči'} a Invoo pohlídá, co je po
        splatnosti.
      </p>
    </div>
  );

  return (
    <div className="landing">
      <Story invoice={invoice} opening={opening} />

      <section className="facts" aria-labelledby="facts-title">
        <div className="container">
          <h2 id="facts-title">Na drobnosti myslí za tebe</h2>
          <ul className="facts__list">
            {FACTS.map((fact) => (
              <li key={fact.title}>
                <div>
                  <h3>{fact.title}</h3>
                  <p>{fact.text}</p>
                </div>
                <FactPicture fact={fact.picture} />
              </li>
            ))}
          </ul>
        </div>
      </section>

      {/* Where Google Drive can be connected every sentence here must stay true with it connected. */}
      <section className="night" aria-labelledby="night-title">
        <div className="container night__in">
          <div className="lids" aria-hidden="true">
            <i />
            <i />
          </div>
          <h2 id="night-title">
            {offered ? 'Tvoje faktury k\u00a0nám nikdy nejdou.' : 'Splatnost hlídáme. Do faktur ti nekoukáme.'}
          </h2>
          <ul className="night__points">
            <li>
              <strong>{offered ? 'Data u tebe' : 'Data jen u tebe'}</strong>
              {offered
                ? 'Faktury, odběratelé i tvoje údaje zůstávají v prohlížeči na tvém zařízení. Když si připojíš svůj Google Disk, ukládají se i tam a nikam jinam.'
                : 'Faktury, odběratelé i tvoje údaje zůstávají v prohlížeči na tvém zařízení, případně v souboru, který si připojíš.'}
            </li>
            <li>
              <strong>{offered ? 'Do ARES odejde jen IČO' : 'Ven odchází jen IČO'}</strong>A to jen tehdy, když si
              vyžádáš údaje z veřejného registru firem (ARES).
            </li>
            <li>
              <strong>Zálohu máš na jedno kliknutí</strong>
              Kdyby se ti prohlížeč vymazal, vrátíš si z ní všechno zpátky.
              {offered ? ' Stejně tak z Google Disku, když si ho připojíš.' : ''}
            </li>
          </ul>
          {offered ? <DrivePrivacyLink text="Soukromí: co se kam posílá" /> : null}
        </div>
        <Clouds />
      </section>

      <section className="faq container" aria-labelledby="faq-title">
        <h2 id="faq-title">Na co se lidé ptají</h2>
        <div className="faq__list">
          {FAQ.map((item) => (
            <details key={item.q}>
              <summary>{item.q}</summary>
              <p>{(offered && item.withDrive) || item.a}</p>
            </details>
          ))}
        </div>
      </section>

      <section className="cta">
        <div className="container cta__in">
          <h2>První faktura může odletět ještě dnes</h2>
          <a className="btn btn--primary btn--lg" href={toHash({ name: 'nova' })} onClick={startFromBelow}>
            Vystavit fakturu
          </a>
          <Plane size={190} className="cta__plane" />
        </div>
        <Clouds />
      </section>
    </div>
  );
}
