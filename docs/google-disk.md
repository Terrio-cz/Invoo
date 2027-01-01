# Google Disk

Invoo umí ukládat faktury na Google Disk toho, kdo si ho v aplikaci připojí. Bez připojení se s Googlem nespojí.
Invoo k tomu nemá žádný server ani přihlašovací službu: přihlášení i data jdou jen mezi prohlížečem a Googlem. Co se kam
posílá, vysvětluje uživatelům stránka [Soukromí](https://invoo.cz/soukromi.html)
(`public/soukromi.html`).

Aby se připojení v aplikaci vůbec nabídlo, musí mít Invoo u Googlu jednou založené **client ID**. Bez něj se nabídka
nezobrazí a všechno ostatní funguje dál. Založení popisuje další část.

## Nastavení u Googlu

Potřebuješ účet Google. Platební kartu nezadávej, není potřeba. Názvy tlačítek jsou anglicky, jak je uvádí nápověda
Googlu; česká konzole je může mít přeložené.

### 1. Projekt a Google Drive API

1. Otevři <https://console.cloud.google.com/projectcreate>, do **Project name** napiš `Invoo` a klikni na **Create**.
2. Nahoře na stránce zkontroluj, že je vybraný projekt **Invoo**. Všechno další patří do něj.
3. Otevři <https://console.cloud.google.com/apis/library/drive.googleapis.com> a klikni na **Enable**.

Výsledek: stránka Google Drive API místo **Enable** nabízí **Manage**.

### 2. Základní údaje

1. Otevři <https://console.cloud.google.com/auth/branding> a klikni na **Get started**.
2. **App name**: `Invoo`. **User support email**: vyber svůj e-mail; uvidí ho lidé při přihlášení. **Next**.
3. **Audience**: vyber **External**. **Next**.
4. **Contact information**: e-mail, kam ti Google napíše o změnách. **Next**.
5. Zaškrtni souhlas s podmínkami, **Continue**, **Create**.
6. Vrať se na **Branding** a doplň:

   | pole                            | hodnota                          |
   | ------------------------------- | -------------------------------- |
   | Application home page           | `https://invoo.cz/`              |
   | Application privacy policy link | `https://invoo.cz/soukromi.html` |
   | Authorized domains              | `invoo.cz`                       |

7. Klikni na **Save**. Logo nenahrávej, dokud nebudeš dělat ověření (níže).

Výsledek: stránka Branding ukazuje uložené adresy. Kdyby Google doménu odmítl, protože není ověřená, přidej ji nejdřív do
[Google Search Console](https://search.google.com/search-console) a ověř ji.

### 3. K čemu má Invoo přístup

1. Vlevo otevři **Data Access** a klikni na **Add or remove scopes**.
2. Najdi a zaškrtni jen `https://www.googleapis.com/auth/drive.file`, pak **Update** a **Save**.

Výsledek: oprávnění je v části **Your non-sensitive scopes**, ostatní dvě části jsou prázdné. Znamená to, že Invoo vidí
jen soubory, které samo založilo, a Google nevyžaduje velké ověření aplikace.

### 4. Zveřejnění

1. Vlevo otevři **Audience**.
2. U **Publishing status** klikni na **Publish app** a potvrď.

Výsledek: stav je **In production**. Ve stavu **Testing** se přihlásí jen ručně zapsaní lidé a jejich souhlas po
7 dnech vyprší.

### 5. Client ID

1. Vlevo otevři **Clients** a klikni na **Create client**.
2. **Application type**: **Web application**. **Name**: `Invoo web`.
3. **Authorized JavaScript origins**, **Add URI**: `https://invoo.cz` (bez lomítka na konci).
4. **Authorized redirect URIs**, **Add URI**: `https://invoo.cz/` (s lomítkem na konci).
5. Klikni na **Create**.

Výsledek: Google ukáže **Client ID**, které končí na `.apps.googleusercontent.com`. Zkopíruj ho a předej vývojáři. Není
tajné, bude v kódu aplikace. **Client secret** nikam nekopíruj ani neposílej, Invoo ho nepoužívá. Změna může začít platit
až za 5 minut až několik hodin.

### 6. Zkouška, než se nabídka zapne

Ověří, jestli Google obnoví přístup bez klikání. Dělej ji dřív, než vyjde verze Invoo s připojením Disku; ta si adresu
po návratu hned uklidí a výsledek by nebyl vidět.

1. V obou adresách nahraď `CLIENT_ID` svým client ID a ve druhé i `EMAIL` svým e-mailem Google.
2. Otevři první adresu, přihlas se a povol přístup:

   ```text
   https://accounts.google.com/o/oauth2/v2/auth?client_id=CLIENT_ID&redirect_uri=https%3A%2F%2Finvoo.cz%2F&response_type=token&scope=https%3A%2F%2Fwww.googleapis.com%2Fauth%2Fdrive.file&state=zkouska&prompt=select_account
   ```

3. Ve stejném prohlížeči otevři druhou adresu:

   ```text
   https://accounts.google.com/o/oauth2/v2/auth?client_id=CLIENT_ID&redirect_uri=https%3A%2F%2Finvoo.cz%2F&response_type=token&scope=https%3A%2F%2Fwww.googleapis.com%2Fauth%2Fdrive.file&state=zkouska&prompt=none&login_hint=EMAIL
   ```

| co se stalo po druhé adrese                          | co to znamená                                              |
| ---------------------------------------------------- | ---------------------------------------------------------- |
| hned se otevřelo Invoo a v adrese je `access_token=` | obnovení funguje bez klikání                               |
| otevřelo se Invoo a v adrese je `error=`             | Google chce kliknutí; pošli vývojáři jen slovo za `error=` |
| `Error 400: redirect_uri_mismatch`                   | adresa v kroku 5 nesedí přesně, nebo změna ještě neplatí   |
| jiná chybová stránka Googlu                          | zkontroluj, že je client ID zkopírované celé               |

Adresu s `access_token=` nikomu neposílej ani nefoť: asi hodinu otevírá soubory Invoo na tvém Disku. Kartu po zkoušce
zavři.

### Jméno a logo na přihlašovací stránce

Bez ověření ukazuje Google při přihlášení jen adresu webu, ne jméno Invoo. Přihlásit se jde i tak, takže ověření nespěchá.
Dělej ho, až bude Invoo na <https://invoo.cz/> a v **Branding** budou adresy podle tabulky v kroku 2.

1. Otevři <https://search.google.com/search-console> se **stejným účtem Google**, který vlastní projekt **Invoo**.
2. Přidej službu typu **Doména** s hodnotou `invoo.cz`. Google ukáže řádek, který začíná `google-site-verification=`.
3. V Cloudflare u domény `invoo.cz` otevři **DNS**, **Add record**: **Type** `TXT`, **Name** `@`, **Content** ten řádek.
   **Save**. Záznam nech i po ověření, bez něj by ověření domény časem přestalo platit.
4. Zpátky v Search Console klikni na **Ověřit**. Když to nevyjde hned, zkus to za hodinu.
5. Otevři <https://console.cloud.google.com/auth/branding>, nahraj logo `public/icons/icon-512.png` a klikni na **Save**.
6. Klikni na **Verify Branding**. Kontrola obvykle trvá pár minut; když ji převezme člověk, tak několik dní.
7. Až bude stav **Ready to publish**, klikni do 7 dnů na **Publish branding**, jinak se kontrola dělá znovu.

Výsledek: při přihlášení je vidět jméno Invoo a logo. Když Google něco odmítne, napíše to na stejné stránce. Chce hlavně,
aby úvodní stránka říkala, co aplikace dělá, a odkazovala na Soukromí, a aby v **Branding** byl odkaz na stejnou adresu.

### Přechod na invoo.cz

Invoo dřív běželo na `https://terrio-cz.github.io/Invoo/`. Klient `Invoo web` založený pro tuhle adresu platí dál, jen
potřebuje znát i novou. Nového klienta nezakládej: přes něj by Invoo nenašlo soubory, které na Disku založilo tím
původním.

1. Otevři <https://console.cloud.google.com/auth/clients>, nahoře zkontroluj projekt **Invoo** a klikni na `Invoo web`.
2. **Authorized JavaScript origins**, **Add URI**: `https://invoo.cz` (bez lomítka na konci).
3. **Authorized redirect URIs**, **Add URI**: `https://invoo.cz/` (s lomítkem na konci).
4. Původní adresy `https://terrio-cz.github.io` a `https://terrio-cz.github.io/Invoo/` nech, jak jsou. Kdo má Invoo ze
   staré adresy uložené v prohlížeči, přihlašuje se pořád přes ně.
5. Klikni na **Save**. Změna může začít platit až za 5 minut až několik hodin.

Výsledek: připojení Google Disku v nastavení Invoo na <https://invoo.cz/> otevře přihlášení. Stránka s
`Error 400: redirect_uri_mismatch` znamená, že adresa v kroku 3 nesedí přesně, nebo změna ještě neplatí.

Potom v **Branding** změň úvodní stránku a odkaz na Soukromí podle tabulky v kroku 2 a do **Authorized domains** přidej
`invoo.cz`. Data v prohlížeči na novou adresu sama nepřejdou: kdo má připojený Disk, připojí ho tam znovu, ostatní
potřebují zálohu.

## Pro vývojáře: kam patří client ID

Aplikace ho čte v `src/storage/driveConfig.ts`: z proměnné `VITE_DRIVE_CLIENT_ID` při sestavení, jinak z veřejné
konstanty v tomtéž souboru. Konstanta platí jen na adresách v `REGISTERED_URLS`, protože jinam Google přihlášeného
nevrátí; jinde (`localhost`, náhled, vlastní kopie) se nabídka ukáže, jen když při sestavení zadáš
`VITE_DRIVE_CLIENT_ID`. Neplatná hodnota nabídku skryje. Pro vývoj na `localhost` založ samostatný projekt Google, do
produkčního klienta místní adresy nepatří.

## Jak se to chová

| situace                                  | co se děje                                                                                   |
| ---------------------------------------- | -------------------------------------------------------------------------------------------- |
| připojeno                                | změny se ukládají samy, novější data z jiného zařízení se načtou                             |
| bez internetu nebo Google neodpovídá     | faktury se ukládají v prohlížeči a na Disk se pošlou později                                 |
| povolení vypršelo (asi po hodině)        | Invoo si řekne o nové samo, stránka na okamžik přejde ke Googlu a vrátí se                   |
| Google nové povolení bez kliknutí nedá   | v aplikaci zůstane jedno tlačítko k novému přihlášení, do té doby se ukládá jen v prohlížeči |
| na Disku i v prohlížeči jsou různé změny | Invoo se zeptá, které faktury nechat, a ty druhé stáhne do zařízení                          |
| soubor na Disku je v koši                | Invoo ho samo neobnoví, nabídne uložení znovu                                                |
| na Disku není místo                      | faktury zůstávají v prohlížeči, uloží se po uvolnění místa                                   |
| přihlášení k jinému účtu                 | nic se nezmění, dokud to uživatel nepotvrdí                                                  |
| odpojení                                 | prohlížeč zapomene povolení i účet; soubor na Disku a ostatní zařízení zůstanou, jak jsou    |
| Google po kliknutí neodpoví do 30 s      | stránka se vrátí, řekne to a tlačítko je tu znovu                                            |

Automatické obnovení nikdy nepřeruší rozepsaný formulář, otázku, vybraný soubor k importu ani tisk a neopakuje se
dokola: nejvýš jednou za 10 minut, po chybě od Googlu až za 24 hodin a po pokusu, který se nevrátil, až po kliknutí
uživatele. Samo se spouští jen v prohlížeči, kde se uživatel přihlásil kliknutím; odpojení tu paměť smaže
(`invoo.drive.renewal.v1`), takže se pak nic nepřihlásí samo ani po zavření stránky uprostřed odpojování.

Otázka na dvě sady faktur u každé možnosti říká, co by zmizelo („Zmizí 1 faktura: 009.“) a co by se přepsalo
(„Přepíše se faktura 2026-12-001 z Google Disku.“: stejné číslo s jiným obsahem, typicky první faktura měsíce vystavená
na novém zařízení před připojením). U takové faktury ukáže každá možnost jejího odběratele a částku, aby šly rozeznat.
Doporučená je možnost, se kterou zmizí méně faktur, při shodě ta z Disku. Dokud otázka čeká, na Disk se nic neposílá a
hláška po připojení to říká („Ještě vyber, které faktury chceš nechat.“).

Obnovení povolení otevře stránku znovu. Období vybrané v Exportu pro účetní, v přehledu DPH a v příjmech pro daňové
přiznání přitom zůstane (do zavření karty, `sessionStorage`), a nebrání tedy ani připojení Disku, ani načtení novějších
faktur. Obnovené povolení, které si prohlížeč neumí uložit, se nezkouší znovu: zůstane tlačítko k přihlášení.

Kde se připojení nabízí: v nastavení (karta Google Disk je první, soubor na disku počítače je pod **Další možnosti**),
v připomínce zálohy, po první faktuře kartou v seznamu (**Teď ne** ji zavře natrvalo; od chvíle, kdy má promluvit
připomínka zálohy, mluví jen ona) a odkazem na úvodní stránce a v prázdném seznamu.

## Když potřebuješ starší faktury

Google si nějakou dobu nechává starší podoby souboru. Jak dlouho, za to neručí, a po mnoha změnách je smaže dřív, takže
zálohu to nenahradí.

1. Otevři na počítači [Google Disk](https://drive.google.com/) a najdi soubor **Invoo – data faktur.json**.
2. Klikni na něj pravým tlačítkem a vyber **Informace o souboru**, pak **Spravovat verze**.
3. U verze ze dne, který potřebuješ, klikni na tři tečky a stáhni ji.
4. V Invoo otevři **Nastavení**, klikni na **Obnovit ze souboru** a stažený soubor vyber. Nahradí faktury, které v Invoo
   teď jsou, i ty na Disku, proto si je předtím stáhni jako zálohu.

## Omezení

- Bez klikání to funguje, jen dokud je prohlížeč přihlášený ke Googlu a přístup není odebraný.
- Invoo používá přihlášení, při kterém dostane povolení rovnou prohlížeč (implicit flow). Google ho pro nové aplikace
  nedoporučuje a drží ho jen kvůli starším, takže ho může jednou zrušit. Bezpečnější postup u Googlu potřebuje vlastní
  server. Kdo by povolení získal, měl by asi hodinu přístup k souborům Invoo na Disku, k ničemu dalšímu.
- Povolení leží v `localStorage` (`invoo.drive.access.v1`), stejně jako faktury. Přečte ho každá stránka na stejné
  doméně, proto na `invoo.cz` ani na `terrio-cz.github.io` nedávej nic cizího.
- Soubor smí mít nejvýš 10 MB, stejně jako záloha.
- Klienta, kterého půl roku nikdo nepoužije, Google sám smaže. Do 30 dnů ho jde v **Clients** obnovit.
