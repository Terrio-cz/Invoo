# Invoo

Faktury s QR platbou zdarma, bez registrace, na [invoo.cz](https://invoo.cz). Invoo běží celé ve tvém prohlížeči:
nemá server a písma ani skripty nenačítá z cizích serverů. Ven se něco dostane jen ve třech případech, o které si řekneš
sám: IČO do registru ARES, když chceš načíst údaje firmy, text připomínky platby do tvého poštovního programu, když
klikneš na odkaz, a faktury na tvůj vlastní Google Disk, když si ho připojíš (viz [Soukromí](#soukromí)).

## Co umí

- první větu („Fakturuju komu kolik Kč za co“) jde napsat už na úvodní stránce; když je rozepsaná jiná faktura, Invoo se
  nejdřív zeptá, jestli ji zahodit, a do té doby v ní nic nemění
- faktura se píše jako věta „Fakturuju komu kolik Kč za co. Peníze chci do 14 dnů.“; množství, jednotka, sazba
  a sleva jsou pod právě psaným místem, číslo, datum, poznámka, QR a vzhled pod **Číslo, datum, poznámka a další**
- údaje dodavatele vyplníš jednou v nastavení (IČO, DIČ, adresa, účet); každá uložená faktura si je uloží k sobě, takže
  pozdější změna nastavení vystavené faktury nezmění
- číslo účtu napíšeš nebo vložíš do jednoho pole jako `předčíslí-číslo/kód banky` nebo český IBAN, klidně s mezerami;
  Invoo ukáže banku, a když něco nesedí, řekne co a údaje neuloží, dokud účet neopravíš nebo nesmažeš
- název, adresu a DIČ odběratele i dodavatele doplní podle IČO z registru ARES (tlačítko **Doplnit údaje** nebo Enter
  v poli IČO); údaje jde potom upravit
- neplátce i plátce DPH: sazby 21 %, 12 % a 0 % u položek, na faktuře „Daňový doklad“, DUZP, DIČ obou stran a rozpis
  základu a DPH podle sazeb
- částky se počítají přesně v haléřích, DPH se zaokrouhluje jednou za každou sazbu
- ceny bez DPH, nebo včetně DPH: plátce DPH zapne u položky přepínač **Ceny jsou včetně DPH** a píše ceny, jak je
  domluvil se zákazníkem. Přepínač platí pro celou fakturu a napsaná čísla nechá být; nová faktura začíná s cenami bez
  DPH. Celková částka je pak přesně ta domluvená: 100 Kč s DPH 21 % je základ 82,64 Kč a DPH 17,36 Kč. Na faktuře stojí
  jednotková cena bez DPH (§ 29 odst. 1 zákona č. 235/2004 Sb.) a řádky s DPH. Položka v PDP zůstává bez DPH
- přenesená daňová povinnost (PDP) v tuzemsku: plátce DPH ji vybere u položky místo sazby, na jedné faktuře může být
  s běžnými položkami. Položka přidá jen základ bez DPH, v rozpisu stojí zvlášť od 0 % v řádku „Daň odvede zákazník
  (PDP)“ a QR platba nese skutečnou částku k úhradě. Sazbu ani výši daně Invoo u ní neuvádí. Bez českého DIČ odběratele
  fakturu neuloží (§ 29 odst. 1 písm. d), odst. 2 písm. c) a odst. 3 písm. e), § 92a až 92f zákona č. 235/2004 Sb.,
  [znění pro roky 2026 a 2027](https://www.zakonyprolidi.cz/cs/2004-235)). Co Invoo nedělá: neověří, že je odběratel
  zveřejněný jako plátce DPH (§ 92a odst. 6), neposoudí, jestli plnění do režimu patří, nehlídá hranici 100 000 Kč
  u vybraného zboží a neuvádí kód předmětu plnění ani nepřipraví kontrolní hlášení. Dodání do EU a třetích zemí neřeší
- sleva v procentech nebo v Kč u položky (z celého řádku, ne z ceny za kus) i z celé faktury; nejdřív se odečtou slevy
  položek, sleva z faktury se počítá až ze součtu zlevněných řádků. U plátce DPH je sleva v Kč bez DPH, u cen včetně DPH
  s DPH, a sleva z faktury se rozdělí mezi sazby a přenesenou daňovou povinnost poměrně, na haléř přesně. Na faktuře je
  sleva vidět: u položek ve sloupci, z celé faktury pod nimi. Slevu vyšší než částka, ze které se odečítá, Invoo neuloží
- QR Platba (SPD 1.0): IBAN se dopočítá z čísla účtu a ověří (modulo 11 a 97); bez platného účtu QR nevznikne a
  faktura řekne proč. Kódy bank jsou z [číselníku ČNB](https://www.cnb.cz/cs/platebni-styk/ucty-kody-bank/) č. 257,
  platného od 4. 1. 2027
- číslování `RRRR-MM-NNN` navazuje na předchozí faktury, variabilní symbol se doplní z čísla
- živý náhled, tisk a uložení do PDF přes tisk prohlížeče: běžná faktura (třeba 15 položek a kratší poznámka) se
  vejde na jednu stranu A4 v každém vzhledu; velmi dlouhá poznámka nebo hodně položek pokračuje na druhé straně, řádky
  položek se nikdy nepřetrhnou a součty, rozpis DPH, QR platba a patička zůstanou pohromadě
- tři vzhledy tištěné faktury: **Invoo** (barevný pruh se součtem), **Klasik** (černobílý, s linkami) a **Minimal**
  (hodně bílého místa); výchozí se vybírá v nastavení s náhledem (z nastavení se tiskne jen tento náhled),
  u každé faktury jde v editoru změnit
- volitelná barva zvýraznění (barví jen plochy, text na nich zůstává čitelný; Klasik se tiskne černobíle), volitelné
  logo dodavatele (PNG, JPEG nebo WebP do 5 MB, zmenší se samo, zůstane v prohlížeči, v záloze a tam, kam si data
  ukládáš: v připojeném souboru nebo na připojeném Google Disku) a patička
  „Vystaveno v Invoo“, kterou jde vypnout; každá uložená faktura si vzhled pamatuje, pozdější změna nastavení ji
  nezmění
- přehled faktur se stavem platby (zaplaceno, čeká na platbu, po splatnosti, zrušeno dobropisem, k vrácení)
- stránka **Přehledy a daně** (odkaz v seznamu faktur): statistiky za rok, 12 měsíců (po stavu platby) a podle
  odběratelů, jak odběratelé platí (průměrná doba do úhrady, podíl po splatnosti; datem úhrady je den, kdy fakturu
  označíš jako zaplacenou, v detailu faktury ho můžeš opravit), limit a přehledy DPH, příjmy pro daňové přiznání
  a export pro účetní
- od 5 uložených dokladů (dobropisy se počítají) má seznam součty s filtry podle stavu, hledání v seznamu faktur podle
  čísla, odběratele, IČO, textu položky nebo částky (i bez diakritiky), řazení podle čísla, data vystavení, splatnosti
  nebo částky a nadpisy měsíců; hledání a řazení vydrží do zavření nebo obnovení stránky, hledání a filtr zruší nová
  faktura nebo faktura s jiným odběratelem či datem vystavení
- u faktury si přepínačem poznamenáš, kdy odešla (datum je v detailu i v seznamu) a kdy byla připomenutá; obojí jde
  vrátit a datum odeslání, připomenutí i úhrady v detailu opravit
- k faktuře po splatnosti nabídne slušný text připomínky s číslem, částkou, splatností, účtem a variabilním symbolem:
  zkopíruješ ho, nebo ho otevřeš jako předvyplněný e-mail. Invoo samo nic neposílá; text předá tvému poštovnímu
  programu (může to být i webová pošta) až po kliknutí na odkaz, adresu doplníš a e-mail odešleš tam
- **Pro účetní** na stránce **Přehledy a daně**: CSV za měsíc, čtvrtletí, rok nebo vlastní období, podle data vystavení nebo DUZP
  (faktury neplátce se řadí vždy podle data vystavení; u dobropisu plátce je DUZP, ve sloupci i při výběru období, den,
  podle kterého patří do DPH, a ten může být pozdější než datum opravy na dokladu); sloupce jsou číslo, data vystavení,
  DUZP a splatnosti, odběratel s IČO a DIČ, základ a DPH podle sazeb, základ v přenesené daňové povinnosti, částka
  neplátce, zaokrouhlení, celkem, datum úhrady, stav, druh dokladu a u dobropisu opravovaná faktura a důvod; ve sloupci
  Zaokrouhlení je zaokrouhlení faktury plátce DPH přenesené z Fakturoidu, které nepatří do základu 0 % (u faktury se
  slevou na celou fakturu zůstává v základu 0 %); částky jsou v Kč s desetinnou čárkou, stav platí ke dni exportu, u
  faktury zaplacené bez data zůstane datum úhrady prázdné; faktury bez data se do exportu nedostanou a panel vyjmenuje
  nejvýš pět z nich. Text, který by tabulkový program mohl převést na číslo, datum nebo pravdivostní hodnotu (třeba IČO
  s nulami, číslo faktury nebo název začínající číslicí), nese neviditelný tabulátor, text začínající jako vzorec
  apostrof. V LibreOffice při otevření zvol UTF-8, oddělovač středník a nezaškrtávej „Pole v uvozovkách jako text“.
  Export nenahrazuje zálohu
- **Stáhnout ISDOC** v detailu faktury: soubor `.isdoc` (formát ISDOC 6.0.2), který si účetní načte do svého programu
  a nemusí fakturu přepisovat. Vznikne v prohlížeči, nikam se neposílá, a nese stejné částky jako vytištěná faktura,
  u plátce DPH s rozpisem podle sazeb, u neplátce bez DPH. Sleva z celé faktury je v něm jako samostatné řádky, pro
  každou sazbu jeden. U položek v PDP chybí kód předmětu plnění, ten doplní účetní. Údaje k platbě nese jen faktura
  placená převodem s platným českým číslem účtu; jiný způsob úhrady nebo nečitelný účet je v poznámce a Invoo to při
  stažení řekne. Zaplacená faktura má v poznámce „Zaplaceno“ a datum úhrady, pokud ho Invoo zná. Zemi odběratele
  soubor uvádí, jen když ji Invoo pozná z DIČ, nebo z IČO a českého PSČ. Na sazbu 0 %, kterou po převodu z Invokitu
  nikdo nepotvrdil, Invoo při stažení upozorní. Když faktuře něco chybí, řekne místo souboru co a kde to doplnit
- dobropis k uložené faktuře (**Vystavit dobropis** v jejím detailu) na celou částku nebo na část, u plátce DPH po
  sazbách (s DPH, nebo bez něj, podle cen na faktuře). Je to samostatný doklad se zápornými částkami, důvodem, číslem
  a datem původní faktury a vlastní číselnou řadou `DRRRR-NNN`; u plátce se tiskne jako opravný daňový doklad.
  U nezaplacené faktury sníží, kolik zbývá zaplatit, u zaplacené si poznamenáš, kdy jsi peníze vrátil. Víc dobropisů
  dohromady nevrátí víc, než na faktuře je, a když ji zruší celou, sedí i DPH na haléř. Vystavený dobropis nejde
  upravit, jen smazat a vystavit znovu, a dokud ho faktura má, nejde upravit ani smazat ona. Všechny přehledy ho
  odečtou, každý k jinému dni: statistiky k datu jeho vystavení, DPH k nejpozdějšímu ze dne opravy, vystavení
  a odeslání, obrat v roce, kdy byla vystavená původní faktura. V příjmech se vrácené peníze odečtou ke dni, který
  zapíšeš jako den vrácení, a dobropis, který jen sníží částku k zaplacení, ke dni úhrady faktury. QR platbu ani ISDOC
  dobropis nemá
- dobropis k faktuře, kterou jsi vystavil ještě jako plátce DPH, je s DPH, i když už plátcem nejsi: řídí se údaji na
  faktuře, ne nastavením. Opravu po zrušení registrace upravuje § 42a zákona č. 235/2004 Sb.; přiznání k ní Invoo
  nepřipraví, proto ji prober s účetní
- uložení odběratelé a položky (nabízí je editor), duplikování a mazání faktur; odběratele jde nahrát i z tabulky
  (viz [Import odběratelů z CSV](#import-odběratelů-z-csv)). Uložená položka si pamatuje, jestli je její cena včetně
  DPH; do faktury s druhým druhem cen ji Invoo nabídne přepočtenou
- rozepsaná nová faktura přežije zavření stránky; když odcházíš od upravované uložené faktury se změnami, Invoo se zeptá, jestli je uložit
- data se můžou sama ukládat do souboru, který si připojíš, a při dalším otevření se z něj načíst; ve složce
  synchronizované s cloudem tak máš stejná data na víc počítačích (Chrome a Edge na počítači, viz
  [Připojený soubor](#připojený-soubor))
- neplátci DPH ukáže na stránce **Přehledy a daně** obrat za kalendářní rok proti limitu 2 000 000 Kč, upozorní od 80 % (1 600 000 Kč), po překročení
  limitu i nad 2 536 500 Kč, kdy se plátcem stává hned následující den (§ 4a, § 6 a lhůta pro přihlášku podle § 94 odst.
  1 zákona č. 235/2004 Sb.); překročený limit z loňska zůstane zobrazený i v novém roce; počítá jen faktury, které v
  Invoo máš (i ty přenesené z Fakturoidu), podle data vystavení (dobropis podle data vystavení jeho faktury), faktury s
  jiným IČO dodavatele vynechá, není to daňová rada. Když se obrat limitu blíží, je překročený nebo byl překročený loni,
  upozorní na to i v seznamu faktur a odkazem dovede k tomuto obratu, který je pak na stránce úplně nahoře
- **Příjmy pro daňové přiznání** na stránce **Přehledy a daně**: za vybraný rok sečte faktury označené jako zaplacené podle data
  úhrady (ne vystavení), u faktur plátce DPH bez DPH, u neplátce celé, a odhadne výdaje paušálem 80, 60, 40 nebo 30 % se
  stropem 1 600 000, 1 200 000, 800 000 nebo 600 000 Kč a dílčí základ daně před odpočty. Stropy jsou ověřené pro roky
  2023 až 2027, pro jiný rok se výdaje ani základ nepočítají. Zaplacené bez data úhrady a s jiným IČO dodavatele vypíše
  zvlášť se součtem a nezapočítá; faktury bez IČO dodavatele počítá jako tvoje. Nemáš-li v Nastavení IČO, počítá faktury
  všech dodavatelů a upozorní na to. Nemáš-li v Nastavení uložené údaje, bere za tvoje IČO dodavatele z nejnovější
  faktury a upozorní na to. Přehled jde vytisknout nebo uložit do PDF a stáhnout jako CSV. Počítá jen faktury z
  Invoo: fakturu zaplacenou hotově a označenou jako zaplacenou už obsahuje (nepřičítej ji znovu), částečně zaplacenou po
  označení počítá celou k jednomu datu; chybí v něm přijaté zálohy a příjmy, které v Invoo nefakturuješ. Počítá jednou
  sazbou z celého příjmu, nepočítá daň ani pojistné a není to daňová rada. Datum přijetí a paušál vycházejí z § 5
  odst. 1 a § 7 odst. 7 a 8 zákona č. 586/1992 Sb.
- **Předvyplněné daňové přiznání** pod přehledem příjmů: soubor XML, který nahraješ na portál MOJE daně. Pro OSVČ
  s výdaji procentem a jednou sazbou, ne pro paušální daň ani firmu. Z částek obsahuje jen řádek 37 a přílohu č. 1
  (příjmy, výdaje paušálem a jejich rozdíl v celých korunách); dobropisy je snižují stejně jako v přehledu. K nim rok,
  finanční úřad podle kraje trvalého pobytu (Invoo se na kraj zeptá a neukládá ho) a tři předpoklady: je to řádné
  přiznání, nepodává ho za tebe daňový poradce a nemáš povinný audit. Co neplatí, změň na portálu v řádku 03, 05 nebo
  05a. Jde za roky 2024 a 2025, rok 2026 Invoo odmítne, dokud Finanční správa nezveřejní podobu souboru. Ostatní, třeba jméno, adresu, DIČ
  nebo rodné číslo, hlavní činnost, další příjmy, slevy a zálohy, doplníš na portálu. Je to jen předvyplnění: Invoo nic
  nepodává, přiznání zkontroluješ a podáš ty
- **DPH za měsíc nebo čtvrtletí** na stránce **Přehledy a daně**, jen pro plátce DPH: podle DUZP sečte základ a daň po sazbách z
  faktur vystavených jako plátce, vypíše je a ukáže poslední skončený měsíc, po přepnutí poslední skončené čtvrtletí.
  Přenesená daňová povinnost má vlastní řádek bez daně, oddělený od sazby 0 %. Zaokrouhlení faktury přenesené
  z Fakturoidu do základu nepočítá a uvede ho zvlášť, stejně jako **Pro účetní**. Faktury plátce bez DUZP nebo
  s jiným IČO dodavatele vypíše zvlášť se součtem a nezapočítá, u vlastních faktur vystavených jako neplátce uvede jen
  jejich počet podle data vystavení. Nemáš-li v Nastavení nic uloženého, vychází z údajů dodavatele na tvých fakturách a
  upozorní na to. Nemá-li uložený dodavatel IČO, počítá faktury všech dodavatelů a upozorní na to. Přehled jde
  vytisknout nebo uložit do PDF a stáhnout jako CSV. Chybí v něm přijaté faktury a odpočet, přijaté zálohy a co v Invoo
  nefakturuješ; není to přiznání k DPH ani daňová rada. Faktury z Fakturoidu s odečtenou zálohou počítáme celé, DPH ze zálohy si ověř, ať ji nepřiznáš dvakrát. Po přepnutí na neplátce panel zmizí a poslední období jde dostat
  přes **Pro účetní** podle DUZP.
- **Platby na místě a EET**: od 1. ledna 2027 se Invoo po první zaplacené faktuře jednou zeptá, jestli ti zákazníci
  platí na místě (kartou v seznamu, dokud je dokladů méně než 5, pod fakturami). Když ne, víc se neptá. Když ano, řekne, co a kdy zaevidovat podle zákona č. 180/2026 Sb., a odkáže na
  eet.gov.cz a státní aplikaci MOJE eet; do 11. ledna 2027 připomene i příplatek EET OFF. Tržby Invoo neeviduje a
  úřadu nic neposílá. Odpověď zůstává v prohlížeči, není v záloze a změníš ji v Nastavení. Texty jsou ověřené 2. ledna 2027.

## Soukromí

Bez tvého svolení z prohlížeče neodchází nic. Ven se něco dostane jen ve třech případech a žádný z nich nezačne bez
tvého kliknutí nebo Enteru (připojený Google Disk se pak ukládá už sám):

- **Načtení údajů z ARES**: po kliknutí na **Doplnit údaje** nebo po Enteru v poli IČO odejde na `https://ares.gov.cz`
  zadané IČO, a to jen když projde kontrolou číslic. Nic jiného se neposílá, ani cookies. Jako každý server vidí ARES
  IP adresu, ze které se ptáš.
- **Připomínka platby**: odkaz na e-mail předá text připomínky tvému poštovnímu programu (může to být i webová pošta);
  odešleš ho ty.
- **Google Disk**: teprve když klikneš na **Zálohovat na Google Disk** a přihlásíš se u Googlu, ukládá Invoo všechna
  data do jednoho souboru na tvém Disku a načítá je odtud. Jde to rovnou z prohlížeče ke Googlu; Invoo nemá server ani
  vlastní přihlašování, které by stály mezi tím. Dokud je Disk připojený, spojuje se Invoo s Googlem samo, při otevření
  i během práce. **Odpojit Google Disk** v nastavení to ukončí. Podrobně to lidem vysvětluje stránka
  [Soukromí](https://invoo.cz/soukromi.html) (`public/soukromi.html`), viz i [Google Disk](#google-disk).

Bez toho se neposílá nic a všechny údaje jde vyplnit ručně.

Ani připojený soubor Invoo nikam neposílá, jen ho zapíše na disk. Když ho dáš do složky synchronizované s cloudem
(OneDrive, Google Drive, Dropbox), nahraje ho tam program té služby a platí její podmínky.

## Data a záloha

Faktury, odběratelé, položky a tvoje údaje se ukládají do `localStorage` tohoto prohlížeče (`invoo.data.v3`).
Smazáním dat prohlížeče zmizí, proto je v nastavení **Stáhnout zálohu** (JSON soubor `invoo-zaloha-RRRR-MM-DD.json`) a
**Vrátit data ze zálohy** (i v jiném prohlížeči nebo počítači). Obnova soubor nejdřív zkontroluje (velikost do 10 MB,
počty, typy a rozsahy všech údajů); neplatný soubor odmítne s českou hláškou a stávající data nechá být.

Když máš uložené faktury a poslední záloha je starší než 30 dní (nebo žádnou nemáš a faktury jsou aspoň 3), Invoo to
v aplikaci připomene a nabídne stažení. **Připomenout později** připomínku ztiší na 7 dní; den kliknutí se ukládá pod
vlastním klíčem `invoo.backupReminder.v1`, není součástí zálohy. Připomínka se netiskne.

Prohlížeč smí data webu smazat i sám, hlavně když mu dochází místo. Po první uložené faktuře ho proto Invoo jednou požádá,
ať je nechá (`navigator.storage.persist()`; že už se ptalo, je pod klíčem `invoo.keepStorage.v1`, mimo zálohu).
Firefox by se při tom zeptal uživatele, takže tam žádost posílá jen tlačítko v nastavení. Jestli prohlížeč souhlasil,
píše nastavení u zálohy. Ani souhlas nechrání před smazáním dat prohlížeče, zálohu nenahrazuje.

Záloha má verzi 8: faktura a uložená položka v ní mají `pricesWithVat: true`, když jsou jejich ceny včetně DPH, jinak
údaj chybí. Zálohy a uložená data verzí 1 až 7 ho nemají a načtou se dál se stejnými částkami.

Od verze 7 je dobropis v záloze faktura s údajem `creditOf` (id, číslo, datum vystavení a DUZP původní faktury,
důvod, `refund`, jestli se peníze vracejí, a případně `vatCents`, DPH sazby tam, kde se liší od vypočtené). Položky
dobropisu jsou v záloze kladné, záporné jsou až jeho součty. Zálohy a uložená data verzí 1 až 6 dobropisy nemají a
načtou se dál se stejnými částkami; soubor, který dobropis nese ve starší verzi, nebo dobropis k dobropisu Invoo
odmítne.

Od verze 6 je `vatRate` položky faktury i uložené položky sazba `21`, `12` nebo `0`, nebo `"reverseCharge"`
(přenesená daňová povinnost). Zálohy a uložená data verzí 1 až 5 ji nemají a načtou se dál se stejnými částkami;
soubor, který ji nese ve starší verzi nebo na faktuře neplátce, Invoo odmítne.

Od verze 5 faktura i její položka mohou nést slevu (`discount`), v setinách procenta
`{"kind":"percent","basisPoints":1250}` (12,5 %), nebo v haléřích `{"kind":"amount","cents":5000}` (50 Kč); bez slevy
údaj chybí. Zálohy a uložená data verzí 1 až 4 slevy nemají a načtou se dál se stejnými částkami.

Od verze 4 každá faktura nese datum odeslání a datum připomenutí (`sentAt`, `remindedAt`: `RRRR-MM-DD`, nebo
`null`, když odeslaná či připomenutá není; chybějící údaj znamená totéž). Zálohy a uložená data verzí 1, 2 a 3 se načtou
dál, jejich faktury nejsou označené jako odeslané ani připomenuté. Zálohu z novější verze Invoo odmítne a řekne to.
Vydané Invoo s verzí dat 3 zálohu novější verze také odmítne a svoje data si nechá, novější verzi ale nepojmenuje:
odpoví jen „Soubor není záloha Invoo.“

Od verze 3 každá faktura i nastavení nesou svůj vzhled (šablona, barva, logo, patička) a loga jsou v záloze
jednou, i když je používá víc faktur (nejvýš 20 log). Loga se v záloze kontrolují stejně přísně jako ostatní údaje:
jen PNG, JPEG nebo WebP, nejvýš 50 000 znaků, žádné SVG ani odkazy jinam. Zálohy a uložená data verze 2 (a 1) se
načtou dál a dostanou vzhled Invoo bez barvy a loga, s patičkou.

Data verzí 4 až 8 zůstávají pod klíčem `invoo.data.v3` (rozepsaná faktura `invoo.draft.v3`), klíč si jméno z verze 3
nechal. Data verzí 3 až 7 se pod ním jen přečtou, jako verze 8 se zapíšou až s první změnou. Záložka s verzí Invoo,
která zná jen data verze 3 až 7, pak pozná novější data, přestane ukládat a požádá o obnovení stránky, takže
uložená data nepřepíše. Rozepsanou fakturu s PDP by ale psaním ve svém prázdném formuláři nahradit mohla a té s cenami
včetně DPH by přepínač vypnula: ze 100 Kč by bylo 121 Kč. Záložky se starším Invoo proto obnov dřív, než ji začneš psát.

Dřívější data z klíče `invoo.data.v2` se jen přečtou; při první uložené změně se zapíšou pod nový klíč a teprve potom
se starý klíč odstraní (nevejdou-li se obě kopie vedle sebe, uvolní starý klíč místo předem a při neúspěchu se vrátí
beze změny).
Rozepsaná faktura z dřívější verze se při tom přenese s daty (zkopíruje se; když se dvě kopie do úložiště nevejdou,
přesune se). Pod starý klíč už Invoo nic nového nezapisuje.

Ani Invoo z doby před verzí 3 otevřené v jiné záložce novým datům neublíží: nepřečte je a ukládá dál jen pod svůj starý
klíč. Dokud tady nic neuložíš, její změny se přebírají. Potom už její data zůstávají stranou a Invoo na ně upozorní:
nabídne je ke stažení (`invoo-starsi-zalozka-RRRR-MM-DD.json`, jde obnovit jako záloha, obnova ale nahradí současná
data) a po stažení k odstranění z prohlížeče. Nic se neslučuje ani nepřepisuje. Stejně se zachová tahle verze, až
jednou najde data novější verze: nechá je být, přestane ukládat a požádá o obnovení stránky.

Co je dobré vědět, než se všechny záložky obnoví na novou verzi:

- Stránka se starší verzí otevřená až po převodu dat (třeba z mezipaměti prohlížeče) svůj klíč nenajde. Začne
  s prázdným přehledem, nebo si znovu převede data z Invokitu, pokud jsou ještě v prohlížeči (klíč `invokit.data.v1`
  tam zůstává, dokud ho neodstraníš): ukáže pak faktury z Invokitu a jeho poslední fakturu případně nabídne jako
  rozepsanou. Tvoje současná data nejsou pryč: stačí stránku obnovit. Co si starší stránka mezitím uložila pod svůj
  klíč (prázdná data, nebo znovu převedená data z Invokitu), nová verze nepřebírá, její rozepsanou fakturu také ne;
  nabídne to ke stažení a odstranění jako data starší záložky.
- Data odložená stranou pod `invoo.data.v2` zabírají místo v úložišti prohlížeče. Když se kvůli tomu nepodaří uložit
  změnu, stáhni si je a odstraň (obojí nabízí upozornění nahoře na stránce).
- Úložiště prohlížeče neumí zamykat mezi záložkami. Uloží-li starší záložka něco přesně ve chvíli, kdy nová verze
  po převodu odstraňuje starý klíč, může se tahle jedna změna starší záložky ztratit; nová data tím dotčená nejsou.

Mezi záložkami stejné verze se změny přebírají samy; před každým uložením si záložka nejdřív načte, co mezitím
uložila jiná, aby to nepřepsala. Nová faktura, jejíž číslo si mezitím vzala faktura uložená v jiné záložce, se
neuloží přes ni: formulář zůstane otevřený, rozepsaná faktura zůstane (i po obnovení stránky) a Invoo řekne, že číslo
už existuje. Smaže-li jiná záložka fakturu, kterou máš právě otevřenou k úpravě, formulář zůstane i s tím, co jsi
napsal, a Invoo na to upozorní; uložením se faktura vrátí mezi uložené, se stavem zaplacení, odeslání a
připomenutí, jaký měla při otevření, ale bez loga, pokud se s ní z prohlížeče odstranilo i logo, které už nepoužívala
žádná jiná faktura ani nastavení.

Přechod z Invokitu (dřívější název aplikace): data ze starého klíče `invokit.data.v1` i zálohy verze 1 se při prvním
spuštění nebo při obnově automaticky převedou na aktuální verzi se stejnými částkami; starý klíč zůstává v prohlížeči
beze změny.

Sazba 0 % po registraci k DPH: položkám, které vznikly u neplátce, Invoo v kopii, rozepsané faktuře a při výběru
uložené položky nastaví 21 % a upozorní na to; 0 %, které si zvolil plátce, zůstává. Invokit sazby DPH neznal, takže
převedené položky mají 0 % i u plátce: sazbu jim Invoo nemění, ale plátce pod položkami žádá, aby sazby i ceny
zkontroloval. Ptá se kvůli vyplněnému řádku s 0 %, který pochází z převedené faktury (při její úpravě, v její kopii a
v rozepsané faktuře z Invokitu), a kvůli řádku, do kterého vybereš uloženou položku s 0 %, u které Invoo neví, kdo
sazbu zvolil: převedenou z Invokitu, nebo takovou, jejíž faktura už není uložená nebo ji má jinak. U řádku se ptát
přestane, jakmile mu v nabídce DPH změníš sazbu (i když se pak vrátíš na 0 %) nebo do něj vybereš uloženou položku, u
které sazbu zná. U celé faktury se přestane ptát, jakmile ji uložíš v editoru; tím potvrdíš i 0 %, která je správně.
Přepsání popisu, obnovení stránky ani odchod z rozepsané faktury otázku neukončí. Vystaveným fakturám se částky
nemění.

### Připojený soubor

V nastavení jde připojit soubor, do kterého Invoo samo ukládá všechna data ve stejném formátu jako zálohu. Prohlížeč
zůstává hlavním úložištěm: změna se nejdřív uloží do něj a asi za vteřinu a půl do souboru. Při otevření stránky a při
návratu na její kartu se Invoo do souboru podívá a novější data z něj načte.

**Podporované prohlížeče:** Chrome, Edge a další prohlížeče postavené na Chromiu na počítači. Firefox a Safari zapisovat
přímo do vybraného souboru neumí: Invoo to v nastavení napíše a zůstává ruční záloha. Stránka musí běžet na zabezpečené
adrese (https) a ne vložená v jiné stránce.

**Připojení:** na prvním počítači **Založit nový soubor**, na dalších **Připojit existující soubor**. Existující soubor
nevybírej při zakládání nového, prohlížeč by ho vyprázdnil. Prohlížeč se může po čase nebo po restartu zeptat na přístup
k souboru znovu; do té doby se ukládá jen do prohlížeče a Invoo nabídne **Povolit přístup**.

**Když se data rozejdou:**

- Změnil se jen prohlížeč: uloží se do souboru. Změnil se jen soubor: Invoo ho načte, když navazuje na data, která máš
  tady, tedy když ho uložil počítač, který tvoji poslední verzi už měl. Tak se na druhý počítač dostane i smazání
  faktury, bez otázky.
- Synchronizovaná složka nechá ten soubor, který přišel poslední, i když ho uložil počítač, který tvoje poslední změny
  ještě neměl, nebo když cloud vrátil starší verzi. Takový soubor Invoo nenačte a zeptá se, která verze platí. Stejně
  se zeptá na obyčejnou zálohu, kterou někdo položí na místo připojeného souboru.
- Změnilo se obojí, na jedné straně data zmizela, nebo není jasné, z čeho data v prohlížeči vznikla (třeba po jejich
  smazání nebo obnovení): Invoo nic nepřepíše a zeptá se, která verze platí. U obou ukáže, co v nich je a čím se liší, a
  nabídne je ke stažení. Verze se neslučují a otázka počká na tvoji volbu, další úprava ani obnovení stránky ji
  nezodpoví. Výjimkou je prohlížeč úplně bez dat a bez známé historie: ten data ze souboru rovnou načte.
- Druhou verzi Invoo před nahrazením pošle ke stažení a uchová i v prohlížeči. Stejně uchová data, která nahradilo
  automatické načtení. V nastavení je najdeš jako **Nahrazená verze dat**; drží se jen ta poslední, do dalšího
  nahrazení nebo odstranění.
- Máš-li otevřenou úpravu faktury, opravu data v jejím detailu nebo neuložené změny v nastavení, novější data ze souboru
  počkají, dokud je nezavřeš. Platí to i mezi záložkami a i pro volbu **Načíst data ze souboru**.
- Prázdný, poškozený, příliš velký (nad 10 MB), chybějící nebo nedostupný soubor data v prohlížeči nezmění. Prázdný
  nebo poškozený soubor se přepíše, jen když to potvrdíš.
- Zmizí-li data z úložiště prohlížeče při otevřené stránce, do souboru se nic neuloží. Další změna je do prohlížeče
  vrátí a Invoo se zeptá, která verze platí; po obnovení stránky se načtou ze souboru.
- Soubor, který se do 30 vteřin nepodaří přečíst (třeba když ho cloud nestáhne), Invoo ohlásí a zkusí to znovu.
- Ztratí-li prohlížeč záznam o připojeném souboru, Invoo to řekne a nabídne ho připojit znovu.

Dokud je soubor uložený, Invoo nepřipomíná zálohu. **Odpojit soubor** jen zapomene propojení: soubor i data
v prohlížeči zůstanou.

Aby Invoo poznalo, který soubor navazuje na který, zapisuje do něj navíc klíč `sync`: ke každému prohlížeči, který do
souboru zapsal, náhodný technický identifikátor a číslo jeho posledního zápisu (roste, o náhodný krok). Soubor, který Invoo převezme bez tohoto klíče
(třeba zálohu), si místo toho označí krátkým otiskem spočítaným z jeho dat. O tobě ani o zařízení v klíči nic není.
Soubor jde dál obnovit jako každou zálohu, při obnově se klíč přeskočí. Záloha stažená z Invoo ho neobsahuje;
**Stáhnout verzi ze souboru** a uchovaná nahrazená verze ze souboru jsou ale přesný obsah souboru, tedy i s klíčem
`sync`.

Propojení, identifikátor tohohle prohlížeče, poslední společná verze dat a nahrazená verze jsou v IndexedDB (databáze
`invoo`), značka, ke které verzi patří data v prohlížeči, v `localStorage` pod klíčem `invoo.linkedFile.v1`. Ani jedno
není součástí zálohy.

Co je dobré vědět:

- Když uložíš na dvou počítačích dřív, než cloud soubor přenese, Invoo se zeptá na tom, ke kterému dorazí soubor toho
  druhého. Synchronizační služba si k tomu může vytvořit vlastní kopii souboru s konfliktem; tu Invoo nevidí, jde ale
  obnovit jako záloha.
- Po volbě v otázce Invoo soubor zapíše znovu, i když platí data ze souboru: ostatní počítače tak vybranou verzi
  převezmou bez další otázky. Nepodaří-li se ten zápis, volba platí dál a další počítač se může zeptat ještě jednou;
  stejně se zeptá na změnu, kterou jiný počítač uložil dřív, než k němu vybraná verze dorazila.
- Zkopíruješ-li celý profil prohlížeče na jiný počítač nebo ho obnovíš ze starší kopie, mají dva prohlížeče stejný
  identifikátor. Invoo to pozná, jakmile jeden z nich dostane soubor s vyšším číslem zápisu, než sám udělal: zeptá se
  a dál zapisuje pod novým identifikátorem. Číslo zápisu proto roste o náhodný krok: uloží-li oba ve stejnou chvíli,
  vezmou si různá čísla, a ten, jehož zápis ten druhý přepsal, se zeptá a o nic nepřijde. Jiný počítač, který mezitím
  stihl načíst přepsanou verzi, může tu druhou převzít bez otázky; přepsaná zůstává v prohlížeči, který ji uložil.
- Zavřeš-li stránku dřív, než se zápis do souboru dokončí, zůstane v souboru předchozí obsah. Změna je v prohlížeči a do
  souboru se uloží při dalším otevření.
- Rozepsaná nová faktura se do souboru neukládá, stejně jako do zálohy.

### Google Disk

Kde je to zapnuté (na adrese, kterou zná Google, viz [docs/google-disk.md](docs/google-disk.md)), nabízí Invoo jako
první možnost **Zálohovat na Google Disk**: v nastavení, v připomínce zálohy, po první faktuře jednou kartou v seznamu
(dokud je dokladů méně než 5, stojí karta i připomínka zálohy pod fakturami; **Teď ne** kartu zavře natrvalo) a na úvodní stránce a v prázdném seznamu odkazem **Už máš faktury na Google Disku?
Přihlásit se** pro toho, kdo přišel na nový počítač nebo telefon. Jinde se o Disku nic neukazuje a nikam se neposílá.

- Jedno tlačítko a přihlášení na stránce Googlu. Invoo vidí jen soubor „Invoo – data faktur.json“, který si na Disku
  samo založí, ne tvoje ostatní soubory. Najde ho i po přejmenování nebo přesunutí.
- Ukládá a načítá se stejně jako u připojeného souboru (viz výše), včetně otázky, když se faktury změnily na dvou
  místech. Otázka u každé možnosti říká, které faktury by zmizely a které by se přepsaly, a ty druhé se před volbou
  stáhnou do zařízení a uchovají v prohlížeči. U faktury, která má na obou stranách stejné číslo a jiný obsah, ukáže
  každá možnost jejího odběratele a částku (když se shodují, čas uložení). Doporučená je ta možnost, se kterou zmizí
  méně faktur; při shodě ta z Disku.
- Povolení od Googlu platí asi hodinu. Invoo si ho obnovuje samo krátkým přechodem ke Googlu a zpět, nikdy ale přes
  rozepsaný formulář, otevřenou otázku, vybraný soubor k importu nebo tisk. Když to Google bez kliknutí nedovolí, zůstane
  jedno tlačítko **Přihlásit se znovu** a do té doby se ukládá jen do prohlížeče.
- Stránka se při obnovení povolení otevře znovu. Co sis vybral v části Pro účetní, v přehledu DPH a v příjmech pro
  daňové přiznání (období, rok, sazba a že je panel otevřený), si proto pamatuje do zavření karty v `sessionStorage`
  (`invoo.panel.accountantExport`, `invoo.panel.vatSummary`, `invoo.panel.incomeSummary`). Co jsi nevybral, se dál řídí
  dnešním dnem. Hledání a filtr seznamu se nepamatují. Stejně do zavření karty drží `sessionStorage` větu z úvodní
  stránky, ze které ještě není rozepsaná faktura (`invoo.unsent`), a u rozepsané faktury, které nuly v ceně jsi napsal
  (`invoo.writtenZeros`).
- **Odpojit Google Disk** zapomene v tomhle prohlížeči povolení, účet i propojení a ukončí i právě běžící odesílání.
  Soubor na Disku, data v prohlížeči a ostatní zařízení zůstanou. Přístup úplně zrušíš ve svém účtu Google.
- S připojeným Diskem je soubor na disku počítače v nastavení pod **Další možnosti**; připojit jde vždy jen jedno
  z toho.
- V prohlížeči k tomu leží mimo zálohu: povolení (`invoo.drive.access.v1`), paměť automatického obnovování
  (`invoo.drive.renewal.v1`), rozdělané přihlášení (`invoo.drive.signIn.v1`) a zavřená nabídka (`invoo.drive.offer.v1`).

## Import z Fakturoidu

V nastavení jde do Invoo přenést starší faktury a odběratele z Fakturoidu. Stáhni si ve Fakturoidu export faktur (soubor
CSV), v kartě **Import z Fakturoidu** ho vyber, zkontroluj náhled a potvrď. Soubor vybírej tak, jak se stáhl: po uložení
v Excelu už nemusí jít přečíst. Soubor se čte jen v prohlížeči, nikam se neposílá (nejvýš 10 MB a 20 000 řádků).

- Export neobsahuje položky, proto má každá faktura jeden řádek s předmětem faktury a celkovým základem, případně druhý
  řádek **Zaokrouhlení**. Původní faktury si nech.
- Přenesou se i faktury, u kterých jsi ve Fakturoidu zadával ceny včetně DPH. Když DPH přesně vyjde jen výpočtem
  z částky s DPH, má řádek v Invoo cenu včetně DPH.
- Částka v Invoo je vždy stejná jako ve Fakturoidu. Fakturu, u které by se lišila třeba o haléř, Invoo přeskočí.
- Přenáší se datum vystavení, zdanitelného plnění, splatnosti, odeslání, upomínky a zaplacení, variabilní symbol, účet,
  způsob platby a tvoje údaje, jak byly na faktuře. Nepřenáší se e-mail, telefon, dodací adresa ani číslo objednávky.
- Přeskočí se zálohové a stornované faktury, dobropisy, faktury v cizí měně, s více sazbami DPH, se starší sazbou
  (15 nebo 10 %) a s DPH, které na haléř nevyjde z ceny bez DPH ani z ceny včetně DPH. Náhled je vypíše i s důvodem.
- Faktura, jejíž číslo už v Invoo je, se nepřidá ani nepřepíše. Stejný soubor jde proto vybrat znovu.
  Má-li faktura se stejným číslem v Invoo jiného odběratele nebo jinou částku, náhled na to upozorní.
- Uložení odběratelé zůstanou, jak jsou, doplní se jim jen chybějící adresa nebo DIČ. Noví se přidají do seznamu.
  Odběratele pozná Invoo podle IČO, které projde kontrolou, jinak podle názvu, stejně jako při
  [importu odběratelů z CSV](#import-odběratelů-z-csv).
- Přidané faktury najdeš v přehledu faktur a počítají se do statistik, přeskočené ne. Do obratu pro DPH, do přehledu DPH a do příjmů
  pro daňové přiznání se počítají jen faktury s tvým IČO; na ty s jiným IČO dodavatele náhled upozorní. Faktury, které už
  v Invoo máš, se importem nemění a počítají se jako dosud, s jednou výjimkou: nemáš-li v Nastavení uložené údaje, bere
  Invoo za tvoje IČO z nejnovější faktury, a když je nejnovější faktura ze souboru a má jiné IČO, přestanou se do obratu,
  přehledu DPH a příjmů počítat. Náhled na to upozorní; své údaje si proto v Nastavení ulož ještě před importem.
- Přidají se všechny faktury z náhledu, nebo žádná: když se do prohlížeče nevejdou, nic se nezmění.

## Import odběratelů z CSV

Máš odběratele v tabulce, třeba z Excelu nebo z jiného fakturačního programu? V nastavení je v kartě **Uložení
odběratelé** tlačítko **Importovat CSV**. Vyber soubor, zkontroluj náhled a potvrď. Soubor se čte jen v prohlížeči,
nikam se neposílá (nejvýš 10 MB a 20 000 řádků).

- Sloupce pozná Invoo podle nadpisů, českých, slovenských i anglických: název (také firma, odběratel, zákazník, klient
  nebo jméno a příjmení), ulice nebo adresa, číslo popisné, město, PSČ, IČO a DIČ. IČO a DIČ pozná i podle hodnot.
  Když nenajde sloupec s názvem, zeptá se na něj. Co nepoznal nadpis, jde v náhledu vybrat ručně, a jde i říct, že
  první řádek nadpisy nejsou.
- Soubor může mít údaje oddělené čárkou, středníkem i tabulátorem. Čte se v kódování UTF-8. Soubor, který český Excel
  uložil ve svém kódování (windows-1250), přečte Invoo taky a v náhledu tě požádá, ať zkontroluješ háčky a čárky ve
  jménech. Sešit (`.xlsx`, `.xls`) přečíst neumí: v Excelu dej **Uložit jako** a vyber typ **CSV UTF-8**.
- Nuly, které Excel smazal na začátku IČO, Invoo doplní, když pak IČO projde kontrolou, a v náhledu to řekne. IČO, které
  Excel zkrátil (`####` nebo `1,2E+07`), přečíst nejde a zůstane prázdné.
- Uložení odběratelé zůstanou, jak jsou, doplní se jim jen úplně prázdná adresa a prázdné DIČ. Noví se přidají do
  seznamu. Stejný soubor jde proto vybrat znovu.
- Odběratele pozná Invoo podle IČO, které projde kontrolou, jinak podle názvu. IČO, které kontrolou neprojde (třeba
  `12345678` u všech, u kterých ho nikdo neznal), zůstane, jak je, a náhled na něj upozorní. O tom, kdo je kdo, ale
  nerozhoduje: dvě firmy se stejným neplatným IČO jsou dva odběratelé. Řádek s neplatným IČO patří odběrateli stejného
  názvu s platným IČO, když je takový právě jeden.
- Neplatné nebo chybějící IČO opravíš na faktuře: jakmile odběrateli uložíš fakturu s platným IČO, nahradí v seznamu
  odběratele stejného názvu, který platné IČO nemá.
- Odběratel bez IČO vedle odběratele stejného názvu s platným IČO a dva odběratelé stejného názvu s různým platným IČO
  budou v seznamu oba. Náhled na to upozorní.
- Řádky bez názvu, s údaji navíc (nejspíš kvůli čárce v názvu) a s textem delším než 300 znaků se přeskočí a náhled je
  vypíše. Je-li odběratel v souboru víckrát, bere se řádek s platným IČO, jinak ten první.
- Seznam pojme 5 000 odběratelů. Ty, kteří se už nevejdou, náhled vyjmenuje.
- Přidají se všichni odběratelé z náhledu, nebo žádný: když se do prohlížeče nevejdou, nic se nezmění.

## Vývoj

```bash
corepack enable
pnpm install
pnpm dev
```

`pnpm test`, `pnpm typecheck`, `pnpm lint`, `pnpm format:check`, `pnpm build`. React, TypeScript a Vite; logika
(částky, DPH, IBAN, QR Platba, úložiště a převod dat) je v čistých modulech v `src/domain`, `src/czech` a
`src/storage` a pokrývají ji testy ve Vitestu, rozhraní je v `src/ui`.

Hlavní cesty aplikací (vystavení a uložení, tisk na jednu A4, záloha a obnova, offline) zkouší testy v Chromiu
v `e2e/` nad produkčním sestavením. Poprvé stáhni prohlížeč (`pnpm exec playwright install chromium`), potom stačí
`pnpm test:browser`.

Formát uložených dat má číslo verze (`version`, teď 8). Každá změna, kterou by už vydaná verze Invoo neuměla přečíst,
musí číslo zvýšit: vyšší verzi starší Invoo pozná a nechá být, kdežto data, která jen nedokáže přečíst, otevřená
záložka ignoruje a při dalším uložení přepíše. Číslo zvyšuje i každý přidaný údaj, který by starší verze při svém dalším
uložení zahodila (proto vznikly verze 4 a 5). Verze 6 přidala přenesenou daňovou povinnost jako další hodnotu
`vatRate`, kterou by starší verze odmítla přečíst. Verze 7 přidala dobropisy, které by starší verze počítala jako
příjem. Verze 8 přidala ceny včetně DPH, které by starší verze brala jako ceny bez DPH a daň k nim přičetla.

Push do `main` nasadí aplikaci na GitHub Pages (`.github/workflows/pages.yml`). `public/CNAME` nese doménu `invoo.cz`;
vlastní doménu je potřeba nastavit i v Settings → Pages a v DNS.

## Licence písem

Písma Baloo 2 a Nunito jsou přibalená z balíčků Fontsource, písma Gabarito a Onest leží v `src/ui/fonts/`; všechna se šíří pod licencí SIL Open Font License 1.1; plné znění
je v `public/licenses/`.

## Schéma ISDOC

Soubory ISDOC se v testech ověřují proti oficiálnímu schématu z [isdoc.cz](https://isdoc.cz). Leží beze změny
v `src/test/isdoc/isdoc-invoice-6.0.2.xsd`, jeho licence (volné použití a šíření se zachovanou hlavičkou) je v hlavičce
souboru. Slouží jen testům, v sestavené aplikaci není.

## Schéma daňového přiznání

Soubor pro přiznání se v testech ověřuje proti `src/test/epo/dpfdp7-subset.xsd`, našemu schématu jen pro to, co Invoo
vyplňuje. Oficiální schéma `dpfdp7_epo2.xsd` v repozitáři není, protože jsme nenašli licenci k jeho šíření. Stáhneš ho
z [adisspr.mfcr.cz](https://adisspr.mfcr.cz/adis/jepo/schema/dpfdp7_epo2.xsd) a ověření proti němu spustíš s cestou ke
stažené kopii v proměnné `EPO_XSD`:

```bash
EPO_XSD=/cesta/k/dpfdp7_epo2.xsd pnpm exec vitest run src/domain/taxReturn.official.test.ts
```

Bez proměnné se tento test přeskočí.

## Instalace a offline

Invoo jde nainstalovat jako aplikace a po jedné online návštěvě se otevře i bez připojení. Nová verze se nabídne pruhem
„Nová verze“ nahoře na stránce: otevřená stránka se sama nepřepne, nová verze se načte po kliknutí ve výzvě, nebo při
dalším otevření, až budou všechny karty Invoo zavřené. Podrobnosti jsou v [docs/offline.md](docs/offline.md). Ikony
aplikace vznikají z vlastního loga projektu příkazem `pnpm icons`.
