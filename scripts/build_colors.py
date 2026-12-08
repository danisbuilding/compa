"""Builds web/public/colors/index.html (temporary color review page)."""
import re
u=lambda i,w=800:f'https://images.unsplash.com/photo-{i}?auto=format&fit=crop&w={w}&q=75'
PHOTOS={'p_chair':'1579656381229-15bdb188da49','p_table':'1795640010496-c8c895835118','p_lamp':'1759647020559-2f91a4290ae4',
        'p_mirror':'1781249144138-0c63b4d5876e','p_rug':'1564444247765-a377a8bfd0b8','p_vase':'1631125915902-d8abe9225ff2'}
ic=lambda d,w=18:f'<svg width="{w}" height="{w}" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round">{d}</svg>'
ICONS={'i_heart':ic('<path d="M12 20s-7-4.4-7-10a4 4 0 0 1 7-2.6A4 4 0 0 1 19 10c0 5.6-7 10-7 10z"/>',20),'i_arrow':ic('<path d="M5 12h14M13 6l6 6-6 6"/>'),
 'i_copy':ic('<rect x="9" y="9" width="11" height="11" rx="2"/><path d="M5 15V5a2 2 0 0 1 2-2h8"/>',14),'i_lock':ic('<rect x="5" y="11" width="14" height="9" rx="2"/><path d="M8 11V8a4 4 0 0 1 8 0v3"/>',13),
 'i_pin':ic('<path d="M12 21s-6-5.3-6-11a6 6 0 0 1 12 0c0 5.7-6 11-6 11z"/><circle cx="12" cy="10" r="2"/>',13)}
t=open('scripts/colors_template.html').read()
for k,v in PHOTOS.items(): t=t.replace('{{%s}}'%k,u(v))
for k,v in ICONS.items(): t=t.replace('{{%s}}'%k,v)
assert not re.findall(r'\{\{\w+\}\}',t)
open('web/public/colors/index.html','w').write(t)
