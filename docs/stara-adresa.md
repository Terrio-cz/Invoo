# Stará adresa a přenos faktur

Invoo dřív běželo na `https://terrio-cz.github.io/Invoo/`, teď je na `https://invoo.cz/`. Faktury leží v prohlížeči u
adresy, kde vznikly, a na novou samy nepřejdou. Na staré adrese proto zůstane stránka **Invoo se přestěhovalo na
invoo.cz** s jedním tlačítkem, které je přenese. Na staré adrese se nic nemaže a přes žádný server nic neprochází.

## Zveřejnění stránky

Udělej kroky 1 až 7 hned po nasazení nové verze na invoo.cz, všechny v jeden den. Aplikace už na přenos odkazuje, ale
dokud nepřejmenuješ repozitář v kroku 6, tlačítko **Přenést ze staré adresy** vrátí člověka bez vysvětlení zpátky na
invoo.cz.

Pořadí je důležité. Nový repozitář se naplní dřív, než se přejmenuje ten s aplikací, aby stará adresa nebyla ani chvíli
prázdná.

1. Otevři <https://invoo.cz/prenos.html>. Musí se ukázat **Přenos faktur na invoo.cz** bez varování prohlížeče. Když se
   neukáže, dál nepokračuj. Na tlačítko **Přenést ze staré adresy** tam zatím **neklikej** a odkaz na starou adresu nikomu
   neposílej: dokud na ní stránka není, prohlížeč si zapamatuje přesměrování a příště ji už nemusí ukázat.
2. U vývojáře si vyžádej složku `Invoo` (vznikne příkazem `pnpm build:old-address` v `dist-old-address/`) a zapiš si,
   ze kterého commitu ji sestavil. Podle něj se později pozná, co přesně na staré adrese běží. Přijde-li složka zabalená
   jako `.zip`, nejdřív ji rozbal (ve Windows pravým tlačítkem na soubor a **Extrahovat vše**).
3. Na GitHubu založ v organizaci `Terrio-cz` nový **veřejný** repozitář s názvem `terrio-cz.github.io`. Při zakládání
   zaškrtni **Add a README file**, jinak bude repozitář prázdný a tlačítko z dalšího kroku v něm nebude.
4. V novém repozitáři klikni na **Add file**, **Upload files**, přetáhni do okna celou složku `Invoo` (složku samotnou,
   ne jen soubory z ní) a klikni na **Commit changes**. V repozitáři pak musí být `Invoo/index.html` a `Invoo/sw.js`.
5. Pořád v novém repozitáři otevři **Settings**, **Pages**. **Source**: **Deploy from a branch**, **Branch**: `main` a
   `/ (root)`, **Save**. Pole **Custom domain** nech **prázdné**, jinak by se přesměrovaly všechny projekty organizace.
6. Teprve teď otevři repozitář s aplikací (`Terrio-cz/Invoo`) a přejmenuj ho na `Invoo-app` (**Settings**, **General**,
   **Repository name**, **Rename**). Nový repozitář s názvem `Invoo` už nikdy nezakládej, obsadil by starou adresu.
7. Počkej asi 10 minut, otevři **nové soukromé (anonymní) okno** a v něm zkontroluj obě adresy:
   - <https://invoo.cz/> otevře aplikaci jako dřív,
   - <https://terrio-cz.github.io/Invoo/sw.js> ukáže text programu a adresa nahoře se **nezmění**. Když tě přesměruje
     na invoo.cz nebo ukáže chybu 404, stránka zveřejněná není.

   Samotnou adresu `https://terrio-cz.github.io/Invoo/` takhle nezkoušej: kde nejsou žádné faktury, přejde na invoo.cz
   vždycky, i když je všechno v pořádku.

   Když něco z toho nefunguje, přejmenuj repozitář s aplikací zpátky na `Invoo` a dej vědět vývojáři.

8. Stránku i její `sw.js` tam nech napořád. Bez nich by prohlížeče, které mají starou aplikaci uloženou, zůstaly u ní.
9. Hned po zveřejnění, dřív než odkaz pošleš dalším lidem, vyzkoušej přenos tam, kde ho testy neumí ověřit: z ikony na
   ploše iPhonu, z nainstalované aplikace na Androidu, v Safari a ve Firefoxu. První nahrání ber jako zkoušku.

