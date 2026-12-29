'use strict';

(function () {
  const ORDERS_KEY = 'gogi0819_takeout_orders_v1';
  const BANK_OVERRIDE_KEY = 'gogi0819_bank_override_v1';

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

  let currentFilter = 'all';

  function loadOrders() {
    try {
      const raw = JSON.parse(localStorage.getItem(ORDERS_KEY) || '[]');
      return Array.isArray(raw) ? raw : [];
    } catch (_) {
      return [];
    }
  }

  function saveOrders(list) {
    localStorage.setItem(ORDERS_KEY, JSON.stringify(list));
  }

  function nowKstString() {
    const d = new Date();
    const pad = n => String(n).padStart(2, '0');
    return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())} ${pad(d.getHours())}:${pad(d.getMinutes())}`;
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
      showToast('복사에 실패했습니다.');
      return false;
    }
  }

  function escapeHtml(str) {
    return String(str == null ? '' : str)
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;');
  }

  function buildConfirmMessage(order) {
    const r = order.receipt || { requested: false, status: 'not_requested' };
    const patch = {
      id: order.id,
      orderStatus: order.orderStatus,
      depositConfirmedAt: order.depositConfirmedAt,
      receipt: r
    };
    const code = `[GOGI-CONFIRM-CODE:${encodeBase64Utf8(JSON.stringify(patch))}]`;
    const receiptLine = !r.requested
      ? '현금영수증: 미발급 (현금 입금 전용)'
      : (r.status === 'issued'
        ? `현금영수증: 발급 완료 (${r.issuedAt || ''})`
        : `현금영수증: 발급 예정 (${r.number})`);
    return [
      `[고기처럼0819 포장 주문 안내]`,
      `주문번호: ${order.id}`,
      `주문 상태: ${ORDER_STATUS_LABEL[order.orderStatus] || order.orderStatus}`,
      `총 입금액: ${won(order.totalKrw)}`,
      receiptLine,
      `수령 희망 시간: ${order.pickupTime}`,
      code
    ].join('\n');
  }

  function matchesFilter(order, filter) {
    const r = order.receipt || { requested: false, status: 'not_requested' };
    if (filter === 'all') return true;
    if (filter === 'waiting') return order.orderStatus === 'deposit_waiting' || order.orderStatus === 'deposit_requested';
    if (filter === 'confirmed') return order.orderStatus === 'confirmed' || order.orderStatus === 'picked_up';
    if (filter === 'needs_issue') return r.requested && r.status === 'needs_issue' && order.orderStatus !== 'cancelled';
    if (filter === 'not_requested') return !r.requested || r.status === 'not_requested';
    if (filter === 'issued') return r.requested && r.status === 'issued';
    return true;
  }

  function render() {
    const orders = loadOrders();

    // Update KPIs
    const waitingCnt = orders.filter(o => o.orderStatus === 'deposit_waiting' || o.orderStatus === 'deposit_requested').length;
    const confirmedCnt = orders.filter(o => o.orderStatus === 'confirmed' || o.orderStatus === 'picked_up').length;
    const needsIssueCnt = orders.filter(o => o.orderStatus !== 'cancelled' && o.receipt && o.receipt.requested && o.receipt.status === 'needs_issue').length;
    const notReqCnt = orders.filter(o => !o.receipt || !o.receipt.requested || o.receipt.status === 'not_requested').length;
    const issuedCnt = orders.filter(o => o.receipt && o.receipt.requested && o.receipt.status === 'issued').length;

    document.getElementById('kpi-waiting').textContent = `${waitingCnt}건`;
    document.getElementById('kpi-confirmed').textContent = `${confirmedCnt}건`;
    document.getElementById('kpi-needs-issue').textContent = `${needsIssueCnt}건`;
    document.getElementById('kpi-receipt-done').textContent = `${notReqCnt} / ${issuedCnt}`;

    const host = document.getElementById('admin-orders-list');
    host.replaceChildren();

    const filtered = orders.filter(o => matchesFilter(o, currentFilter));
    if (filtered.length === 0) {
      host.innerHTML = '<div class="orders-empty"><p>해당 조건의 주문이 없습니다.</p></div>';
      return;
    }

    filtered.forEach(order => {
      const r = order.receipt || { requested: false, type: 'none', number: '', status: 'not_requested', issuedAt: null, locked: true };
      const isCancelled = order.orderStatus === 'cancelled';
      const isWaiting = order.orderStatus === 'deposit_waiting' || order.orderStatus === 'deposit_requested';
      const isConfirmed = order.orderStatus === 'confirmed' || order.orderStatus === 'picked_up';

      let cardStateClass = 'card-waiting';
      if (!isCancelled && r.requested && r.status === 'needs_issue') cardStateClass = 'card-needs-issue';
      else if (isConfirmed) cardStateClass = 'card-confirmed';

      // Order Status Control HTML
      let orderControlHtml = '';
      if (isWaiting) {
        orderControlHtml = `
          <div class="admin-box">
            <h3>입금 확인 및 주문 확정</h3>
            <p>계좌에 <strong>${won(order.totalKrw)}</strong> (입금자명: <strong>${escapeHtml(order.depositorName)}</strong>) 입금이 확인되면 아래 버튼을 눌러 주문을 최종 확정하세요.</p>
            <button type="button" class="btn-confirm-deposit" data-confirm-deposit="${escapeHtml(order.id)}">입금 확인 완료 → 주문 최종 확정</button>
            <button type="button" class="btn-danger-outline" data-cancel-order="${escapeHtml(order.id)}">주문 취소</button>
          </div>
        `;
      } else if (order.orderStatus === 'confirmed') {
        orderControlHtml = `
          <div class="admin-box box-done">
            <h3>주문 최종 확정 완료</h3>
            <p>입금 확인 및 확정 시각: <strong>${escapeHtml(order.depositConfirmedAt || '-')}</strong></p>
            <button type="button" class="btn-secondary" data-mark-pickup="${escapeHtml(order.id)}">포장 픽업 완료 처리</button>
          </div>
        `;
      } else if (order.orderStatus === 'picked_up') {
        orderControlHtml = `
          <div class="admin-box box-locked">
            <h3>포장 픽업 완료</h3>
            <p>입금 확정: ${escapeHtml(order.depositConfirmedAt || '-')} · 모든 주문 절차가 종료되었습니다.</p>
          </div>
        `;
      } else {
        orderControlHtml = `
          <div class="admin-box box-locked">
            <h3>주문 취소됨</h3>
            <p>취소된 주문입니다.</p>
          </div>
        `;
      }

      // Receipt Control HTML (Strictly separated to prevent duplicate issuance or printing)
      let receiptControlHtml = '';
      if (!r.requested || r.status === 'not_requested') {
        receiptControlHtml = `
          <div class="admin-box box-locked" data-receipt-box="${escapeHtml(order.id)}">
            <h3>현금영수증: 미발급 (고정)</h3>
            <p>손님이 <strong>현금영수증 미발급(현금 입금만 진행)</strong>을 선택했습니다. 불필요한 발급·출력을 막기 위해 발급 버튼이 비활성화되어 있습니다.</p>
            <button type="button" class="btn-locked" disabled>현금영수증 미발급 주문 (발급 대상 아님)</button>
          </div>
        `;
      } else if (isCancelled) {
        receiptControlHtml = `
          <div class="admin-box box-locked" data-receipt-box="${escapeHtml(order.id)}">
            <h3>현금영수증: 취소된 주문</h3>
            <p>주문이 취소되어 현금영수증을 발급하지 않습니다.</p>
          </div>
        `;
      } else if (r.status === 'waiting_deposit') {
        const typeLabel = r.type === 'business' ? '사업자 지출증빙' : '개인 소득공제';
        receiptControlHtml = `
          <div class="admin-box" data-receipt-box="${escapeHtml(order.id)}">
            <h3>현금영수증: 발급 대기</h3>
            <p>신청 정보: <strong>${typeLabel} · ${escapeHtml(r.number)}</strong><br>먼저 왼쪽에서 <strong>입금 확인 → 주문 최종 확정</strong>을 완료하면 발급 버튼이 열립니다.</p>
            <button type="button" class="btn-issue-receipt" disabled>입금 확인 후 발급 가능</button>
          </div>
        `;
      } else if (r.status === 'needs_issue' && !r.locked) {
        const typeLabel = r.type === 'business' ? '사업자 지출증빙' : '개인 소득공제';
        receiptControlHtml = `
          <div class="admin-box box-alert" data-receipt-box="${escapeHtml(order.id)}">
            <h3>현금영수증 발급 필요 (미처리)</h3>
            <p><strong>${typeLabel}</strong>: <code>${escapeHtml(r.number)}</code> · 금액 <strong>${won(order.totalKrw)}</strong><br>포스/홈택스에서 1회 발급하신 뒤 아래 버튼을 눌러 중복 발급을 잠그세요.</p>
            <div class="admin-btn-row">
              <button type="button" class="btn-outline-sm" data-copy-receipt-num="${escapeHtml(r.number)}">번호 복사</button>
              <button type="button" class="btn-issue-receipt" data-issue-receipt="${escapeHtml(order.id)}">현금영수증 1회 발급 완료 확정</button>
            </div>
          </div>
        `;
      } else {
        const typeLabel = r.type === 'business' ? '사업자 지출증빙' : '개인 소득공제';
        receiptControlHtml = `
          <div class="admin-box box-done" data-receipt-box="${escapeHtml(order.id)}">
            <h3>현금영수증 발급 완료 (중복 발급 잠금)</h3>
            <p><strong>${typeLabel}</strong> · ${escapeHtml(r.number)}<br>발급 완료 시각: <strong>${escapeHtml(r.issuedAt || '-')}</strong></p>
            <button type="button" class="btn-locked" disabled>발급 완료됨 · 재발급/중복 출력 잠금</button>
          </div>
        `;
      }

      const itemsLines = (order.items || [])
        .map(it => `• ${escapeHtml(it.name_ko)} × ${it.qty} (${won(it.subtotal_krw)})`)
        .join('<br>');

      const card = document.createElement('article');
      card.className = `admin-order-card ${cardStateClass}`;
      card.dataset.orderId = order.id;
      card.innerHTML = `
        <div class="admin-order-head">
          <div>
            <div class="admin-order-title">${escapeHtml(order.id)} · ${escapeHtml(order.customerName)} (${escapeHtml(order.phone)})</div>
            <div class="admin-order-sub">주문시각: ${escapeHtml(order.createdAt)} · 수령희망: <strong>${escapeHtml(order.pickupTime)}</strong> · 입금자명: <strong>${escapeHtml(order.depositorName)}</strong></div>
          </div>
          <div class="order-card-badges">
            <span class="status-badge status-${escapeHtml(order.orderStatus)}">${ORDER_STATUS_LABEL[order.orderStatus] || escapeHtml(order.orderStatus)}</span>
            <span class="status-badge receipt-${escapeHtml(r.status)}">${RECEIPT_STATUS_LABEL[r.status] || escapeHtml(r.status)}</span>
          </div>
        </div>

        <div class="admin-order-items">
          ${itemsLines}
          <div style="margin-top:8px;font-weight:700;color:var(--red)">총 입금 금액: ${won(order.totalKrw)} (단순 계좌이체)</div>
          ${order.hasAlcohol ? '<div style="margin-top:6px;color:#8c2f24;font-weight:700">※ 주류 포함 주문 — 픽업 시 성인 신분증 확인 필수</div>' : ''}
          ${order.memo ? `<div style="margin-top:6px">요청사항: ${escapeHtml(order.memo)}</div>` : ''}
        </div>

        <div class="admin-order-grid">
          ${orderControlHtml}
          ${receiptControlHtml}
        </div>

        <div class="admin-btn-row">
          <button type="button" class="btn-outline-sm" data-copy-confirm="${escapeHtml(order.id)}">손님용 확정 안내 · 코드 복사</button>
        </div>
      `;
      host.appendChild(card);
    });
  }

  // --- Event Handlers ---
  document.querySelectorAll('.filter-btn').forEach(btn => {
    btn.addEventListener('click', () => {
      currentFilter = btn.dataset.filter;
      document.querySelectorAll('.filter-btn').forEach(b => b.setAttribute('aria-pressed', String(b === btn)));
      render();
    });
  });

  document.getElementById('admin-orders-list').addEventListener('click', event => {
    const confirmBtn = event.target.closest('[data-confirm-deposit]');
    if (confirmBtn) {
      const id = confirmBtn.dataset.confirmDeposit;
      const orders = loadOrders();
      const order = orders.find(o => o.id === id);
      if (!order) return;
      if (order.orderStatus === 'confirmed' || order.orderStatus === 'picked_up') return;
      order.orderStatus = 'confirmed';
      order.depositConfirmedAt = nowKstString();
      if (order.receipt && order.receipt.requested && !order.receipt.locked && order.receipt.status === 'waiting_deposit') {
        order.receipt.status = 'needs_issue';
      } else if (!order.receipt || !order.receipt.requested) {
        order.receipt = { requested: false, type: 'none', number: '', status: 'not_requested', issuedAt: null, locked: true };
      }
      saveOrders(orders);
      render();
      showToast(`${id} 입금 확인 및 주문 최종 확정 완료!`);
      return;
    }

    const pickupBtn = event.target.closest('[data-mark-pickup]');
    if (pickupBtn) {
      const id = pickupBtn.dataset.markPickup;
      const orders = loadOrders();
      const order = orders.find(o => o.id === id);
      if (!order || order.orderStatus !== 'confirmed') return;
      order.orderStatus = 'picked_up';
      saveOrders(orders);
      render();
      showToast(`${id} 포장 픽업 완료로 변경했습니다.`);
      return;
    }

    const cancelBtn = event.target.closest('[data-cancel-order]');
    if (cancelBtn) {
      const id = cancelBtn.dataset.cancelOrder;
      const orders = loadOrders();
      const order = orders.find(o => o.id === id);
      if (!order) return;
      order.orderStatus = 'cancelled';
      saveOrders(orders);
      render();
      showToast(`${id} 주문을 취소 처리했습니다.`);
      return;
    }

    const issueBtn = event.target.closest('[data-issue-receipt]');
    if (issueBtn) {
      const id = issueBtn.dataset.issueReceipt;
      const orders = loadOrders();
      const order = orders.find(o => o.id === id);
      if (!order || !order.receipt) return;
      // Strict guard: only allowed when confirmed, requested, needs_issue, and NOT locked
      if (!order.receipt.requested || order.receipt.locked || order.receipt.status !== 'needs_issue') {
        showToast('이미 발급 완료되었거나 미발급 주문입니다.');
        return;
      }
      if (order.orderStatus !== 'confirmed' && order.orderStatus !== 'picked_up') {
        showToast('먼저 입금 확인 및 주문 최종 확정을 완료해 주세요.');
        return;
      }
      order.receipt.status = 'issued';
      order.receipt.issuedAt = nowKstString();
      order.receipt.locked = true;
      saveOrders(orders);
      render();
      showToast(`${id} 현금영수증 1회 발급 완료 확정 (중복 발급 잠금됨).`);
      return;
    }

    const copyNumBtn = event.target.closest('[data-copy-receipt-num]');
    if (copyNumBtn) {
      copyText(copyNumBtn.dataset.copyReceiptNum, '현금영수증 번호를 복사했습니다.');
      return;
    }

    const copyConfirmBtn = event.target.closest('[data-copy-confirm]');
    if (copyConfirmBtn) {
      const id = copyConfirmBtn.dataset.copyConfirm;
      const order = loadOrders().find(o => o.id === id);
      if (order) copyText(buildConfirmMessage(order), '손님 전달용 확정 안내 문구를 복사했습니다.');
    }
  });

  // Import order from KakaoTalk text
  document.getElementById('btn-import-order').addEventListener('click', () => {
    const ta = document.getElementById('import-text');
    const msg = document.getElementById('import-msg');
    const raw = ta.value.trim();
    const match = raw.match(/\[GOGI-ORDER-CODE:([A-Za-z0-9+/=]+)\]/);
    if (!match) {
      msg.textContent = '주문서 안에 [GOGI-ORDER-CODE:...] 코드가 없습니다. 손님이 보낸 주문서 전체를 붙여 넣어 주세요.';
      return;
    }
    try {
      const parsed = JSON.parse(decodeBase64Utf8(match[1]));
      if (!parsed || !parsed.id || !Array.isArray(parsed.items)) {
        msg.textContent = '주문서 형식이 올바르지 않습니다.';
        return;
      }
      const orders = loadOrders();
      if (orders.some(o => o.id === parsed.id)) {
        msg.textContent = `이미 등록된 주문번호(${parsed.id})입니다. 중복 등록하지 않았습니다.`;
        return;
      }
      const orderObj = {
        id: parsed.id,
        createdAt: parsed.createdAt || nowKstString(),
        customerName: parsed.customerName || '고객',
        depositorName: parsed.depositorName || parsed.customerName || '고객',
        phone: parsed.phone || '',
        pickupTime: parsed.pickupTime || '',
        memo: parsed.memo || '',
        hasAlcohol: Boolean(parsed.hasAlcohol),
        items: parsed.items,
        totalKrw: Number(parsed.totalKrw || 0),
        paymentMethod: 'bank_transfer',
        orderStatus: parsed.orderStatus || 'deposit_requested',
        depositConfirmedAt: null,
        receipt: parsed.receipt && parsed.receipt.requested
          ? {
            requested: true,
            type: parsed.receipt.type || 'personal',
            number: parsed.receipt.number || '',
            status: 'waiting_deposit',
            issuedAt: null,
            locked: false
          }
          : { requested: false, type: 'none', number: '', status: 'not_requested', issuedAt: null, locked: true }
      };
      orders.unshift(orderObj);
      saveOrders(orders);
      ta.value = '';
      msg.textContent = `주문번호 ${orderObj.id} (${orderObj.customerName}, ${won(orderObj.totalKrw)}) 등록 완료!`;
      render();
    } catch (_) {
      msg.textContent = '주문서 코드를 해석하지 못했습니다. 전체 문구가 잘리지 않았는지 확인해 주세요.';
    }
  });

  // Export & Import JSON backup
  document.getElementById('btn-export-json').addEventListener('click', () => {
    const orders = loadOrders();
    const blob = new Blob([JSON.stringify(orders, null, 2)], { type: 'application/json;charset=utf-8' });
    const a = document.createElement('a');
    a.href = URL.createObjectURL(blob);
    a.download = `gogi0819_orders_backup_${new Date().toISOString().slice(0, 10)}.json`;
    a.click();
    URL.revokeObjectURL(a.href);
    showToast('주문 목록 JSON 백업 파일을 저장했습니다.');
  });

  document.getElementById('file-import-json').addEventListener('change', event => {
    const file = event.target.files && event.target.files[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onload = () => {
      try {
        const imported = JSON.parse(String(reader.result || '[]'));
        if (!Array.isArray(imported)) throw new Error('bad format');
        const current = loadOrders();
        const existingIds = new Set(current.map(o => o.id));
        let added = 0;
        imported.forEach(item => {
          if (item && item.id && !existingIds.has(item.id)) {
            current.push(item);
            existingIds.add(item.id);
            added++;
          }
        });
        saveOrders(current);
        render();
        showToast(`백업 파일에서 새 주문 ${added}건을 불러왔습니다.`);
      } catch (_) {
        showToast('올바른 주문 백업 JSON 파일이 아닙니다.');
      }
      event.target.value = '';
    };
    reader.readAsText(file, 'utf-8');
  });

  // Local bank preview config
  function loadBankInputs() {
    try {
      const saved = JSON.parse(localStorage.getItem(BANK_OVERRIDE_KEY) || 'null');
      if (saved) {
        document.getElementById('cfg-bank').value = saved.bank_name || '';
        document.getElementById('cfg-account').value = saved.account_number || '';
        document.getElementById('cfg-holder').value = saved.account_holder || '';
      }
    } catch (_) {}
  }

  document.getElementById('btn-save-bank').addEventListener('click', () => {
    const bank_name = document.getElementById('cfg-bank').value.trim();
    const account_number = document.getElementById('cfg-account').value.trim();
    const account_holder = document.getElementById('cfg-holder').value.trim();
    const msg = document.getElementById('bank-msg');
    if (!bank_name || !account_number || !account_holder) {
      msg.textContent = '은행명, 계좌번호, 예금주를 모두 입력해 주세요.';
      return;
    }
    localStorage.setItem(BANK_OVERRIDE_KEY, JSON.stringify({ bank_name, account_number, account_holder }));
    msg.textContent = '이 기기 브라우저의 계좌 안내 미리보기에 반영되었습니다.';
  });

  document.getElementById('btn-reset-bank').addEventListener('click', () => {
    localStorage.removeItem(BANK_OVERRIDE_KEY);
    document.getElementById('cfg-bank').value = '';
    document.getElementById('cfg-account').value = '';
    document.getElementById('cfg-holder').value = '';
    document.getElementById('bank-msg').textContent = '기본값(입금 계좌 입력 예정)으로 되돌렸습니다.';
  });

  window.addEventListener('storage', event => {
    if (event.key === ORDERS_KEY) render();
  });

  loadBankInputs();
  render();
})();
