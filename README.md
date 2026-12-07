# Restaurant website and ordering system

A self-hosted website and ordering system built for a sushi restaurant in Gothenburg, replacing its Wix site. One Node.js server with no npm dependencies serves the public website, online ordering for takeaway with Stripe payment, table booking, a self-service ordering kiosk, and a PIN-protected kitchen and back-office app that alarms on new orders.

## Features

- **Website** in Swedish and English: home, menu, order, table booking, about, contact, privacy, customer accounts and gift cards
- **Online ordering** with payment through Stripe Checkout (cards, Apple Pay, Google Pay) and Swish; Stripe webhooks mark orders as paid before they reach the kitchen
- **Kitchen screen** (`/admin`, installable as a PWA): new orders and bookings ring until accepted; customers see their order status update live (server-sent events)
- **Self-service kiosk** (`/kiosk`): guests choose takeaway or eat-in, order and pay by QR code
- **Back office** with role-based staff login (cashier, admin, owner): till and phone orders, calendar, reports with CSV export, staff time clock, invoices, menu editing with photo upload, opening hours, discounts, tips, gift cards, newsletter
- **Swedish VAT** per order type, receipts as printable pages, SEO (sitemap, structured data, redirects from the old Wix URLs)
- **Push notifications** to the staff and customer phone apps through Expo
- **Operations**: systemd and Caddy (automatic HTTPS) on a VPS, GitHub Actions CI that runs the test suite and deploys `main`, nightly data backups with an off-site copy to Cloudflare R2 through a small Worker

## Tech stack

Node.js 18+ (standard library only), plain HTML, CSS and JavaScript, JSON files for data, Stripe, Swish, Resend or SMTP for email, Caddy, systemd, GitHub Actions, Cloudflare Workers and R2 for backups. Tests use the built-in `node --test` runner.

## Quick start

```bash
node server/server.js         # http://localhost:3000, kitchen screen at /admin
node --test test/*.test.js    # run the tests
```

Configuration is through environment variables such as `PORT`, `ADMIN_PIN`, `SECRET`, `BASE_URL`, `STRIPE_SECRET_KEY`, `STRIPE_WEBHOOK_SECRET` and `DATA_DIR` (full table below).

## Branches

- `main`: the restaurant's site, deployed automatically when CI passes
- `template`: the same system without the restaurant's name, menu and images, for setting up another restaurant
- `restaurant-self-service`: the self-service kiosk feature branch (merged into `main` on 2026-11-29)

The rest of this README is the operating manual, written in Swedish for the restaurant staff.

---

# Drift- och användarhandbok (svenska)


Komplett ersättning för Wix: webbplats, onlinebeställning för avhämtning (med
Stripe-betalning), bordsbokning och en köksskärm med larm — allt i en enda
Node.js-server **utan npm-beroenden**.

```
public/    Webbplatsen (Hem, Meny, Beställ, Boka bord, Om oss, Integritetspolicy)
admin/     Köksskärmen: /admin — PIN-skyddad, larmar vid nya beställningar
server/    server.js — statiska filer + API + Stripe + SSE
data/      orders.json / reservations.json (skapas automatiskt)
deploy/    Caddyfile + systemd-tjänst för VPS-drift
scripts/   Hjälpskript (bildnedladdning, engelska menyfält)
```

## Grenar (branches) — vad som finns och hur du använder dem

Koden ligger i ett enda git-arkiv med flera grenar. Du behöver bara `git` och Node.js 18+.

| Gren | Vad den är | När du använder den |
|---|---|---|
| `main` | Ichiban Sushis egen sajt, komplett och i drift. Varje push hit testas och läggs ut automatiskt. | Du driver eller vidareutvecklar just den här restaurangen. |
| `template` | Samma system utan Ichibans namn, meny och bilder (white label). | Du startar en sajt för en ny restaurang. Följ `TEMPLATE.md` i den grenen. |
| `restaurant-self-service` | Funktionsgren: självbetjäning på skärm (`/kiosk`) — gästen väljer Ta med eller Äta här, beställer och betalar själv med QR-kod. **Ingår i `main` sedan 2026-11-29.** | Ta in den i en annan restaurangs gren (t.ex. från `template`). Se avsnittet ”Självbetjäning på skärm” nedan. |

