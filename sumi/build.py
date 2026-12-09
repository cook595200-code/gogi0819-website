from pathlib import Path
import json,html
root=Path(__file__).resolve().parent
dist=root/'dist'
data=json.loads((dist/'menu.json').read_text(encoding='utf-8'))
cards=[]
for i in data['items']:
    meta=[]
    if i.get('weight_g'):meta.append(str(i['weight_g'])+'g')
    if i.get('servings'):meta.append(str(i['servings'])+'인분')
    if i.get('volume_cc'):meta.append(str(i['volume_cc'])+'cc')
    if i.get('price_per_100g_krw'):meta.append('100g당 '+format(i['price_per_100g_krw'],',')+'원')
    if not meta:meta.append(i['category'])
    name=html.escape(i['name_ko']); ident=html.escape(i['id']); price=format(i['price_krw'],',')
    photo=i.get('photo')
    visual=''
    caption=''
    if photo:
        assert photo.startswith('assets/') and '..' not in photo
        assert (dist/photo).is_file(),photo
        visual=f'<span class="menu-card-visual"><img src="{html.escape(photo)}" alt="{name} 메뉴 사진" loading="lazy" width="180" height="150"></span>'
        caption='<span class="photo-caption">실물과 다를 수 있습니다</span>'
    card_class='menu-card has-photo' if photo else 'menu-card'
    cards.append(f'<article class="{card_class}" data-id="{ident}"><button type="button" data-item="{ident}" aria-label="{name} {price}원 자세히 보기">{visual}<div class="menu-card-content"><div><h3>{name}</h3><small>{html.escape(" · ".join(meta))}</small></div><strong>{price}<span>원</span></strong></div>{caption}</button></article>')
template=(root/'index.template.html').read_text(encoding='utf-8')
output=template.replace('{{MENU_CARDS}}','\n'.join(cards)).replace('{{MENU_JSON}}',json.dumps(data,ensure_ascii=False).replace('<','\u003c'))
assert '{{MENU_' not in output
(dist/'index.html').write_text(output,encoding='utf-8')
print('Built',len(cards),'menu entries')
