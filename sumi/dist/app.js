'use strict';
const data = JSON.parse(document.getElementById('menu-data').textContent);
const items = new Map(data.items.map(item => [item.id, item]));
const won = n => n.toLocaleString('ko-KR') + '원';
const cards = [...document.querySelectorAll('.menu-card')];
const tabs = [...document.querySelectorAll('[data-category]')];
const search = document.getElementById('menu-search');
let category = '고기 단품';
function filterMenu() {
  const query = search.value.trim().toLowerCase().replace(/\s/g, '');
  let count = 0;
  cards.forEach(card => {
    const item = items.get(card.dataset.id);
    const matches = (category === '전체' || item.category === category) && item.name_ko.toLowerCase().replace(/\s/g, '').includes(query);
    card.hidden = !matches;
    if (matches) count++;
  });
  document.getElementById('menu-count').textContent = `${category === '전체' ? '전체 메뉴' : category} · ${count}가지${query ? ' 검색됨' : ''}`;
  document.getElementById('menu-empty').hidden = count !== 0;
}
tabs.forEach(tab => tab.addEventListener('click', () => {
  category = tab.dataset.category;
  tabs.forEach(other => other.setAttribute('aria-pressed', String(other === tab)));
  filterMenu();
}));
search.addEventListener('input', () => {
  if (search.value.trim()) {
    category = '전체';
    tabs.forEach(tab => tab.setAttribute('aria-pressed', String(tab.dataset.category === '전체')));
  }
  filterMenu();
});
filterMenu();
const dialog = document.getElementById('menu-dialog');
let opener;
function description(item) {
  if (item.id === 'meat_06') return '맵달삼겹살은 매장에서 드시는 메뉴와 조리해 드리는 포장 메뉴를 구분해 준비합니다. 위 가격은 매장 메뉴 가격이에요.';
  if (item.category === '모듬구이') return '꼬들살, 항정살, 양념뽈살, 삼겹살을 함께 준비하는 모듬구이입니다.';
  if (item.category === '고기 단품') return `${item.weight_g}g으로 준비하는 고기 단품 메뉴입니다. 궁금한 점은 돈키에게 편하게 물어봐 주세요.`;
  if (item.category === '점심식사') return '점심에 준비하는 메뉴입니다. 자세한 구성과 이용 가능한 시간은 매장에 물어봐 주세요.';
  if (item.id === 'side_01') return '불판을 교체하고 준비하는 볶음밥입니다.';
  if (item.id === 'side_07') return '직접 조리해 드시는 셀프 즉석라면 메뉴입니다.';
  if (item.name_ko.includes('추가')) return '식사와 함께 추가하실 수 있는 메뉴입니다.';
  if (item.category === '주류 및 음료') return item.volume_cc ? `${item.volume_cc}cc로 준비하는 셀프 레드락 생맥주입니다.` : '식사와 함께 곁들이실 수 있는 주류·음료 메뉴입니다.';
  return '고기와 함께 식사 메뉴도 살펴보세요. 자세한 내용은 매장에서 안내해 드릴게요.';
}
function openDetail(id, button) {
  const item = items.get(id);
  if (!item) return;
  opener = button;
  document.getElementById('detail-category').textContent = item.category;
  document.getElementById('detail-title').textContent = item.name_ko;
  const meta = [];
  if (item.weight_g) meta.push(item.weight_g + 'g');
  if (item.servings) meta.push(item.servings + '인분');
  if (item.volume_cc) meta.push(item.volume_cc + 'cc');
  if (item.price_per_100g_krw) meta.push('100g당 ' + won(item.price_per_100g_krw));
  document.getElementById('detail-meta').textContent = meta.join(' · ');
  document.getElementById('detail-price').textContent = won(item.price_krw);
  document.getElementById('detail-description').textContent = description(item);
  const extra = document.getElementById('detail-extra');
  extra.hidden = item.id !== 'meat_06';
  extra.textContent = item.id === 'meat_06' ? '조리한 포장은 19,000원이에요. 굽기 전 180g 이상으로 준비하고 반찬·포장·수저가 포함됩니다. 준비에는 약 30분이 걸려요. 공깃밥과 냉면은 별도입니다. 포장 문의는 전화로 부탁드려요.' : '';
  const imageHost = document.getElementById('detail-image');
  imageHost.replaceChildren();
  if (item.photo) {
    const img = new Image();
    img.src = item.photo; img.alt = item.name_ko + ' 메뉴 사진'; img.width = 684; img.height = 512; img.className = 'detail-photo';
    const caption = document.createElement('p');caption.className = 'detail-photo-caption';caption.textContent = '실물과 다를 수 있습니다.';
    imageHost.append(img, caption);
  }
  history.replaceState(null, '', '#menu/' + encodeURIComponent(id));
  dialog.showModal();
  document.body.classList.add('modal-open');
}
document.getElementById('menu-grid').addEventListener('click', event => {
  const button = event.target.closest('button[data-item]');
  if (button) openDetail(button.dataset.item, button);
});
document.getElementById('dialog-close').addEventListener('click', () => dialog.close());
dialog.addEventListener('click', event => {
  if (event.target !== dialog) return;
  const rect = dialog.getBoundingClientRect();
  if (event.clientX < rect.left || event.clientX > rect.right || event.clientY < rect.top || event.clientY > rect.bottom) dialog.close();
});
dialog.addEventListener('close', () => {
  document.body.classList.remove('modal-open');
  if (location.hash.startsWith('#menu/')) history.replaceState(null, '', '#menu');
  if (opener && !opener.closest('[hidden]')) opener.focus({ preventScroll: true });
});
window.addEventListener('hashchange', () => { if (dialog.open && !location.hash.startsWith('#menu/')) dialog.close(); });
const initialId = location.hash.startsWith('#menu/') ? decodeURIComponent(location.hash.slice(6)) : null;
if (initialId && items.has(initialId)) {
  category = '전체';tabs.forEach(tab => tab.setAttribute('aria-pressed', String(tab.dataset.category === '전체')));filterMenu();
  document.getElementById('menu').scrollIntoView();openDetail(initialId, document.querySelector(`[data-item="${initialId}"]`));
}
const motion = document.getElementById('motion-toggle');
if (motion) {
  const reduceMotion = matchMedia('(prefers-reduced-motion: reduce)');
  let paused = reduceMotion.matches;
  function updateMotion() {
    document.body.classList.toggle('motion-paused', paused);
    motion.setAttribute('aria-pressed', String(paused));
    motion.textContent = paused ? '움직임 재생 ▷' : '움직임 멈춤 Ⅱ';
    if (reduceMotion.matches) {motion.textContent = '정지 화면';motion.disabled = true;} else motion.disabled = false;
  }
  motion.addEventListener('click', () => {paused = !paused;updateMotion();});
  reduceMotion.addEventListener('change', () => {paused = reduceMotion.matches;updateMotion();});
  updateMotion();
}
const boardDialog = document.getElementById('menu-board-dialog');
const boardClose = document.getElementById('board-dialog-close');
function openBoardDialog() {
  if (!boardDialog) return;
  boardDialog.showModal();
  document.body.classList.add('modal-open');
}
['hero-zoom-open', 'hero-zoom-btn'].forEach(id => {
  const el = document.getElementById(id);
  if (el) el.addEventListener('click', openBoardDialog);
});
if (boardClose && boardDialog) {
  boardClose.addEventListener('click', () => boardDialog.close());
  boardDialog.addEventListener('click', event => {
    if (event.target !== boardDialog) return;
    const rect = boardDialog.getBoundingClientRect();
    if (event.clientX < rect.left || event.clientX > rect.right || event.clientY < rect.top || event.clientY > rect.bottom) boardDialog.close();
  });
  boardDialog.addEventListener('close', () => document.body.classList.remove('modal-open'));
}
const navToggle = document.querySelector('.nav-toggle');
const nav = document.getElementById('nav');
navToggle.addEventListener('click', () => {
  const open = navToggle.getAttribute('aria-expanded') !== 'true';
  navToggle.setAttribute('aria-expanded', String(open));nav.classList.toggle('open', open);
  navToggle.firstChild.textContent = open ? '메뉴 닫기 ' : '메뉴 열기 ';
});
nav.addEventListener('click', event => {if(event.target.closest('a')){nav.classList.remove('open');navToggle.setAttribute('aria-expanded', 'false');navToggle.firstChild.textContent = '메뉴 열기 ';}});