En **funktionsgren** innehåller en enda tillvalsfunktion ovanpå `main`. Den ligger inte i `main` förrän
restaurangen vill ha den, så att grundsystemet hålls litet. Varje funktionsgren har egna tester i `test/`
och ett eget avsnitt i sin README.

### Kom igång från en klon

```bash
git clone https://github.com/bluehawana/ichibanbiz-website-onlinesys.git
cd ichibanbiz-website-onlinesys
git branch -a                 # visar alla grenar
node server/server.js         # startar den gren du står i: http://localhost:3000, köksskärmen på /admin
node --test test/*.test.js    # kör alla tester
```

### Prova en funktionsgren

```bash
git checkout restaurant-self-service
node --test test/*.test.js    # ska vara grönt innan du går vidare
ADMIN_PIN=1234 node server/server.js
# öppna http://localhost:3000/admin, logga in och välj fliken för funktionen
```

Ingenting i `data/` (beställningar, kunder, menyändringar, bilder) påverkas av att du byter gren:
datat ligger utanför git.

### Ta in en funktionsgren i din sajt

```bash
git checkout main                          # eller din egen restaurangs gren
git merge --no-ff origin/restaurant-self-service   # hämtar in funktionen som en egen merge-commit
node --test test/*.test.js                 # alla tester ska gå igenom
git push                                   # på main: läggs ut automatiskt när testerna är gröna
```

Vill du inte ha funktionen längre: `git revert -m 1 <merge-commit>` tar bort den igen utan att röra ditt data
(`git log --merges -1` visar merge-commiten; `--no-ff` ovan ser till att den alltid finns).

### Hålla en funktionsgren aktuell

När `main` har fått rättningar ska funktionsgrenarna följa med:

```bash
git checkout restaurant-self-service
git merge main
node --test test/*.test.js
git push
```

### Göra en ny funktionsgren

1. `git checkout main && git checkout -b <kort-namn-på-funktionen>`
2. Lägg serverdelen som en egen fil i `server/modules/` (laddas automatiskt) och skärmen som en egen fil i
   `admin/` eller `public/`. Rör kärnan (`server/server.js`) så lite som möjligt.
3. Skriv tester i `test/<funktion>.test.js` och ett avsnitt i README som förklarar hur ägaren slår på och använder den.
4. Lägg till grenen i tabellen ovan — i README på `main`, så att den syns för den som klonar.

## Självbetjäning på skärm (`/kiosk`)

En surfplatta eller annan skärm i restaurangen där gästen beställer och betalar själv. Ingen behöver stå i kassan:
köket får beställningen, lagar maten och lämnar ut den på numret.

**Så ser det ut för gästen**

1. Väljer **Ta med** (vänster) eller **Äta här** (höger). Momsen följer valet (6 % / 12 %).
2. Trycker på rätter, ser varukorgen och summan, trycker **Betala**.
3. Väljer betalsätt (bara de som ägaren har slagit på visas):
   - **Kort, Apple Pay eller Google Pay:** skärmen visar en QR-kod. Gästen skannar den med mobilkameran och betalar
     på Stripes sida i sin egen telefon. Skärmen märker själv när betalningen är klar.
   - **Swish:** skärmen visar en QR-kod där företagets Swish-nummer, exakt belopp och ordernumret redan är ifyllda
     och låsta. Gästen skannar den i Swish-appen, betalar och trycker **Jag har betalat** på skärmen.
   - **Betala i kassan:** gästen får sitt nummer direkt och betalar hos personalen.
4. Får sitt **könummer** stort på skärmen och kan skriva ut en nummerlapp.

**Slå på den (ägaren, en gång)**