Stránku jde později opravit: nahraj do repozitáře `terrio-cz.github.io` nově sestavenou složku `Invoo` přes tu starou a
zapiš si nový commit. Prohlížeč, který ji už má uloženou, ukáže opravenou, jakmile se zavřou všechna její okna.

Dokud je stránka zveřejněná, nesmíš se vzdát domény `invoo.cz`: stránka po kliknutí posílá faktury tomu, kdo tu doménu
drží. Kdyby se jí Invoo někdy vzdávalo, nejdřív stáhni složku `Invoo` ze staré adresy.

Odkaz pro lidi, kteří mají faktury na staré adrese: `https://invoo.cz/prenos.html`. Tlačítko na té stránce pokaždé otevře
starou adresu s jiným číslem na konci (`?prenos=…`), takže nevadí, když si prohlížeč pamatuje dřívější přesměrování.

## Co uvidí uživatel

- Kdo má starou aplikaci otevřenou, tomu se nic samo nepřepne. Ukáže se obvyklá hláška **Nová verze** a stránka se změní
  až po kliknutí. Kdo ji má zavřenou, uvidí novou stránku při některém z dalších otevření, i bez připojení.
- **Přenést faktury na invoo.cz** otevře nové okno, ve kterém se faktury přidají a napíše se výsledek. Opakovaný přenos
  nic nezdvojí: stránka `prenos.html` si v prohlížeči pamatuje, které faktury už přenesla. Ukládá si k tomu krátký
  otisk každé faktury a její id, které vzniká z čísla faktury (třeba `2026-07-001`); nic dalšího z faktur. Nikam se to
  neposílá a není to v záloze ani na Google Disku.
- Zůstane-li něco jen na staré adrese, stará stránka neřekne **Hotovo** ani neporadí odebrat starou ikonu. Platí to pro
  rozepsanou fakturu a pro fakturu, která je na invoo.cz v jiné podobě, bez označení ze staré adresy (zaplacená,
  odeslaná, připomenutá) nebo bez loga, na které už nebylo místo: to napíšou obě okna. Platí to i pro **Další uložená
  data**, která stará stránka nabízí ke stažení: o těch ví jen ona, okno invoo.cz je nezmíní a napíše **Hotovo**.
- Neozve-li se invoo.cz do půl minuty po odeslání dat, stará stránka přestane psát **Přenáším faktury** a pošle uživatele
  podívat se do druhého okna; pozdější odpověď ještě přijme. Selže-li stránka `prenos.html` chybou, napíše to a staré
  adrese odpoví, že výsledek není známý.
- Když se okno neotevře, stáhne si zálohu a vybere ji na <https://invoo.cz/prenos.html>. Tam se přidá k fakturám, které
  na invoo.cz už jsou. **Vrátit data ze zálohy** v Nastavení by je naopak nahradilo.
- Google Disk ani připojený soubor se nepřenáší, na invoo.cz je potřeba je připojit znovu.

## Pro vývojáře

- Odkaz na `prenos.html` (`src/ui/components/OldAddressLink.tsx`) je v aplikaci na úvodní stránce (jen dokud nejsou
  faktury ani uložené údaje dodavatele), v prázdném přehledu faktur a v Nastavení u dat.
- Obě stránky berou barvy, písma a zaoblení z `src/ui/styles/tokens.css`. Složka pro starou adresu si písma nese s
  sebou i s licencemi (`licenses/OFL-*.txt`), proto ji nahrávej celou.
- Stránka: `old-address/index.html` a `src/move/oldAddressPage.ts`, příjem: `prenos.html` a `src/move/receivePage.ts`.
  `pnpm build:old-address` staví první z nich zvlášť, na invoo.cz se nedostane. Její service worker je stejný
  `src/pwa/sw.ts` jako u aplikace, takže nahradí ten starý.
- Okna si posílají zprávy `{ type: 'invoo.transfer', version: 1, step }` (`src/move/transferMessage.ts`), vždy jen mezi
  přesně těmihle dvěma adresami:
  - `ready`: invoo.cz čeká na data,
  - `data`: stará adresa pošle `texts` (uložené texty dat a konceptu, jak jsou) a `linked` (byl připojený soubor nebo
    Disk). Povolení ke Google Disku se neposílá nikdy. Dohromady nejvýš 10 MB,
  - `result`: invoo.cz odpoví `outcome` (`stored` nebo `refused`) a u uložených dat `left`, seznam toho, co zůstalo jen
    na staré adrese: `draft` (rozepsaná faktura) a `versions` (faktury, které jsou na invoo.cz v jiné podobě, bez
    označení ze staré adresy nebo bez loga). Prázdný seznam znamená, že nezůstalo nic. Když `left` chybí, není to seznam
    nebo je v něm slovo, které stará stránka nezná, pošle uživatele do druhého okna a neporadí odebrat ikonu. Stejně tak
    u neznámého `outcome`; takové (`unknown`) pošle invoo.cz samo, když příjem selže chybou. Neznámá pole přeskočí.
