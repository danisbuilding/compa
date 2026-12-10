// Messages the server writes (WhatsApp/email text, notification emails), in both languages.
import { fmtMXN } from './util.js';

const PART_LABEL = {
  en: { morning: 'morning (9–12)', afternoon: 'afternoon (12–6)', evening: 'evening (6–9)' },
  es: { morning: 'en la mañana (9–12)', afternoon: 'en la tarde (12–6)', evening: 'en la noche (6–9)' },
};

export const METHOD_LABEL = {
  en: { card: 'card', spei: 'SPEI transfer', debit_card: 'transfer to debit card', cash: 'cash', venmo: 'Venmo', zelle: 'Zelle', paypal: 'PayPal', wise: 'Wise' },
  es: { card: 'tarjeta', spei: 'transferencia SPEI', debit_card: 'transferencia a tarjeta de débito', cash: 'efectivo', venmo: 'Venmo', zelle: 'Zelle', paypal: 'PayPal', wise: 'Wise' },
};

function dateLabel(date, lang) {
  if (!date) return '';
  const d = new Date(date + 'T12:00:00Z');
  return new Intl.DateTimeFormat(lang === 'es' ? 'es-MX' : 'en-US', { weekday: 'long', day: 'numeric', month: 'long', timeZone: 'UTC' }).format(d);
}

// Buyer → seller, opened in WhatsApp or email after the buyer saves their request.
export function buyerMessage({ lang, buyerName, sellerName, items, fulfilment, slotDate, slotPart, otherTime, address, method, requestUrl }) {
  const es = lang === 'es';
  const list = items.map((i) => `— ${es ? i.title_es || i.title_en : i.title_en || i.title_es} · ${fmtMXN(i.price_mxn)}`).join('\n');
  const hi = es ? `Hola ${sellerName || ''}, soy ${buyerName}.` : `Hi ${sellerName || ''}, it’s ${buyerName}.`;
  const want = es ? 'Me interesan estas piezas de tu venta:' : 'I’m interested in these pieces from your sale:';
  let how;
  if (fulfilment === 'delivery') {
    const where = [address?.street, address?.colonia, address?.cp].filter(Boolean).join(', ');
    how = es ? `Me gustaría envío a ${where}.` : `I’d like delivery to ${where}.`;
  } else if (fulfilment === 'own') {
    const at = slotDate ? `${dateLabel(slotDate, es ? 'es' : 'en')} ${PART_LABEL[es ? 'es' : 'en'][slotPart] || ''}`.trim() : otherTime;
    how = es ? `Yo me encargo del envío. Mi chofer podría pasar: ${at}.` : `I’ll arrange delivery. My driver could come by: ${at}.`;
  } else if (slotDate) {
    how = es
      ? `¿Puedo pasar por ellas el ${dateLabel(slotDate, 'es')} ${PART_LABEL.es[slotPart] || ''}?`
      : `Could I pick them up on ${dateLabel(slotDate, 'en')}, ${PART_LABEL.en[slotPart] || ''}?`;
  } else {
    how = es ? `Para recoger, propongo: ${otherTime}.` : `For pickup, I suggest: ${otherTime}.`;
  }
  const pay = method ? (es ? `Prefiero pagar con ${METHOD_LABEL.es[method]}.` : `I’d prefer to pay by ${METHOD_LABEL.en[method]}.`) : '';
  const link = es ? `Mi pedido: ${requestUrl}` : `My request: ${requestUrl}`;
  return [hi, want, list, how, pay, link].filter(Boolean).join('\n');
}

// Seller → buyer, sent when the seller releases payment details.
export function releaseMessage({ lang, buyerName, sellerName, requestUrl }) {
  return lang === 'es'
    ? `Hola ${buyerName}, soy ${sellerName}. ¡Gracias por tu interés! Aquí están los datos para pagar y los detalles de tu pedido: ${requestUrl}`
    : `Hi ${buyerName}, it’s ${sellerName}. Thanks for your interest! Here’s how to pay and the details of your request: ${requestUrl}`;
}

export function loginEmail({ lang, link }) {
  const es = lang === 'es';
  const subject = es ? 'Tu enlace para entrar a Tamero' : 'Your Tamero sign-in link';
  const text = es
    ? `Entra a Tamero con este enlace (vale 30 minutos):\n\n${link}\n\nSi no lo pediste, ignora este correo.`
    : `Sign in to Tamero with this link (valid for 30 minutes):\n\n${link}\n\nIf you didn’t ask for it, ignore this email.`;
  const origin = new URL(link).origin;
  const html = `<div style="font-family:Helvetica,Arial,sans-serif;font-size:15px;color:#3A342D;line-height:1.5">
<p style="margin:0 0 16px"><img src="${origin}/seal-96.png" width="40" height="40" alt="" style="vertical-align:middle;margin-right:10px"><span style="font-family:Georgia,serif;font-size:24px;vertical-align:middle">Tamero</span></p>
<p>${es ? 'Entra a Tamero con este botón. El enlace vale 30 minutos.' : 'Sign in to Tamero with this button. The link is valid for 30 minutes.'}</p>
<p><a href="${link}" style="display:inline-block;background:#3A342D;color:#fff;padding:12px 20px;border-radius:12px;text-decoration:none">${es ? 'Entrar' : 'Sign in'}</a></p>
<p style="color:#6b6b6b;font-size:13px">${es ? 'Si no lo pediste, ignora este correo.' : 'If you didn’t ask for it, ignore this email.'}</p></div>`;
  return { subject, text, html };
}

export function newInquiryEmail({ lang, buyerName, items, panelUrl }) {
  const es = lang === 'es';
  const names = items.map((i) => (es ? i.title_es || i.title_en : i.title_en || i.title_es)).join(', ');
  return {
    subject: es ? `${buyerName} quiere: ${names}` : `${buyerName} is interested in ${names}`,
    text: (es ? `Nuevo interesado en tu venta de Tamero.\n\n` : `New request on your Tamero sale.\n\n`) + `${panelUrl}`,
  };
}

export function paidReportEmail({ lang, buyerName, panelUrl }) {
  const es = lang === 'es';
  return {
    subject: es ? `${buyerName} dice que ya pagó` : `${buyerName} says they’ve paid`,
    text: (es ? 'Revisa tu cuenta y márcalo como pagado:\n\n' : 'Check your account and mark it paid:\n\n') + panelUrl,
  };
}

export function buyerDeletedEmail({ lang, buyerName }) {
  const es = lang === 'es';
  return {
    subject: es ? `${buyerName} borró su solicitud` : `${buyerName} deleted their request`,
    text: es
      ? 'Borró su solicitud y sus datos de contacto en Tamero. Las piezas que tenías apartadas para esa persona volvieron a estar disponibles.'
      : 'They deleted their request and contact details on Tamero. Any pieces you had on hold for them are available again.',
  };
}
