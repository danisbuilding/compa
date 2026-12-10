// The example sale shown from the homepage (/s/demo). Static data, nothing is stored or sent.
import { METHODS, USD_METHODS, err } from './util.js';
import { mxnUsd } from './services.js';

const img = (id) => `https://images.unsplash.com/photo-${id}?auto=format&fit=crop&w=1000&q=75`;
const piece = (id, photo, price, category, room, en, es, den, des, status = 'available') => ({
  id, title_en: en, title_es: es, desc_en: den, desc_es: des, price_mxn: price, category, room, status, sort: 0,
  photos: [{ id: `${id}-1`, url: img(photo), width: 1000, height: 1250 }],
});

const ITEMS = [
  piece('d1', '1579656381229-15bdb188da49', 3000, 'furniture', 'living', 'Leather armchair', 'Sillón de piel',
    'Top-grain leather, beautifully worn in. No tears or stains.', 'Piel de grano superior, con un desgaste bonito. Sin rasgaduras ni manchas.'),
  piece('d2', '1717416697617-35e85462f812', 3300, 'furniture', 'living', 'Travertine side table', 'Mesa auxiliar de travertino',
    'Solid travertine pedestal, 50 cm tall. Heavy, so pickup with two people.', 'Pedestal de travertino sólido, 50 cm de alto. Pesa, mejor recoger entre dos.'),
  piece('d3', '1768687983413-adacbda44369', 6500, 'furniture', 'living', 'Ochre leather lounge chair', 'Silla lounge de piel ocre',
    'Steel frame, tufted leather cushions. A statement piece.', 'Estructura de acero y cojines de piel capitonada. Una pieza protagonista.'),
  piece('d4', '1759647020559-2f91a4290ae4', 1700, 'lighting', 'living', 'Floor lamp', 'Lámpara de pie',
    'Brass stem, linen shade, warm light. Bulb included.', 'Base de latón, pantalla de lino, luz cálida. Incluye foco.'),
  piece('d5', '1643569556871-91ec60671ed7', 800, 'ceramics', 'bedroom', 'Ceramic vase', 'Jarrón de cerámica',
    'Matte stoneware ring vase, 25 cm.', 'Jarrón de gres mate en forma de aro, 25 cm.'),
  piece('d6', '1774499647306-948c09257da7', 2200, 'decor', 'bedroom', 'Vintage mirror', 'Espejo vintage',
    'Carved white frame, 60 × 120 cm.', 'Marco blanco tallado, 60 × 120 cm.'),
  piece('d7', '1597696929736-6d13bed8e6a8', 1200, 'ceramics', 'dining', 'Set of five vases', 'Set de cinco jarrones',
    'Neutral glazes, mixed sizes. Sold together.', 'Esmaltes neutros, varios tamaños. Se venden juntos.', 'sold'),
  piece('d8', '1605797063353-4cbcb6027f2c', 4500, 'furniture', 'studio', 'Club chair', 'Sillón club',
    'Cognac leather with brass nailheads.', 'Piel color coñac con tachuelas de latón.'),
  piece('d9', '1564444247765-a377a8bfd0b8', 4000, 'textiles', 'bedroom', 'Wool rug', 'Tapete de lana',
    'Hand-knotted, 160 × 230 cm.', 'Anudado a mano, 160 × 230 cm.'),
];
const METHODS_ON = ['spei', 'debit_card', 'venmo', 'zelle', 'cash'];

function slots() {
  const out = [];
  const d = new Date();
  for (let k = 1; k <= 12; k++) {
    const day = new Date(d.getTime() + k * 86400000).toISOString().slice(0, 10);
    if (k % 3 === 0) continue;
    out.push({ date: day, part: k % 2 ? 'afternoon' : 'morning' });
    if (k % 4 === 1) out.push({ date: day, part: 'evening' });
  }
  return out;
}

export function demoRoutes(app) {
  app.get('/api/s/demo', async (c) => c.json({
    sale: { slug: 'demo', title_en: 'Ana’s moving sale', title_es: 'Venta de mudanza de Ana', default_lang: 'en', status: 'live', delivery_enabled: true, own_delivery_enabled: true, pickup_area: 'Arts district', theme: 'sand' },
    seller: { name: 'Ana', channel: 'whatsapp' },
    items: ITEMS,
    slots: slots(),
    methods: METHODS.filter((m) => METHODS_ON.includes(m)),
    usdMethods: USD_METHODS,
    fx: await mxnUsd(c.env),
    preview: false,
    demo: true,
  }));

  app.post('/api/s/demo/inquiries', (c) => c.json({ ok: true, token: 'demo', requestUrl: '/r/demo', contactLink: null, channel: 'whatsapp', demo: true }));

  app.get('/api/r/demo', async (c) => {
    const items = [ITEMS[0], ITEMS[3]];
    const subtotal = items.reduce((s, i) => s + i.price_mxn, 0);
    const day = new Date(Date.now() + 2 * 86400000).toISOString().slice(0, 10);
    return c.json({
      inquiry: { buyer_name: 'Sam', lang: 'en', status: 'released', fulfilment: 'pickup', slot_date: day, slot_part: 'afternoon', other_time: '', address: null, preferred_method: 'spei', created_at: new Date().toISOString(), confirmed_at: new Date().toISOString(), reported_paid_at: null, paid: false },
      sale: { slug: 'demo', title_en: 'Ana’s moving sale', title_es: 'Venta de mudanza de Ana', pickup_area: 'Arts district' },
      seller: { name: 'Ana', channel: 'whatsapp' },
      contactLink: null,
      items: items.map((i) => ({ id: i.id, title_en: i.title_en, title_es: i.title_es, price_mxn: i.price_mxn, sold_elsewhere: false, photo: i.photos[0].url })),
      subtotal, delivery: 0, deliveryPending: false, total: subtotal, pickupAddress: 'Calle Ejemplo 12, int. 3',
      released: [
        { method: 'spei', details: { clabe: '000000000000000000', holder: 'Ana (example)', bank: 'Example Bank' } },
        { method: 'cash', details: {} },
      ],
      cardAvailable: false,
      fx: await mxnUsd(c.env),
      demo: true,
    });
  });
  app.post('/api/r/demo/paid', (c) => c.json({ ok: true, demo: true }));
  app.post('/api/r/demo/delete', (c) => c.json({ ok: true }));
  app.post('/api/r/demo/checkout', (c) => err(c, 'card_not_available', 400));
}
