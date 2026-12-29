from pathlib import Path
import html
import json

root = Path(__file__).resolve().parent
dist = root / "dist"
data = json.loads((dist / "menu.json").read_text(encoding="utf-8"))

cards = []
for item in data["items"]:
    meta = []
    if item.get("weight_g"):
        meta.append(f"{item['weight_g']}g")
    if item.get("servings"):
        meta.append(f"{item['servings']}인분")
    if item.get("volume_cc"):
        meta.append(f"{item['volume_cc']}cc")
    if item.get("price_per_100g_krw"):
        meta.append(f"100g당 {item['price_per_100g_krw']:,}원")
    if not meta:
        meta.append(item["category"])

    name = html.escape(item["name_ko"])
    ident = html.escape(item["id"])
    price_val = int(item["price_krw"])
    takeout_val = int(item.get("takeout_price_krw", price_val))
    price = f"{price_val:,}"
    takeout_price = f"{takeout_val:,}"
    photo = item.get("photo")
    visual = ""
    caption = ""
    if photo:
        assert photo.startswith("assets/") and ".." not in photo
        assert (dist / photo).is_file(), photo
        visual = (
            f'<span class="menu-card-visual">'
            f'<img src="{html.escape(photo)}" alt="{name} 메뉴 사진" loading="lazy" width="180" height="150">'
            f"</span>"
        )
        caption = '<span class="photo-caption">실물과 다를 수 있습니다</span>'

    badges = []
    if takeout_val != price_val:
        badges.append(f'<span class="menu-badge badge-takeout">조리 포장 {takeout_price}원</span>')
    if item.get("is_alcohol"):
        badges.append('<span class="menu-badge badge-adult">주류 · 픽업 시 신분증 확인</span>')
    badge_html = f'<div class="menu-badges">{"".join(badges)}</div>' if badges else ""

    add_label = f"조리 포장 담기 ({takeout_price}원)" if takeout_val != price_val else "포장 담기 ＋"
    card_class = "menu-card has-photo" if photo else "menu-card"
    cards.append(
        f'<article class="{card_class}" data-id="{ident}">'
        f'<button type="button" class="menu-detail-btn" data-item="{ident}" aria-label="{name} {price}원 자세히 보기">'
        f"{visual}"
        f'<div class="menu-card-content">'
        f'<div><h3>{name}</h3><small>{html.escape(" · ".join(meta))}</small>{badge_html}</div>'
        f"<strong>{price}<span>원</span></strong>"
        f"</div>"
        f"{caption}"
        f"</button>"
        f'<div class="menu-card-order" data-order-wrap="{ident}">'
        f'<button type="button" class="btn-add-cart" data-add="{ident}" aria-label="{name} 포장 장바구니 담기">{add_label}</button>'
        f'<div class="card-qty-ctrl" data-qty-ctrl="{ident}" hidden>'
        f'<button type="button" class="qty-btn" data-dec="{ident}" aria-label="{name} 수량 1개 줄이기">−</button>'
        f'<span class="qty-num" data-qty-val="{ident}" aria-live="polite">0</span>'
        f'<button type="button" class="qty-btn" data-inc="{ident}" aria-label="{name} 수량 1개 늘리기">＋</button>'
        f"</div>"
        f"</div>"
        f"</article>"
    )

template = (root / "index.template.html").read_text(encoding="utf-8")
output = template.replace("{{MENU_CARDS}}", "\n".join(cards)).replace(
    "{{MENU_JSON}}", json.dumps(data, ensure_ascii=False).replace("<", "\\u003c")
)
assert "{{MENU_" not in output
(dist / "index.html").write_text(output, encoding="utf-8")
print("Built", len(cards), "menu entries")