1. Onlinebetalning (Stripe) ska vara inkopplad — se avsnittet ”Stripe” — om gästerna ska kunna betala med kort.
2. För Swish: fyll i företagets Swish-nummer under `/admin` → Inställningar → Företag.
3. `/admin` → **Självbetjäning**: kryssa i de betalsätt som ska finnas.
4. På surfplattan som gästerna ska använda: logga in på `/admin`, öppna **Självbetjäning** och tryck
   **Starta på den här skärmen** (två tryck). Plattan loggas då ut ur översikten och visar bara beställningsskärmen.
5. Lägg sidan på hemskärmen och slå på *Guidad åtkomst* (iPad: Inställningar → Hjälpmedel) så att gästen inte kan lämna den.

**Stänga av:** `/admin` → Självbetjäning → **Stäng av alla skärmar**. Alla startade skärmar slutar ta emot beställningar.

**Vad personalen behöver veta**

- En beställning som betalas med kort/Apple Pay/Google Pay kommer till köket **först när den är betald**.
- En **Swish**-beställning kommer till köket märkt ”kontrollera Swish”: Swish meddelar inte systemet när pengarna
  kommit. Titta i företagets Swish-app (beloppet och ”Order 012” står i meddelandet) och markera ordern som betald.
  Automatisk bekräftelse kräver avtalet Swish Handel (se avsnittet ”Swish”).
- En beställning med **Betala i kassan** kommer direkt, obetald; ta betalt och markera den som betald i Kassa.
- QR-koden gäller i fem minuter. Avbryter gästen eller går tiden ut makuleras beställningen och betalsidan stängs.
- Skärmen rensar sig själv efter 90 sekunder utan tryck, så nästa gäst börjar från början.

**Det här ingår inte (än):** rabattkoder, dricks, presentkort och bonus på skärmen; bordsnummer för Äta här.

**Filer:** `server/modules/kiosk.js` (server), `public/kiosk.html` + `public/js/kiosk.js` (skärmen),
`public/js/qr.js` (QR-koder utan beroenden), `admin/kiosk.js` (fliken i köksappen), `test/kiosk.test.js`.

## Personalens ingång (`/personal`) — Kassa, Admin, Ägare

Alla som jobbar i restaurangen går in på samma sida: **/personal** (även `/login`, `/staff`, `/kassa`). Där väljer man
roll och skriver sin egen kod. Servern kontrollerar rollen vid varje anrop — knappar som inte syns är också spärrade.

| Roll | Får göra | Får inte |
|---|---|---|
| **Kassa** | Beställningar och bokningar, kassan (ta betalt, telefonorder), markera rätter som slut, historik, kalender | Återbetalning, ändra menyn, rapporter, inställningar, kunder, personal |
| **Admin** | Den dagliga driften: meny och priser, öppettider, erbjudanden, kunder, nyhetsbrev, rapporter, självbetjäning | Personal och löner, fakturor, företagsuppgifter och moms, exportera eller importera kundlistan |
| **Ägare** | Allt | — |

- **Ägarens huvudkod** är `ADMIN_PIN` i `.env` och loggar alltid in som Ägare.
- **Övrig personal** läggs in under Personal i översikten (bara Ägare). Där väljs *Inloggning i översikten*: Ingen
  (bara stämpelklocka), Kassa, Admin eller Ägare. Den som får en roll måste ha en egen kod på **6 siffror**.
- **Koden från ägaren är en startkod:** vid första inloggningen väljer personen en egen kod på 6 siffror (två gånger) innan något annat öppnas; startkoden slutar då att gälla. Den egna koden kan bytas när som helst via ”Byt kod” i översikten.
- **Ändras en roll eller kod**, eller stängs personen av, loggas hen ut direkt från alla enheter.
- **Man kan välja en lägre roll än sin egen** (ägaren kan stå i kassan), aldrig en högre.
- **Fem fel koder** från samma adress spärrar inloggningen i en kvart.
- **Stämpla in/ut** görs på /personal med koden, utan att logga in i översikten.

