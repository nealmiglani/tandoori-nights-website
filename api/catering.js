// Vercel serverless function — catering form handler.
// Validates + sanitizes input, blocks spam (honeypot), and emails the lead via Resend.
// No npm dependencies (uses built-in fetch). Env vars required: RESEND_API_KEY, CATERING_TO.
// Optional: CATERING_FROM (must be on a Resend-verified domain).

const MAX = { name: 100, email: 150, phone: 30, text: 120, notes: 2000 };

function clip(v, n) { return String(v == null ? '' : v).trim().slice(0, n); }
// strip CR/LF so nothing can be injected into email headers (subject/reply-to)
function oneLine(v, n) { return clip(v, n).replace(/[\r\n\t]+/g, ' '); }
function esc(v) { return String(v).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;'); }

module.exports = async (req, res) => {
  if (req.method !== 'POST') {
    res.setHeader('Allow', 'POST');
    res.status(405).send('Method Not Allowed');
    return;
  }

  const b = (req.body && typeof req.body === 'object') ? req.body : {};

  // Honeypot: real users never fill the hidden "company" field. Silently accept bots.
  if (clip(b.company, 50)) { res.writeHead(303, { Location: '/thanks/' }); res.end(); return; }

  const name = oneLine(b.name, MAX.name);
  const email = oneLine(b.email, MAX.email);
  const phone = oneLine(b.phone, MAX.phone);
  const date = oneLine(b.date, MAX.text);
  const guests = oneLine(b.guests, MAX.text);
  const event = oneLine(b.event, MAX.text);
  const service = oneLine(b.service, MAX.text);
  const notes = clip(b.notes, MAX.notes);

  const emailOk = /^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(email);
  if (!name || !emailOk || phone.length < 7) {
    res.status(400).send('Please fill in your name, a valid email, and a phone number, then try again.');
    return;
  }

  const apiKey = process.env.RESEND_API_KEY;
  const to = process.env.CATERING_TO;
  const from = process.env.CATERING_FROM || 'Tandoori Nights Website <onboarding@resend.dev>';
  if (!apiKey || !to) {
    console.error('catering: missing RESEND_API_KEY or CATERING_TO env var');
    res.status(500).send('The form is not configured yet. Please call us at 301-947-4007.');
    return;
  }

  const subject = oneLine(`Catering request — ${name}${guests ? ` (${guests} guests)` : ''}`, 180);
  const lines = [
    `New catering request from tandoorinightsmd.com`, '',
    `Name:        ${name}`,
    `Email:       ${email}`,
    `Phone:       ${phone}`,
    `Event date:  ${date || '—'}`,
    `Guests:      ${guests || '—'}`,
    `Event type:  ${event || '—'}`,
    `Service:     ${service || '—'}`, '',
    `Notes:`, notes || '—',
  ];
  const html = `<pre style="font:14px/1.5 monospace">${esc(lines.join('\n'))}</pre>`;

  try {
    const r = await fetch('https://api.resend.com/emails', {
      method: 'POST',
      headers: { Authorization: `Bearer ${apiKey}`, 'Content-Type': 'application/json' },
      body: JSON.stringify({ from, to, reply_to: email, subject, text: lines.join('\n'), html }),
    });
    if (!r.ok) {
      console.error('catering: resend error', r.status, await r.text().catch(() => ''));
      res.status(502).send('Sorry — we could not send your request. Please call us at 301-947-4007.');
      return;
    }
  } catch (e) {
    console.error('catering: send failed', e);
    res.status(502).send('Sorry — we could not send your request. Please call us at 301-947-4007.');
    return;
  }

  res.writeHead(303, { Location: '/thanks/' });
  res.end();
};
