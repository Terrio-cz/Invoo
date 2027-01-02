# Instalace a offline

Invoo se dá nainstalovat jako aplikace (Chrome, Edge, Android, Safari přes „Přidat na plochu“) a po jedné online návštěvě
se otevře i bez připojení. Nic z toho nevyžaduje účet a Invoo nemá vlastní server: aplikace běží celá v prohlížeči. Mimo
web, ze kterého se načetla, se spojí jen ve dvou případech:

- když si vyžádáš údaje z ARES, odešle se tam zadané IČO,
- když si připojíš Google Disk, ukládají se faktury rovnou na tvůj Disk (viz [Google Disk](google-disk.md)).

## Instalace

V Chromu a Edgi se v adresním řádku objeví tlačítko Instalovat, na telefonu nabídka „Přidat na plochu“. Ikony vznikají
z loga projektu (`public/favicon.svg`) příkazem `pnpm icons` a jsou uložené v `public/icons/`.

## Offline po jedné návštěvě

Při první návštěvě si prohlížeč stáhne všechny soubory aplikace do Cache Storage: stránku, skripty, styly, čtyři rodiny
písma (Gabarito a Onest pro aplikaci, Baloo 2 a Nunito pro logo a fakturu, se všemi jazykovými podmnožinami), ikony a
licence písem. Dohromady je to zhruba 1,2 MB. Pak se aplikace otevře i bez
připojení a funguje jako online, včetně odkazů typu `#faktury`. Připojení potřebuje jen načtení údajů z ARES (bez něj
Invoo řekne, že jsi offline, a údaje vyplníš ručně) a připojený Google Disk: změny z doby offline zůstanou v prohlížeči
a na Disk se pošlou později.

Co service worker (`src/pwa/sw.ts`) dělá a nedělá:

- odpovídá jen na požadavky GET na stejný původ a uvnitř adresáře aplikace; cokoli jiného nechává prohlížeči,
- soubory bere z mezipaměti aktuální verze; když v ní chybí (prohlížeč ji smí vyčistit), stáhne je ze sítě a při
  připojení si mezipaměť jednou znovu naplní, takže offline znovu funguje i bez nové verze,
- za stránku aplikace pokládá jen kořen adresáře a `index.html`; jiné adresy (například neexistující) nechává serveru,
- dotazů na ARES a Google si nevšímá: jdou rovnou z aplikace na `https://ares.gov.cz`, u připojeného Disku na
  `https://www.googleapis.com` a `https://accounts.google.com`, a odpovědi se neukládají do žádné mezipaměti,
- sám nikam nic neodesílá a nesahá do `localStorage`.

## Nová verze

Po nasazení nové verze si prohlížeč stáhne nový `sw.js` a ukáže hlášku „Nová verze“ s tlačítky **Načíst novou
verzi** a **Později**. Hláška je pruh úplně nahoře na stránce; posune obsah dolů, takže nic nepřekrývá. Zobrazí se až po
stažení všech souborů a otevřená stránka se sama nepřepne.

- Před načtením si ulož rozdělané úpravy. Koncept nové faktury se ukládá průběžně, úpravy uložené faktury a nastavení
  ne.
- Až jsou zavřené všechny karty a okna Invoo, další otevření už rovnou spustí novou verzi bez ptaní.
- **Později** hlášku skryje do další nové verze nebo dalšího otevření stránky; po něm se zaostření vrátí na prvek,
  odkud přišlo. Escape hlášku také zavře.
- Když novou verzi načte jiná karta, hláška se v ostatních otevřených kartách objeví znovu.
- Jestli je nová verze k dispozici, se zjišťuje při každém otevření stránky a při návratu na kartu, nejvýše jednou za
  hodinu.
- Starší mezipaměti `invoo-*` téhož adresáře se po aktivaci smažou (název nese cestu aplikace, takže jiná kopie na
  stejném původu zůstane); faktury v `localStorage` (`invoo.data.v3`) se tím nemění.

## Stará adresa

Na `https://terrio-cz.github.io/Invoo/`, kde Invoo běželo dřív, je stránka s přenosem faktur
([Stará adresa a přenos faktur](stara-adresa.md)). Její `sw.js` leží na stejném místě jako ten od aplikace, takže ho
nahradí jako každá nová verze: otevřená karta se sama nepřepne, mezipaměť staré aplikace se po převzetí smaže a stránka
se pak otevře i bez připojení, se svým písmem. Uložených faktur se nedotkne.

`prenos.html` na invoo.cz je samostatná stránka. Service worker, který ji ještě nezná, ji nechá načíst ze sítě, takže
přenos funguje i v prohlížeči se starší uloženou verzí Invoo.

## Odstranění

Nainstalovanou aplikaci odinstaluješ jako každou jinou. Mezipaměť a service worker smaže v DevTools záložka
Application → Storage → Clear site data (tím se smažou i uložené faktury, nejdřív je exportuj). Invoo přitom zapomene
i připojený soubor nebo Google Disk a nahrazenou verzi dat; soubor sám zůstane, kde je, a jde připojit znovu.

## Pro vývoj

- `pnpm dev` service worker neregistruje, běží jen v produkčním sestavení. Vyzkoušíš ho přes `pnpm build && pnpm preview`.
- Vite plugin `tools/serviceWorkerPlugin.ts` při sestavení vytvoří `dist/sw.js`, dosadí seznam souborů a verzi (hash
  obsahu všech souborů). Sestavení selže, když `sw.js` obsahuje `import`/`export` nebo nedosazený zástupný znak.
- Sestavení navíc po zápisu ověří, že seznam souborů v `sw.js` odpovídá souborům v `dist` (bez `sw.js`, `CNAME`, map
  a souborů s tečkou).
- Každé nasazení musí vždy nést `sw.js` na stejné adrese. Když zmizí, nainstalované kopie zůstanou na staré verzi a
  nová se k nim nedostane.
- TypeScript je rozdělený na projekty `tsconfig.app.json` (prohlížeč, bez Node typů), `tsconfig.test.json` a
  `tsconfig.node.json` (`tools`, konfigurace); `pnpm typecheck` kontroluje všechny.
- Všechny adresy jsou relativní, takže stejné sestavení funguje na `https://invoo.cz/` i pod cestou `/Invokit/`.
- `pnpm icons` přegeneruje PNG ikony (`tools/generateIcons.ts`, Node 22 bez dalších závislostí); test hlídá, že
  uložené soubory odpovídají generátoru.
- Kontrola instalovatelnosti: DevTools → Application → Manifest.
