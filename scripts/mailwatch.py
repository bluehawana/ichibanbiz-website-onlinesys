#!/usr/bin/env python3
"""Watchdog for the restaurant's mailbox (info@ichiban.biz, forwarded to the Gmail account in SMTP_USER).

Runs every few minutes from a systemd timer on the server. Two jobs:

1. Mail from real people. Every new mail is sorted into: a customer we know, a reply to something we
   sent, an authority or a word that matters (catering, allergy, invoice, complaint ...), a private
   person writing — or sales, newsletters and our own notices. Only the first kind raises an alert,
   mailed to the owner (WATCH_TO in .env, else the owner's own account on the website).

2. Is the address alive? Once a day it mails info@ichiban.biz itself and checks that the mail comes
   through. In December 2026 a mistyped forwarding address made Cloudflare drop every mail for weeks
   and nobody noticed; this alarm would have rung the same day.

Reads the mailbox, never answers or deletes anyone's mail; the only thing it tidies away is its own
daily self-test. Standard library only. State: data/mailwatch.json.

    python3 scripts/mailwatch.py            # one pass
    python3 scripts/mailwatch.py --dry      # show what it would alert on, send nothing, keep no state
"""
import email, email.header, email.utils, html, imaplib, json, os, re, sys, time, urllib.request

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
DATA = os.environ.get('DATA_DIR') or os.path.join(ROOT, 'data')
STATE = os.path.join(DATA, 'mailwatch.json')
DRY = '--dry' in sys.argv
SELFTEST = 'Ichiban mailwatch selftest'
SELFTEST_WAIT = 30 * 60      # seconds the self-test may take before the alarm rings
SELFTEST_HOUR = 9            # local hour after which the day's self-test goes out

FREEMAIL = {'gmail.com', 'hotmail.com', 'hotmail.se', 'outlook.com', 'live.se', 'live.com', 'icloud.com', 'me.com',
            'yahoo.com', 'yahoo.se', 'telia.com', 'msn.com', 'protonmail.com', 'proton.me', 'comhem.se', 'bredband.net'}
AUTHORITY = ('skatteverket.se', 'goteborg.se', 'bolagsverket.se', 'kronofogden.se', 'polisen.se', 'arbetsmiljoverket.se',
             'livsmedelsverket.se', 'forsakringskassan.se', 'konsumentverket.se', 'imy.se', 'domstol.se', 'lansstyrelsen.se')
MATTERS = ('catering', 'allergi', 'allerg', 'bokning', 'boka bord', 'reservation', 'offert', 'reklamation', 'klagomål',
           'klagomal', 'complaint', 'återbetalning', 'refund', 'presentkort', 'gift card', 'matförgiftning', 'företagslunch',
           'julbord', 'sällskap', 'födelsedag', 'ansökan', 'anställning', 'praktik')
SALES = ('erbjudande', 'boka ett möte', 'boka möte', 'demo', 'leads', 'seo', 'partnership', 'samarbete', 'öka din försäljning',
         'new guests', 'nya gäster', 'kostnadsfri', 'gratis test', 'personalsystem', 'kassasystem', 'webinar', 'unsubscribe',
         'avregistrera', 'nyhetsbrev', 'marketing', 'growth', 'boost')


def env():
    out = {}
    with open(os.path.join(ROOT, '.env')) as f:
        for line in f:
            m = re.match(r'^([A-Z0-9_]+)=(.*)$', line.strip())
            if m:
                out[m.group(1)] = m.group(2).strip().strip('"').strip("'")
    return out


def load(name, dflt):
    try:
        with open(os.path.join(DATA, name)) as f:
            return json.load(f)
    except Exception:
        return dflt


def dec(s):
    try:
        return ''.join(p.decode(c or 'utf8', 'replace') if isinstance(p, bytes) else p for p, c in email.header.decode_header(s or '')).strip()
    except Exception:
        return (s or '').strip()


def text_of(msg):
    plain, rich = '', ''
    for part in msg.walk():
        ct = part.get_content_type()
        if ct not in ('text/plain', 'text/html') or part.get_filename():
            continue
        try:
            body = part.get_payload(decode=True).decode(part.get_content_charset() or 'utf8', 'replace')
        except Exception:
            continue
        if ct == 'text/plain' and not plain:
            plain = body
        elif ct == 'text/html' and not rich:
            rich = body
    if not plain and rich:
        plain = html.unescape(re.sub(r'<[^>]+>', ' ', re.sub(r'(?is)<(style|script).*?</\1>', ' ', rich)))
    return re.sub(r'[ \t]+', ' ', re.sub(r'\n\s*\n+', '\n', plain)).strip()


