import { toHash } from '../router';
import { useTone } from '../useTone';
import { Eyes } from './Eyes';

export function NotFound() {
  useTone('calm');
  return (
    <div className="container">
      <div className="empty">
        <Eyes size={88} mood="follow" variant="outline" blink />
        <h1>Tuhle fakturu jsem nenašel</h1>
        <p>Možná byla vystavená v jiném prohlížeči nebo smazaná. Podívej se do přehledu.</p>
        <a className="btn btn--primary" href={toHash({ name: 'faktury' })}>
          Zpět na faktury
        </a>
      </div>
    </div>
  );
}
