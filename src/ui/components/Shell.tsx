import { useCallback, useRef, useState, type ReactNode } from 'react';
import { readBackupSnooze } from '../backupSnooze';
import { browserStorage } from '../browserStorage';
import { LIST_TOOLS_FROM } from '../invoiceListView';
import { useStore } from '../StoreProvider';
import { useFocusOnNewPage } from '../useFocusOnNewPage';
import { useLinkedFile } from '../linkedFileContext';
import { toHash, type Route } from '../router';
import { BackupReminder } from './BackupReminder';
import { IconList, IconPlus, IconSettings, IconShield } from './Icons';
import { LinkedFileNotice } from './LinkedFileNotice';
import { Logo } from './Logo';
import { PrivacyNote } from './PrivacyNote';
import { StorageNotice } from './StorageNotice';

interface ShellProps {
  route: Route;
  children: ReactNode;
}

/** The app frame. The sky behind it takes the colour the page sets (useTone). */
export function Shell({ route, children }: ShellProps) {
  const inApp = route.name !== 'uvod';
  const editing = route.name === 'nova' || route.name === 'upravit';
  const { place, drive, link } = useLinkedFile();
  const onDrive = place === 'drive';
  const documents = useStore().data.invoices.length;
  // Held here: a snooze the browser refused to store lasts for the visit, wherever the banner stands.
  const [snoozedOn, setSnoozedOn] = useState(() => readBackupSnooze(browserStorage().storage));
  const main = useRef<HTMLElement>(null);
  const focusMain = useCallback(() => main.current?.focus({ preventScroll: true }), []);
  useFocusOnNewPage(main, 'id' in route ? `${route.name}-${route.id}` : route.name);
  const current = (...names: Route['name'][]) => (names.includes(route.name) ? 'page' : undefined);
  const invoicePages: Route['name'][] = ['faktury', 'prehledy', 'faktura', 'dobropis'];
  const kind = `${inApp ? ' shell--app' : ''}${editing ? ' shell--editor' : ''}${route.name === 'nastaveni' ? ' shell--settings' : ''}${route.name === 'faktury' ? ' shell--list' : ''}${link.kind === 'conflict' ? ' shell--asking' : ''}`;

  // Under a short list, so that the banner does not push its only invoice off a phone screen.
  const below = route.name === 'faktury' && documents > 0 && documents < LIST_TOOLS_FROM;
  const reminder = inApp ? <BackupReminder snoozedOn={snoozedOn} onSnooze={setSnoozedOn} onClose={focusMain} /> : null;

  return (
    <div className={`shell${kind}`}>
      <div className="shell__sky" aria-hidden="true" />
      <header className="header">
        <div className="container header__in">
          <a className="header__logo" href={toHash({ name: 'uvod' })} aria-label="Invoo, úvodní stránka">
            <Logo mood="follow" />
          </a>
          <nav className="nav" aria-label="Hlavní navigace">
            <a
              className="local-pill"
              href={toHash({ name: 'nastaveni' })}
              title={
                onDrive
                  ? 'Data jsou v tomhle prohlížeči a na tvém Google Disku.'
                  : 'Data jsou v tomhle prohlížeči, případně v souboru, který si připojíš.'
              }
            >
              <IconShield size={18} />
              {onDrive ? 'Data u tebe a na Disku' : 'Data jen u tebe'}
            </a>
            <a className="nav__link" href={toHash({ name: 'faktury' })} aria-current={current(...invoicePages)}>
              Faktury
            </a>
            <a className="nav__link" href={toHash({ name: 'nastaveni' })} aria-current={current('nastaveni')}>
              Nastavení
            </a>
            {route.name === 'nova' ? null : (
              <a className="btn btn--new btn--sm" href={toHash({ name: 'nova' })}>
                <IconPlus size={18} />
                Nová faktura
              </a>
            )}
          </nav>
        </div>
      </header>

      <div className="notices">
        <StorageNotice />
        <LinkedFileNotice onClose={focusMain} />
        {below ? null : reminder}
      </div>

      <main className="main" ref={main} tabIndex={-1}>
        {children}
      </main>

      {below ? reminder : null}

      {editing ? null : (
        <footer className="footer">
          <div className="container footer__in">
            <Logo size={30} />
            <p>Faktury s QR platbou. Zdarma, bez registrace, s daty {drive ? 'u tebe' : 'jen u tebe'}.</p>
            <p className="footer__note">
              <PrivacyNote />
            </p>
          </div>
        </footer>
      )}

      {inApp && !editing ? (
        <nav className="tabbar" aria-label="Aplikace">
          <a href={toHash({ name: 'faktury' })} aria-current={current(...invoicePages)}>
            <IconList size={22} />
            Faktury
          </a>
          <a className="tabbar__new" href={toHash({ name: 'nova' })}>
            <span>
              <IconPlus size={26} />
            </span>
            Nová
          </a>
          <a href={toHash({ name: 'nastaveni' })} aria-current={current('nastaveni')}>
            <IconSettings size={22} />
            Nastavení
          </a>
        </nav>
      ) : null}
    </div>
  );
}
