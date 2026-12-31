/**
 * script.js
 * Main application controller for BillFlow (Multi-Template: PRISM & Shailly Arts).
 */

(() => {
  'use strict';

  let currentPreviewBill = null;
  let editingBillId = null;
  let pendingConfirmCallback = null;
  let pendingLogoDataUrl = '';
  let pendingQrDataUrl = '';

  const $ = (sel) => document.querySelector(sel);
  const $$ = (sel) => Array.from(document.querySelectorAll(sel));

  function escapeHTML(str) {
    return String(str ?? '')
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;')
      .replace(/'/g, '&#39;');
  }

  function getTodayISO() {
    const now = new Date();
    const tzOffset = now.getTimezoneOffset() * 60000;
    return new Date(now.getTime() - tzOffset).toISOString().slice(0, 10);
  }

  function showToast(message, type = 'info') {
    const container = $('#toast-container');
    const toast = document.createElement('div');
    toast.className = `toast ${type === 'success' ? 'toast-success' : type === 'error' ? 'toast-error' : ''}`;
    toast.textContent = message;
    container.appendChild(toast);
    setTimeout(() => toast.remove(), 3200);
  }

  // ==================== MODAL CONTROLS ====================
  function openModal(id) {
    const modal = $(`#${id}`);
    if (modal) modal.classList.remove('hidden');
  }

  function closeModal(id) {
    const modal = $(`#${id}`);
    if (modal) modal.classList.add('hidden');
  }

  function showConfirm(title, message, onConfirm) {
    $('#confirm-modal-title').textContent = title;
    $('#confirm-modal-message').textContent = message;
    pendingConfirmCallback = onConfirm;
    openModal('confirm-modal');
  }

  // ==================== TEMPLATE SWITCHING ====================
  function applyTemplateUI(templateId) {
    const isShailly = templateId === 'shailly';
    const settings = BillStorage.getSettings(templateId);

    // Sync all template switcher buttons
    $$('.tpl-btn').forEach((btn) => {
      btn.classList.toggle('active', btn.dataset.template === templateId);
    });

    // Toggle template-specific elements
    $$('.prism-only').forEach((el) => el.classList.toggle('hidden', isShailly));
    $$('.shailly-only').forEach((el) => el.classList.toggle('hidden', !isShailly));

    // Update branding in sidebar & mobile header
    const displayName = isShailly
      ? `${settings.businessName || 'Shailly'} (${settings.businessTagline || 'Arts'})`
      : settings.businessName || 'PRISM, ZCOER';
    $('#sidebar-business-name').textContent = displayName;
    $('#mobile-business-name').textContent = displayName;
    $('#sidebar-template-label').textContent = `Template: ${settings.label}`;
    const heroPill = $('#hero-template-pill');
    if (heroPill) heroPill.textContent = `Active Template: ${settings.label} — Create and manage your bills.`;
    const logo = settings.logoDataUrl && settings.logoDataUrl !== '__none__' ? settings.logoDataUrl : 'assets/default-logo.svg';
    $('#sidebar-brand-logo').src = logo;
    $('#mobile-brand-logo').src = logo;

    // Update Generate Bill labels
    $('#form-details-title').textContent = isShailly ? 'Customer & Bill Details' : 'Bill & Event Details';
    $('#lbl-invoice-number').innerHTML = isShailly
      ? 'Bill No. <span class="req">*</span>'
      : 'Bill / Ref. No. <span class="req">*</span>';
    $('#lbl-customer-name').innerHTML = isShailly
      ? 'BILL TO (Customer Name) <span class="req">*</span>'
      : 'Event Name <span class="req">*</span>';
    $('#customer-name').placeholder = isShailly
      ? 'e.g., PUNE INTERNATIONAL CENTRE'
      : 'e.g., Annual Orientation & Technical Workshop';
    $('#form-items-title').textContent = isShailly ? 'Particulars / Items' : 'Expense / Product Items';
  }

  function switchActiveTemplate(templateId) {
    const id = BillStorage.setActiveTemplateId(templateId);
    applyTemplateUI(id);
    resetBillForm();
    loadSettingsForm();
  }

  // ==================== NAVIGATION ====================
  function switchView(viewName) {
    $$('.view').forEach((v) => v.classList.remove('active'));
    const target = $(`#view-${viewName}`);
    if (target) target.classList.add('active');

    $$('.nav-item, .mobile-nav-item').forEach((btn) => {
      btn.classList.toggle('active', btn.dataset.view === viewName);
    });

    if (viewName === 'dashboard') renderDashboard();
    if (viewName === 'history') renderHistory();
    if (viewName === 'settings') loadSettingsForm();
  }

  // ==================== DASHBOARD ====================
  function renderDashboard() {
    const bills = BillStorage.getBills();
    const settings = BillStorage.getSettings();
    const sym = settings.currencySymbol || '₹';

    const totalBills = bills.length;
    const customerKeys = new Set(
      bills
        .map((b) => (b.eventName || b.customer?.name || b.customer?.mobile || '').trim().toLowerCase())
        .filter(Boolean)
    );
    const totalRevenue = bills.reduce((sum, b) => sum + (Number(b.grandTotal) || 0), 0);
    const pendingBalance = bills.reduce((sum, b) => sum + (Number(b.balanceDue) || 0), 0);

    $('#stat-total-bills').textContent = String(totalBills);
    $('#stat-total-customers').textContent = String(customerKeys.size);
    const revEl = $('#stat-total-revenue');
    const balEl = $('#stat-pending-balance');
    if (revEl) revEl.textContent = BillPDF.formatDisplayMoney(totalRevenue, sym);
    if (balEl) balEl.textContent = BillPDF.formatDisplayMoney(pendingBalance, sym);

    const recentContainer = $('#dashboard-recent-bills');
    if (bills.length === 0) {
      recentContainer.innerHTML = `<div class="empty-state">No bills generated yet. Click <strong>Quick Generate Bill</strong> to create your first bill.</div>`;
    } else {
      recentContainer.innerHTML = bills
        .slice(0, 5)
        .map((bill) => {
          const bSym = bill.currencySymbol || sym;
          const tplLabel = bill.templateId === 'shailly' ? 'Shailly Arts' : 'PRISM';
          const label = bill.customer?.name || bill.eventName || 'Bill';
          const badgeClass =
            bill.paymentStatus === 'Paid'
              ? 'badge-paid'
              : bill.paymentStatus === 'Partial'
              ? 'badge-partial'
              : 'badge-unpaid';
          return `
            <div class="recent-bill-item">
              <div class="recent-bill-meta">
                <strong>${escapeHTML(bill.invoiceNumber)} &middot; ${escapeHTML(label)}</strong>
                <span>${tplLabel} &middot; ${BillPDF.formatDate(bill.billDate)} &middot; ${bill.items.length} item(s)</span>
              </div>
              <div class="recent-bill-right">
                <span class="badge ${badgeClass}">${escapeHTML(bill.paymentStatus)}</span>
                <span class="recent-bill-amount">${BillPDF.formatDisplayMoney(bill.grandTotal, bSym)}</span>
                <button type="button" class="btn btn-outline btn-sm" data-action="preview" data-id="${escapeHTML(bill.id)}">View</button>
              </div>
            </div>
          `;
        })
        .join('');
    }

    const activityList = $('#dashboard-recent-activity');
    const activities = BillStorage.getActivity();
    if (activities.length === 0) {
      activityList.innerHTML = `<li class="empty-state">No recent activity yet.</li>`;
    } else {
      activityList.innerHTML = activities
        .slice(0, 8)
        .map((act) => {
          const timeStr = new Date(act.timestamp).toLocaleString([], {
            month: 'short',
            day: 'numeric',
            hour: '2-digit',
            minute: '2-digit'
          });
          return `
            <li class="activity-item">
              <span class="activity-dot"></span>
              <div>
                <span>${escapeHTML(act.message)}</span>
                <span class="activity-time">${escapeHTML(timeStr)}</span>
              </div>
            </li>
          `;
        })
        .join('');
    }
  }

  // ==================== BILL GENERATION FORM ====================
  function createItemRow(item = {}) {
    const tplId = BillStorage.getActiveTemplateId();
    const settings = BillStorage.getSettings(tplId);
    const sym = settings.currencySymbol || '₹';
    const row = document.createElement('div');

    if (tplId === 'shailly') {
      row.className = 'item-row item-row-shailly';
      row.innerHTML = `
        <div class="item-sr">1</div>
        <input type="text" class="item-name-input" placeholder="Particular *" value="${escapeHTML(item.name || '')}" required />
        <input type="text" class="item-desc-input" placeholder="Sub-note / Name" value="${escapeHTML(item.description || '')}" />
        <input type="number" class="item-qty-input" min="1" step="any" placeholder="Qty" value="${item.quantity ?? 1}" required />
        <input type="text" class="item-size-input" placeholder="Size / Unit" value="${escapeHTML(item.unitSize || '')}" />
        <input type="number" class="item-price-input" min="0" step="0.01" placeholder="Rate (opt.)" value="${item.unitPrice ?? ''}" />
        <input type="number" class="item-amount-input" min="0" step="0.01" placeholder="Amount *" value="${item.total ?? ''}" required />
        <button type="button" class="btn-remove-item" title="Remove item" aria-label="Remove item">&times;</button>
      `;

      const qtyEl = row.querySelector('.item-qty-input');
      const priceEl = row.querySelector('.item-price-input');
      const amtEl = row.querySelector('.item-amount-input');

      const syncFromRate = () => {
        const rate = parseFloat(priceEl.value);
        const qty = parseFloat(qtyEl.value) || 0;
        if (!Number.isNaN(rate) && rate > 0) {
          amtEl.value = (qty * rate).toFixed(2);
        }
        recalculateBill();
      };

      qtyEl.addEventListener('input', syncFromRate);
      priceEl.addEventListener('input', syncFromRate);
      amtEl.addEventListener('input', recalculateBill);
    } else {
      row.className = 'item-row';
      row.innerHTML = `
        <div class="item-sr">1</div>
        <input type="text" class="item-category-input" list="category-options" placeholder="Category" value="${escapeHTML(item.category || '')}" />
        <input type="text" class="item-name-input" placeholder="Item description *" value="${escapeHTML(item.name || '')}" required />
        <input type="number" class="item-qty-input" min="1" step="any" placeholder="Qty" value="${item.quantity ?? 1}" required />
        <input type="number" class="item-price-input" min="0" step="0.01" placeholder="Rate" value="${item.unitPrice ?? ''}" required />
        <div class="item-total-box">${sym} 0.00</div>
        <input type="text" class="item-date-input" placeholder="e.g. 12/14/2026" value="${escapeHTML(item.billDate || '')}" />
        <input type="text" class="item-remarks-input" placeholder="Remarks" value="${escapeHTML(item.remarks || '')}" />
        <button type="button" class="btn-remove-item" title="Remove item" aria-label="Remove item">&times;</button>
      `;
    }

    row.querySelector('.btn-remove-item').addEventListener('click', () => {
      const rows = $$('#items-container .item-row');
      if (rows.length <= 1) return;
      row.remove();
      refreshRowNumbersAndButtons();
      recalculateBill();
    });

    row.querySelectorAll('input').forEach((inp) => {
      inp.addEventListener('input', () => {
        inp.classList.remove('is-invalid');
        $('#err-items').textContent = '';
        recalculateBill();
      });
    });

    $('#items-container').appendChild(row);
    refreshRowNumbersAndButtons();
    recalculateBill();
  }

  function refreshRowNumbersAndButtons() {
    const rows = $$('#items-container .item-row');
    const disable = rows.length <= 1;
    rows.forEach((r, idx) => {
      r.querySelector('.item-sr').textContent = String(idx + 1);
      r.querySelector('.btn-remove-item').disabled = disable;
    });
  }

  function getCalculatedTotals() {
    const tplId = BillStorage.getActiveTemplateId();
    const settings = BillStorage.getSettings(tplId);
    const sym = settings.currencySymbol || '₹';
    const rows = $$('#items-container .item-row');

    let subtotal = 0;
    const items = rows.map((row) => {
      const name = row.querySelector('.item-name-input').value.trim();
      const quantity = Math.max(0, parseFloat(row.querySelector('.item-qty-input').value) || 0);
      const unitPrice = Math.max(0, parseFloat(row.querySelector('.item-price-input').value) || 0);

      if (tplId === 'shailly') {
        const description = row.querySelector('.item-desc-input').value.trim();
        const unitSize = row.querySelector('.item-size-input').value.trim();
        const amtInput = parseFloat(row.querySelector('.item-amount-input').value);
        const total = !Number.isNaN(amtInput) ? Math.max(0, amtInput) : quantity * unitPrice;
        subtotal += total;
        return { name, description, quantity, unitSize, unitPrice, total };
      } else {
        const category = row.querySelector('.item-category-input').value.trim();
        const billDate = row.querySelector('.item-date-input').value.trim();
        const remarks = row.querySelector('.item-remarks-input').value.trim();
        const total = quantity * unitPrice;
        subtotal += total;
        row.querySelector('.item-total-box').textContent = BillPDF.formatDisplayMoney(total, sym);
        return { category, name, quantity, unitPrice, total, billDate, remarks };
      }
    });

    const discountType = $('#discount-type').value;
    let discountValue = Math.max(0, parseFloat($('#discount-value').value) || 0);
    let discountAmount = 0;

    if (discountType === 'percent') {
      discountValue = Math.min(100, discountValue);
      discountAmount = subtotal * (discountValue / 100);
    } else {
      discountAmount = Math.min(subtotal, discountValue);
    }

    const taxableAmount = Math.max(0, subtotal - discountAmount);
    const applyGst = $('#apply-gst').checked;
    const gstRate = applyGst ? Math.max(0, Math.min(100, parseFloat($('#gst-rate').value) || 0)) : 0;
    const gstAmount = applyGst ? taxableAmount * (gstRate / 100) : 0;
    const grandTotal = taxableAmount + gstAmount;

    const amountReceived = Math.max(0, parseFloat($('#amount-received').value) || 0);
    const balanceDue = Math.max(0, grandTotal - amountReceived);

    let paymentStatus = 'Unpaid';
    if (grandTotal > 0 && balanceDue <= 0.01) {
      paymentStatus = 'Paid';
    } else if (amountReceived > 0 && balanceDue > 0.01) {
      paymentStatus = 'Partial';
    }

    return {
      sym,
      items,
      subtotal,
      discountType,
      discountValue,
      discountAmount,
      applyGst,
      gstRate,
      gstAmount,
      grandTotal,
      amountReceived,
      balanceDue,
      paymentStatus
    };
  }

  function recalculateBill() {
    const calc = getCalculatedTotals();
    const sym = calc.sym;

    $('#calc-subtotal').textContent = BillPDF.formatDisplayMoney(calc.subtotal, sym);
    $('#calc-discount').textContent = `-${BillPDF.formatDisplayMoney(calc.discountAmount, sym)}`;
    $('#calc-gst-label').textContent = String(calc.gstRate);
    $('#calc-gst-amount').textContent = BillPDF.formatDisplayMoney(calc.gstAmount, sym);
    $('#calc-gst-row').style.opacity = calc.applyGst ? '1' : '0.45';
    $('#gst-rate').disabled = !calc.applyGst;

    $('#calc-grand-total').textContent = BillPDF.formatDisplayMoney(calc.grandTotal, sym);
    $('#calc-received').textContent = BillPDF.formatDisplayMoney(calc.amountReceived, sym);
    $('#calc-balance-due').textContent = BillPDF.formatDisplayMoney(calc.balanceDue, sym);

    const statusBadge = $('#calc-payment-status');
    statusBadge.textContent = calc.paymentStatus;
    statusBadge.className = `badge ${
      calc.paymentStatus === 'Paid'
        ? 'badge-paid'
        : calc.paymentStatus === 'Partial'
        ? 'badge-partial'
        : 'badge-unpaid'
    }`;

    const wordsInput = $('#bill-amount-words');
    if (wordsInput) {
      const s = BillStorage.getSettings();
      wordsInput.placeholder = `Auto: ${BillPDF.numberToWordsINR(calc.grandTotal, s.wordsSuffix ?? 'RS ONLY')}`;
    }
  }

  function clearFormErrors() {
    $$('#bill-form .is-invalid').forEach((el) => el.classList.remove('is-invalid'));
    $$('#bill-form .field-error').forEach((el) => (el.textContent = ''));
  }

  function setEditModeUI(isEditing) {
    const cancelBtn = $('#cancel-edit-btn');
    const submitBtn = $('#generate-bill-btn');
    const heading = $('#generate-heading');
    if (isEditing) {
      cancelBtn.classList.remove('hidden');
      submitBtn.textContent = 'Update & Preview Bill';
      heading.textContent = 'Edit Bill';
    } else {
      cancelBtn.classList.add('hidden');
      submitBtn.textContent = 'Generate & Preview Bill';
      heading.textContent = 'Generate Bill';
    }
  }

  function resetBillForm() {
    editingBillId = null;
    setEditModeUI(false);
    const tplId = BillStorage.getActiveTemplateId();
    const settings = BillStorage.getSettings(tplId);
    clearFormErrors();

    $('#invoice-number').value = BillStorage.generateNextInvoiceNumber(tplId);
    $('#bill-date').value = getTodayISO();
    $('#customer-name').value = '';
    $('#customer-mobile').value = '';
    $('#proposed-date').value = '';
    $('#event-venue').value = '';
    $('#funding-source').value = settings.defaultFundingSource || '';
    $('#receiver-name').value = '';
    $('#customer-address').value = '';

    $('#discount-value').value = '0';
    $('#discount-type').value = 'percent';
    $('#apply-gst').checked = false;
    $('#gst-rate').value = settings.defaultGst ?? 18;
    $('#amount-received').value = '0';
    $('#bill-amount-words').value = '';
    $('#bill-terms').value = tplId === 'prism' ? settings.defaultTerms || '' : '';

    $('#items-container').innerHTML = '';
    createItemRow();
    recalculateBill();
  }

  function loadBillIntoForm(bill) {
    if (!bill) return;
    const tplId = bill.templateId || 'prism';
    BillStorage.setActiveTemplateId(tplId);
    applyTemplateUI(tplId);

    editingBillId = bill.id;
    setEditModeUI(true);
    clearFormErrors();

    $('#invoice-number').value = bill.invoiceNumber || '';
    $('#bill-date').value = bill.billDate || getTodayISO();
    $('#customer-name').value = bill.customer?.name || bill.eventName || '';
    $('#customer-mobile').value = bill.customer?.mobile || '';
    $('#proposed-date').value = bill.proposedDate || '';
    $('#event-venue').value = bill.venue || '';
    $('#funding-source').value = bill.fundingSource || '';
    $('#receiver-name').value = bill.receiverName || '';
    $('#customer-address').value = bill.customer?.address || '';

    $('#discount-value').value = bill.discountValue ?? 0;
    $('#discount-type').value = bill.discountType || 'percent';
    $('#apply-gst').checked = Boolean(bill.applyGst);
    $('#gst-rate').value = bill.gstRate ?? 18;
    $('#amount-received').value = bill.amountReceived ?? 0;
    $('#bill-amount-words').value = bill.amountInWords || '';
    $('#bill-terms').value = bill.terms || '';

    $('#items-container').innerHTML = '';
    const items = Array.isArray(bill.items) && bill.items.length > 0 ? bill.items : [{}];
    items.forEach((item) => createItemRow(item));
    recalculateBill();

    switchView('generate');
    showToast(`Editing ${bill.invoiceNumber}`, 'info');
  }

  function validateBillForm() {
    clearFormErrors();
    let valid = true;
    const tplId = BillStorage.getActiveTemplateId();

    const custName = $('#customer-name');
    const custMobile = $('#customer-mobile');
    const billDate = $('#bill-date');
    const invNum = $('#invoice-number');

    if (!custName.value.trim()) {
      custName.classList.add('is-invalid');
      $('#err-customer-name').textContent =
        tplId === 'shailly' ? 'Customer name is required.' : 'Event Name is required.';
      valid = false;
    }

    const mobileVal = custMobile.value.trim();
    if (mobileVal) {
      const mobileClean = mobileVal.replace(/[\s\-+()]/g, '');
      if (!/^\d{7,15}$/.test(mobileClean)) {
        custMobile.classList.add('is-invalid');
        $('#err-customer-mobile').textContent = 'Enter a valid 7–15 digit mobile number.';
        valid = false;
      }
    }

    if (!billDate.value) {
      billDate.classList.add('is-invalid');
      $('#err-bill-date').textContent = 'Bill date is required.';
      valid = false;
    }

    const invVal = invNum.value.trim();
    if (!invVal) {
      invNum.classList.add('is-invalid');
      $('#err-invoice-number').textContent = 'Bill / Ref. No. is required.';
      valid = false;
    } else if (BillStorage.isInvoiceNumberDuplicate(invVal, tplId, editingBillId)) {
      invNum.classList.add('is-invalid');
      $('#err-invoice-number').textContent = 'This bill number already exists for this template. Click Auto.';
      valid = false;
    }

    const rows = $$('#items-container .item-row');
    let hasInvalidItem = false;
    rows.forEach((row) => {
      const nameInp = row.querySelector('.item-name-input');
      const qtyInp = row.querySelector('.item-qty-input');
      const priceInp = row.querySelector('.item-price-input');
      const qty = parseFloat(qtyInp.value);

      if (!nameInp.value.trim()) {
        nameInp.classList.add('is-invalid');
        hasInvalidItem = true;
      }
      if (Number.isNaN(qty) || qty <= 0) {
        qtyInp.classList.add('is-invalid');
        hasInvalidItem = true;
      }

      if (tplId === 'shailly') {
        const amtInp = row.querySelector('.item-amount-input');
        const amt = parseFloat(amtInp.value);
        if (Number.isNaN(amt) || amt < 0) {
          amtInp.classList.add('is-invalid');
          hasInvalidItem = true;
        }
      } else {
        const price = parseFloat(priceInp.value);
        if (Number.isNaN(price) || price < 0) {
          priceInp.classList.add('is-invalid');
          hasInvalidItem = true;
        }
      }
    });

    if (hasInvalidItem) {
      $('#err-items').textContent = 'Please fill in item name/particular, quantity (> 0), and valid amount/rate.';
      valid = false;
    }

    return valid;
  }

  function handleBillSubmit(e) {
    e.preventDefault();
    if (!validateBillForm()) {
      showToast('Please fix the highlighted fields.', 'error');
      return;
    }

    const tplId = BillStorage.getActiveTemplateId();
    const settings = BillStorage.getSettings(tplId);
    const calc = getCalculatedTotals();
    const nameVal = $('#customer-name').value.trim();

    const billData = {
      templateId: tplId,
      invoiceNumber: $('#invoice-number').value.trim(),
      billDate: $('#bill-date').value,
      eventName: tplId === 'prism' ? nameVal : '',
      proposedDate: $('#proposed-date').value.trim(),
      venue: $('#event-venue').value.trim(),
      fundingSource: $('#funding-source').value.trim(),
      receiverName: $('#receiver-name').value.trim(),
      currencyCode: settings.currencyCode || 'INR',
      currencySymbol: settings.currencySymbol || '₹',
      customer: {
        name: nameVal,
        mobile: $('#customer-mobile').value.trim(),
        address: $('#customer-address').value.trim()
      },
      items: calc.items,
      subtotal: calc.subtotal,
      discountType: calc.discountType,
      discountValue: calc.discountValue,
      discountAmount: calc.discountAmount,
      applyGst: calc.applyGst,
      gstRate: calc.gstRate,
      gstAmount: calc.gstAmount,
      grandTotal: calc.grandTotal,
      amountReceived: calc.amountReceived,
      balanceDue: calc.balanceDue,
      paymentStatus: calc.paymentStatus,
      amountInWords: $('#bill-amount-words').value.trim(),
      terms: $('#bill-terms').value.trim()
    };

    const saved = editingBillId
      ? BillStorage.updateBill(editingBillId, billData)
      : BillStorage.saveBill(billData);
    showToast(
      editingBillId ? `Bill ${saved.invoiceNumber} updated!` : `Bill ${saved.invoiceNumber} saved!`,
      'success'
    );
    openBillPreview(saved);
    resetBillForm();
    renderDashboard();

    if (typeof CloudStorage !== 'undefined' && CloudStorage.isConfigured()) {
      syncBillToCloudAsync(saved);
    }
  }

  async function syncBillToCloudAsync(bill) {
    try {
      const tplId = bill.templateId || 'shailly';
      const settings = BillStorage.getSettings(tplId);
      const pdfBlob = await BillPDF.generateInvoicePDFBlob(bill, settings);
      const cloudRes = await CloudStorage.syncBill(bill, pdfBlob);
      if (cloudRes && cloudRes.pdfPath) {
        BillStorage.updateBill(bill.id, { pdfPath: cloudRes.pdfPath });
      }
      if ($('#view-history').classList.contains('active')) renderHistory();
      showToast(`Synced ${bill.invoiceNumber} + PDF to Supabase Cloud!`, 'success');
    } catch (err) {
      console.error('Cloud sync error:', err);
      showToast(`Cloud sync failed: ${err.message}`, 'error');
    }
  }

  // ==================== PREVIEW & PDF ====================
  function openBillPreview(bill) {
    currentPreviewBill = bill;
    const tplId = bill.templateId || 'prism';
    const settings = BillStorage.getSettings(tplId);
    $('#preview-modal-title').textContent = `${settings.label} Preview — ${bill.invoiceNumber}`;
    $('#invoice-preview-sheet').innerHTML = BillPDF.renderPreviewHTML(bill, settings);
    openModal('preview-modal');
  }

  async function triggerPdfDownload(bill) {
    if (!bill) return;
    const tplId = bill.templateId || 'prism';
    const settings = BillStorage.getSettings(tplId);
    try {
      const result = await BillPDF.downloadInvoicePDF(bill, settings);
      if (result.fallbackPrint) {
        showToast('PDF library offline — opened browser print dialog.', 'info');
      } else {
        showToast(`Downloaded ${result.fileName}`, 'success');
      }
    } catch (err) {
      console.error('PDF generation failed:', err);
      showToast('Failed to generate PDF. Please try Print instead.', 'error');
    }
  }

  // ==================== BILL HISTORY ====================
  function renderHistory() {
    const bills = BillStorage.getBills();
    const query = ($('#history-search').value || '').trim().toLowerCase();
    const tplFilter = $('#history-template-filter').value;
    const dateFrom = $('#history-date-from').value;
    const dateTo = $('#history-date-to').value;

    const filtered = bills.filter((bill) => {
      const billTpl = bill.templateId || 'prism';
      const matchesTpl = tplFilter === 'all' || billTpl === tplFilter;
      const label = (bill.customer?.name || bill.eventName || '').toLowerCase();
      const matchesQuery =
        !query || bill.invoiceNumber.toLowerCase().includes(query) || label.includes(query);
      const matchesFrom = !dateFrom || bill.billDate >= dateFrom;
      const matchesTo = !dateTo || bill.billDate <= dateTo;

      return matchesTpl && matchesQuery && matchesFrom && matchesTo;
    });

    const tbody = $('#history-table-body');
    const emptyState = $('#history-empty-state');

    if (filtered.length === 0) {
      tbody.innerHTML = '';
      emptyState.classList.remove('hidden');
      return;
    }

    emptyState.classList.add('hidden');
    tbody.innerHTML = filtered
      .map((bill) => {
        const billTpl = bill.templateId || 'prism';
        const tplLabel = billTpl === 'shailly' ? 'Shailly Arts' : 'PRISM';
        const sym = bill.currencySymbol || '₹';
        const label = bill.customer?.name || bill.eventName || '-';
        const sub = [bill.venue, bill.customer?.address, bill.customer?.mobile].filter(Boolean).join(' · ');
        const badgeClass =
          bill.paymentStatus === 'Paid'
            ? 'badge-paid'
            : bill.paymentStatus === 'Partial'
            ? 'badge-partial'
            : 'badge-unpaid';
        return `
          <tr>
            <td><strong>${escapeHTML(bill.invoiceNumber)}</strong></td>
            <td><span class="badge ${billTpl === 'shailly' ? 'badge-partial' : 'badge-paid'}">${tplLabel}</span></td>
            <td>${BillPDF.formatDate(bill.billDate)}</td>
            <td>
              <div><strong>${escapeHTML(label)}</strong></div>
              ${sub ? `<div style="font-size:0.78rem;color:#64748b;">${escapeHTML(sub)}</div>` : ''}
            </td>
            <td>${bill.items.length}</td>
            <td><strong>${BillPDF.formatDisplayMoney(bill.grandTotal, sym)}</strong></td>
            <td><span class="badge ${badgeClass}">${escapeHTML(bill.paymentStatus)}</span></td>
            <td class="text-right">
              <div class="table-actions">
                <button type="button" class="btn btn-outline btn-sm" data-action="preview" data-id="${escapeHTML(bill.id)}">Preview</button>
                <button type="button" class="btn btn-outline btn-sm" data-action="edit" data-id="${escapeHTML(bill.id)}">Edit</button>
                <button type="button" class="btn btn-secondary btn-sm" data-action="download" data-id="${escapeHTML(bill.id)}">PDF</button>
                <button type="button" class="btn btn-ghost btn-sm text-danger" data-action="delete" data-id="${escapeHTML(bill.id)}">Delete</button>
              </div>
            </td>
          </tr>
        `;
      })
      .join('');
  }

  // ==================== SETTINGS & BACKUP ====================
  function loadSettingsForm() {
    const tplId = BillStorage.getActiveTemplateId();
    const s = BillStorage.getSettings(tplId);

    $('#set-business-name').value = s.businessName || '';
    $('#set-document-title').value = s.documentTitle || '';
    $('#set-mobile').value = s.mobile || '';
    $('#set-email').value = s.email || '';
    $('#set-gst-number').value = s.gstNumber || '';
    $('#set-address').value = s.address || '';
    $('#set-invoice-prefix').value = s.invoicePrefix ?? '';
    $('#set-counter').value = s.counter || 1;
    $('#set-currency').value = `${s.currencyCode || 'INR'}|${s.currencySymbol || '₹'}`;
    $('#set-default-gst').value = s.defaultGst ?? 18;
    const fontSz = s.billFontSize ?? 12;
    $('#set-bill-font-size').value = fontSz;
    $('#set-bill-font-range').value = fontSz;
    $('#set-bill-font-family').value = s.billFontFamily || 'sans';
    $('#set-show-words').checked = s.showAmountInWords !== false;
    $('#set-highlight-grand-total').checked = s.highlightGrandTotal !== false;
    $('#set-words-suffix').value = s.wordsSuffix ?? 'RS ONLY';
    $('#set-terms').value = s.defaultTerms || '';

    pendingLogoDataUrl = s.logoDataUrl || '';
    $('#set-logo-preview').src = pendingLogoDataUrl && pendingLogoDataUrl !== '__none__' ? pendingLogoDataUrl : 'assets/default-logo.svg';

    if (tplId === 'prism') {
      $('#set-funding-source').value = s.defaultFundingSource || '';
      const sigs = s.signatories || [];
      [1, 2, 3].forEach((n, idx) => {
        const sig = sigs[idx] || {};
        $(`#sig${n}-name`).value = sig.name || '';
        $(`#sig${n}-role`).value = sig.role || '';
        $(`#sig${n}-org`).value = sig.org || '';
      });
    } else {
      const bank = s.bankDetails || {};
      $('#sh-tagline').value = s.businessTagline || '';
      $('#sh-proprietor').value = s.proprietorName || '';
      $('#sh-blessing').value = s.blessingText || '';
      $('#sh-gpay').value = bank.gpayNumber || '';
      $('#sh-product-note').value = s.productNote || '';
      $('#sh-payment-inst').value = s.paymentInstruction || '';
      $('#sh-bank-accname').value = bank.accountName || '';
      $('#sh-bank-name').value = bank.bankName || '';
      $('#sh-bank-branch').value = bank.branchName || '';
      $('#sh-bank-ifsc').value = bank.ifscCode || '';
      $('#sh-bank-accno').value = bank.accountNumber || '';
      $('#sh-sig-title').value = s.signatoryRightTitle || '';
      $('#sh-sig-name').value = s.signatoryRightName || '';
      pendingQrDataUrl = s.qrDataUrl || '';
      $('#set-qr-preview').src = pendingQrDataUrl || 'assets/default-logo.svg';
    }

    loadCloudConfigForm();
  }

  function updateCloudStatusUI() {
    if (typeof CloudStorage === 'undefined') return;
    const configured = CloudStorage.isConfigured();
    const label = $('#cloud-status-label');
    const dot = $('#cloud-status-dot');
    const badge = $('#cloud-conn-badge');

    if (label) label.textContent = configured ? 'Cloud Connected' : 'Saved Locally';
    if (dot) dot.style.backgroundColor = configured ? '#38bdf8' : '#4ade80';
    if (badge) {
      badge.textContent = configured ? 'Connected' : 'Local Only';
      badge.className = `badge ${configured ? 'badge-paid' : 'badge-unpaid'}`;
    }
  }

  function loadCloudConfigForm() {
    if (typeof CloudStorage === 'undefined') return;
    const cfg = CloudStorage.getConfig();
    $('#cloud-enabled').checked = Boolean(cfg.enabled);
    $('#cloud-url').value = cfg.supabaseUrl || '';
    $('#cloud-bucket').value = cfg.bucketName || 'invoices';
    $('#cloud-key').value = cfg.anonKey || '';
    updateCloudStatusUI();
    updateCloudAuthUI();
  }

  function updateCloudAuthUI() {
    if (typeof CloudStorage === 'undefined') return;
    const session = CloudStorage.getSession();
    const isAuthed = Boolean(session && session.accessToken && (!session.expiresAt || session.expiresAt > Date.now()));
    const statusEl = $('#cloud-auth-status');
    const signOutBtn = $('#cloud-signout-btn');
    if (statusEl) {
      statusEl.textContent = isAuthed ? `Signed in as ${session.email}` : 'Not signed in (using anon key)';
    }
    if (signOutBtn) {
      signOutBtn.classList.toggle('hidden', !isAuthed);
    }
  }

  function handleSettingsSubmit(e) {
    e.preventDefault();
    const tplId = BillStorage.getActiveTemplateId();
    const businessName = $('#set-business-name').value.trim();
    if (!businessName) {
      showToast('Business / Organization Name is required.', 'error');
      return;
    }

    const [currencyCode, currencySymbol] = $('#set-currency').value.split('|');
    const payload = {
      businessName,
      documentTitle: $('#set-document-title').value.trim(),
      logoDataUrl: pendingLogoDataUrl,
      mobile: $('#set-mobile').value.trim(),
      email: $('#set-email').value.trim(),
      gstNumber: $('#set-gst-number').value.trim(),
      address: $('#set-address').value.trim(),
      invoicePrefix: $('#set-invoice-prefix').value,
      counter: Math.max(1, parseInt($('#set-counter').value, 10) || 1),
      currencyCode,
      currencySymbol,
      defaultGst: Math.max(0, Math.min(100, parseFloat($('#set-default-gst').value) || 0)),
      billFontSize: Math.max(8, Math.min(20, parseFloat($('#set-bill-font-size').value) || 12)),
      billFontFamily: $('#set-bill-font-family').value || 'sans',
      showAmountInWords: $('#set-show-words').checked,
      highlightGrandTotal: $('#set-highlight-grand-total').checked,
      wordsSuffix: $('#set-words-suffix').value.trim(),
      defaultTerms: $('#set-terms').value.trim()
    };

    if (tplId === 'prism') {
      payload.defaultFundingSource = $('#set-funding-source').value.trim();
      payload.signatories = [1, 2, 3].map((n) => ({
        name: $(`#sig${n}-name`).value.trim(),
        role: $(`#sig${n}-role`).value.trim(),
        org: $(`#sig${n}-org`).value.trim()
      }));
    } else {
      payload.businessTagline = $('#sh-tagline').value.trim();
      payload.proprietorName = $('#sh-proprietor').value.trim();
      payload.blessingText = $('#sh-blessing').value.trim();
      payload.productNote = $('#sh-product-note').value.trim();
      payload.paymentInstruction = $('#sh-payment-inst').value.trim();
      payload.signatoryRightTitle = $('#sh-sig-title').value.trim();
      payload.signatoryRightName = $('#sh-sig-name').value.trim();
      payload.qrDataUrl = pendingQrDataUrl;
      payload.bankDetails = {
        accountName: $('#sh-bank-accname').value.trim(),
        bankName: $('#sh-bank-name').value.trim(),
        branchName: $('#sh-bank-branch').value.trim(),
        ifscCode: $('#sh-bank-ifsc').value.trim(),
        accountNumber: $('#sh-bank-accno').value.trim(),
        gpayNumber: $('#sh-gpay').value.trim()
      };
    }

    const updated = BillStorage.saveSettings(payload, tplId);
    applyTemplateUI(tplId);
    if (!$('#customer-name').value.trim()) {
      resetBillForm();
    }
    showToast(`${updated.label} settings saved!`, 'success');

    if (typeof CloudStorage !== 'undefined' && CloudStorage.isConfigured()) {
      CloudStorage.syncSettings(BillStorage.getAllTemplates())
        .then(() => showToast('Business & bank details synced to Cloud!', 'success'))
        .catch((err) => showToast(`Cloud settings sync failed: ${err.message}`, 'error'));
    }
  }

  function handleImageUpload(inputEl, previewEl, assignFn) {
    const file = inputEl.files?.[0];
    if (!file) return;
    if (file.size > 1024 * 1024) {
      showToast('Image file must be under 1 MB.', 'error');
      inputEl.value = '';
      return;
    }
    const reader = new FileReader();
    reader.onload = () => {
      assignFn(reader.result);
      previewEl.src = reader.result;
      showToast('Image loaded. Click Save Template Settings to apply.', 'info');
    };
    reader.readAsDataURL(file);
  }

  function handleExportBackup() {
    const data = BillStorage.exportBackup();
    const blob = new Blob([JSON.stringify(data, null, 2)], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `billflow-backup-${getTodayISO()}.json`;
    a.click();
    URL.revokeObjectURL(url);
    showToast('Backup exported successfully!', 'success');
  }

  function handleImportBackup(e) {
    const file = e.target.files?.[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onload = () => {
      try {
        const parsed = JSON.parse(reader.result);
        showConfirm(
          'Import Backup',
          `This will replace your current local bills and template settings with ${parsed.bills?.length || 0} bills from the backup file. Continue?`,
          () => {
            try {
              const res = BillStorage.importBackup(parsed);
              applyTemplateUI(BillStorage.getActiveTemplateId());
              loadSettingsForm();
              resetBillForm();
              renderDashboard();
              renderHistory();
              showToast(`Imported ${res.billsCount} bills successfully!`, 'success');
            } catch (err) {
              showToast(err.message || 'Failed to import backup.', 'error');
            }
          }
        );
      } catch (err) {
        showToast('Invalid JSON file selected.', 'error');
      }
      e.target.value = '';
    };
    reader.readAsText(file);
  }

  // ==================== EVENT BINDINGS ====================
  function bindEvents() {
    $$('.nav-item, .mobile-nav-item').forEach((btn) => {
      btn.addEventListener('click', () => switchView(btn.dataset.view));
    });

    $$('.tpl-btn').forEach((btn) => {
      btn.addEventListener('click', () => switchActiveTemplate(btn.dataset.template));
    });

    $('#dashboard-quick-generate').addEventListener('click', () => switchView('generate'));
    $('#mobile-quick-bill-btn').addEventListener('click', () => switchView('generate'));
    $('#view-all-bills-link').addEventListener('click', () => switchView('history'));

    const runDashboardSearch = () => {
      const q = $('#dashboard-search-input').value.trim();
      $('#history-search').value = q;
      switchView('history');
    };
    $('#dashboard-search-btn').addEventListener('click', runDashboardSearch);
    $('#dashboard-search-input').addEventListener('keydown', (e) => {
      if (e.key === 'Enter') {
        e.preventDefault();
        runDashboardSearch();
      }
    });

    $('#add-item-btn').addEventListener('click', () => createItemRow());
    $('#regen-invoice-btn').addEventListener('click', () => {
      $('#invoice-number').value = BillStorage.generateNextInvoiceNumber();
      $('#invoice-number').classList.remove('is-invalid');
      $('#err-invoice-number').textContent = '';
    });

    $('#cancel-edit-btn').addEventListener('click', () => {
      resetBillForm();
      showToast('Edit cancelled.', 'info');
    });

    $('#clear-bill-form-btn').addEventListener('click', () => {
      showConfirm('Clear Form', 'Reset all entered details?', () => {
        resetBillForm();
        showToast('Form cleared.', 'info');
      });
    });

    ['#discount-value', '#discount-type', '#apply-gst', '#gst-rate', '#amount-received'].forEach((sel) => {
      $(sel).addEventListener('input', recalculateBill);
      $(sel).addEventListener('change', recalculateBill);
    });

    $('#mark-full-paid-btn').addEventListener('click', () => {
      const calc = getCalculatedTotals();
      $('#amount-received').value = calc.grandTotal.toFixed(2);
      recalculateBill();
    });

    $('#bill-form').addEventListener('submit', handleBillSubmit);

    document.addEventListener('click', (e) => {
      const actionBtn = e.target.closest('[data-action]');
      if (!actionBtn) return;

      const action = actionBtn.dataset.action;
      const id = actionBtn.dataset.id;
      const bill = BillStorage.getBillById(id);
      if (!bill) return;

      if (action === 'preview') {
        openBillPreview(bill);
      } else if (action === 'edit') {
        loadBillIntoForm(bill);
      } else if (action === 'download') {
        triggerPdfDownload(bill);
      } else if (action === 'delete') {
        const label = bill.customer?.name || bill.eventName || '';
        showConfirm(
          'Delete Bill',
          `Are you sure you want to delete ${bill.invoiceNumber} (${label})? This cannot be undone.`,
          () => {
            BillStorage.deleteBill(id);
            if (typeof CloudStorage !== 'undefined' && CloudStorage.isConfigured()) {
              CloudStorage.deleteBill(bill).catch((err) => console.error('Cloud delete error:', err));
            }
            renderHistory();
            renderDashboard();
            showToast(`Deleted ${bill.invoiceNumber}.`, 'info');
          }
        );
      }
    });

    $('#history-search').addEventListener('input', renderHistory);
    $('#history-template-filter').addEventListener('change', renderHistory);
    $('#history-date-from').addEventListener('change', renderHistory);
    $('#history-date-to').addEventListener('change', renderHistory);
    $('#history-reset-filters').addEventListener('click', () => {
      $('#history-search').value = '';
      $('#history-template-filter').value = 'all';
      $('#history-date-from').value = '';
      $('#history-date-to').value = '';
      renderHistory();
    });

    $('#preview-edit-btn').addEventListener('click', () => {
      if (!currentPreviewBill) return;
      closeModal('preview-modal');
      loadBillIntoForm(currentPreviewBill);
    });
    $('#preview-download-pdf-btn').addEventListener('click', () => triggerPdfDownload(currentPreviewBill));
    $('#preview-print-btn').addEventListener('click', () => window.print());

    $$('[data-close-modal]').forEach((el) => {
      el.addEventListener('click', () => closeModal(el.dataset.closeModal));
    });

    $('#confirm-modal-ok').addEventListener('click', () => {
      closeModal('confirm-modal');
      if (typeof pendingConfirmCallback === 'function') {
        const cb = pendingConfirmCallback;
        pendingConfirmCallback = null;
        cb();
      }
    });

    $('#settings-form').addEventListener('submit', handleSettingsSubmit);
    $('#save-all-settings-btn').addEventListener('click', (e) => {
      if (typeof CloudStorage !== 'undefined') {
        CloudStorage.saveConfig({
          enabled: $('#cloud-enabled').checked,
          supabaseUrl: $('#cloud-url').value,
          bucketName: $('#cloud-bucket').value,
          anonKey: $('#cloud-key').value
        });
        updateCloudStatusUI();
      }
      handleSettingsSubmit(e);
    });
    $('#set-bill-font-range').addEventListener('input', (e) => {
      $('#set-bill-font-size').value = e.target.value;
    });
    $('#set-bill-font-size').addEventListener('input', (e) => {
      const val = Math.max(8, Math.min(20, parseFloat(e.target.value) || 12));
      $('#set-bill-font-range').value = val;
    });
    $('#set-logo-input').addEventListener('change', () =>
      handleImageUpload($('#set-logo-input'), $('#set-logo-preview'), (v) => (pendingLogoDataUrl = v))
    );
    $('#set-logo-remove').addEventListener('click', () => {
      pendingLogoDataUrl = '__none__';
      $('#set-logo-preview').src = 'assets/default-logo.svg';
      $('#set-logo-input').value = '';
    });

    $('#set-qr-input').addEventListener('change', () =>
      handleImageUpload($('#set-qr-input'), $('#set-qr-preview'), (v) => (pendingQrDataUrl = v))
    );
    $('#set-qr-remove').addEventListener('click', () => {
      pendingQrDataUrl = '';
      $('#set-qr-preview').src = 'assets/default-logo.svg';
      $('#set-qr-input').value = '';
    });

    $('#export-data-btn').addEventListener('click', handleExportBackup);
    $('#import-data-input').addEventListener('change', handleImportBackup);

    // Cloud Storage (Supabase) handlers
    $('#cloud-save-test-btn').addEventListener('click', async () => {
      const cfg = CloudStorage.saveConfig({
        enabled: $('#cloud-enabled').checked,
        supabaseUrl: $('#cloud-url').value,
        bucketName: $('#cloud-bucket').value,
        anonKey: $('#cloud-key').value
      });
      updateCloudStatusUI();
      try {
        await CloudStorage.testConnection(cfg);
        showToast('Supabase connected successfully!', 'success');
      } catch (err) {
        showToast(err.message, 'error');
      }
    });

    $('#cloud-sync-all-btn').addEventListener('click', async () => {
      if (!CloudStorage.isConfigured()) {
        showToast('Enable and save Supabase credentials first.', 'error');
        return;
      }
      const bills = BillStorage.getBills();
      if (bills.length === 0) {
        showToast('No local bills to sync.', 'info');
        return;
      }
      showToast(`Syncing ${bills.length} bill(s) & PDFs to Supabase...`, 'info');
      let synced = 0;
      for (const b of bills) {
        try {
          const settings = BillStorage.getSettings(b.templateId || 'shailly');
          const blob = await BillPDF.generateInvoicePDFBlob(b, settings);
          const res = await CloudStorage.syncBill(b, blob);
          if (res?.pdfPath) BillStorage.updateBill(b.id, { pdfPath: res.pdfPath });
          synced += 1;
        } catch (err) {
          console.error('Failed syncing bill:', b.invoiceNumber, err);
        }
      }
      try {
        await CloudStorage.syncSettings(BillStorage.getAllTemplates());
      } catch (err) {
        console.error('Failed syncing settings:', err);
      }
      renderHistory();
      showToast(`Synced ${synced}/${bills.length} bills & settings to Cloud!`, 'success');
    });

    $('#cloud-pull-btn').addEventListener('click', async () => {
      if (!CloudStorage.isConfigured()) {
        showToast('Enable and save Supabase credentials first.', 'error');
        return;
      }
      try {
        const [cloudBills, cloudTemplates] = await Promise.all([
          CloudStorage.fetchBills(),
          CloudStorage.fetchSettings()
        ]);
        if (cloudTemplates) {
          if (cloudTemplates.shailly) BillStorage.saveSettings(cloudTemplates.shailly, 'shailly');
          if (cloudTemplates.prism) BillStorage.saveSettings(cloudTemplates.prism, 'prism');
          applyTemplateUI(BillStorage.getActiveTemplateId());
          loadSettingsForm();
        }
        BillStorage.mergeCloudBills(cloudBills);
        renderDashboard();
        renderHistory();
        showToast(`Pulled ${cloudBills.length} bill(s) & settings from Cloud!`, 'success');
      } catch (err) {
        showToast(err.message, 'error');
      }
    });

    $('#cloud-signin-btn').addEventListener('click', async () => {
      const email = $('#cloud-auth-email').value.trim();
      const password = $('#cloud-auth-password').value;
      if (!email || !password) {
        showToast('Enter your Supabase email and password.', 'error');
        return;
      }
      try {
        const session = await CloudStorage.signIn(email, password);
        $('#cloud-auth-password').value = '';
        updateCloudAuthUI();
        showToast(`Signed in as ${session.email}!`, 'success');
      } catch (err) {
        showToast(err.message, 'error');
      }
    });

    $('#cloud-signout-btn').addEventListener('click', () => {
      CloudStorage.clearSession();
      updateCloudAuthUI();
      showToast('Signed out of Supabase session.', 'info');
    });
  }

  // ==================== INITIALIZATION ====================
  function init() {
    applyTemplateUI(BillStorage.getActiveTemplateId());
    resetBillForm();
    renderDashboard();
    updateCloudStatusUI();
    bindEvents();
  }

  document.addEventListener('DOMContentLoaded', init);
})();
