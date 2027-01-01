# Stará adresa a přenos faktur

Invoo dřív běželo na `https://terrio-cz.github.io/Invoo/`, teď je na `https://invoo.cz/`. Faktury leží v prohlížeči u
adresy, kde vznikly, a na novou samy nepřejdou. Na staré adrese proto zůstane stránka **Invoo se přestěhovalo na
invoo.cz** s jedním tlačítkem, které je přenese. Na staré adrese se nic nemaže a přes žádný server nic neprochází.

## Zveřejnění stránky

Pořadí je důležité. Repozitář se nahrává dřív, než se přejmenuje ten s aplikací, aby stará adresa nebyla ani chvíli
prázdná.

1. Otevři <https://invoo.cz/prenos.html>. Musí se ukázat **Přenos faktur na invoo.cz** bez varování prohlížeče. Když se
   neukáže, dál nepokračuj. Na tlačítko **Přenést ze staré adresy** tam zatím **neklikej** a odkaz na starou adresu nikomu
   neposílej: dokud na ní stránka není, prohlížeč si zapamatuje přesměrování a příště ji už nemusí ukázat.
2. U vývojáře si vyžádej složku `Invoo` (vznikne příkazem `pnpm build:old-address` v `dist-old-address/`).
3. Na GitHubu založ v organizaci `Terrio-cz` nový **veřejný** repozitář s názvem `terrio-cz.github.io`.
4. Nahraj do něj celou složku `Invoo` (**Add file**, **Upload files**, složku přetáhni do okna, **Commit changes**).
   V repozitáři pak musí být `Invoo/index.html` a `Invoo/sw.js`.
5. V tomhle novém repozitáři otevři **Settings**, **Pages**. **Source**: **Deploy from a branch**, **Branch**: `main` a
   `/ (root)`, **Save**. Pole **Custom domain** nech **prázdné**, jinak by se přesměrovaly všechny projekty organizace.
6. Teprve teď přejmenuj repozitář s aplikací z `Invoo` na `Invoo-app` (**Settings**, **General**, **Repository name**,
   **Rename**). Nový repozitář s názvem `Invoo` už nikdy nezakládej, obsadil by starou adresu.
7. Počkej asi 10 minut, otevři **nové soukromé (anonymní) okno** a v něm zkontroluj obě adresy:
   - <https://invoo.cz/> otevře aplikaci jako dřív,
   - <https://terrio-cz.github.io/Invoo/sw.js> ukáže text programu a adresa nahoře se **nezmění**. Když tě přesměruje
     na invoo.cz nebo ukáže chybu 404, stránka zveřejněná není.

   Samotnou adresu `https://terrio-cz.github.io/Invoo/` takhle nezkoušej: kde nejsou žádné faktury, přejde na invoo.cz
   vždycky, i když je všechno v pořádku.

   Když něco z toho nefunguje, přejmenuj repozitář s aplikací zpátky na `Invoo` a dej vědět vývojáři.

8. Stránku i její `sw.js` tam nech napořád. Bez nich by prohlížeče, které mají starou aplikaci uloženou, zůstaly u ní.

Odkaz pro lidi, kteří mají faktury na staré adrese: `https://invoo.cz/prenos.html`. Tlačítko na té stránce pokaždé otevře
starou adresu s jiným číslem na konci (`?prenos=…`), takže nevadí, když si prohlížeč pamatuje dřívější přesměrování.

## Co uvidí uživatel

- Kdo má starou aplikaci otevřenou, tomu se nic samo nepřepne. Ukáže se obvyklá hláška **Nová verze** a stránka se změní
  až po kliknutí. Kdo ji má zavřenou, uvidí novou stránku při některém z dalších otevření, i bez připojení.
- **Přenést faktury na invoo.cz** otevře nové okno, ve kterém se faktury přidají a napíše se výsledek. Opakovaný přenos
  nic nezdvojí. Zůstane-li na staré adrese rozepsaná faktura, napíšou to obě okna.
- Když se okno neotevře, stáhne si zálohu a vybere ji na <https://invoo.cz/prenos.html>. Tam se přidá k fakturám, které
  na invoo.cz už jsou. **Obnovit ze souboru** v Nastavení by je naopak nahradilo.
- Google Disk ani připojený soubor se nepřenáší, na invoo.cz je potřeba je připojit znovu.

## Pro vývojáře

- Stránka: `old-address/index.html` a `src/move/oldAddressPage.ts`, příjem: `prenos.html` a `src/move/receivePage.ts`.
  `pnpm build:old-address` staví první z nich zvlášť, na invoo.cz se nedostane. Její service worker je stejný
  `src/pwa/sw.ts` jako u aplikace, takže nahradí ten starý.
- Okna si posílají zprávy `{ type: 'invoo.transfer', version: 1, step }` (`src/move/transferMessage.ts`), vždy jen mezi
  přesně těmihle dvěma adresami:
  - `ready`: invoo.cz čeká na data,
  - `data`: stará adresa pošle `texts` (uložené texty dat a konceptu, jak jsou) a `linked` (byl připojený soubor nebo
    Disk). Povolení ke Google Disku se neposílá nikdy. Dohromady nejvýš 10 MB,
  - `result`: invoo.cz odpoví `outcome` (`stored` nebo `refused`) a u uložených dat `left`, co zůstalo jen na staré adrese
    (`nothing` nebo `draft`, rozepsaná faktura). Čemu stará stránka nerozumí, u toho pošle uživatele do druhého okna;
    neznámá pole přeskočí.
- Stará stránka se nahrává ručně a může zůstat roky beze změny. invoo.cz proto musí verzi 1 číst pořád a všechno čtení,
  převody starších dat i slučování dělá samo.
- Slučování (`src/storage/mergeAppData.ts`): co je na invoo.cz, se nemění.
  - Ztratit fakturu je horší než ji mít dvakrát: co není jisté, se přidá.
  - Stejné číslo, datum vystavení i odběratel je tatáž faktura. Při společném řádku vytvořeném v Invoo stačí i jen datum,
    nebo jen odběratel. Při jiném obsahu zůstane ta z invoo.cz a výsledek ji vyjmenuje.
  - Stejné číslo u jiné faktury: přenesená se přidá jako `2026-09-001 (stará adresa)`, variabilní symbol se nemění.
  - Dřív přenesená faktura se pozná i po změně čísla: podle náhodných id řádků, které nemá žádná třetí faktura, a
    u importované nebo převedené (ta je nemá) podle stejného obsahu a id, které vzniklo z původního čísla. Variabilní
    symbol se přitom smí lišit, jen když na obou stranách odpovídá číslu faktury.
  - Údaje dodavatele, odběratelé a položky z invoo.cz mají přednost, chybějící se doplní.
  - Nevejde-li se výsledek do prohlížeče nebo do limitů, neuloží se nic.
