import { useEffect, useRef, useState } from 'react';
import { useI18n } from '../../i18n.jsx';
import { api, errorText, Field, Icon, Link, Loading, navigate, Toggle } from '../../lib.jsx';
import { framePhoto } from '../../photo.js';
import { useSeller } from './SellerApp.jsx';

const ROOMS = ['living', 'dining', 'bedroom', 'kitchen', 'studio', 'bathroom', 'outdoor', 'closet', 'other'];
const MAX_PHOTOS = 4; // matches MAX_PHOTOS in src/seller.js
const CATS = ['furniture', 'lighting', 'decor', 'ceramics', 'kitchen', 'textiles', 'art', 'electronics', 'clothing', 'plants', 'books', 'ride', 'other'];

export default function ItemEditor({ id }) {
  const { t, lang } = useI18n();
  const other = lang === 'en' ? 'es' : 'en';
  const [loaded, setLoaded] = useState(!id);
  const { me } = useSeller();
  const cur = me?.priceCurrencies || { all: ['MXN'], on: ['MXN'] };
  const [form, setForm] = useState({ title: '', desc: '', price: '', currency: 'MXN', category: '', room: '', other_title: '', other_desc: '', other_auto: true });
  const [photos, setPhotos] = useState([]); // saved: {id,url}
  const [pending, setPending] = useState([]); // {key, blob, url, width, height}
  const [clean, setClean] = useState(true);
  const [busy, setBusy] = useState('');
  const [progress, setProgress] = useState('');
  const [error, setError] = useState('');
  const [confirmDelete, setConfirmDelete] = useState(false);
  const fileRef = useRef();

  useEffect(() => {
    api('/api/items').then(({ items }) => {
      if (!id) return;
      const it = items.find((x) => x.id === id);
      if (!it) return navigate('/seller');
      setForm({
        title: it[`title_${lang}`] || it[`title_${other}`],
        desc: it[`desc_${lang}`] || '',
        price: String(it.price_mxn),
        currency: it.price_currency || 'MXN',
        category: it.category,
        room: it.room,
        other_title: it[`title_${other}`] || '',
        other_desc: it[`desc_${other}`] || '',
        other_auto: !!it.other_auto,
      });
      setPhotos(it.photos);
      setLoaded(true);
    });
  }, [id, lang]);

  const set = (k) => (e) => setForm((f) => ({ ...f, [k]: e?.target ? e.target.value : e }));

  async function addFiles(files) {
    setError('');
    const room = MAX_PHOTOS - photos.length - pending.length;
    if ([...files].length > room) setError(t('err.too_many_photos'));
    for (const file of [...files].slice(0, Math.max(0, room))) {
      setBusy('photo');
      try {
        const out = await framePhoto(file, {
          clean,
          onProgress: (stage, frac) => setProgress(stage === 'model' ? t('editor.loadingModel') : stage === 'cleaning' ? t('editor.cleaning') : t('editor.framing')),
        });
        setPending((p) => [...p, { key: Math.random().toString(36).slice(2), ...out, url: URL.createObjectURL(out.blob) }]);
      } catch (e) {
        console.error(e);
        setError(t('editor.photoFailed'));
      }
    }
    setBusy('');
    setProgress('');
  }

  async function save(e) {
    e.preventDefault();
    setError('');
    setBusy('save');
    try {
      const body = {
        source_lang: lang,
        title: form.title,
        desc: form.desc,
        price_mxn: Number(String(form.price).replace(/[^\d.]/g, '')),
        price_currency: form.currency,
        category: form.category,
        room: form.room,
        other_auto: form.other_auto,
        other_title: form.other_title,
        other_desc: form.other_desc,
      };
      const r = id ? await api(`/api/items/${id}`, { method: 'PUT', body }) : await api('/api/items', { method: 'POST', body });
      for (const p of pending) {
        await api(`/api/items/${r.id}/photos?w=${p.width}&h=${p.height}`, { method: 'POST', raw: p.blob, headers: { 'Content-Type': p.blob.type } });
      }
      navigate('/seller?tab=pieces');
    } catch (err) {
      setError(errorText(t, err));
      setBusy('');
    }
  }

  async function removePhoto(p) {
    await api(`/api/photos/${p.id}`, { method: 'DELETE' }).catch(() => {});
    setPhotos((xs) => xs.filter((x) => x.id !== p.id));
  }
  async function makeFirst(p) {
    await api(`/api/photos/${p.id}/first`, { method: 'PUT' }).catch(() => {});
    setPhotos((xs) => [p, ...xs.filter((x) => x.id !== p.id)]);
  }
  async function del() {
    await api(`/api/items/${id}`, { method: 'DELETE' });
    navigate('/seller?tab=pieces');
  }

  if (!loaded) return <Loading />;
  return (
    <form className="page editor" onSubmit={save}>
      <div className="row between">
        <Link to="/seller?tab=pieces" className="back"><Icon name="back" />{t('back')}</Link>
        <h1 className="h2">{id ? t('editor.edit') : t('editor.new')}</h1>
        <span style={{ width: 60 }} />
      </div>

      <div className="photo-grid">
        {photos.map((p, i) => (
          <figure key={p.id} className="photo-tile">
            <img src={p.url} alt="" />
            {i === 0 ? <span className="chip on-photo">{t('editor.cover')}</span> : <button type="button" className="chip on-photo" onClick={() => makeFirst(p)}>{t('editor.makeCover')}</button>}
            <button type="button" className="tile-x" aria-label={t('editor.removePhoto')} onClick={() => removePhoto(p)}><Icon name="close" size={14} /></button>
          </figure>
        ))}
        {pending.map((p, i) => (
          <figure key={p.key} className="photo-tile">
            <img src={p.url} alt="" />
            <span className="chip on-photo">{photos.length === 0 && i === 0 ? t('editor.cover') : t('editor.notSaved')}</span>
            <button type="button" className="tile-x" aria-label={t('editor.removePhoto')} onClick={() => setPending((xs) => xs.filter((x) => x.key !== p.key))}><Icon name="close" size={14} /></button>
          </figure>
        ))}
        {(photos.length + pending.length < MAX_PHOTOS || busy === 'photo') && (
          <button type="button" className="photo-add" onClick={() => fileRef.current.click()} disabled={busy === 'photo'}>
            <Icon name="camera" size={26} />
            <span>{busy === 'photo' ? progress || t('editor.working') : t('editor.addPhoto')}</span>
          </button>
        )}
        <input ref={fileRef} type="file" accept="image/*" multiple hidden onChange={(e) => { addFiles(e.target.files); e.target.value = ''; }} />
      </div>
      <p className="muted small photo-count">{t('editor.photoCount', { n: photos.length + pending.length, max: MAX_PHOTOS })}</p>
      <div className="row between">
        <span className="small">{t('editor.clean')}<br /><span className="muted">{t('editor.cleanHint')}</span></span>
        <Toggle checked={clean} onChange={setClean} label={t('editor.clean')} />
      </div>

      <Field label={t('editor.title')}>
        <input required value={form.title} onChange={set('title')} maxLength={120} />
      </Field>
      <Field label={t('editor.price')}>
        <div className="price-row">
          <input required inputMode="numeric" value={form.price} onChange={set('price')} placeholder="3,200" aria-label={t('editor.price')} />
          <select value={form.currency} onChange={set('currency')} aria-label={t('editor.currency')}>
            {cur.all.map((c) => <option key={c} value={c} disabled={!cur.on.includes(c)}>{c}</option>)}
          </select>
        </div>
      </Field>
      <fieldset className="field">
        <legend className="field-label">{t('editor.room')}</legend>
        <div className="chips">
          {ROOMS.map((r) => (
            <button type="button" key={r} className="chip-btn" aria-pressed={form.room === r} onClick={() => setForm((f) => ({ ...f, room: f.room === r ? '' : r }))}>
              {t(`room.${r}`)}
            </button>
          ))}
        </div>
      </fieldset>
      <fieldset className="field">
        <legend className="field-label">{t('editor.category')}</legend>
        <div className="chips">
          {CATS.map((c) => {
            const label = t(`cat.${c}`);
            return (
              <button type="button" key={c} className="chip-btn" aria-pressed={form.category === c} onClick={() => setForm((f) => ({ ...f, category: f.category === c ? '' : c }))}>
                {label}
              </button>
            );
          })}
        </div>
      </fieldset>
      <Field label={t('editor.desc')}>
        <textarea rows={4} value={form.desc} onChange={set('desc')} maxLength={1500} placeholder={t('editor.descPh')} />
      </Field>

      <div className="other-lang">
        <div className="row between">
          <span className="small strong">{t('editor.otherLang', { lang: t(`lang.${other}`) })}</span>
          <span className="row gap-s small">
            {t('editor.auto')}
            <Toggle checked={form.other_auto} onChange={(v) => setForm((f) => ({ ...f, other_auto: v }))} label={t('editor.auto')} />
          </span>
        </div>
        {form.other_auto ? (
          <p className="muted small">{form.other_title ? `${form.other_title} — ${form.other_desc}` : t('editor.autoNote')}</p>
        ) : (
          <>
            <Field label={t('editor.title')}><input value={form.other_title} onChange={set('other_title')} maxLength={120} /></Field>
            <Field label={t('editor.desc')}><textarea rows={3} value={form.other_desc} onChange={set('other_desc')} maxLength={1500} /></Field>
          </>
        )}
      </div>

      {error && <p className="error" role="alert">{error}</p>}
      <button className="btn wide" disabled={!!busy}>{busy === 'save' ? t('saving') : t('editor.save')}</button>
      {id && (
        <div className="center">
          {confirmDelete ? (
            <span className="row gap-s">
              <button type="button" className="btn small danger" onClick={del}>{t('editor.deleteYes')}</button>
              <button type="button" className="link" onClick={() => setConfirmDelete(false)}>{t('cancel')}</button>
            </span>
          ) : (
            <button type="button" className="link muted" onClick={() => setConfirmDelete(true)}>{t('editor.delete')}</button>
          )}
        </div>
      )}
    </form>
  );
}
