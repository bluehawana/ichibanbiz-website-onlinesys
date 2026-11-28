'use strict';
// Outgoing email with no npm dependencies. Two transports, picked from the environment:
//   Resend:  RESEND_API_KEY                                  (resend.com HTTP API)
//   SMTP:    SMTP_HOST, SMTP_USER, SMTP_PASS [, SMTP_PORT]   (any mailbox: one.com, Gmail app password, ...)
//            port 465 = TLS from the start (default), anything else = STARTTLS
// MAIL_FROM (or the older RECEIPT_FROM) is the sender: "Ichiban Sushi <info@ichiban.biz>".
const https = require('https');
const net = require('net');
const tls = require('tls');
const crypto = require('crypto');

module.exports = function createMailer(env, log = console) {
  const RESEND = env.RESEND_API_KEY || '';
  const SMTP = { host: env.SMTP_HOST || '', port: parseInt(env.SMTP_PORT || '465', 10), user: env.SMTP_USER || '', pass: env.SMTP_PASS || '',
    insecure: env.SMTP_INSECURE === '1' /* tests: plain TCP, no TLS */ };
  const FROM = env.MAIL_FROM || env.RECEIPT_FROM || 'Ichiban Sushi <info@ichiban.biz>'; // customers reply to the restaurant's own inbox
  const transport = RESEND ? 'resend' : (SMTP.host && (SMTP.insecure || (SMTP.user && SMTP.pass))) ? 'smtp' : null;

  const addrOf = (s) => { const m = String(s).match(/<([^>]+)>/); return (m ? m[1] : String(s)).trim(); };
  const clean = (s) => String(s || '').replace(/[\r\n]+/g, ' ').trim();
  const encWord = (s) => (/^[\x20-\x7e]*$/.test(s) ? s : '=?UTF-8?B?' + Buffer.from(s, 'utf8').toString('base64') + '?=');
  const encAddr = (s) => { const m = String(s).match(/^(.*)<([^>]+)>\s*$/); return m ? `${encWord(m[1].trim().replace(/^"|"$/g, ''))} <${m[2].trim()}>` : clean(s); };

  function viaResend(msg) {
    return new Promise((resolve, reject) => {
      const body = JSON.stringify({ from: msg.from, to: msg.to, subject: msg.subject, html: msg.html, ...(msg.replyTo ? { reply_to: msg.replyTo } : {}) });
      const req = https.request({ hostname: 'api.resend.com', path: '/emails', method: 'POST',
        headers: { Authorization: 'Bearer ' + RESEND, 'Content-Type': 'application/json', 'Content-Length': Buffer.byteLength(body) } }, (res) => {
        let d = ''; res.on('data', (c) => (d += c));
        res.on('end', () => (res.statusCode < 400 ? resolve() : reject(new Error(`resend ${res.statusCode}: ${d.slice(0, 200)}`))));
      });
      req.on('error', reject);
      req.setTimeout(10000, () => req.destroy(new Error('resend timeout')));
      req.end(body);
    });
  }

  function mime(msg) {
    const b64 = Buffer.from(msg.html, 'utf8').toString('base64').replace(/(.{76})/g, '$1\r\n');
    const domain = addrOf(msg.from).split('@')[1] || 'localhost';
    return [
      `From: ${encAddr(msg.from)}`, `To: ${msg.to.map(encAddr).join(', ')}`, `Subject: ${encWord(clean(msg.subject))}`,
      ...(msg.replyTo ? [`Reply-To: ${encAddr(msg.replyTo)}`] : []),
      `Date: ${new Date().toUTCString()}`, `Message-ID: <${crypto.randomUUID()}@${domain}>`,
      'MIME-Version: 1.0', 'Content-Type: text/html; charset=utf-8', 'Content-Transfer-Encoding: base64', '', b64, '',
    ].join('\r\n');
  }

  function viaSmtp(msg) {
    return new Promise((resolve, reject) => {
      let sock; let buf = ''; let done = false; let waiting = null;
      const fail = (e) => { if (!done) { done = true; try { sock.destroy(); } catch {} reject(e instanceof Error ? e : new Error(String(e))); } };
      const onData = (chunk) => {
        buf += chunk.toString('utf8');
        // a reply is complete when its last line is "NNN text" (a space, not a dash, after the code)
        const lines = buf.split('\r\n');
        if (lines.length < 2) return;
        const last = lines[lines.length - 2];
        if (/^\d{3} /.test(last) && waiting) { const w = waiting; waiting = null; const text = buf; buf = ''; w(parseInt(last.slice(0, 3), 10), text); }
      };
      const cmd = (line, expect) => new Promise((res2, rej2) => {
        waiting = (code, text) => (expect.includes(code) ? res2(text) : rej2(new Error(`smtp ${code} after ${line ? line.split(' ')[0] : 'connect'}: ${text.trim().slice(0, 160)}`)));
        if (line !== null) sock.write(line + '\r\n');
      });
      const wire = (s) => { sock = s; sock.setTimeout(20000, () => fail(new Error('smtp timeout'))); sock.on('data', onData); sock.on('error', fail); };
      const run = async () => {
        await cmd(null, [220]);
        let ehlo = await cmd('EHLO ichiban', [250]);
        if (!SMTP.insecure && SMTP.port !== 465) {
          if (!/STARTTLS/i.test(ehlo)) throw new Error('smtp: server offers no STARTTLS');
          await cmd('STARTTLS', [220]);
          sock.removeAllListeners('data'); sock.removeAllListeners('error');
          await new Promise((r, j) => { const t = tls.connect({ socket: sock, servername: SMTP.host }, r); t.on('error', j); wire(t); });
          ehlo = await cmd('EHLO ichiban', [250]);
        }
        if (SMTP.user) {
          await cmd('AUTH LOGIN', [334]);
          await cmd(Buffer.from(SMTP.user).toString('base64'), [334]);
          await cmd(Buffer.from(SMTP.pass).toString('base64'), [235]);
        }
        await cmd(`MAIL FROM:<${addrOf(msg.from)}>`, [250]);
        for (const to of msg.to) await cmd(`RCPT TO:<${addrOf(to)}>`, [250, 251]);
        await cmd('DATA', [354]);
        await cmd(mime(msg).replace(/^\./gm, '..') + '\r\n.', [250]);
        sock.write('QUIT\r\n');
        done = true; sock.end(); resolve();
      };
      const start = () => run().catch(fail);
      if (SMTP.insecure) wire(net.connect(SMTP.port, SMTP.host, () => {})), start();
      else if (SMTP.port === 465) wire(tls.connect({ host: SMTP.host, port: 465, servername: SMTP.host })), start();
      else wire(net.connect(SMTP.port, SMTP.host)), start();
    });
  }

  // Resolves true when sent, false when not configured or failed (never throws: mail must not break an order).
  async function sendMail({ to, subject, html, replyTo, from }) {
    const list = (Array.isArray(to) ? to : String(to || '').split(',')).map((s) => String(s).trim()).filter((s) => /^[^@\s<>]+@[^@\s<>]+\.[^@\s<>]+$/.test(addrOf(s)));
    if (!transport || !list.length) return false;
    const msg = { from: from || FROM, to: list, subject: clean(subject), html: String(html || ''), replyTo: replyTo ? clean(replyTo) : '' };
    try { await (transport === 'resend' ? viaResend(msg) : viaSmtp(msg)); log.log(`MAIL sent (${transport}): ${msg.subject} -> ${list.length} recipient(s)`); return true; }
    catch (e) { log.error('mail failed:', e.message); sendMail.lastError = e.message; return false; }
  }
  sendMail.lastError = '';
  return { sendMail, configured: Boolean(transport), transport, from: FROM };
};
