// /kontakt — contact form and newsletter sign-up.
(function () {
  'use strict';
  const $ = (id) => document.getElementById(id);
  const isEn = () => window.I18N && window.I18N.lang === 'en';
  const T = {
    sv: {
      h1: 'Hör av dig till oss', lead: 'Frågor om catering, större sällskap, allergier eller något annat? Skriv några rader så svarar vi så snart vi kan. Brådskande ärenden — ring oss.',
      'form.h': 'Skicka ett meddelande', subject: 'Ämne', 'btn.send': 'Skicka meddelande',
      'form.note': 'Vi använder dina uppgifter bara för att svara på ditt meddelande. Läs mer i vår <a href="/integritet">integritetspolicy</a>.',
      'digi.h': 'Vill du ha en lika smidig hemsida och app?', 'digi.p': 'Ichibans hemsida, beställningssystem och appar har vi byggt själva. Driver du restaurang, butik eller annan verksamhet och vill ha något liknande? Skriv till oss i formuläret här ovanför eller på <a href="mailto:info@ichiban.biz">info@ichiban.biz</a> — vi hjälper dig gärna med digitaliseringen.',
      'news.h': 'Nyheter från Ichiban', 'news.note': 'Få veta först om nya rätter och erbjudanden. Högst något mejl i månaden — avsluta när du vill.', 'btn.subscribe': 'Prenumerera',
      sent: 'Tack! Vi har fått ditt meddelande och hör av oss så snart vi kan.', subscribed: 'Tack — du prenumererar nu på våra nyheter.', err: 'Något gick fel — försök igen eller ring oss på 031-83 17 86.',
    },
    en: {
      h1: 'Get in touch', lead: 'Questions about catering, larger groups, allergies or anything else? Write a few lines and we will reply as soon as we can. If it is urgent — please call us.',
      'form.h': 'Send a message', subject: 'Subject', 'btn.send': 'Send message',
      'form.note': 'We only use your details to reply to your message. Read more in our <a href="/integritet">privacy policy</a>.',
      'digi.h': 'Would you like a website and app like ours?', 'digi.p': 'We built Ichiban\'s website, ordering system and apps ourselves. Do you run a restaurant, a shop or another business and want something similar? Write to us in the form above or at <a href="mailto:info@ichiban.biz">info@ichiban.biz</a> — we are happy to help you go digital.',
      'news.h': 'News from Ichiban', 'news.note': 'Be the first to hear about new dishes and offers. At most a few emails a month — unsubscribe whenever you like.', 'btn.subscribe': 'Subscribe',
      sent: 'Thank you! We have received your message and will get back to you as soon as we can.', subscribed: 'Thank you — you are now subscribed to our news.', err: 'Something went wrong — please try again or call us on 031-83 17 86.',
    },
  };
  const SERVER_EN = {
    'Ange ditt namn.': 'Please enter your name.', 'Ange en giltig e-postadress.': 'Please enter a valid email address.', 'Skriv ett meddelande.': 'Please write a message.',
    'För många försök — vänta en stund.': 'Too many attempts — please wait a moment.',
  };
  const t = (k) => T[isEn() ? 'en' : 'sv'][k] || T.sv[k] || k;
  const applyTexts = () => document.querySelectorAll('[data-t]').forEach((el) => { el.innerHTML = t(el.dataset.t); });
  if (window.I18N) window.I18N.onChange(applyTexts);
  applyTexts();

  function show(el, text) { el.textContent = text || ''; el.classList.toggle('show', Boolean(text)); }
  async function post(path, body) {
    const res = await fetch(path, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) });
    const data = await res.json().catch(() => ({}));
    if (!res.ok) throw new Error((isEn() && SERVER_EN[data.error]) || data.error || t('err'));
    return data;
  }
  function wire(form, errEl, okEl, fn) {
    form.addEventListener('submit', async (e) => {
      e.preventDefault(); show(errEl, ''); show(okEl, '');
      const btn = form.querySelector('button[type="submit"]'); btn.disabled = true;
      try { await fn(); } catch (err) { show(errEl, err.message); } finally { btn.disabled = false; }
    });
  }
  wire($('f-contact'), $('c-err'), $('c-ok'), async () => {
    await post('/api/contact', { name: $('c-name').value, email: $('c-email').value, phone: $('c-phone').value, subject: $('c-subject').value,
      message: $('c-message').value, website: $('c-website').value, lang: isEn() ? 'en' : 'sv' });
    $('f-contact').reset();
    show($('c-ok'), t('sent'));
  });
  wire($('f-news'), $('n-err'), $('n-ok'), async () => {
    await post('/api/newsletter/subscribe', { email: $('n-email').value, website: $('n-website').value, lang: isEn() ? 'en' : 'sv' });
    $('f-news').reset();
    show($('n-ok'), t('subscribed'));
  });
})();