## Kör lokalt

```bash
node server/server.js
# http://localhost:3000       — webbplatsen
# http://localhost:3000/admin — köksskärmen (PIN: 1234 tills du sätter ADMIN_PIN)
```

Kräver Node.js 18+. Ingen `npm install`.

## Miljövariabler

| Variabel | Standard | Beskrivning |
|---|---|---|
| `PORT` | `3000` | Lyssningsport |
| `ADMIN_PIN` | `1234` | PIN till köksskärmen — **byt i produktion!** |
| `SECRET` | härledd | Hemlighet för inloggningskakan — sätt en egen slumpsträng |
| `BASE_URL` | `http://localhost:3000` | Publik URL, används i Stripe-retursidor |
| `STRIPE_SECRET_KEY` | *(tom)* | `sk_live_…` — utan denna visas bara "betala vid avhämtning" |
| `STRIPE_WEBHOOK_SECRET` | *(tom)* | `whsec_…` från Stripe-webhooken |
| `DATA_DIR` | `./data` | Var beställningar sparas |

## Stripe (kortbetalning online)

1. Skapa konto på stripe.com → hämta **Secret key** (`sk_live_…`).
2. Lägg till en webhook-endpoint i Stripe Dashboard:
   `https://ichiban.biz/api/stripe/webhook` med händelserna
   `checkout.session.completed` och `checkout.session.expired`.
   Kopiera **Signing secret** (`whsec_…`).
3. Sätt `STRIPE_SECRET_KEY` och `STRIPE_WEBHOOK_SECRET` i miljön och starta om.

Flödet: kunden väljer "Betala online" → skickas till Stripes betalsida →
webhooken markerar ordern som betald → **först då** larmar köksskärmen.
Obetalda/avbrutna checkouts når aldrig köket. Om Stripe är nere faller
beställningen automatiskt tillbaka till "betala vid avhämtning".

Avgift: ca 1,5 % + 1,80 kr per kort­betalning inom EU. Ingen månadsavgift.
Apple Pay / Google Pay / Klarna / PayPal aktiveras i Stripe Dashboard →
Payment methods — inga kodändringar behövs.

## Swish (lokala kunder — inga kortuppgifter)

Kunden väljer Swish i kassan → en betalförfrågan skickas till kundens
mobilnummer → kunden godkänner i Swish-appen → köksskärmen larmar när
betalningen gått igenom. Avvisad/utebliven betalning avbryter ordern
(och släpper bordet vid "ät här").

1. Beställ **Swish Handel** via restaurangens bank (obs: inte samma som
   Swish Företag).
2. Hämta API-certifikatet på portal.swish.nu och lägg det på servern.
3. Sätt i `.env`: `SWISH_PAYEE_ALIAS` (ert Swish-nummer), `SWISH_CERT`
   och `SWISH_KEY` (PEM-filerna). Starta om — Swish-alternativet dyker
   upp i kassan automatiskt.

Avgift: enligt bankens Swish Handel-avtal (typiskt 1–2 kr per betalning).

## Köksskärmen (`/admin`)

- Öppna på en surfplatta/telefon i köket, logga in med PIN, tryck
  **"Aktivera larmljud"** (krävs en gång per session av webbläsaren).
- Lägg till på hemskärmen (PWA) så beter den sig som en app.
- Nya beställningar och bokningar **ringer och pulserar tills de accepteras**.
- Flöde per order: NY → Acceptera → Maten är klar → Uthämtad.
  Kundens bekräftelsesida uppdateras automatiskt i varje steg.

## Drift 24/7 på VPS

Testat recept för en liten VPS (Hetzner/Contabo/DigitalOcean, ~50 kr/mån):

