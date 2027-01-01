import { useCallback, useRef, type ReactNode } from 'react';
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

/** The app frame: header, content, footer and the bottom bar on mobile. */
export function Shell({ route, children }: ShellProps) {
  const inApp = route.name !== 'uvod';
  const { place, drive } = useLinkedFile();
  const onDrive = place === 'drive';
  const main = useRef<HTMLElement>(null);
  const focusMain = useCallback(() => main.current?.focus({ preventScroll: true }), []);
  const current = (...names: Route['name'][]) => (names.includes(route.name) ? 'page' : undefined);

  return (
    <div className={`shell${inApp ? ' shell--app' : ''}`}>
      <header className="header">
        <div className="container header__in">
          <a className="header__logo" href={toHash({ name: 'uvod' })} aria-label="Invoo, úvodní stránka">
            <Logo mood="follow" />
          </a>
          <nav className="nav" aria-label="Hlavní navigace">
            <a className="nav__link" href={toHash({ name: 'faktury' })} aria-current={current('faktury', 'faktura')}>
              Faktury
            </a>
            <a className="nav__link" href={toHash({ name: 'nastaveni' })} aria-current={current('nastaveni')}>
              Nastavení
            </a>
            <a
              className="local-pill"
              href={toHash({ name: 'nastaveni' })}
              title={
                onDrive
                  ? 'Data jsou v tomhle prohlížeči a na tvém Google Disku.'
                  : 'Data jsou v tomhle prohlížeči, případně v souboru, který si připojíš.'
              }
            >
              <IconShield size={16} />
              {onDrive ? 'Data u tebe a na Disku' : 'Data jen u tebe'}
            </a>
            <a className="btn btn--primary btn--sm" href={toHash({ name: 'nova' })}>
              <IconPlus size={18} />
              Nová faktura
            </a>
          </nav>
        </div>
      </header>

      <StorageNotice />
      <LinkedFileNotice onClose={focusMain} />
      <BackupReminder hidden={!inApp} onClose={focusMain} />

      <main className="main" ref={main} tabIndex={-1}>
        {children}
      </main>

      <footer className="footer">
        <div className="container footer__in">
          <Logo size={24} />
          <p>Faktury s QR platbou. Zdarma, bez registrace, s daty {drive ? 'u tebe' : 'jen u tebe'}.</p>
          <p className="footer__note">
            <PrivacyNote />
          </p>
        </div>
      </footer>

      {inApp ? (
        <nav className="tabbar" aria-label="Aplikace">
          <a href={toHash({ name: 'faktury' })} aria-current={current('faktury', 'faktura')}>
            <IconList />
            Faktury
          </a>
          <a href={toHash({ name: 'nova' })} aria-current={current('nova', 'upravit')}>
            <IconPlus />
            Nová
          </a>
          <a href={toHash({ name: 'nastaveni' })} aria-current={current('nastaveni')}>
            <IconSettings />
            Nastavení
          </a>
        </nav>
      ) : null}
    </div>
  );
}
