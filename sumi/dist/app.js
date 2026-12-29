'use strict';

(function () {
  const CART_KEY = 'gogi0819_takeout_cart_v1';
  const ORDERS_KEY = 'gogi0819_takeout_orders_v1';
  const BANK_OVERRIDE_KEY = 'gogi0819_bank_override_v1';

  const data = JSON.parse(document.getElementById('menu-data').textContent);
  const items = new Map(data.items.map(item => [item.id, item]));
  const won = n => Number(n || 0).toLocaleString('ko-KR') + '원';

  const ORDER_STATUS_LABEL = {
    deposit_waiting: '입금 대기',
    deposit_requested: '입금 확인 요청',
    confirmed: '주문 최종 확정',
    picked_up: '포장 픽업 완료',
    cancelled: '주문 취소'
  };

  const RECEIPT_STATUS_LABEL = {
    not_requested: '현금영수증 미발급',
    waiting_deposit: '발급 대기 (입금 확인 후)',
    needs_issue: '현금영수증 발급 필요',
    issued: '현금영수증 발급 완료'
  };

  function getBankConfig() {
    const base = Object.assign({}, data.order_config || {});
    try {
      const saved = JSON.parse(localStorage.getItem(BANK_OVERRIDE_KEY) || 'null');
      if (saved && saved.bank_name && saved.account_number && saved.account_holder) {
        base.bank_name = saved.bank_name;
        base.account_number = saved.account_number;
        base.account_holder = saved.account_holder;
        base.account_ready = true;
      }
    } catch (_) {}
    return base;
  }

  function loadCart() {
    try {
      const raw = JSON.parse(localStorage.getItem(CART_KEY) || '{}');
      const cleaned = {};
      Object.keys(raw).forEach(id => {
        const qty = parseInt(raw[id], 10);
        if (items.has(id) && qty > 0 && qty <= 99) cleaned[id] = qty;
      });
      return cleaned;
    } catch (_) {
      return {};
    }
  }

  function saveCart(cartObj) {
    try {
      localStorage.setItem(CART_KEY, JSON.stringify(cartObj));
    } catch (_) {}
  }

  function loadOrders() {
    try {
      const raw = JSON.parse(localStorage.getItem(ORDERS_KEY) || '[]');
      return Array.isArray(raw) ? raw : [];
    } catch (_) {
      return [];
    }
  }

  function saveOrders(list) {
    try {
      localStorage.setItem(ORDERS_KEY, JSON.stringify(list));
    } catch (_) {}
  }

  function encodeBase64Utf8(str) {
    const bytes = new TextEncoder().encode(str);
    let binary = '';
    bytes.forEach(b => { binary += String.fromCharCode(b); });
    return btoa(binary);
  }

  function decodeBase64Utf8(b64) {
    const binary = atob(b64);
    const bytes = new Uint8Array(binary.length);
    for (let i = 0; i < binary.length; i++) bytes[i] = binary.charCodeAt(i);
    return new TextDecoder().decode(bytes);
  }

  function nowKstString() {
    const d = new Date();
    const pad = n => String(n).padStart(2, '0');
    return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())} ${pad(d.getHours())}:${pad(d.getMinutes())}`;
  }

  function generateOrderId(existingOrders) {
    const d = new Date();
    const pad = n => String(n).padStart(2, '0');
    const ymd = `${d.getFullYear()}${pad(d.getMonth() + 1)}${pad(d.getDate())}`;
    const prefix = `GOGI-${ymd}-`;
    let maxSeq = 0;
    existingOrders.forEach(o => {
      if (o && typeof o.id === 'string' && o.id.startsWith(prefix)) {
        const seq = parseInt(o.id.slice(prefix.length), 10);
        if (!Number.isNaN(seq) && seq > maxSeq) maxSeq = seq;
      }
    });
    return `${prefix}${String(maxSeq + 1).padStart(3, '0')}`;
  }

  function showToast(msg) {
    const toast = document.getElementById('toast');
    if (!toast) return;
    toast.textContent = msg;
    toast.hidden = false;
    clearTimeout(showToast._t);
    showToast._t = setTimeout(() => { toast.hidden = true; }, 2600);
  }

  async function copyText(text, okMsg) {
    try {
      if (navigator.clipboard && navigator.clipboard.writeText) {
        await navigator.clipboard.writeText(text);
        showToast(okMsg || '복사되었습니다.');
        return true;
      }
    } catch (_) {}
    try {
      const ta = document.createElement('textarea');
      ta.value = text;
      ta.style.position = 'fixed';
      ta.style.left = '-9999px';
      document.body.appendChild(ta);
      ta.select();
      document.execCommand('copy');
      ta.remove();
      showToast(okMsg || '복사되었습니다.');
      return true;
    } catch (_) {
      showToast('복사에 실패했습니다. 직접 선택해 복사해 주세요.');
      return false;
    }
  }

  function unitPrice(item) {
    return Number(item.takeout_price_krw != null ? item.takeout_price_krw : item.price_krw);
  }

  function getCartEntries(cartObj) {
    const entries = [];
    data.items.forEach(item => {
      const qty = cartObj[item.id] || 0;
      if (qty > 0) {
        const up = unitPrice(item);
        entries.push({
          id: item.id,
          name_ko: item.name_ko,
          category: item.category,
          unit_price_krw: up,
          qty,
          subtotal_krw: up * qty,
          is_alcohol: Boolean(item.is_alcohol)
        });
      }
    });
    return entries;
  }

  function buildOrderSlip(order) {
    const lines = [
      `[고기처럼0819 포장 주문서]`,
      `주문번호: ${order.id}`,
      `주문시각: ${order.createdAt}`,
      `주문자: ${order.customerName} (입금자명: ${order.depositorName})`,
      `연락처: ${order.phone}`,
      `수령희망: ${order.pickupTime}`,
      `--- 주문 메뉴 ---`
    ];
    order.items.forEach(it => {
      lines.push(`• ${it.name_ko} × ${it.qty} = ${won(it.subtotal_krw)}`);
    });
    lines.push(`--- 결제 및 현금영수증 ---`);
    lines.push(`결제방식: 단순 계좌이체 (현금 입금)`);
    lines.push(`총 입금액: ${won(order.totalKrw)}`);
    if (order.receipt.requested) {
      const typeLabel = order.receipt.type === 'business' ? '사업자 지출증빙' : '개인 소득공제';
      lines.push(`현금영수증: 발급 신청 (${typeLabel} / ${order.receipt.number})`);
    } else {
      lines.push(`현금영수증: 미발급 (현금 입금만 진행)`);
    }
    if (order.hasAlcohol) {
      lines.push(`※ 주류 포함 주문 (픽업 시 성인 신분증 확인 필수)`);
    }
    if (order.memo) {
      lines.push(`요청사항: ${order.memo}`);
    }
    const payload = {
      v: 1,
      id: order.id,
      createdAt: order.createdAt,
      customerName: order.customerName,
      depositorName: order.depositorName,
      phone: order.phone,
      pickupTime: order.pickupTime,
      memo: order.memo,
      hasAlcohol: order.hasAlcohol,
      totalKrw: order.totalKrw,
      items: order.items,
      receipt: order.receipt,
      orderStatus: order.orderStatus
    };
    lines.push(`[GOGI-ORDER-CODE:${encodeBase64Utf8(JSON.stringify(payload))}]`);
    return lines.join('\n');
  }

  let cart = loadCart();
  let currentTransferOrderId = null;

  // --- Menu Filtering & Search ---
  const cards = [...document.querySelectorAll('.menu-card')];
  const tabs = [...document.querySelectorAll('[data-category]')];
  const search = document.getElementById('menu-search');
  let category = '전체';

  function filterMenu() {
    const query = search.value.trim().toLowerCase().replace(/\s/g, '');
    let count = 0;
    cards.forEach(card => {
      const item = items.get(card.dataset.id);
      const matches = (category === '전체' || item.category === category) &&
        item.name_ko.toLowerCase().replace(/\s/g, '').includes(query);
      card.hidden = !matches;
      if (matches) count++;
    });
    document.getElementById('menu-count').textContent =
      `${category === '전체' ? '전체 메뉴' : category} · ${count}가지${query ? ' 검색됨' : ''}`;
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

  // --- Cart Logic & UI Sync ---
  function setItemQty(id, nextQty) {
    if (!items.has(id)) return;
    if (nextQty <= 0) {
      delete cart[id];
    } else {
      cart[id] = Math.min(99, nextQty);
    }
    saveCart(cart);
    renderCartUI();
  }

  function addItem(id, delta) {
    const cur = cart[id] || 0;
    setItemQty(id, cur + (delta || 1));
    const item = items.get(id);
    if (item && (delta || 1) > 0) {
      showToast(`${item.name_ko} 포장 장바구니에 담았습니다.`);
    }
  }

  function renderCartUI() {
    const entries = getCartEntries(cart);
    const totalQty = entries.reduce((sum, e) => sum + e.qty, 0);
    const totalKrw = entries.reduce((sum, e) => sum + e.subtotal_krw, 0);
    const hasAlcohol = entries.some(e => e.is_alcohol);

    // Sync each menu card button/stepper
    data.items.forEach(item => {
      const qty = cart[item.id] || 0;
      const addBtn = document.querySelector(`[data-add="${item.id}"]`);
      const ctrl = document.querySelector(`[data-qty-ctrl="${item.id}"]`);
      const val = document.querySelector(`[data-qty-val="${item.id}"]`);
      if (addBtn && ctrl && val) {
        addBtn.hidden = qty > 0;
        ctrl.hidden = qty === 0;
        val.textContent = String(qty);
      }
    });

    // Sync header pill & sticky bar
    const headerCount = document.getElementById('header-cart-count');
    if (headerCount) headerCount.textContent = String(totalQty);

    const bar = document.getElementById('cart-bar');
    if (bar) {
      bar.hidden = totalQty === 0;
      document.getElementById('cart-bar-count').textContent = `${totalQty}개`;
      document.getElementById('cart-bar-total').textContent = won(totalKrw);
    }

    // Sync cart modal list
    const listEl = document.getElementById('cart-items-list');
    if (listEl) {
      listEl.replaceChildren();
      if (entries.length === 0) {
        const empty = document.createElement('p');
        empty.className = 'cart-empty-msg';
        empty.textContent = '아직 담은 메뉴가 없어요. 메뉴 목록에서 [포장 담기]를 눌러 주세요.';
        listEl.appendChild(empty);
      } else {
        entries.forEach(entry => {
          const row = document.createElement('div');
          row.className = 'cart-item-row';
          row.innerHTML = `
            <div class="cart-item-info">
              <strong>${entry.name_ko}</strong>
              <span>단가 ${won(entry.unit_price_krw)} · 소계 <b>${won(entry.subtotal_krw)}</b></span>
            </div>
            <div class="cart-item-actions">
              <button type="button" class="qty-btn" data-cart-dec="${entry.id}" aria-label="${entry.name_ko} 수량 1개 줄이기">−</button>
              <span class="qty-num">${entry.qty}</span>
              <button type="button" class="qty-btn" data-cart-inc="${entry.id}" aria-label="${entry.name_ko} 수량 1개 늘리기">＋</button>
              <button type="button" class="btn-del-item" data-cart-del="${entry.id}" aria-label="${entry.name_ko} 삭제">삭제</button>
            </div>
          `;
          listEl.appendChild(row);
        });
      }
      document.getElementById('cart-alcohol-warn').hidden = !hasAlcohol;
      document.getElementById('cart-total-qty').textContent = `${totalQty}개`;
      document.getElementById('cart-total-amount').textContent = won(totalKrw);
      document.getElementById('cart-checkout-btn').disabled = entries.length === 0;
      document.getElementById('cart-clear-btn').disabled = entries.length === 0;
    }
  }

  // --- Menu Grid Click Delegation ---
  const dialog = document.getElementById('menu-dialog');
  let opener;
  let currentDetailId = null;

  function description(item) {
    if (item.category === '모듬구이') return '꼬들살, 항정살, 양념뽈살, 삼겹살을 함께 준비하는 모듬구이입니다. 포장 주문 시 기본으로 상추·쌈장·마늘·쌈무가 포함됩니다.';
    if (item.category === '고기 단품') return `${item.weight_g}g으로 준비하는 고기 단품 메뉴입니다. 1인분 주문 시 기본으로 상추·쌈장·마늘·쌈무가 포함되며, 나머지 메뉴는 추가로 주문하실 수 있어요.`;
    if (item.category === '점심식사') return '점심에 준비하는 메뉴입니다. 자세한 구성과 이용 가능 시간은 매장에 물어봐 주세요.';
    if (item.id === 'side_01') return '불판을 교체하고 준비하는 볶음밥입니다.';
    if (item.id === 'side_07') return '직접 조리해 드시는 셀프 즉석라면 메뉴입니다.';
    if (item.name_ko.includes('추가')) return '식사와 함께 추가하실 수 있는 메뉴입니다.';
    if (item.category === '주류 및 음료') {
      if (item.is_alcohol) return `${item.volume_cc ? item.volume_cc + 'cc로 준비하는 ' : ''}주류 메뉴입니다. 포장 주문 시 매장 픽업 때 성인 신분증 확인이 필요합니다.`;
      return '식사와 함께 곁들이실 수 있는 음료 메뉴입니다.';
    }
    return '고기와 함께 식사 메뉴도 살펴보세요. 자세한 내용은 매장에서 안내해 드릴게요.';
  }

  function openDetail(id, button) {
    const item = items.get(id);
    if (!item) return;
    currentDetailId = id;
    opener = button;
    document.getElementById('detail-category').textContent = item.category;
    document.getElementById('detail-title').textContent = item.name_ko;
    const meta = [];
    if (item.weight_g) meta.push(item.weight_g + 'g');
    if (item.servings) meta.push(item.servings + '인분');
    if (item.volume_cc) meta.push(item.volume_cc + 'cc');
    if (item.price_per_100g_krw) meta.push('100g당 ' + won(item.price_per_100g_krw));
    document.getElementById('detail-meta').textContent = meta.join(' · ');
    const up = unitPrice(item);
    document.getElementById('detail-price').textContent =
      up !== item.price_krw ? `매장 ${won(item.price_krw)} / 조리 포장 ${won(up)}` : won(item.price_krw);
    document.getElementById('detail-description').textContent = description(item);

    const extra = document.getElementById('detail-extra');
    if (item.category === '고기 단품' || item.category === '모듬구이') {
      extra.hidden = false;
      extra.textContent = '고기 1인분 포장 기본 구성: 상추 · 쌈장 · 마늘 · 쌈무 포함 (그 외 식사·사이드는 추가 주문). 도착 1시간 전 카톡(ID: kim8380) 또는 문자(010-8697-1527)로 미리 연락 주시면 도착 5분 전에 따뜻하게 완료해 드립니다.';
    } else if (item.is_alcohol) {
      extra.hidden = false;
      extra.textContent = '주류 메뉴입니다. 포장 픽업 시 매장에서 성인 신분증을 확인합니다.';
    } else {
      extra.hidden = true;
      extra.textContent = '';
    }

    const detailAddBtn = document.getElementById('detail-add-cart');
    detailAddBtn.textContent = `${item.name_ko} 포장 담기 (${won(up)})`;

    const imageHost = document.getElementById('detail-image');
    imageHost.replaceChildren();
    if (item.photo) {
      const img = new Image();
      img.src = item.photo;
      img.alt = item.name_ko + ' 메뉴 사진';
      img.width = 684;
      img.height = 512;
      img.className = 'detail-photo';
      const caption = document.createElement('p');
      caption.className = 'detail-photo-caption';
      caption.textContent = '실물과 다를 수 있습니다.';
      imageHost.append(img, caption);
    }

    history.replaceState(null, '', '#menu/' + encodeURIComponent(id));
    dialog.showModal();
    document.body.classList.add('modal-open');
  }

  document.getElementById('menu-grid').addEventListener('click', event => {
    const addBtn = event.target.closest('[data-add]');
    if (addBtn) { addItem(addBtn.dataset.add, 1); return; }

    const incBtn = event.target.closest('[data-inc]');
    if (incBtn) { setItemQty(incBtn.dataset.inc, (cart[incBtn.dataset.inc] || 0) + 1); return; }

    const decBtn = event.target.closest('[data-dec]');
    if (decBtn) { setItemQty(decBtn.dataset.dec, (cart[decBtn.dataset.dec] || 0) - 1); return; }

    const detailBtn = event.target.closest('button[data-item]');
    if (detailBtn) openDetail(detailBtn.dataset.item, detailBtn);
  });

  document.getElementById('detail-add-cart').addEventListener('click', () => {
    if (!currentDetailId) return;
    addItem(currentDetailId, 1);
    dialog.close();
  });

  // --- Dialog helpers ---
  function setupBackdropClose(dlg, closeBtnId) {
    const closeBtn = document.getElementById(closeBtnId);
    if (closeBtn) closeBtn.addEventListener('click', () => dlg.close());
    dlg.addEventListener('click', event => {
      if (event.target !== dlg) return;
      const rect = dlg.getBoundingClientRect();
      if (event.clientX < rect.left || event.clientX > rect.right || event.clientY < rect.top || event.clientY > rect.bottom) {
        dlg.close();
      }
    });
    dlg.addEventListener('close', () => {
      if (!document.querySelector('dialog[open]')) {
        document.body.classList.remove('modal-open');
      }
    });
  }

  setupBackdropClose(dialog, 'dialog-close');
  dialog.addEventListener('close', () => {
    if (location.hash.startsWith('#menu/')) history.replaceState(null, '', '#menu');
    if (opener && !opener.closest('[hidden]')) opener.focus({ preventScroll: true });
  });

  const boardDialog = document.getElementById('menu-board-dialog');
  setupBackdropClose(boardDialog, 'board-dialog-close');
  ['hero-zoom-open', 'hero-zoom-btn'].forEach(id => {
    const el = document.getElementById(id);
    if (el) el.addEventListener('click', () => {
      boardDialog.showModal();
      document.body.classList.add('modal-open');
    });
  });

  // --- Cart Dialog ---
  const cartDialog = document.getElementById('cart-dialog');
  setupBackdropClose(cartDialog, 'cart-dialog-close');

  function openCartDialog() {
    renderCartUI();
    cartDialog.showModal();
    document.body.classList.add('modal-open');
  }

  document.getElementById('header-cart-btn').addEventListener('click', openCartDialog);
  document.getElementById('cart-bar-open').addEventListener('click', openCartDialog);

  document.getElementById('cart-items-list').addEventListener('click', event => {
    const inc = event.target.closest('[data-cart-inc]');
    if (inc) { setItemQty(inc.dataset.cartInc, (cart[inc.dataset.cartInc] || 0) + 1); return; }
    const dec = event.target.closest('[data-cart-dec]');
    if (dec) { setItemQty(dec.dataset.cartDec, (cart[dec.dataset.cartDec] || 0) - 1); return; }
    const del = event.target.closest('[data-cart-del]');
    if (del) { setItemQty(del.dataset.cartDel, 0); showToast('메뉴를 장바구니에서 삭제했습니다.'); }
  });

  document.getElementById('cart-clear-btn').addEventListener('click', () => {
    cart = {};
    saveCart(cart);
    renderCartUI();
    showToast('장바구니를 비웠습니다.');
  });

  // --- Checkout & Bank Transfer Dialog ---
  const checkoutDialog = document.getElementById('checkout-dialog');
  setupBackdropClose(checkoutDialog, 'checkout-dialog-close');

  const checkoutForm = document.getElementById('checkout-form');
  const transferStep = document.getElementById('transfer-step');
  const checkoutError = document.getElementById('checkout-error');
  const pickupSelect = document.getElementById('order-pickup-time');
  const pickupCustom = document.getElementById('order-pickup-custom');
  const receiptDetailsBox = document.getElementById('receipt-details-box');
  const receiptNumberInput = document.getElementById('receipt-number');
  const receiptNumberLabel = document.getElementById('receipt-number-label');

  function updateReceiptUI() {
    const choice = checkoutForm.querySelector('input[name="cashReceipt"]:checked').value;
    const requested = choice === 'requested';
    receiptDetailsBox.hidden = !requested;
    if (requested) {
      const rType = checkoutForm.querySelector('input[name="receiptType"]:checked').value;
      if (rType === 'business') {
        receiptNumberLabel.textContent = '사업자등록번호 10자리 (필수)';
        receiptNumberInput.placeholder = '숫자 10자리 (예: 1234567890)';
      } else {
        receiptNumberLabel.textContent = '현금영수증 휴대폰 번호 (필수)';
        receiptNumberInput.placeholder = '숫자 10~11자리 (예: 01012345678)';
      }
    }
  }

  checkoutForm.querySelectorAll('input[name="cashReceipt"], input[name="receiptType"]').forEach(el => {
    el.addEventListener('change', updateReceiptUI);
  });

  pickupSelect.addEventListener('change', () => {
    pickupCustom.hidden = pickupSelect.value !== '직접 입력';
    if (!pickupCustom.hidden) pickupCustom.focus();
  });

  document.getElementById('copy-phone-to-receipt').addEventListener('click', () => {
    const phone = document.getElementById('order-phone').value.trim();
    if (!phone) {
      showToast('먼저 위 연락처 칸에 휴대폰 번호를 입력해 주세요.');
      return;
    }
    receiptNumberInput.value = phone;
    checkoutError.hidden = true;
  });

  function openCheckoutForm() {
    const entries = getCartEntries(cart);
    if (entries.length === 0) {
      showToast('장바구니에 메뉴를 먼저 담아 주세요.');
      return;
    }
    const totalKrw = entries.reduce((s, e) => s + e.subtotal_krw, 0);
    const summaryEl = document.getElementById('checkout-summary');
    summaryEl.innerHTML = `
      <div class="checkout-summary-title">선택한 포장 메뉴 (${entries.reduce((s, e) => s + e.qty, 0)}개)</div>
      <ul>${entries.map(e => `<li><span>${e.name_ko} × ${e.qty}</span><strong>${won(e.subtotal_krw)}</strong></li>`).join('')}</ul>
      <div class="checkout-summary-total"><span>총 입금 금액</span><strong>${won(totalKrw)}</strong></div>
    `;
    document.getElementById('checkout-dialog-title').textContent = '포장 주문서 작성';
    checkoutError.hidden = true;
    checkoutForm.hidden = false;
    transferStep.hidden = true;
    updateReceiptUI();
    if (cartDialog.open) cartDialog.close();
    checkoutDialog.showModal();
    document.body.classList.add('modal-open');
  }

  document.getElementById('cart-checkout-btn').addEventListener('click', openCheckoutForm);
  document.getElementById('checkout-back-cart').addEventListener('click', () => {
    checkoutDialog.close();
    openCartDialog();
  });

  function renderTransferStep(order) {
    currentTransferOrderId = order.id;
    const bank = getBankConfig();
    document.getElementById('checkout-dialog-title').textContent = '계좌이체(현금 입금) 안내';
    document.getElementById('tr-order-id').textContent = order.id;
    document.getElementById('tr-amount').textContent = won(order.totalKrw);
    document.getElementById('tr-depositor').textContent = order.depositorName;

    const accountText = bank.account_ready
      ? `${bank.bank_name} ${bank.account_number} (예금주: ${bank.account_holder})`
      : '입금 계좌 입력 예정 (카톡 ID: kim8380 또는 문자 010-8697-1527로 주문서 전송 시 즉시 안내)';
    document.getElementById('tr-account-text').textContent = accountText;

    const orderStatusEl = document.getElementById('tr-order-status');
    orderStatusEl.textContent = ORDER_STATUS_LABEL[order.orderStatus] || order.orderStatus;
    orderStatusEl.className = `status-badge status-${order.orderStatus}`;

    const receiptStatusEl = document.getElementById('tr-receipt-status');
    receiptStatusEl.textContent = RECEIPT_STATUS_LABEL[order.receipt.status] || order.receipt.status;
    receiptStatusEl.className = `status-badge receipt-${order.receipt.status}`;

    document.getElementById('tr-receipt-info').textContent = order.receipt.requested
      ? `발급 신청 (${order.receipt.type === 'business' ? '사업자 지출증빙' : '개인 소득공제'}: ${order.receipt.number}) · 입금 확인 후 1회 발급`
      : '현금영수증 미발급 (현금 입금만 진행)';

    checkoutForm.hidden = true;
    transferStep.hidden = false;
  }

  checkoutForm.addEventListener('submit', event => {
    event.preventDefault();
    checkoutError.hidden = true;

    const entries = getCartEntries(cart);
    if (entries.length === 0) {
      checkoutError.textContent = '장바구니가 비어 있습니다.';
      checkoutError.hidden = false;
      return;
    }

    const customerName = document.getElementById('order-customer-name').value.trim();
    const depositorRaw = document.getElementById('order-depositor-name').value.trim();
    const depositorName = depositorRaw || customerName;
    const phone = document.getElementById('order-phone').value.trim();
    const phoneDigits = phone.replace(/\D/g, '');
    const pickupChoice = pickupSelect.value;
    const pickupTime = pickupChoice === '직접 입력' ? pickupCustom.value.trim() : pickupChoice;
    const memo = document.getElementById('order-memo').value.trim();

    if (!customerName) {
      checkoutError.textContent = '주문자 성함을 입력해 주세요.';
      checkoutError.hidden = false;
      return;
    }
    if (phoneDigits.length < 9 || phoneDigits.length > 12) {
      checkoutError.textContent = '연락처 휴대폰 번호를 정확히 입력해 주세요 (숫자 9~11자리).';
      checkoutError.hidden = false;
      return;
    }
    if (!pickupTime) {
      checkoutError.textContent = '포장 수령 희망 시간을 입력해 주세요.';
      checkoutError.hidden = false;
      return;
    }

    const receiptChoice = checkoutForm.querySelector('input[name="cashReceipt"]:checked').value;
    const receiptRequested = receiptChoice === 'requested';
    let receiptObj;

    if (receiptRequested) {
      const rType = checkoutForm.querySelector('input[name="receiptType"]:checked').value;
      const rNumber = receiptNumberInput.value.trim();
      const rDigits = rNumber.replace(/\D/g, '');
      if (rType === 'personal' && (rDigits.length < 10 || rDigits.length > 11)) {
        checkoutError.textContent = '현금영수증 발급용 휴대폰 번호(숫자 10~11자리)를 입력해 주세요.';
        checkoutError.hidden = false;
        return;
      }
      if (rType === 'business' && rDigits.length !== 10) {
        checkoutError.textContent = '현금영수증 발급용 사업자등록번호(숫자 10자리)를 입력해 주세요.';
        checkoutError.hidden = false;
        return;
      }
      receiptObj = {
        requested: true,
        type: rType,
        number: rNumber,
        status: 'waiting_deposit',
        issuedAt: null,
        locked: false
      };
    } else {
      receiptObj = {
        requested: false,
        type: 'none',
        number: '',
        status: 'not_requested',
        issuedAt: null,
        locked: true
      };
    }

    const orders = loadOrders();
    const totalKrw = entries.reduce((s, e) => s + e.subtotal_krw, 0);
    const newOrder = {
      id: generateOrderId(orders),
      createdAt: nowKstString(),
      customerName,
      depositorName,
      phone,
      pickupTime,
      memo,
      hasAlcohol: entries.some(e => e.is_alcohol),
      items: entries,
      totalKrw,
      paymentMethod: 'bank_transfer',
      orderStatus: 'deposit_waiting',
      depositConfirmedAt: null,
      receipt: receiptObj
    };

    orders.unshift(newOrder);
    saveOrders(orders);

    // Clear cart after creating order
    cart = {};
    saveCart(cart);
    renderCartUI();
    renderMyOrders();
    renderTransferStep(newOrder);
    showToast(`포장 주문(${newOrder.id})이 생성되었습니다.`);
  });

  function findOrderById(id) {
    return loadOrders().find(o => o.id === id) || null;
  }

  document.getElementById('btn-copy-account').addEventListener('click', () => {
    const bank = getBankConfig();
    const text = bank.account_ready
      ? `${bank.bank_name} ${bank.account_number} ${bank.account_holder}`
      : '고기처럼0819 입금 계좌 문의 (010-8697-1527)';
    copyText(text, '계좌 정보를 복사했습니다.');
  });

  document.getElementById('btn-copy-amount').addEventListener('click', () => {
    const order = findOrderById(currentTransferOrderId);
    if (!order) return;
    copyText(String(order.totalKrw), `입금액 ${won(order.totalKrw)}을 복사했습니다.`);
  });

  document.getElementById('btn-copy-slip').addEventListener('click', () => {
    const order = findOrderById(currentTransferOrderId);
    if (!order) return;
    copyText(buildOrderSlip(order), '주문서 전체를 복사했습니다.');
  });

  document.getElementById('btn-send-kakao').addEventListener('click', async () => {
    const orders = loadOrders();
    const order = orders.find(o => o.id === currentTransferOrderId);
    if (!order) return;
    if (order.orderStatus === 'deposit_waiting') {
      order.orderStatus = 'deposit_requested';
      saveOrders(orders);
      renderMyOrders();
      renderTransferStep(order);
    }
    await copyText(buildOrderSlip(order), '주문서를 복사했습니다! 카카오톡(ID: kim8380) 또는 문자(010-8697-1527)로 붙여넣어 보내주세요.');
  });

  ['btn-copy-kakao-id', 'btn-copy-kakao-id-top'].forEach(id => {
    const el = document.getElementById(id);
    if (el) el.addEventListener('click', () => {
      const bank = getBankConfig();
      copyText(bank.kakao_id || 'kim8380', '카카오톡 ID (kim8380)를 복사했습니다! 카톡 친구 추가 후 주문서를 보내주세요.');
    });
  });

  const smsBtn = document.getElementById('btn-send-sms');
  if (smsBtn) {
    smsBtn.addEventListener('click', () => {
      const order = findOrderById(currentTransferOrderId);
      if (order) copyText(buildOrderSlip(order), '주문서를 복사했습니다. 문자 창에 붙여넣기해 전송해 주세요!');
    });
  }

  document.getElementById('btn-go-my-orders').addEventListener('click', () => {
    checkoutDialog.close();
    const sec = document.getElementById('my-orders');
    if (sec) sec.scrollIntoView({ behavior: 'smooth' });
  });

  // --- Customer Order History ---
  function renderMyOrders() {
    const host = document.getElementById('my-orders-list');
    if (!host) return;
    const orders = loadOrders();
    host.replaceChildren();

    if (orders.length === 0) {
      host.innerHTML = `
        <div class="orders-empty">
          <p>아직 접수한 포장 주문 내역이 없습니다.</p>
          <a href="#menu" class="btn-outline-sm">포장 메뉴 보러 가기</a>
        </div>
      `;
      return;
    }

    orders.forEach(order => {
      const card = document.createElement('article');
      card.className = 'order-history-card';
      const r = order.receipt || { requested: false, status: 'not_requested' };
      const orderBadge = `<span class="status-badge status-${order.orderStatus}">${ORDER_STATUS_LABEL[order.orderStatus] || order.orderStatus}</span>`;
      const receiptBadge = `<span class="status-badge receipt-${r.status}">${RECEIPT_STATUS_LABEL[r.status] || r.status}</span>`;

      let receiptDetail = '현금영수증 미발급 (현금 입금 전용 · 추가 발급 없음)';
      if (r.requested) {
        const typeLabel = r.type === 'business' ? '사업자 지출증빙' : '개인 소득공제';
        if (r.status === 'issued') {
          receiptDetail = `발급 완료 (${typeLabel} · ${r.number} / 처리시각: ${r.issuedAt || '-'} · 중복 발급 잠금)`;
        } else if (r.status === 'needs_issue') {
          receiptDetail = `입금 확인 완료 · 현금영수증 발급 진행 중 (${typeLabel} · ${r.number})`;
        } else {
          receiptDetail = `발급 신청 완료 (${typeLabel} · ${r.number} · 입금 확인 후 1회 발급)`;
        }
      }

      const itemsSummary = order.items.map(it => `${it.name_ko} × ${it.qty}`).join(', ');
      const showTransferBtn = order.orderStatus === 'deposit_waiting' || order.orderStatus === 'deposit_requested';

      card.innerHTML = `
        <div class="order-card-top">
          <div>
            <strong class="order-card-id">${order.id}</strong>
            <span class="order-card-date">${order.createdAt} · 수령: ${order.pickupTime}</span>
          </div>
          <div class="order-card-badges">${orderBadge}${receiptBadge}</div>
        </div>
        <p class="order-card-items">${itemsSummary}</p>
        <div class="order-card-meta">
          <span>입금자명: <strong>${order.depositorName}</strong></span>
          <span>총 입금액: <strong>${won(order.totalKrw)}</strong> (계좌이체)</span>
        </div>
        <p class="order-card-receipt-line"><strong>영수증 상태:</strong> ${receiptDetail}</p>
        ${order.depositConfirmedAt ? `<p class="order-card-confirm-line">입금 확인 및 주문 최종 확정 시각: ${order.depositConfirmedAt}</p>` : ''}
        <div class="order-card-actions">
          ${showTransferBtn ? `<button type="button" class="btn-outline-sm" data-open-transfer="${order.id}">계좌 안내 · 입금 알림</button>` : ''}
          <button type="button" class="btn-outline-sm" data-copy-order="${order.id}">주문서 복사</button>
        </div>
      `;
      host.appendChild(card);
    });
  }

  document.getElementById('my-orders-list').addEventListener('click', event => {
    const openBtn = event.target.closest('[data-open-transfer]');
    if (openBtn) {
      const order = findOrderById(openBtn.dataset.openTransfer);
      if (order) {
        renderTransferStep(order);
        checkoutDialog.showModal();
        document.body.classList.add('modal-open');
      }
      return;
    }
    const copyBtn = event.target.closest('[data-copy-order]');
    if (copyBtn) {
      const order = findOrderById(copyBtn.dataset.copyOrder);
      if (order) copyText(buildOrderSlip(order), '주문서를 복사했습니다.');
    }
  });

  // --- Apply Owner Confirm Code ---
  document.getElementById('apply-confirm-code-btn').addEventListener('click', () => {
    const raw = document.getElementById('confirm-code-input').value.trim();
    const msgEl = document.getElementById('confirm-code-msg');
    const match = raw.match(/\[GOGI-CONFIRM-CODE:([A-Za-z0-9+/=]+)\]/);
    if (!match) {
      msgEl.textContent = '올바른 확정 코드([GOGI-CONFIRM-CODE:...])를 붙여 넣어 주세요.';
      return;
    }
    try {
      const patch = JSON.parse(decodeBase64Utf8(match[1]));
      const orders = loadOrders();
      const target = orders.find(o => o.id === patch.id);
      if (!target) {
        msgEl.textContent = `주문번호 ${patch.id}를 이 기기에서 찾지 못했습니다.`;
        return;
      }
      target.orderStatus = patch.orderStatus;
      target.depositConfirmedAt = patch.depositConfirmedAt || target.depositConfirmedAt;
      if (patch.receipt) {
        target.receipt = Object.assign({}, target.receipt, patch.receipt);
      }
      saveOrders(orders);
      renderMyOrders();
      document.getElementById('confirm-code-input').value = '';
      msgEl.textContent = `${patch.id} 주문의 최신 상태(${ORDER_STATUS_LABEL[target.orderStatus]} / ${RECEIPT_STATUS_LABEL[target.receipt.status]})가 반영되었습니다.`;
    } catch (_) {
      msgEl.textContent = '확정 코드를 읽지 못했습니다. 코드 전체가 빠짐없이 복사되었는지 확인해 주세요.';
    }
  });

  // Cross-tab live sync with admin.html
  window.addEventListener('storage', event => {
    if (event.key === ORDERS_KEY) renderMyOrders();
    if (event.key === CART_KEY) { cart = loadCart(); renderCartUI(); }
  });

  // Hash navigation for direct menu links
  window.addEventListener('hashchange', () => {
    if (dialog.open && !location.hash.startsWith('#menu/')) dialog.close();
  });
  const initialId = location.hash.startsWith('#menu/') ? decodeURIComponent(location.hash.slice(6)) : null;
  if (initialId && items.has(initialId)) {
    category = '전체';
    tabs.forEach(tab => tab.setAttribute('aria-pressed', String(tab.dataset.category === '전체')));
    filterMenu();
    document.getElementById('menu').scrollIntoView();
    openDetail(initialId, document.querySelector(`[data-item="${initialId}"]`));
  }

  // Mobile nav toggle
  const navToggle = document.querySelector('.nav-toggle');
  const nav = document.getElementById('nav');
  navToggle.addEventListener('click', () => {
    const open = navToggle.getAttribute('aria-expanded') !== 'true';
    navToggle.setAttribute('aria-expanded', String(open));
    nav.classList.toggle('open', open);
    navToggle.firstChild.textContent = open ? '닫기 ' : '메뉴 ';
  });
  nav.addEventListener('click', event => {
    if (event.target.closest('a')) {
      nav.classList.remove('open');
      navToggle.setAttribute('aria-expanded', 'false');
      navToggle.firstChild.textContent = '메뉴 ';
    }
  });

  // Initial renders
  renderCartUI();
  renderMyOrders();
})();