```bash
# på servern (Ubuntu 24.04):
sudo apt update && sudo apt install -y nodejs caddy git
sudo git clone https://github.com/bluehawana/ichibanbiz-website-onlinesys.git /opt/ichiban

sudo cp /opt/ichiban/deploy/ichiban.service /etc/systemd/system/
sudo systemctl edit ichiban        # lägg in ADMIN_PIN, SECRET, STRIPE-nycklar
sudo systemctl enable --now ichiban

sudo cp /opt/ichiban/deploy/Caddyfile /etc/caddy/Caddyfile
sudo systemctl reload caddy
```

- **systemd** startar om servern automatiskt vid krasch och vid omstart av VPS:en.
- **Caddy** ger automatiskt HTTPS (Let's Encrypt) för ichiban.biz.
- Peka domänens A-post mot VPS:ens IP när ni är redo att lämna Wix.

### Backup

Allt som ägaren har skapat ligger i `data/`: beställningar, bokningar, kunder, inställningar, menyändringar
och uppladdade bilder (`data/uploads`). Koden finns i git och behöver ingen backup.

- **På servern:** en cron-rad som packar `data/` varje natt.
- **Utanför servern:** `scripts/backup-offsite.sh` skickar samma arkiv till en privat Cloudflare R2-bucket via
  den lilla tjänsten i `deploy/cloudflare-backup/` (35 dagliga arkiv + ett per månad i 13 månader).
  `scripts/restore-offsite.sh` listar och hämtar tillbaka. Adress och nyckel läses från `~/.ichiban-backup.env`
  (`BACKUP_URL`, `BACKUP_TOKEN`). Betalnycklarna i `.env` följer medvetet inte med i backupen.

```
41 3 * * * tar czf ~/ichiban-backups/ichiban-data-$(date +\%F).tar.gz -C /opt/ichiban data
52 3 * * * bash /opt/ichiban/scripts/backup-offsite.sh >> ~/ichiban-backups/offsite.log 2>&1
```

## Ändra menyn

**Ägaren ändrar menyn själv i köksappen** (`/admin` → Meny), även från mobilen: lägga till, ändra och ta bort
rätter, nya kategorier, foto direkt från kameran, pris och kampanjpris (ordinarie pris visas överstruket).
Ändringarna sparas i `data/menu-edits.json` och bilderna i `data/uploads/`, så de överlever nya versioner av koden.

`public/data/menu.json` är startmenyn som följer med koden (svenska + `*_en`-fält för engelska); servern läser
om den inom 5 sekunder. Startmenyns bilder ligger i `public/assets/img/menu/`.

## Språk

Webbplatsen är tvåspråkig: svenska (standard) och engelska. Växlas med
EN/SV-knappen i sidhuvudet; valet sparas i besökarens webbläsare och
webbläsare med annat språk än svenska får engelska automatiskt.

## Versionshantering & återställning (rollback)

Allt som körs i produktion kommer från git — servern kör alltid exakt
`origin/main`, ingenting ändras för hand på VPS:en. Stabila lägen taggas
(`v1.0.0`, `v1.1.0` …) och publiceras som GitHub Releases med artefakter.

**Ångra senaste ändringen** (det normala sättet — historiken bevaras):

```bash
git revert HEAD          # eller: git revert <sha>
git push                 # CI kör testerna och rullar ut automatiskt
```

**Rulla tillbaka till en tagg:**

```bash
git revert --no-commit v1.0.0..HEAD && git commit -m "Rollback till v1.0.0"
git push
```

**Akut (utan att vänta på CI)** — peka servern direkt på en känd bra commit:

```bash
ssh <din-server>
sudo git -C /opt/ichiban reset --hard v1.0.0   # eller en sha
sudo systemctl restart ichiban
```

**Data** (beställningar/bokningar ligger i `data/`, inte i git):
säkerhetskopieras varje natt kl 03:17 till `/root/backups/ichiban/`
på VPS:en (30 dagar sparas). Återställ med:

```bash
sudo tar xzf /root/backups/ichiban/data-ÅÅÅÅ-MM-DD.tgz -C /opt/ichiban
sudo systemctl restart ichiban
```

## Funktioner utöver grundsystemet (2026-11)

Allt nedan är moduler i `server/modules/` (laddas automatiskt) med egna skärmar i köksappen (`admin/*.js`).
Fortfarande inga npm-beroenden. Data ligger som JSON i `data/`.

| Modul | Innehåll | Skärm i `/admin` |
|---|---|---|
| `pricing.js` | Rabattkoder, automatiska rabatter, dricks, serviceavgift, presentkort, bonus, förslag i varukorgen, inställningar | Erbjudanden, Inställningar, Öppettider |
| `backoffice.js` | Kassa och telefonorder, kalender, rapporter + CSV, personal/stämpelklocka/löneunderlag, fakturor | Kassa, Kalender, Rapporter, Personal, Fakturor |
| `marketing.js` | Kundkonton (`/konto`), kontaktformulär (`/kontakt`), nyhetsbrev och utskick, WhatsApp-länkar | Kunder, Inkorg, Utskick |
| `receipt.js` | Kvittosida `/kvitto` (svenska/engelska, utskrift = PDF) | — |
| `seo.js` | `robots.txt`, `sitemap.xml`, canonical/Open Graph/strukturerad data, omdirigeringar från Wix-adresserna | — |

### Moms

Priserna är inklusive moms och ändras inte. Momssatsen följer ordertypen och sparas på ordern:
**ta med 6 %** (1 april 2026 – 31 december 2027, därefter 12 % enligt gällande lag), **ät här 12 %**.
Kvitton, rapporter, dagsrapport och fakturor visar moms per sats. Ändras under Inställningar → Moms om reglerna ändras.

### Betalning

Beställningar på hemsidan betalas online (kort/Apple Pay/Google Pay via Stripe, Swish när Swish Handel är inlagt).
"Betala i restaurangen" visas bara om det slås på under Inställningar → Betalning online, eller om ingen
onlinebetalning är konfigurerad. Obetalda ordrar har knappen "Betala nu" på kundens ordersida.
Swish: på mobil öppnas Swish-appen direkt med beloppet (kunden godkänner med BankID); från dator skickas
betalförfrågan till mobilnumret.

### E-post (orderbekräftelse från info@ichiban.biz)

Varje order med e-postadress får en bekräftelse på kundens språk med länk till kvittot och en länk för att byta
språk; ett mejl till när maten är klar. Avsändare är `MAIL_FROM` (standard `Ichiban Sushi <info@ichiban.biz>`).
Servern behöver **ett** av följande i `/opt/ichiban/.env`:

```
RESEND_API_KEY=re_...            # resend.com, domänen ichiban.biz verifierad (DKIM-poster i Cloudflare)
# eller valfri SMTP-tjänst som får skicka som info@ichiban.biz:
SMTP_HOST=smtp.example.com
SMTP_PORT=465                    # 465 = TLS, annars STARTTLS
SMTP_USER=...
SMTP_PASS=...
NOTIFY_EMAIL=info@ichiban.biz    # personalens inkorg (kan också sättas i Inställningar)
```

Obs: ichiban.biz tar idag emot post via Cloudflare Email Routing, som inte kan skicka. Testknapp finns under
Inställningar → E-post.

### Öppettider

Ägaren ändrar allt i `/admin` → Öppettider (fungerar på mobil, surfplatta och dator): öppettider per veckodag,
stängda veckodagar, tider för onlinebeställning, enstaka stängda dagar och paus av beställningar.
Hemsidan, bokningen, beställningen och Googles strukturerade data följer direkt.

### Kassan

Kassan registrerar försäljning för köket och rapporterna men är **inte** ett certifierat kassaregister
(kontrollenhet). Kort- och kontantförsäljning i restaurangen ska fortfarande gå genom det certifierade registret.

### Inte testat mot riktiga tjänster

Swish (kräver Swish Handel-certifikat), WhatsApp Cloud API (kräver Meta-konto och godkänd mall), presentkortsköp
online (Stripe live) och utskick via Resend är byggda och testade mot simulerade tjänster, inte mot de riktiga.

