# Restaurang Demo — självhostad webbplats + beställningssystem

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
| `main` | Referenssajten (Ichiban Sushi, Göteborg), komplett och i drift. Nya funktioner byggs och testas där först. | Du vill se hur en färdig restaurang ser ut, eller hämta rättningar. |
| `template` | **Den här grenen:** samma system utan någon restaurangs namn, meny och bilder (white label). | Du startar en sajt för en ny restaurang. Följ `TEMPLATE.md`. |
| `restaurant-self-service` | Funktionsgren: självbetjäning på skärm (`/kiosk`) — gästen väljer Ta med eller Äta här, beställer och betalar själv med QR-kod. | Restaurangen vill ta emot beställningar och betalningar utan kassapersonal. Se avsnittet ”Självbetjäning på skärm” i den grenens README. |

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
git checkout <din-restaurangs-gren>        # skapad från template enligt TEMPLATE.md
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
   `https://example.com/api/stripe/webhook` med händelserna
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
- **Caddy** ger automatiskt HTTPS (Let's Encrypt) för example.com.
- Peka domänens A-post mot VPS:ens IP när ni är redo att lämna Wix.

### Backup

Allt tillstånd ligger i `data/` (två JSON-filer). En cron-rad räcker:

```
0 3 * * * tar czf /root/backup/ichiban-$(date +\%F).tgz /opt/ichiban/data
```

## Ändra menyn

Redigera `public/data/menu.json` (svenska + `*_en`-fält för engelska).
Servern läser om filen automatiskt inom 5 sekunder — ingen omstart behövs.
Bilder ligger i `public/assets/img/menu/`.

## Språk

Webbplatsen är tvåspråkig: svenska (standard) och engelska. Växlas med
EN/SV-knappen i sidhuvudet; valet sparas i besökarens webbläsare och
webbläsare med annat språk än svenska får engelska automatiskt.
