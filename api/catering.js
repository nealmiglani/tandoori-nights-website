// Vercel serverless function — catering form handler.
// Validates + sanitizes input, blocks spam (honeypot), and emails the lead through
// Google Workspace via Gmail SMTP (nodemailer + an App Password — no third-party email service).
// Env vars: GMAIL_USER (a Workspace address), GMAIL_APP_PASSWORD (Google App Password, 2-Step required).
// Optional: CATERING_TO (where leads land; defaults to GMAIL_USER).

const nodemailer = require('nodemailer');

const MAX = { name: 100, email: 150, phone: 30, text: 120, notes: 2000 };
const clip = (v, n) => String(v == null ? '' : v).trim().slice(0, n);
const oneLine = (v, n) => clip(v, n).replace(/[\r\n\t]+/g, ' '); // no email-header injection
const esc = (v) => String(v).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');

let transporter = null;
function mailer() {
  if (transporter) return transporter;
  transporter = nodemailer.createTransport({
    host: 'smtp.gmail.com', port: 465, secure: true,
    auth: { user: process.env.GMAIL_USER, pass: process.env.GMAIL_APP_PASSWORD },
  });
  return transporter;
}

module.exports = async (req, res) => {
  if (req.method !== 'POST') { res.setHeader('Allow', 'POST'); res.status(405).send('Method Not Allowed'); return; }

  const b = (req.body && typeof req.body === 'object') ? req.body : {};

  // Honeypot — real users never fill the hidden "company" field. Silently accept bots.
  if (clip(b.company, 50)) { res.writeHead(303, { Location: '/thanks/' }); res.end(); return; }

  const name = oneLine(b.name, MAX.name);
  const email = oneLine(b.email, MAX.email);
  const phone = oneLine(b.phone, MAX.phone);
  const date = oneLine(b.date, MAX.text);
  const guests = oneLine(b.guests, MAX.text);
  const event = oneLine(b.event, MAX.text);
  const service = oneLine(b.service, MAX.text);
  const notes = clip(b.notes, MAX.notes);

  if (!name || !/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(email) || phone.length < 7) {
    res.status(400).send('Please fill in your name, a valid email, and a phone number, then try again.');
    return;
  }

  const user = process.env.GMAIL_USER;
  const pass = process.env.GMAIL_APP_PASSWORD;
  const to = process.env.CATERING_TO || user;
  if (!user || !pass) {
    console.error('catering: missing GMAIL_USER or GMAIL_APP_PASSWORD env var');
    res.status(500).send('The form is not configured yet. Please call us at 301-947-4007.');
    return;
  }

  const subject = oneLine(`Catering request — ${name}${guests ? ` (${guests} guests)` : ''}`, 180);
  const rows = [
    ['Name', name], ['Email', email], ['Phone', phone], ['Event date', date || '—'],
    ['Guests', guests || '—'], ['Event type', event || '—'], ['Service', service || '—'],
  ];
  const text = `New catering request from tandoorinightsmd.com\n\n`
    + rows.map(([k, v]) => `${k}: ${v}`).join('\n') + `\n\nNotes:\n${notes || '—'}`;
  const html = `<h2 style="font-family:sans-serif">New catering request</h2>`
    + `<table style="font-family:sans-serif;font-size:14px;border-collapse:collapse">`
    + rows.map(([k, v]) => `<tr><td style="padding:3px 12px 3px 0;color:#666">${k}</td><td><b>${esc(v)}</b></td></tr>`).join('')
    + `</table><p style="font-family:sans-serif;font-size:14px"><b>Notes:</b><br>${esc(notes || '—').replace(/\n/g, '<br>')}</p>`;

  try {
    await mailer().sendMail({ from: `"Tandoori Nights Website" <${user}>`, to, replyTo: email, subject, text, html });
  } catch (e) {
    console.error('catering: send failed', e && e.message);
    res.status(502).send('Sorry — we could not send your request. Please call us at 301-947-4007.');
    return;
  }

  res.writeHead(303, { Location: '/thanks/' });
  res.end();
};