def known_customers():
    known = set()
    for c in load('contacts.json', []):
        if isinstance(c, dict) and c.get('email'):
            known.add(c['email'].lower())
    for s in load('subscribers.json', []):
        if s.get('email'):
            known.add(s['email'].lower())
    for o in load('orders.json', []):
        e = (o.get('customer') or {}).get('email')
        if e:
            known.add(e.lower())
    for r in load('reservations.json', []):
        if r.get('email'):
            known.add(r['email'].lower())
    return known


def classify(msg, body, known, own_domains, answers_us=False):
    """-> (interesting: bool, reason: str)"""
    name, addr = email.utils.parseaddr(dec(msg.get('From')))
    addr = addr.lower()
    domain = addr.split('@')[-1]
    subject = dec(msg.get('Subject'))
    low = (subject + '\n' + body[:4000]).lower()
    if domain in own_domains:
        return False, 'our own notice'
    if 'mailer-daemon' in addr or 'postmaster' in addr:
        return True, 'a mail we sent could not be delivered'
    if any(domain == a or domain.endswith('.' + a) for a in AUTHORITY):
        return True, 'from an authority'
    if addr in known:
        return True, 'from a customer we know'
    bulk = bool(msg.get('List-Unsubscribe') or msg.get('List-Id')) or (msg.get('Precedence') or '').lower() in ('bulk', 'list', 'junk') \
        or re.match(r'^(no-?reply|noreply|newsletter|news|marketing|mailer|notification|notifications|info-noreply)[@+.-]', addr or '')
    if bulk:
        return False, 'newsletter or automatic mail'
    if answers_us:
        return True, 'a reply to a mail we sent'
    words = [w for w in MATTERS if w in low]
    sales = [w for w in SALES if w in low]
    if domain in FREEMAIL:
        return True, 'a private person writing' + (' about ' + words[0] if words else '')
    if words and len(sales) < 2:
        return True, 'mentions ' + ', '.join(words[:3])
    return False, 'looks like sales' if sales else 'company mail, nothing that matters found'


def send(cfg, to, subject, text):
    if DRY:
        print('  [dry] would mail:', subject)
        return True
    body = json.dumps({'from': cfg.get('MAIL_FROM') or 'Ichiban Sushi <info@ichiban.biz>', 'to': [to], 'subject': subject,
                       'html': '<div style="font:15px/1.5 -apple-system,Segoe UI,Arial,sans-serif;white-space:pre-wrap">' + html.escape(text) + '</div>'}).encode()
    req = urllib.request.Request('https://api.resend.com/emails', data=body, method='POST', headers={
        'Authorization': 'Bearer ' + cfg['RESEND_API_KEY'], 'Content-Type': 'application/json', 'User-Agent': 'ichiban-mailwatch/1'})
    try:
        with urllib.request.urlopen(req, timeout=20) as r:
            return 200 <= r.status < 300
    except Exception as e:
        print('send failed:', type(e).__name__, getattr(e, 'code', ''))
        return False