- Stará stránka se nahrává ručně a může zůstat roky beze změny. invoo.cz proto musí verzi 1 číst pořád a všechno čtení,
  převody starších dat i slučování dělá samo.
- Slučování (`src/storage/mergeAppData.ts`, `invoiceMatch.ts`): co je na invoo.cz, se nemění.
  - Ztratit fakturu je horší než ji mít dvakrát: co není jisté, se přidá.
  - Paměť přenosu (`src/storage/transferMemory.ts`, klíč `invoo.transfer.v1` v `localStorage`, nejvýš 10 000 záznamů):
    ke každé faktuře, která přišla, otisk její podoby tam, odkud přišla, a id, pod kterým je na invoo.cz. Otisk je
    12 bajtů SHA-256 z id, čísla a obsahu faktury bez označení a času uložení, logo se počítá podle obrázku
    (`invoiceFingerprint.ts`). Při dalším přenosu se podle ní faktura pozná, ať se na invoo.cz mezitím změnilo číslo,
    datum, odběratel nebo obsah. Faktura pod zapamatovaným id ale musí mít pořád stejného odběratele, společný řádek
    vytvořený v Invoo, nebo stejné datum vystavení (to neplatí, mají-li obě odběratele s IČO a ta se liší): stejné id
    dostane i faktura napsaná znovu pod číslem smazané a faktura z jiných dat, která ta zdejší nahradila (obnova ze
    zálohy, volba verze z Google Disku). Taková jiná faktura se stejným odběratelem nebo datem se proto vezme za tu
    přenesenou: přenesená se nepřidá a výsledek ji vyjmenuje. Naopak importovaná faktura, u které se na invoo.cz ve
    stejný den opravilo IČO odběratele, se přidá znovu s označením. Faktura smazaná na invoo.cz se přenese znovu.
  - Paměť není součást dat, takže není v záloze, v připojeném souboru ani na Google Disku. Kde chybí (jiný prohlížeč,
    plné úložiště, adresa bez https) nebo se nedá přečíst, hádá se podle pravidel níž. Přenos kvůli ní nikdy neselže.
  - Stejné číslo a stejný obsah je tatáž faktura. Stejné číslo, datum vystavení i odběratel při jiném obsahu taky,
    pokud aspoň jedna z nich nemá řádky vytvořené v Invoo. Mají-li je obě, musí při jiném obsahu aspoň jeden řádek mít
    společný; pak stačí i jen stejný odběratel, nebo jen stejné datum, pokud nejde o dva odběratele s různým IČO.
    Při jiném obsahu zůstane ta z invoo.cz a výsledek ji vyjmenuje.
  - Stejné číslo u jiné faktury: přenesená se přidá jako `2026-09-001 (stará adresa)`, variabilní symbol se nemění.
  - Po změně čísla se bez paměti pozná jen faktura s náhodnými id řádků, které nemá žádná třetí faktura. Importovaná
    nebo převedená faktura je nemá. Bez paměti (data přišla jinak než přenosem: záloha, Google Disk) se proto přidá
    znovu, když má jiné číslo, nebo jiný obsah a k tomu jiné datum či odběratele. Se stejným číslem, datem i
    odběratelem se pozná a výsledek ji vyjmenuje.
  - Totéž platí pro importovanou nebo převedenou fakturu, kterou někdo po prvním přenosu upravil **na staré adrese**
    (v záložce se starou aplikací, která zůstala otevřená): má nový otisk, a změnilo-li se jí datum nebo odběratel,
    přidá se jako `… (stará adresa)`.
  - Má-li faktura na staré adrese označení, které jí na invoo.cz chybí, zůstane na invoo.cz, jak je, a výsledek ji
    vyjmenuje.
  - Údaje dodavatele, odběratelé a položky z invoo.cz mají přednost, chybějící se doplní.
  - Nevejde-li se výsledek do prohlížeče nebo do limitů, neuloží se nic.
