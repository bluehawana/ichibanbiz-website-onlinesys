// Lightweight SV/EN switcher.
// Swedish is the authored language. The EN dictionary maps exact Swedish strings
// (short UI strings, matched per text node) plus data-i18n keys for long prose.
(function () {
  'use strict';

  const STRINGS = {
    // navigation & chrome
    'Presentkort': 'Gift cards',
    'Mitt konto': 'My account',
    'Dricks': 'Tip',
    'Rabattkod eller presentkort': 'Discount code or gift card',
    'Använd': 'Apply',
    'Ja tack, skicka erbjudanden och nyheter från Ichiban via e-post': 'Yes please, email me offers and news from Ichiban',
    '— orderbekräftelse och kvitto skickas hit': '— your order confirmation and receipt are sent here',
    'Ge bort något gott': 'Give something delicious',
    'Ett digitalt presentkort hos Ichiban Sushi. Koden skickas med e-post direkt efter betalning och används i kassan på hemsidan eller i restaurangen. Giltigt i två år.': 'A digital gift card for Ichiban Sushi. The code is emailed right after payment and is used at checkout on the website or in the restaurant. Valid for two years.',
    'Ditt presentkort': 'Your gift card',
    'Beställ nu': 'Order now',
    'Belopp': 'Amount',
    'Din e-post': 'Your email',
    '— kvitto och kod skickas hit': '— receipt and code are sent here',
    'Mottagarens namn': "Recipient's name",
    'Mottagarens e-post': "Recipient's email",
    '(valfritt — då får mottagaren koden direkt)': '(optional — the recipient then gets the code directly)',
    'Hälsning': 'Greeting',
    'Gå till betalning': 'Go to payment',
    'Betalning sker på Stripes säkra sida med kort, Apple Pay eller Google Pay.': "Payment is made on Stripe's secure page by card, Apple Pay or Google Pay.",
    'Kontrollera saldo': 'Check balance',
    'Visa saldo': 'Show balance',
    'Hem': 'Home', 'Meny': 'Menu', 'Boka bord': 'Book a table', 'Om oss': 'About us',
    'Beställ avhämtning': 'Order pickup', 'Hoppa till innehåll': 'Skip to content',
    'Göteborg · Södra Vägen 91': 'Gothenburg · Södra Vägen 91',
    'Integritetspolicy': 'Privacy policy', 'Till startsidan': 'Back to start',
    // hero & home
    'Bästa sushin nära Liseberg': 'The best sushi near Liseberg',
    // filled in so no page shows Swedish in English mode
    'Ichiban Sushi Göteborg — sushi, poké bowls, bibimbap & dumplings': 'Ichiban Sushi Gothenburg — sushi, poké bowls, bibimbap & dumplings',
    'Meny — Ichiban Sushi Göteborg': 'Menu — Ichiban Sushi Gothenburg',
    'Ichiban Sushi Göteborg — sushi nära Liseberg, poké bowls & bibimbap': 'Ichiban Sushi Gothenburg — sushi near Liseberg, poké bowls & bibimbap',
    'Meny — sushi, poké bowls & varmrätter | Ichiban Sushi Göteborg': 'Menu — sushi, poké bowls & hot dishes | Ichiban Sushi Gothenburg',
    'Beställ sushi online — avhämtning i Göteborg | Ichiban Sushi': 'Order sushi online — pickup in Gothenburg | Ichiban Sushi',
    'Boka bord — sushirestaurang nära Liseberg | Ichiban Sushi Göteborg': 'Book a table — sushi restaurant near Liseberg | Ichiban Sushi Gothenburg',
    'Beställ avhämtning — Ichiban Sushi Göteborg': 'Order pickup — Ichiban Sushi Gothenburg',
    'Boka bord — Ichiban Sushi Göteborg': 'Book a table — Ichiban Sushi Gothenburg',
    'Om oss — Ichiban Sushi Göteborg': 'About us — Ichiban Sushi Gothenburg',
    'Kontakt — Ichiban Sushi Göteborg': 'Contact — Ichiban Sushi Gothenburg',
    'Mitt konto — Ichiban Sushi Göteborg': 'My account — Ichiban Sushi Gothenburg',
    'Presentkort — Ichiban Sushi Göteborg': 'Gift cards — Ichiban Sushi Gothenburg',
    'Din beställning — Ichiban Sushi': 'Your order — Ichiban Sushi',
    'Ichiban Sushi · Södra Vägen 91, Göteborg ·': 'Ichiban Sushi · Södra Vägen 91, Gothenburg ·',
    'Ichiban Sushi · Södra Vägen 91, Göteborg': 'Ichiban Sushi · Södra Vägen 91, Gothenburg',
    'Ichiban Sushi · Org. Göteborg': 'Ichiban Sushi · Org. Gothenburg',
    'integritetspolicy': 'privacy policy',
    'Har du beställt förut? Logga in så fylls dina uppgifter i:': 'Ordered before? Sign in and your details are filled in:',
    'Kort · Apple Pay · Google Pay': 'Card · Apple Pay · Google Pay',
    'Laddar tider …': 'Loading times …',
    'Hämtar din beställning …': 'Loading your order …',
    'Hör av dig till oss': 'Get in touch',
    'Frågor om catering, större sällskap, allergier eller något annat? Skriv några rader så svarar vi så snart vi kan. Brådskande ärenden — ring oss.': 'Questions about catering, larger groups, allergies or anything else? Write a few lines and we will answer as soon as we can. Anything urgent — call us.',
    'Skicka ett meddelande': 'Send a message',
    'Ämne': 'Subject',
    'Skicka meddelande': 'Send message',
    'Vi använder dina uppgifter bara för att svara på ditt meddelande. Läs mer i vår': 'We only use your details to answer your message. Read more in our',
    'Nyheter från Ichiban': 'News from Ichiban',
    'Få veta först om nya rätter och erbjudanden. Högst något mejl i månaden — avsluta när du vill.': 'Be the first to hear about new dishes and offers. At most an email or so a month — unsubscribe any time.',
    'Prenumerera': 'Subscribe',
    'Ditt konto hos Ichiban': 'Your Ichiban account',
    'Spara dina uppgifter, se tidigare beställningar och beställ favoriterna igen med ett tryck.': 'Save your details, see past orders and reorder your favourites with one tap.',
    'Fortsätt med Google': 'Continue with Google',
    'Fortsätt med Facebook': 'Continue with Facebook',
    'eller med e-post': 'or with email',
    'Skicka inloggningskod': 'Send sign-in code',
    'Kod (6 siffror)': 'Code (6 digits)',
    'Logga in': 'Sign in',
    'Skicka en ny kod': 'Send a new code',
    'Annan adress': 'Another address',
    'Inget nytt lösenord att komma ihåg. Telefonnummer och e-post fyller du i när du beställer.': 'No new password to remember. You fill in your phone number and email when you order.',
    'Skapa konto': 'Create account',
    'Lösenord': 'Password',
    'Glömt lösenordet?': 'Forgot your password?',
    'Lösenord (minst 8 tecken)': 'Password (at least 8 characters)',
    'Ja tack, skicka nyheter och erbjudanden via e-post. Du kan avsluta när du vill.': 'Yes please, email me news and offers. You can unsubscribe any time.',
    'Vi sparar bara det som behövs för dina beställningar. Läs mer i vår': 'We only keep what your orders need. Read more in our',
    'Skriv din e-postadress så skickar vi en länk där du väljer ett nytt lösenord.': 'Enter your email address and we will send a link where you choose a new password.',
    'Skicka länk': 'Send link',
    'Tillbaka till inloggning': 'Back to sign-in',
    'Välj ett nytt lösenord för ditt konto.': 'Choose a new password for your account.',
    'Spara nytt lösenord': 'Save new password',
    'Nästan klart!': 'Almost done!',
    'Lägg till ditt mobilnummer så att vi kan nå dig om din beställning eller bokning. Det fylls i automatiskt nästa gång du beställer.': 'Add your mobile number so we can reach you about your order or booking. It is filled in automatically next time you order.',
    'Spara och fortsätt': 'Save and continue',
    'Dina poäng': 'Your points',
    'poäng': 'points',
    'Du samlar poäng på dina beställningar och kan använda dem i kassan.': 'You collect points on your orders and can use them at checkout.',
    'Dina beställningar': 'Your orders',
    'Dina uppgifter': 'Your details',
    'Spara': 'Save',
    'Byt lösenord': 'Change password',
    'Nuvarande lösenord': 'Current password',
    'Logga ut': 'Sign out',
    'Radera kontot': 'Delete account',
    'Kontot och dina sparade uppgifter tas bort direkt. Kvitton för genomförda köp sparas så länge bokföringslagen kräver.': 'Your account and saved details are removed at once. Receipts for completed purchases are kept as long as Swedish bookkeeping law requires.',
    'Bekräfta med ditt lösenord': 'Confirm with your password',
    'Radera mitt konto': 'Delete my account',
    'Presentkort säljs just nu i restaurangen — fråga i kassan, eller ring oss på': 'Gift cards are sold in the restaurant for now — ask at the counter, or call us on',
    '一番 · いちばん — »DEN BÄSTA«': '一番 · いちばん — »THE BEST«',
    // the footer line (with a no-break space so "sedan 2017" stays together)
    'Kvalitet i varje bit och en känsla av att komma hem — sedan\u00a02017.': 'Quality in every piece, and a feeling of coming home — since\u00a02017.',
    'Vegetariskt, veganskt och glutenfritt är tydligt märkt i menyn.': 'Vegetarian, vegan and gluten-free dishes are clearly marked on the menu.',
    'Liseberg Oceana öppnar 23 januari 2027': 'Liseberg Oceana opens 23 January 2027', 'Nya vattenvärlden: mån–tors 14–21 · fre 14–22 · lör 9–22 · sön 9–21': 'The new water park: Mon–Thu 14–21 · Fri 14–22 · Sat 9–22 · Sun 9–21',
    'Besöker du Liseberg?': 'Visiting Liseberg?', 'Dölj kortet': 'Hide this card', 'Gå hit': 'Walk here', 'Beställ i förväg': 'Order ahead',
    'Spårvagn till Liseberg Södra — hållplatsen ligger precis vid oss. Liseberg och Liseberg Grand Curiosa Hotel är ett par minuters promenad bort; från Korsvägen går du hit på cirka 8 minuter.': "Tram to Liseberg Södra — the stop is right by us. Liseberg and the Liseberg Grand Curiosa Hotel are a couple of minutes' walk away; from Korsvägen it is about an 8-minute walk.",
    'Se hela menyn': 'View full menu', 'Öppet idag': 'Open today', 'Adress': 'Address', 'Telefon': 'Phone',
    'Populärast just nu': 'Most popular right now', 'Husets favoriter': 'House favourites',
    'Lax poké': 'Salmon poké', '12 bitar sushi': '12 pieces sushi',
    'Ponzumarinerad lax, avokado, mango, edamame och sushiris toppad med chilimajonnäs.': 'Ponzu-marinated salmon, avocado, mango, edamame and sushi rice topped with chili mayo.',
    'Toppad rulle med lax, avokado, chilimajonnäs och kimchisesam. 10 bitar.': 'Topped roll with salmon, avocado, chili mayo and kimchi sesame. 10 pieces.',
    'Nigiri med lax, räka och flamberad lax samt california- och laxmaki.': 'Nigiri with salmon, shrimp and flamed salmon plus California and salmon maki.',
    'Koreansk risskål med nötkött, stekt ägg, kimchi och grönsaker.': 'Korean rice bowl with beef, fried egg, kimchi and vegetables.',
    'Bläddra i menyn och fyll varukorgen. Vegetariskt, veganskt och glutenfritt är tydligt markerat.': 'Browse the menu and fill your cart. Vegetarian, vegan and gluten-free are clearly marked.',
    'Välj en avhämtningstid som passar dig — tidigast 40 minuter efter beställning.': 'Choose a pickup time that suits you — earliest 40 minutes after ordering.',
    'Maten är nylagad när du kommer. Betala i restaurangen med kort eller Swish.': 'Your food is freshly made when you arrive. Pay in the restaurant by card or Swish.',
    'Södra Vägen 91, 412 63 Göteborg': 'Södra Vägen 91, 412 63 Gothenburg',
    'Södra Vägen 91, Göteborg': 'Södra Vägen 91, Gothenburg',
    'Hela menyn →': 'Full menu →', 'Avhämtning': 'Pickup',
    'Beställ online — hämta när det passar dig': 'Order online — pick up when it suits you',
    '1 · Välj dina rätter': '1 · Choose your dishes', '2 · Välj tid': '2 · Choose a time',
    '3 · Hämta & betala': '3 · Pick up & pay',
    '3 · Betala & hämta': '3 · Pay & pick up',
    'Betala säkert online när du beställer. Maten är nylagad när du kommer.': 'Pay securely online when you order. Your food is freshly made when you arrive.',
    'Starta en beställning': 'Start an order', 'Hitta hit': 'Find us',
    'Nära Liseberg och World of Volvo': 'Close to Liseberg and World of Volvo',
    'Ett stenkast bort — här hittar du riktigt god sushi.': 'Just a short walk away — where you\'ll find really good sushi.',
    'Kontakt': 'Contact', 'Öppettider': 'Opening hours', 'Karta': 'Map',
    'Öppna i Google Maps →': 'Open in Google Maps →',
    'Vi håller stängt den dagen — välj ett annat datum.': 'We are closed that day — please pick another date.',
    'Vi håller stängt den dagen.': 'We are closed that day.',
    'Vi tar tyvärr inte emot bokningar online just nu — ring oss gärna.': 'We are not taking online bookings right now — please call us.',
    'Slut': 'Sold out',
    'Mån–tor': 'Mon–Thu', 'Fredag': 'Friday', 'Lördag': 'Saturday', 'Söndag': 'Sunday',
    'E-post': 'Email', 'Sidor': 'Pages',
    'Spårvagn till hållplats Liseberg Södra — precis vid oss.': 'Tram to the Liseberg Södra stop — right by us.',
    'Spårvagn till hållplats Liseberg Södra — precis vid oss, mellan Korsvägen och Mölndalsvägen.': 'Tram to the Liseberg Södra stop — right by us, between Korsvägen and Mölndalsvägen.',
    'いらっしゃいませ — Välkommen!': 'いらっしゃいませ — Welcome!',
    // menu page
    'Hela vår meny': 'Our full menu', 'Laddar menyn …': 'Loading the menu …',
    // order page
    'Beställ online': 'Order online',
    'Varukorg': 'Cart', 'Din varukorg är tom — lägg till något gott från menyn.': 'Your cart is empty — add something tasty from the menu.',
    'Summa': 'Total', 'Namn': 'Name', 'Ditt namn': 'Your name', 'Mobilnummer': 'Mobile number',
    'Avhämtningstid': 'Pickup time', 'Ankomsttid': 'Arrival time', 'Skicka beställning': 'Place order',
    'Hur vill du äta?': 'How would you like to eat?',
    'Ta med': 'Takeaway', 'Ät här': 'Eat here',
    'Förbeställ till bordet: vi reserverar ett bord och börjar laga maten innan ni kommer — den serveras några minuter efter att ni satt er.': 'Order ahead to your table: we reserve a table and start preparing your food before you arrive — it is served minutes after you sit down.',
    'Betalning': 'Payment', 'Betala online (kort)': 'Pay online (card)', 'Betala vid avhämtning': 'Pay at pickup',
    'Betala i restaurangen': 'Pay in the restaurant',
    '— betalförfrågan till din mobil': '— payment request to your phone',
    'Inga kortuppgifter sparas hos oss — Swish godkänns i din app, kortbetalning sker på Stripes säkra sida.': 'No card details are stored with us — Swish is approved in your app, card payments happen on Stripe\'s secure page.',
    'E-post för digitalt kvitto': 'Email for digital receipt',
    '(valfritt)': '(optional)',
    'Meddelande till köket': 'Message to the kitchen',
    'Meddelande': 'Message',
    'namn@example.com': 'name@example.com',
    'Allergier, önskemål …': 'Allergies, requests …',
    // reviews
    'Nöjd med maten och besöket?': 'Happy with your food and visit?',
    'Ett omdöme på Google betyder mycket för en liten familjerestaurang — det tar bara en halv minut.': 'A Google review means a lot to a small family restaurant — it only takes half a minute.',
    'Lämna ett omdöme på Google': 'Leave a review on Google',
    // booking page
    'Välj en ledig tid': 'Choose an available time',
    'Välj en ledig tid.': 'Choose an available time.',
    'E-post för bekräftelse': 'Email for confirmation',
    'Inga lediga tider den dagen — välj ett annat datum.': 'No available times that day — please pick another date.',
    'Kunde inte hämta tider — försök igen.': 'Could not load times — please try again.',
    'gäster': 'guests',
    'Mottagen — vi bekräftar strax': 'Received — we will confirm shortly',
    'Den här sidan uppdateras när restaurangen bekräftat bordet. Välkommen!': 'This page updates when the restaurant confirms your table. Welcome!',
    'Fira, ät och umgås hos oss': 'Celebrate, eat and enjoy with us',
    'Antal gäster': 'Number of guests', 'Datum': 'Date', 'Tid': 'Time',
    'Skicka bokningsförfrågan': 'Send booking request', 'Tack för din bokning!': 'Thank you for your booking!',
    'Barnstol, allergi, firande …': 'High chair, allergy, celebration …',
    'Vi hör av oss om tiden inte skulle fungera. Välkommen!': 'We\'ll contact you if the time doesn\'t work. Welcome!',
    // about page
    'Om oss.': 'About us.', 'Två personer, en passion — sedan 2017': 'Two people, one passion — since 2017',
    'Noggrant utvalda råvaror': 'Carefully selected ingredients',
    'Vi väljer våra råvaror med omsorg — färsk fisk och grönsaker av hög kvalitet, varje dag.': 'We choose our ingredients with care — fresh fish and quality vegetables, every day.',
    'Något för alla': 'Something for everyone',
    'Stort utbud av vegetariska, veganska och glutenfria rätter — tydligt markerat i menyn.': 'A wide range of vegetarian, vegan and gluten-free dishes — clearly marked in the menu.',
    'Nära Liseberg': 'Close to Liseberg',
    'Södra Vägen 91, ett stenkast från Liseberg och World of Volvo. Perfekt före eller efter besöket.': 'Södra Vägen 91, a stone\'s throw from Liseberg and World of Volvo. Perfect before or after your visit.',
    // misc
    'Meddelande till köket (valfritt)': 'Message to the kitchen (optional)',
    'Meddelande (valfritt)': 'Message (optional)',
    'Idag': 'Today', 'Imorgon': 'Tomorrow',
    // the page about the app (/app)
    '🎁 Julklapp': '🎁 Gift', 'En liten julklapp från oss': 'A small Christmas gift from us', 'Kalender 2027': 'Calendar 2027',
    'Appen': 'App', 'Appen — Ichiban Sushi Göteborg': 'The app — Ichiban Sushi Gothenburg', 'Ichiban Sushi i mobilen': 'Ichiban Sushi on your phone',
    'Dina beställningar': 'Your orders', 'Din bonus': 'Your bonus', 'Eller beställ här på hemsidan →': 'Or order here on the website →',
    // welcome card on the home page
    'Välkommen': 'Welcome', 'Välkommen till vår nya hemsida': 'Welcome to our new website',
    '📱 Ladda ner vår app': '📱 Get our app', '📱 Vår app': '📱 Our app', 'Ladda ner i': 'Download on the', 'Appen — App Store · Google Play': 'The app — App Store · Google Play', 'Ladda ner på': 'Get it on',
  };

  // long prose paragraphs keyed by data-i18n
  const PROSE = {
    'app.lead': 'With our app ordering is even easier — at home, on your way here or with us in the restaurant.',
    'app.f1': 'Choose your dishes, take away or eat here, and pay right on your phone. Your food is freshly made when you arrive.',
    'app.f2': 'See your order and your earlier purchases in one place.',
    'app.f3': 'Follow your bonus in the app and use it at checkout.',
    'welcome.text': 'Dear guest — thank you for finding your way here! You now order pickup, book a table and buy gift cards directly with us. Our app makes it even easier: order ahead and see your orders and your bonus, at home or with us in the restaurant.',
    'tf.small': 'Try it now in', 'tf.note': 'On iPhone and want to try the app already? Install Apple\'s free TestFlight app, then tap the button above. The official version arrives in the App Store around Christmas — stay tuned!',
    'welcome.note': 'The Android app is on Google Play. The iPhone app is being updated and will be back in the App Store as soon as possible, around Christmas. We apologise for the inconvenience — until then, please order here on the website.',
    'hero.lead': 'Our ingredients are carefully selected quality products. Sushi, poké bowls, bibimbap and dumplings — dine with us or take away.',
    'order.lead': 'Add dishes, choose a pickup time and pay when you collect — or pay online by card. Earliest pickup is 40 minutes after ordering.',
    'order.paynote': 'Show your order number at the counter. Pay in the restaurant by card or Swish — or online if you chose card payment.',
    'menu.lead': 'Serving hours: Mon–Thu 11–20, Fri 11–21, Sat 13–21, Sun 15–21. Everything can also be ordered for pickup.',
    'boka.lead': 'Fill in your details and we\'ll find the best table for you. We\'ll call if the time needs adjusting. For groups larger than 8 — call us at 031-83 17 86.',
    'om.p1': 'Welcome to Ichiban Sushi — a restaurant run by the couple Hongzhi and Yan. Our journey began in China, where we married and shared a passion for good food. In 2016 we moved to Gothenburg, where Hongzhi took a second master\'s degree at the University of Gothenburg.',
    'om.p2': 'In 2017 we took over the charming Ichiban Sushi Bar on Södra Vägen, driven by our love of Asian cuisine and the ambition to create a truly great dining experience. Through hard work and uncompromising quality we reached Gothenburg\'s top five sushi restaurants within four years — growing 15% per year between 2017 and 2020.',
    'om.p3': 'Today we keep evolving, working with partners like Zettle, Uber Eats, Foodora and Wolt. But what matters most is unchanged: that you find your favourite dish here and enjoy your time at the table. Your happiness is our pride.',
  };

  let lang = 'sv';
  // Swedish unless the visitor chose English with the SV/EN button (remembered in this browser)
  try { lang = localStorage.getItem('ichiban-lang') === 'en' ? 'en' : 'sv'; } catch {}
  // English has its own addresses (/en, /en/menu …) that the server sends already translated, so search engines index them.
  // Opening one of them is the same as choosing English; the SV/EN button moves between the two addresses of a page.
  const EN_PATHS = { '/': '/en', '/meny': '/en/menu', '/bestall': '/en/order', '/boka': '/en/book', '/om': '/en/about', '/kontakt': '/en/contact', '/app': '/en/app', '/presentkort': '/en/gift-cards' };
  const herePath = (typeof location !== 'undefined' && location.pathname.replace(/\/$/, '')) || '/';
  const svOfHere = Object.keys(EN_PATHS).find((k) => EN_PATHS[k] === herePath);
  if (svOfHere) { lang = 'en'; try { localStorage.setItem('ichiban-lang', 'en'); } catch {} }
  const listeners = [];

  function walkTextNodes(fn) {
    const w = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT, {
      acceptNode: (n) => (n.parentElement && !['SCRIPT', 'STYLE'].includes(n.parentElement.tagName) && n.nodeValue.trim() ? NodeFilter.FILTER_ACCEPT : NodeFilter.FILTER_REJECT),
    });
    const nodes = [];
    while (w.nextNode()) nodes.push(w.currentNode);
    nodes.forEach(fn);
  }

  function apply() {
    document.documentElement.lang = lang;
    if (document.__svTitle === undefined) document.__svTitle = document.title;
    document.title = lang === 'en' && STRINGS[document.__svTitle] ? STRINGS[document.__svTitle] : document.__svTitle;
    walkTextNodes((n) => {
      if (n.__sv === undefined) n.__sv = n.nodeValue;
      const key = n.__sv.trim();
      if (lang === 'en' && STRINGS[key]) n.nodeValue = n.__sv.replace(key, STRINGS[key]);
      else if (lang === 'sv') n.nodeValue = n.__sv;
    });
    document.querySelectorAll('[data-i18n]').forEach((el) => {
      if (el.__sv === undefined) el.__sv = el.innerHTML;
      const k = el.dataset.i18n;
      if (lang === 'en' && PROSE[k]) el.innerHTML = PROSE[k];
      else if (lang === 'sv') el.innerHTML = el.__sv;
    });
    document.querySelectorAll('[placeholder]').forEach((el) => {
      if (el.__svph === undefined) el.__svph = el.placeholder;
      el.placeholder = lang === 'en' && STRINGS[el.__svph] ? STRINGS[el.__svph] : el.__svph;
    });
    const btn = document.getElementById('lang-toggle');
    if (btn) btn.textContent = lang === 'sv' ? 'EN' : 'SV';
    listeners.forEach((cb) => { try { cb(lang); } catch {} });
  }

  function setLang(l) {
    lang = l;
    try { localStorage.setItem('ichiban-lang', l); } catch {}
    const other = l === 'en' ? EN_PATHS[herePath] : svOfHere;
    if (other && (l === 'en') !== Boolean(svOfHere)) { location.href = other + location.search + location.hash; return; }
    apply();
  }

  // inject the toggle into the header
  function injectToggle() {
    const bar = document.querySelector('.site-head .bar');
    if (!bar || document.getElementById('lang-toggle')) return;
    const btn = document.createElement('button');
    btn.id = 'lang-toggle';
    btn.setAttribute('aria-label', 'Byt språk / Switch language');
    btn.style.cssText = 'background:none;border:1px solid var(--line);color:var(--ink-dim);border-radius:999px;padding:0.4rem 0.8rem;font:inherit;font-size:0.82rem;font-weight:700;letter-spacing:0.08em;cursor:pointer';
    btn.addEventListener('click', () => setLang(lang === 'sv' ? 'en' : 'sv'));
    const toggle = bar.querySelector('.nav-toggle');
    bar.insertBefore(btn, toggle || null);
  }

  window.I18N = {
    get lang() { return lang; },
    t: (sv) => (lang === 'en' && STRINGS[sv]) || sv,
    field: (obj, name) => (lang === 'en' && obj[name + '_en']) || obj[name] || '',
    onChange: (cb) => listeners.push(cb),
    refresh: apply,
    _dict: { STRINGS, PROSE, EN_PATHS }, // the server reads this to send the English pages already translated
  };

  document.addEventListener('DOMContentLoaded', () => { injectToggle(); apply(); });
  if (document.readyState !== 'loading') { injectToggle(); apply(); }
})();