def main():
    cfg = env()
    state = load('mailwatch.json', {})
    owner = cfg.get('WATCH_TO') or next((s['email'] for s in load('subscribers.json', []) if s.get('source') == 'account'), '')
    box_addr = (cfg.get('NOTIFY_EMAIL') or 'info@ichiban.biz').lower()
    own_domains = {box_addr.split('@')[-1]}
    if not owner or not cfg.get('RESEND_API_KEY'):
        print('mailwatch: no owner address or no mail key — nothing to do')
        return
    M = imaplib.IMAP4_SSL('imap.gmail.com')
    M.login(cfg['SMTP_USER'], (cfg.get('SMTP_PASS') or '').replace(' ', ''))
    allbox = 'INBOX'
    for line in M.list()[1]:
        t = line.decode('utf8', 'replace')
        if '\\All' in t:
            allbox = t.split(' "/" ')[-1]
    M.select(allbox, readonly=True)
    uids = [int(u) for u in M.uid('search', None, 'ALL')[1][0].split()]
    top = max(uids) if uids else 0
    last = state.get('lastUid')
    if last is None:                       # first run: start from now, no alerts for old mail
        last = top
    if DRY and uids:                      # a dry run looks back over the latest mails instead
        last = sorted(uids)[-41] if len(uids) > 40 else 0
    known = known_customers()
    alerts = 0
    selftest_seen = False
    for uid in [u for u in uids if u > last]:
        raw = M.uid('fetch', str(uid), '(BODY.PEEK[])')[1][0][1]
        msg = email.message_from_bytes(raw)
        subject = dec(msg.get('Subject'))
        if SELFTEST in subject:
            selftest_seen = True
            continue
        to_all = ' '.join(dec(msg.get(h)) for h in ('To', 'Cc', 'Delivered-To', 'X-Forwarded-To', 'X-Forwarded-For')).lower()
        if (msg.get('From') or '').lower().find(cfg['SMTP_USER'].lower()) >= 0 and box_addr not in to_all:
            continue                        # something the mailbox itself sent
        body = text_of(msg)
        # a real answer points back at a mail that we sent (a salesman's own follow-up points at his own mail)
        answers_us = False
        for ref in re.findall(r'<[^<>\s]+>', (msg.get('In-Reply-To') or '') + ' ' + (msg.get('References') or ''))[-4:]:
            hit = M.uid('search', None, 'HEADER', 'Message-ID', '"%s"' % ref.replace('"', ''))[1][0].split()
            for h in hit[:1]:
                frm = dec(email.message_from_bytes(M.uid('fetch', h, '(BODY.PEEK[HEADER.FIELDS (FROM)])')[1][0][1]).get('From')).lower()
                if cfg['SMTP_USER'].lower() in frm or any('@' + d in frm for d in own_domains):
                    answers_us = True
            if answers_us:
                break
        ok, why = classify(msg, body, known, own_domains, answers_us)
        name, addr = email.utils.parseaddr(dec(msg.get('From')))
        print(('ALERT ' if ok else 'skip  ') + why + ' | ' + addr.split('@')[-1] + ' | ' + subject[:60])
        if ok:
            alerts += 1
            send(cfg, owner, 'Ichiban inkorg: ' + (name or addr) + ' — ' + subject[:80],
                 'A mail that looks like it is from a real person has come to ' + box_addr + '.\n\n'
                 'From: ' + (name + ' ' if name else '') + '<' + addr + '>\nSubject: ' + subject + '\nReceived: ' + (msg.get('Date') or '') + '\n'
                 'Why it was picked out: ' + why + '\n\n— The mail —\n' + body[:1500] + ('\n[…]' if len(body) > 1500 else '') +
                 '\n\nAnswer from the mailbox ' + cfg['SMTP_USER'] + ' (it is in the inbox there).')
    state['lastUid'] = top
    M.close()

    # ---- daily self-test: does a mail to the public address still arrive?
    now = time.time()
    today = time.strftime('%Y-%m-%d')
    st = state.get('selftest') or {}
    if st.get('day') == today and st.get('sentAt') and not st.get('arrived'):
        if selftest_seen:
            st['arrived'] = True
            if st.get('alarmed'):
                send(cfg, owner, 'Ichiban: ' + box_addr + ' works again', 'The daily test mail to ' + box_addr + ' has arrived again.')
            M.select('INBOX')               # tidy away our own test mail, nothing else
            for num in M.search(None, '(SUBJECT "%s")' % SELFTEST)[1][0].split():
                M.store(num, '+FLAGS', '\\Deleted')
            M.expunge()
            M.close()
        elif now - st['sentAt'] > SELFTEST_WAIT and not st.get('alarmed'):
            st['alarmed'] = send(cfg, owner, 'LARM Ichiban: mail till ' + box_addr + ' kommer inte fram',
                                 'The daily test mail to ' + box_addr + ' was sent ' + time.strftime('%H:%M', time.localtime(st['sentAt'])) +
                                 ' and has not arrived in ' + cfg['SMTP_USER'] + ' after ' + str(SELFTEST_WAIT // 60) + ' minutes.\n\n'
                                 'Customers who write to ' + box_addr + ' may not be reaching you. Check Cloudflare → ichiban.biz → Email Routing: '
                                 'the rule for ' + box_addr + ' must be Active with a verified destination, and the Activity log shows what was dropped.')
    elif st.get('day') != today and time.localtime().tm_hour >= SELFTEST_HOUR and not DRY:
        if send(cfg, box_addr, SELFTEST + ' ' + today, 'Automatic daily test that mail to ' + box_addr + ' arrives. Nothing to do.'):
            st = {'day': today, 'sentAt': now}
    state['selftest'] = st
    M.logout()
    if not DRY:
        tmp = STATE + '.tmp'
        with open(tmp, 'w') as f:
            json.dump(state, f)
        os.replace(tmp, STATE)
    print('mailwatch: %d new, %d alert(s)' % (len([u for u in uids if u > last]), alerts))


if __name__ == '__main__':
    main()
