/* Sending the e-mailed sign-in codes.
   1. Outlook / Microsoft 365 over SMTP (smtp.office365.com, port 587, STARTTLS) with one mailbox and its password, set under
      Admin > Users > "Sign-in code e-mail". Mail from our own Microsoft 365 to our own people arrives in a second or two.
   2. Brevo (the API key under Admin > Brevo e-mail) when SMTP is not set up, or as a fall-back when SMTP fails.
   Settings and password live in data\signin-mail-secrets.json (not in backups, the password is never sent back to the browser).
   No packages needed: a small SMTP client is built in below. */
'use strict';
const fs = require('fs'), path = require('path'), net = require('net'), tls = require('tls'), os = require('os'), crypto = require('crypto');

module.exports = function (ctx) {
  const { send, readBody, err, DATA, BREVO, FROM, FROM_NAME } = ctx;
  const FILE = path.join(DATA, 'signin-mail-secrets.json');
  let S = {}; try { S = JSON.parse(fs.readFileSync(FILE, 'utf8')); } catch (e) { S = {}; }
  const saveS = () => fs.writeFileSync(FILE, JSON.stringify(S), { mode: 0o600 });
  const smtpOn = () => !!(S.host && S.user && S.pass);
  const canSend = () => smtpOn() || BREVO.canSend();
  let last = null; // { via, ms, ok, error, when } - shown in Admin

  // ---------------------------------------------------------------- a minimal SMTP client (EHLO, STARTTLS, AUTH LOGIN, one message)
  function smtpSend(c, m) {
    return new Promise((ok, no) => {
      const port = +c.port || 587, host = c.host, local = /^(localhost|127\.0\.0\.1|::1)$/.test(host);
      let sock, buf = '', part = [], waiting = null, done = false;
      const queue = [];
      const fail = e => { if (done) return; done = true; try { sock.destroy(); } catch (x) { /* already closed */ } no(e); };
      const timer = setTimeout(() => fail(new Error('The mail server did not answer in time')), 20000);
      const onData = d => { // collects whole replies ("250-..." lines end with a "250 ..." line) into a queue
        buf += d.toString('utf8'); let i;
        while ((i = buf.indexOf('\r\n')) >= 0) {
          const line = buf.slice(0, i); buf = buf.slice(i + 2); part.push(line);
          if (/^\d{3}(?: |$)/.test(line)) { queue.push({ code: +line.slice(0, 3), text: part.join('\n') }); part = []; }
        }
        if (waiting && queue.length) { const w = waiting; waiting = null; w(queue.shift()); }
      };
      const attach = s => { sock = s; s.on('data', onData); s.on('error', fail); s.on('close', () => fail(new Error('The mail server closed the connection'))); };
      const read = () => new Promise(r => { if (queue.length) r(queue.shift()); else waiting = r; });
      const cmd = async (line, want, hide) => {
        sock.write(line + '\r\n'); const r = await read();
        if (!want.includes(r.code)) throw Object.assign(new Error((hide || line.split(' ')[0]) + ': ' + r.text.replace(/\n/g, ' ')), { smtp: r.code });
        return r;
      };
      const run = async () => {
        let r = await read(); if (r.code !== 220) throw new Error('Mail server said: ' + r.text);
        const me = os.hostname() || 'crm';
        r = await cmd('EHLO ' + me, [250]);
        if (port !== 465) {
          if (/STARTTLS/i.test(r.text)) {
            await cmd('STARTTLS', [220]); sock.removeListener('data', onData);
            await new Promise((res, rej) => { const t = tls.connect({ socket: sock, servername: host }, res); t.once('error', rej); attach(t); });
            r = await cmd('EHLO ' + me, [250]);
          } else if (!local) throw new Error('The mail server does not offer an encrypted connection (STARTTLS); the password is not sent');
        }
        await cmd('AUTH LOGIN', [334]);
        await cmd(Buffer.from(c.user).toString('base64'), [334], 'User name');
        await cmd(Buffer.from(c.pass).toString('base64'), [235], 'Password');
        await cmd('MAIL FROM:<' + c.user + '>', [250]);
        await cmd('RCPT TO:<' + m.to + '>', [250, 251]);
        await cmd('DATA', [354]);
        const b = 'b' + crypto.randomBytes(12).toString('hex'), b64 = s => Buffer.from(s, 'utf8').toString('base64').replace(/.{76}/g, '$&\r\n');
        const hdr = s => /^[\x20-\x7e]*$/.test(s) ? s : '=?UTF-8?B?' + Buffer.from(s).toString('base64') + '?=';
        const msg = ['From: ' + hdr(c.fromName || FROM_NAME) + ' <' + c.user + '>', 'To: <' + m.to + '>', 'Subject: ' + hdr(m.subject), 'Date: ' + new Date().toUTCString().replace('GMT', '+0000'),
          'Message-ID: <' + crypto.randomBytes(10).toString('hex') + '@' + c.user.split('@')[1] + '>', 'MIME-Version: 1.0', 'Content-Type: multipart/alternative; boundary="' + b + '"', '',
          '--' + b, 'Content-Type: text/plain; charset=utf-8', 'Content-Transfer-Encoding: base64', '', b64(m.text),
          '--' + b, 'Content-Type: text/html; charset=utf-8', 'Content-Transfer-Encoding: base64', '', b64(m.html), '--' + b + '--', ''].join('\r\n');
        await cmd(msg + '\r\n.', [250], 'Sending the message');
        sock.write('QUIT\r\n'); done = true; clearTimeout(timer); setTimeout(() => sock.destroy(), 500); ok();
      };
      attach(port === 465 ? tls.connect({ host, port, servername: host }) : net.connect({ host, port }));
      run().catch(e => { clearTimeout(timer); fail(e); });
    });
  }
  function explain(e) { // turn Microsoft's answers into something an admin can act on
    const t = String(e.message || e);
    if (/5\.7\.139|basic authentication is disabled|SmtpClientAuthentication is disabled/i.test(t)) return 'Microsoft 365 refused: SMTP sign-in (SMTP AUTH) is switched off for this mailbox or the whole tenant. Your Microsoft 365 admin can switch "Authenticated SMTP" on for this mailbox. If Microsoft no longer allows it, the Azure app route is needed. (' + t + ')';
    if (/535|5\.7\.3|Authentication unsuccessful/i.test(t)) return 'Microsoft 365 refused the mailbox or password. If the mailbox uses MFA, an app password may be needed. (' + t + ')';
    if (/SendAsDenied|5\.7\.60/i.test(t)) return 'Microsoft 365 does not let this mailbox send as that address. (' + t + ')';
    return t;
  }

  // ---------------------------------------------------------------- send one sign-in code e-mail: SMTP first, Brevo as fall-back
  async function sendCode(m) {
    const t0 = Date.now();
    if (smtpOn()) {
      try { await smtpSend(S, m); last = { via: 'Outlook SMTP', ms: Date.now() - t0, ok: true, when: new Date().toISOString() }; return last; }
      catch (e) { last = { via: 'Outlook SMTP', ok: false, error: explain(e), when: new Date().toISOString() }; console.error('Sign-in code by Outlook SMTP failed: ' + last.error + (BREVO.canSend() ? ' - trying Brevo' : '')); if (!BREVO.canSend()) throw e; }
    }
    if (!BREVO.canSend()) throw new Error('Sign-in code e-mail is not set up: add an Outlook mailbox under Admin > Users, or a Brevo key');
    await BREVO.sendMail({ to: m.to, toName: m.toName, from: FROM, fromName: FROM_NAME, subject: m.subject, html: m.html, text: m.text });
    last = Object.assign({ via: 'Brevo', ms: Date.now() - t0, ok: true, when: new Date().toISOString() }, last && !last.ok ? { smtpError: last.error } : {});
    return last;
  }

  const statusOut = () => ({ host: S.host || '', port: +S.port || 587, user: S.user || '', fromName: S.fromName || '', hasPass: !!S.pass, smtp: smtpOn(), brevo: BREVO.canSend(), brevoFrom: FROM, last });

  // ---------------------------------------------------------------- Admin > Users > Sign-in code e-mail (admin only; server.js checks the role)
  async function handle(req, res, url, u, codeMail) {
    const m = req.method, p = url.pathname;
    const json = async () => { try { return JSON.parse((await readBody(req, 1e5)).toString() || '{}'); } catch (e) { throw err(400, 'Bad request'); } };
    if (p === '/api/users-mail' && m === 'GET') return send(req, res, 200, statusOut());
    if (p === '/api/users-mail' && m === 'PUT') {
      const j = await json();
      if (j.clear) S = {};
      else {
        const host = String(j.host || '').trim().toLowerCase(), user = String(j.user || '').trim().toLowerCase(), port = Math.round(+j.port) || 587;
        if (!/^[a-z0-9.-]+$/.test(host)) throw err(400, 'Type the mail server, for Outlook / Microsoft 365: smtp.office365.com');
        if (!/^[^\s@]+@[^\s@]+\.[a-z]{2,}$/.test(user)) throw err(400, 'Type the full mailbox address, for example noreply@tritorc.com');
        if (!(port > 0 && port < 65536)) throw err(400, 'Port: 587 for Outlook / Microsoft 365');
        S.host = host; S.port = port; S.user = user; S.fromName = String(j.fromName || '').trim().slice(0, 60);
        if (typeof j.pass === 'string' && j.pass) S.pass = j.pass;
        if (!S.pass) throw err(400, 'Type the mailbox password');
      }
      saveS(); return send(req, res, 200, statusOut());
    }
    if (p === '/api/users-mail/test' && m === 'POST') {
      const to = String(u.email || '').trim(); if (!to) throw err(400, 'Put your own e-mail address on your user (the Email column) first - the test goes there');
      const mail = codeMail(u.name || u.id, '123456');
      try { const r = await sendCode({ to, toName: u.name, subject: 'Test: ' + mail.subject, html: mail.html, text: mail.text }); return send(req, res, 200, Object.assign({ to }, r, { status: statusOut() })); }
      catch (e) { throw err(502, explain(e)); }
    }
    throw err(404, 'Not found');
  }

  return { canSend, sendCode, handle, _smtpSend: smtpSend };
};
