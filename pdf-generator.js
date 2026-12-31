/**
 * pdf-generator.js
 * Multi-template A4 Preview & PDF generator via jsPDF + AutoTable.
 * Supports:
 *   1. PRISM ("prism")     — Event Budget Bill & Expense Proposal
 *   2. Shailly ("shailly") — Shailly the sign art's Commercial Bill
 */

const BillPDF = (() => {
  const NAVY_HDR = [27, 54, 93];     // #1B365D
  const LABEL_BG = [237, 242, 247];  // #EDF2F7
  const ROW_ALT = [248, 250, 252];   // #F8FAFC
  const GRAND_BG = [254, 254, 208];  // #FEFED0
  const BORDER = [203, 213, 225];    // #CBD5E1
  const MUTED = [71, 85, 105];

  const SH_CREAM = [255, 242, 204];  // #FFF2CC
  const SH_GOLD = [255, 230, 153];   // #FFE699
  const SH_GRAY = [217, 217, 217];   // #D9D9D9
  const SH_BORDER = [180, 165, 120];

  const IMAGE_DATA_URL_RE = /^data:image\/(png|jpeg|jpg|webp|svg\+xml);base64,[A-Za-z0-9+/=]+$/;

  function sanitizeImageUrl(url) {
    if (typeof url !== 'string') return '';
    const trimmed = url.trim();
    if (!trimmed || trimmed === '__none__') return '';
    if (trimmed === 'assets/default-logo.svg' || trimmed === 'assets/shailly-logo.png') return trimmed;
    return IMAGE_DATA_URL_RE.test(trimmed) ? trimmed : '';
  }

  function loadImageForPdf(src) {
    return new Promise((resolve) => {
      if (!src) return resolve(null);

      const loadDims = (dataUrl) => {
        const img = new Image();
        img.onload = () => {
          const w = img.naturalWidth || img.width || 400;
          const h = img.naturalHeight || img.height || 100;
          resolve({ dataUrl, width: w, height: h });
        };
        img.onerror = () => resolve(null);
        img.src = dataUrl;
      };

      if (src === 'assets/shailly-logo.png' && window.SHAILLY_LOGO_DATA_URL) {
        return loadDims(window.SHAILLY_LOGO_DATA_URL);
      }

      if (src.startsWith('data:image/')) {
        return loadDims(src);
      }

      fetch(src)
        .then((res) => (res.ok ? res.blob() : Promise.reject(new Error('Fetch failed'))))
        .then((blob) => {
          const reader = new FileReader();
          reader.onload = () => loadDims(reader.result);
          reader.onerror = () => resolve(null);
          reader.readAsDataURL(blob);
        })
        .catch(() => {
          const img = new Image();
          img.onload = () => {
            try {
              const w = img.naturalWidth || img.width;
              const h = img.naturalHeight || img.height;
              if (!w || !h) return resolve(null);
              const canvas = document.createElement('canvas');
              canvas.width = w;
              canvas.height = h;
              canvas.getContext('2d').drawImage(img, 0, 0, w, h);
              resolve({ dataUrl: canvas.toDataURL('image/png'), width: w, height: h });
            } catch (e) {
              resolve(null);
            }
          };
          img.onerror = () => resolve(null);
          img.src = src;
        });
    });
  }

  function getFontConfig(settings) {
    const style = settings?.billFontFamily || 'sans';
    if (style === 'serif') {
      return { css: "'Cormorant Garamond', Georgia, 'Times New Roman', serif", pdf: 'times' };
    }
    if (style === 'mono') {
      return { css: "'JetBrains Mono', 'Courier New', Courier, monospace", pdf: 'courier' };
    }
    return {
      css: "'DM Sans', 'Inter', -apple-system, BlinkMacSystemFont, 'Segoe UI', sans-serif",
      pdf: 'helvetica'
    };
  }

  function escapeHTML(str) {
    return String(str ?? '')
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;')
      .replace(/'/g, '&#39;');
  }

  function formatDisplayMoney(amount, symbol = '₹') {
    const num = Number(amount) || 0;
    return `${symbol} ${num.toLocaleString('en-IN', {
      minimumFractionDigits: 2,
      maximumFractionDigits: 2
    })}`;
  }

  function formatPdfMoney(amount, symbol = '₹', code = 'INR') {
    const num = Number(amount) || 0;
    const formatted = num.toLocaleString('en-IN', {
      minimumFractionDigits: 2,
      maximumFractionDigits: 2
    });
    if (symbol === '₹' || code === 'INR') return `Rs. ${formatted}`;
    if (symbol === '€' || code === 'EUR') return `EUR ${formatted}`;
    return `${symbol}${formatted}`;
  }

  function formatDate(dateStr) {
    if (!dateStr) return '-';
    const parts = dateStr.split('-');
    if (parts.length !== 3) return dateStr;
    const [y, m, d] = parts;
    const months = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
    const monthName = months[parseInt(m, 10) - 1] || m;
    return `${d} ${monthName} ${y}`;
  }

  function formatDotDate(dateStr) {
    if (!dateStr) return '-';
    const parts = dateStr.split('-');
    if (parts.length !== 3) return dateStr;
    const [y, m, d] = parts;
    return `${d}.${m}.${y}`;
  }

  function formatLongDate(dateStr) {
    if (!dateStr) return '-';
    const parts = dateStr.split('-');
    if (parts.length !== 3) return dateStr;
    const [y, m, d] = parts;
    const months = [
      'January', 'February', 'March', 'April', 'May', 'June',
      'July', 'August', 'September', 'October', 'November', 'December'
    ];
    const monthName = months[parseInt(m, 10) - 1] || m;
    return `${monthName} ${parseInt(d, 10)}, ${y}`;
  }

  /**
   * Converts a numeric amount into Indian Rupees in words (e.g. "FIVE HUNDRED FIFTY RS ONLY").
   */
  function numberToWordsINR(amount, suffix = 'RS ONLY') {
    const cleanSuffix = String(suffix ?? 'RS ONLY').trim();
    const num = Math.round(Number(amount) || 0);
    if (num === 0) return cleanSuffix ? `ZERO ${cleanSuffix}` : 'ZERO';

    const ones = [
      '', 'ONE', 'TWO', 'THREE', 'FOUR', 'FIVE', 'SIX', 'SEVEN', 'EIGHT', 'NINE',
      'TEN', 'ELEVEN', 'TWELVE', 'THIRTEEN', 'FOURTEEN', 'FIFTEEN', 'SIXTEEN',
      'SEVENTEEN', 'EIGHTEEN', 'NINETEEN'
    ];
    const tens = ['', '', 'TWENTY', 'THIRTY', 'FORTY', 'FIFTY', 'SIXTY', 'SEVENTY', 'EIGHTY', 'NINETY'];

    const twoDigits = (n) => {
      if (n < 20) return ones[n];
      return tens[Math.floor(n / 10)] + (n % 10 ? ' ' + ones[n % 10] : '');
    };

    const threeDigits = (n) => {
      const h = Math.floor(n / 100);
      const rem = n % 100;
      return (h ? ones[h] + ' HUNDRED' + (rem ? ' ' : '') : '') + (rem ? twoDigits(rem) : '');
    };

    let n = num;
    const parts = [];
    const crore = Math.floor(n / 10000000);
    n %= 10000000;
    const lakh = Math.floor(n / 100000);
    n %= 100000;
    const thousand = Math.floor(n / 1000);
    n %= 1000;

    if (crore) parts.push(`${twoDigits(crore)} CRORE`);
    if (lakh) parts.push(`${twoDigits(lakh)} LAKH`);
    if (thousand) parts.push(`${twoDigits(thousand)} THOUSAND`);
    if (n) parts.push(threeDigits(n));

    return cleanSuffix ? `${parts.join(' ')} ${cleanSuffix}` : parts.join(' ');
  }

  function resolveAmountInWords(bill, settings) {
    const custom = String(bill.amountInWords || '').trim();
    if (custom) return custom;
    return numberToWordsINR(bill.grandTotal, settings.wordsSuffix ?? 'RS ONLY');
  }

  // ==================== PRISM PREVIEW ====================
  function renderPrismPreviewHTML(bill, settings) {
    const sym = bill.currencySymbol || settings.currencySymbol || '₹';
    const logoSrc = sanitizeImageUrl(settings.logoDataUrl || '');
    const docTitle = settings.documentTitle || 'EVENT BUDGET BILL & EXPENSE PROPOSAL';
    const eventName = bill.eventName || bill.customer?.name || '-';
    const signatories = Array.isArray(settings.signatories) ? settings.signatories : [];

    const itemsRows = bill.items
      .map(
        (item, idx) => `
      <tr>
        <td class="ctr">${idx + 1}</td>
        <td>${escapeHTML(item.category || '-')}</td>
        <td>${escapeHTML(item.name)}</td>
        <td class="ctr">${item.quantity}</td>
        <td class="num">${formatDisplayMoney(item.unitPrice, sym)}</td>
        <td class="num"><strong>${formatDisplayMoney(item.total, sym)}</strong></td>
        <td class="ctr">${escapeHTML(item.billDate || '-')}</td>
        <td>${escapeHTML(item.remarks || '')}</td>
      </tr>`
      )
      .join('');

    const hasAdjustments = bill.discountAmount > 0 || bill.applyGst;
    const hasSettlement = bill.amountReceived > 0;
    const basePt = Math.max(8, Math.min(20, Number(settings.billFontSize) || 12));
    const fontCfg = getFontConfig(settings);

    return `
      <div class="prism-sheet" style="--bill-font-size: ${basePt}pt; --bill-font-family: ${fontCfg.css};">
      <div class="tpl-banner-wrap">
        ${logoSrc ? `<img src="${escapeHTML(logoSrc)}" alt="Header Logo" class="tpl-banner-img" />` : `<img src="assets/default-logo.svg" alt="Logo" class="inv-logo" />`}
        <div class="tpl-org-block">
          <div class="tpl-org-name">${escapeHTML(settings.businessName || 'PRISM, ZCOER')}</div>
          ${settings.address ? `<div class="tpl-org-sub">${escapeHTML(settings.address)}</div>` : ''}
          ${
            settings.mobile || settings.email || settings.gstNumber
              ? `<div class="tpl-org-sub">${[
                  settings.mobile ? `Ph: ${escapeHTML(settings.mobile)}` : '',
                  settings.email ? `Email: ${escapeHTML(settings.email)}` : '',
                  settings.gstNumber ? `GSTIN: ${escapeHTML(settings.gstNumber)}` : ''
                ]
                  .filter(Boolean)
                  .join(' | ')}</div>`
              : ''
          }
        </div>
      </div>

      <div class="tpl-title-bar">${escapeHTML(docTitle)}</div>

      <table class="tpl-meta-table">
        <tr>
          <td class="tpl-meta-label">Bill / Ref. No.:</td>
          <td class="tpl-meta-val"><strong>${escapeHTML(bill.invoiceNumber)}</strong></td>
          <td class="tpl-meta-label">Date:</td>
          <td class="tpl-meta-val">${formatLongDate(bill.billDate)}</td>
        </tr>
        <tr>
          <td class="tpl-meta-label">Event Name:</td>
          <td class="tpl-meta-val">${escapeHTML(eventName)}</td>
          <td class="tpl-meta-label">Proposed Date:</td>
          <td class="tpl-meta-val">${escapeHTML(bill.proposedDate || '-')}</td>
        </tr>
        <tr>
          <td class="tpl-meta-label">Venue:</td>
          <td class="tpl-meta-val">${escapeHTML(bill.venue || '-')}</td>
          <td class="tpl-meta-label">Funding Source:</td>
          <td class="tpl-meta-val">${escapeHTML(bill.fundingSource || '-')}</td>
        </tr>
      </table>

      <table class="tpl-table">
        <thead>
          <tr>
            <th class="ctr" style="width:42px;">Sr. No.</th>
            <th style="width:115px;">Team / Category</th>
            <th>Item Description</th>
            <th class="ctr" style="width:42px;">Qty</th>
            <th class="num" style="width:84px;">Unit Rate (${escapeHTML(sym)})</th>
            <th class="num" style="width:94px;">Actual Spent (${escapeHTML(sym)})</th>
            <th class="ctr" style="width:80px;">Bill Date</th>
            <th style="width:80px;">Remarks</th>
          </tr>
        </thead>
        <tbody>${itemsRows}</tbody>
      </table>

      <table class="tpl-grand-table">
        ${hasAdjustments ? `<tr class="tpl-adjust-row"><td style="text-align:right;width:68%;">Subtotal:</td><td style="text-align:right;">${formatDisplayMoney(bill.subtotal, sym)}</td></tr>` : ''}
        ${bill.discountAmount > 0 ? `<tr class="tpl-adjust-row"><td style="text-align:right;width:68%;">Discount:</td><td style="text-align:right;">-${formatDisplayMoney(bill.discountAmount, sym)}</td></tr>` : ''}
        ${bill.applyGst ? `<tr class="tpl-adjust-row"><td style="text-align:right;width:68%;">GST (${bill.gstRate}%):</td><td style="text-align:right;">${formatDisplayMoney(bill.gstAmount, sym)}</td></tr>` : ''}
        <tr class="tpl-grand-row">
          <td style="text-align:right;width:68%;">Grand Total =</td>
          <td style="text-align:right;">${formatDisplayMoney(bill.grandTotal, sym)}</td>
        </tr>
        ${hasSettlement ? `<tr class="tpl-adjust-row"><td style="text-align:right;width:68%;">Amount Received (${escapeHTML(bill.paymentStatus)}):</td><td style="text-align:right;">${formatDisplayMoney(bill.amountReceived, sym)} &nbsp;|&nbsp; Balance Due: ${formatDisplayMoney(bill.balanceDue, sym)}</td></tr>` : ''}
      </table>

      ${settings.showAmountInWords !== false ? `<div class="tpl-notes"><strong>Amount in Words:</strong> ${escapeHTML(resolveAmountInWords(bill, settings))}</div>` : ''}
      ${bill.terms || settings.defaultTerms ? `<div class="tpl-notes"><strong>Note / Terms:</strong> ${escapeHTML(bill.terms || settings.defaultTerms)}</div>` : ''}

      <div class="tpl-signatories">
        ${signatories
          .map(
            (sig) => `
          <div>
            <div class="tpl-sig-line">
              <div class="tpl-sig-name">${escapeHTML(sig.name || '')}</div>
              <div class="tpl-sig-role">${escapeHTML(sig.role || '')}</div>
              <div class="tpl-sig-role">${escapeHTML(sig.org || '')}</div>
            </div>
          </div>`
          )
          .join('')}
      </div>
      </div>
    `;
  }

  // ==================== SHAILLY ARTS PREVIEW (EDITORIAL IVORY) ====================
  function renderShaillyPreviewHTML(bill, settings) {
    const sym = bill.currencySymbol || settings.currencySymbol || '₹';
    const rawLogo = settings.logoDataUrl === '__none__' ? '' : (settings.logoDataUrl || 'assets/shailly-logo.png');
    const logoSrc = sanitizeImageUrl(rawLogo);
    const qrSrc = sanitizeImageUrl(settings.qrDataUrl || '');
    const bank = settings.bankDetails || {};
    const custName = bill.customer?.name || bill.eventName || '';
    const inWords = resolveAmountInWords(bill, settings);
    const showWords = settings.showAmountInWords !== false;
    const paymentLines = (settings.paymentInstruction || '').split('\n').filter(Boolean);
    const basePt = Math.max(8, Math.min(20, Number(settings.billFontSize) || 12));
    const fontCfg = getFontConfig(settings);

    const itemRowsArr = bill.items.map((item) => {
      const desc = [item.name, item.description, item.unitSize ? `(${item.unitSize})` : ''].filter(Boolean).join(' — ');
      const unitRate = item.unitPrice > 0 ? formatDisplayMoney(item.unitPrice, sym) : '-';
      return `
        <tr>
          <td>${escapeHTML(desc)}</td>
          <td class="ctr">${item.quantity}</td>
          <td class="num">${unitRate}</td>
          <td class="num"><strong>${formatDisplayMoney(item.total, sym)}</strong></td>
        </tr>`;
    });

    // Pad up to 5 rows for clean A4 1-page proportions
    for (let i = itemRowsArr.length; i < 5; i += 1) {
      itemRowsArr.push('<tr><td>&nbsp;</td><td></td><td></td><td></td></tr>');
    }

    return `
      <div class="sh-sheet" style="--bill-font-size: ${basePt}pt; --bill-font-family: ${fontCfg.css};">
        ${settings.blessingText ? `<div class="sh-blessing">${escapeHTML(settings.blessingText)}</div>` : ''}

        <div class="sh-center-header">
          ${logoSrc ? `<img src="${escapeHTML(logoSrc)}" alt="Shailly Design Logo" class="sh-logo-banner" />` : `<div class="sh-monogram">SA</div>`}
          <div class="sh-title-spaced">${escapeHTML((settings.businessName || 'SHAILLY').toUpperCase())} &mdash; ${escapeHTML((settings.businessTagline || "THE SIGN ART'S").toUpperCase())}</div>
          <div class="sh-contact-line">
            ${[settings.proprietorName, settings.address].filter(Boolean).map(escapeHTML).join(' | ')}
          </div>
          <div class="sh-contact-line">
            ${[
              settings.mobile ? `Contact: ${escapeHTML(settings.mobile)}` : '',
              settings.email ? `Email: ${escapeHTML(settings.email)}` : '',
              settings.gstNumber ? `GSTIN: ${escapeHTML(settings.gstNumber)}` : ''
            ].filter(Boolean).join(' | ')}
          </div>
        </div>

        <div class="sh-meta-grid">
          <div>
            <div class="sh-invoice-heading">INVOICE</div>
            <div class="sh-field-label">CLIENT BILL TO</div>
            <div class="sh-client-line"><strong>${escapeHTML(custName)}</strong></div>
            <div class="sh-client-line">${escapeHTML([bill.customer?.address, bill.customer?.mobile ? `Ph: ${bill.customer.mobile}` : ''].filter(Boolean).join(' | '))}</div>
          </div>

          <div>
            <div class="sh-meta-row">
              <span>INVOICE #</span>
              <strong>${escapeHTML(bill.invoiceNumber)}</strong>
            </div>
            <div class="sh-meta-row">
              <span>DATE</span>
              <span>${formatDotDate(bill.billDate)}</span>
            </div>
            <div class="sh-meta-row">
              <span>REFERENCE</span>
              <span>${escapeHTML(bill.receiverName || '-')}</span>
            </div>
          </div>
        </div>

        <table class="sh-table">
          <thead>
            <tr>
              <th>DESCRIPTION</th>
              <th class="ctr" style="width:68px;">QTY</th>
              <th class="num" style="width:100px;">PRICE</th>
              <th class="num" style="width:110px;">TOTAL</th>
            </tr>
          </thead>
          <tbody>
            ${itemRowsArr.join('')}
          </tbody>
        </table>

        <div class="sh-summary-grid">
          <div>
            ${
              showWords
                ? `<div class="sh-field-label">AMOUNT IN WORDS</div>
                   <div class="sh-words-value">${escapeHTML(inWords)}</div>`
                : ''
            }
            ${settings.productNote ? `<div class="sh-warranty-note"><strong>Note:</strong> ${escapeHTML(settings.productNote.replace(/^NOTE-\s*/i, ''))}</div>` : ''}
          </div>

          <div class="sh-totals-box">
            <div class="sh-total-line">
              <span>Subtotal</span>
              <span>${formatDisplayMoney(bill.subtotal, sym)}</span>
            </div>
            ${bill.discountAmount > 0 ? `<div class="sh-total-line"><span>Discount</span><span>-${formatDisplayMoney(bill.discountAmount, sym)}</span></div>` : ''}
            <div class="sh-total-line">
              <span>Tax${bill.applyGst ? ` (${bill.gstRate}%)` : ''}</span>
              <span>${formatDisplayMoney(bill.gstAmount || 0, sym)}</span>
            </div>
            <div class="sh-total-grand ${settings.highlightGrandTotal !== false ? 'sh-total-grand-boxed' : ''}">
              <span>Grand Total</span>
              <span>${formatDisplayMoney(bill.grandTotal, sym)}</span>
            </div>
            ${
              bill.amountReceived > 0
                ? `<div class="sh-total-line"><span>Received (${escapeHTML(bill.paymentStatus)})</span><span>${formatDisplayMoney(bill.amountReceived, sym)} | Bal: ${formatDisplayMoney(bill.balanceDue, sym)}</span></div>`
                : ''
            }
          </div>
        </div>

        <div class="sh-footer-grid">
          <div>
            <div class="sh-field-label">BANK DETAILS &amp; PAYMENT INSTRUCTIONS</div>
            <div class="sh-bank-lines">
              ${bank.accountName ? `<div><strong>A/C Name:</strong> ${escapeHTML(bank.accountName)}</div>` : ''}
              ${bank.bankName || bank.branchName ? `<div><strong>Bank:</strong> ${escapeHTML([bank.bankName, bank.branchName].filter(Boolean).join(', '))}</div>` : ''}
              ${bank.ifscCode ? `<div><strong>IFSC:</strong> ${escapeHTML(bank.ifscCode)}</div>` : ''}
              ${bank.accountNumber ? `<div><strong>A/C No.:</strong> ${escapeHTML(bank.accountNumber)}</div>` : ''}
              ${bank.gpayNumber ? `<div><strong>Google Pay:</strong> ${escapeHTML(bank.gpayNumber)}</div>` : ''}
            </div>
            <div class="sh-pay-lines">
              ${paymentLines.map((l) => `<div>${escapeHTML(l)}</div>`).join('')}
            </div>
            ${qrSrc ? `<img src="${escapeHTML(qrSrc)}" alt="Payment QR" class="sh-qr-img" />` : ''}
          </div>

          <div class="sh-sig-block">
            <div class="sh-sig-name">${escapeHTML(settings.signatoryRightName || 'Authorized Signatory')}</div>
            <div class="sh-sig-auth">AUTHORIZED SIGNATURE</div>
            <div class="sh-sig-sub">${escapeHTML((settings.signatoryRightTitle || 'For Shailly Design').replace(/:$/, ''))} | ${escapeHTML(settings.defaultTerms || '~ Thank You')}</div>
          </div>
        </div>
      </div>
    `;
  }

  function renderPreviewHTML(bill, settings) {
    const tplId = bill.templateId || settings.id || 'prism';
    if (tplId === 'shailly') {
      return renderShaillyPreviewHTML(bill, settings);
    }
    return renderPrismPreviewHTML(bill, settings);
  }

  // ==================== PRISM PDF ====================
  async function downloadPrismPDF(bill, settings, options = {}) {
    const { jsPDF } = window.jspdf;
    const doc = new jsPDF({ orientation: 'portrait', unit: 'mm', format: 'a4' });
    const pageWidth = doc.internal.pageSize.getWidth();
    const pageHeight = doc.internal.pageSize.getHeight();
    const margin = 12;
    const contentWidth = pageWidth - margin * 2;
    const sym = bill.currencySymbol || settings.currencySymbol || '₹';
    const code = bill.currencyCode || settings.currencyCode || 'INR';
    const basePt = Math.max(8, Math.min(20, Number(settings.billFontSize) || 12));
    const pt = (delta = 0) => Math.max(7, basePt + delta);

    let y = 12;
    const logoUrl = settings.logoDataUrl || '';
    const isRaster =
      logoUrl.startsWith('data:image/png') ||
      logoUrl.startsWith('data:image/jpeg') ||
      logoUrl.startsWith('data:image/jpg') ||
      logoUrl.startsWith('data:image/webp');

    let textX = margin;
    if (isRaster) {
      try {
        doc.addImage(logoUrl, logoUrl.includes('png') ? 'PNG' : 'JPEG', margin, y, 16, 16);
        textX = margin + 20;
      } catch (e) {
        console.warn('Could not embed logo:', e);
      }
    }

    doc.setFont('helvetica', 'bold');
    doc.setFontSize(13);
    doc.setTextColor(...NAVY_HDR);
    doc.text(settings.businessName || 'PRISM, ZCOER', textX, y + 5.5);

    doc.setFont('helvetica', 'normal');
    doc.setFontSize(8.5);
    doc.setTextColor(...MUTED);
    let subY = y + 10.5;
    if (settings.address) {
      doc.text(settings.address, textX, subY);
      subY += 4;
    }
    const contactLine = [
      settings.mobile ? `Ph: ${settings.mobile}` : '',
      settings.email ? `Email: ${settings.email}` : '',
      settings.gstNumber ? `GSTIN: ${settings.gstNumber}` : ''
    ]
      .filter(Boolean)
      .join(' | ');
    if (contactLine) {
      doc.text(contactLine, textX, subY);
      subY += 4;
    }

    y = Math.max(subY, y + 16) + 3;

    doc.setFillColor(...NAVY_HDR);
    doc.rect(margin, y, contentWidth, 8.5, 'F');
    doc.setTextColor(255, 255, 255);
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(11);
    doc.text(settings.documentTitle || 'EVENT BUDGET BILL & EXPENSE PROPOSAL', pageWidth / 2, y + 5.8, {
      align: 'center'
    });
    y += 10.5;

    const eventName = bill.eventName || bill.customer?.name || '-';
    doc.autoTable({
      startY: y,
      margin: { left: margin, right: margin },
      body: [
        ['Bill / Ref. No.:', bill.invoiceNumber, 'Date:', formatLongDate(bill.billDate)],
        ['Event Name:', eventName, 'Proposed Date:', bill.proposedDate || '-'],
        ['Venue:', bill.venue || '-', 'Funding Source:', bill.fundingSource || '-']
      ],
      theme: 'grid',
      styles: { fontSize: pt(-2), cellPadding: 2.2, lineColor: BORDER, lineWidth: 0.25, textColor: [15, 23, 42] },
      columnStyles: {
        0: { cellWidth: 30, fillColor: LABEL_BG, fontStyle: 'bold' },
        1: { cellWidth: 63, fillColor: [255, 255, 255] },
        2: { cellWidth: 30, fillColor: LABEL_BG, fontStyle: 'bold' },
        3: { cellWidth: 63, fillColor: [255, 255, 255] }
      }
    });

    y = doc.lastAutoTable.finalY + 4;

    const itemRows = bill.items.map((item, idx) => [
      String(idx + 1),
      item.category || '-',
      item.name,
      String(item.quantity),
      formatPdfMoney(item.unitPrice, sym, code),
      formatPdfMoney(item.total, sym, code),
      item.billDate || '-',
      item.remarks || ''
    ]);

    doc.autoTable({
      startY: y,
      margin: { left: margin, right: margin },
      head: [['Sr. No.', 'Team / Category', 'Item Description', 'Qty', 'Unit Rate', 'Actual Spent', 'Bill Date', 'Remarks']],
      body: itemRows,
      theme: 'grid',
      headStyles: { fillColor: NAVY_HDR, textColor: [255, 255, 255], fontStyle: 'bold', fontSize: pt(-2), cellPadding: 2.5, halign: 'center' },
      bodyStyles: { fontSize: pt(-2), textColor: [30, 41, 59], cellPadding: 2.2, lineColor: BORDER, lineWidth: 0.2 },
      alternateRowStyles: { fillColor: ROW_ALT },
      columnStyles: {
        0: { cellWidth: 11, halign: 'center' },
        1: { cellWidth: 27 },
        2: { cellWidth: 'auto' },
        3: { cellWidth: 10, halign: 'center' },
        4: { cellWidth: 22, halign: 'right' },
        5: { cellWidth: 25, halign: 'right', fontStyle: 'bold' },
        6: { cellWidth: 20, halign: 'center' },
        7: { cellWidth: 20 }
      }
    });

    const totalsRows = [];
    if (bill.discountAmount > 0 || bill.applyGst) totalsRows.push(['Subtotal =', formatPdfMoney(bill.subtotal, sym, code)]);
    if (bill.discountAmount > 0) totalsRows.push(['Discount =', `-${formatPdfMoney(bill.discountAmount, sym, code)}`]);
    if (bill.applyGst) totalsRows.push([`GST (${bill.gstRate}%) =`, formatPdfMoney(bill.gstAmount, sym, code)]);
    totalsRows.push(['Grand Total =', formatPdfMoney(bill.grandTotal, sym, code)]);

    doc.autoTable({
      startY: doc.lastAutoTable.finalY,
      margin: { left: margin, right: margin },
      body: totalsRows,
      theme: 'grid',
      styles: { fontSize: 9.5, fontStyle: 'bold', cellPadding: 3, lineColor: BORDER, lineWidth: 0.25, textColor: [15, 23, 42] },
      didParseCell: (data) => {
        if (data.row.index === totalsRows.length - 1) {
          data.cell.styles.fillColor = GRAND_BG;
          data.cell.styles.fontSize = 10.5;
        } else {
          data.cell.styles.fillColor = ROW_ALT;
          data.cell.styles.fontStyle = 'normal';
        }
      },
      columnStyles: { 0: { cellWidth: 121, halign: 'right' }, 1: { cellWidth: 65, halign: 'right' } }
    });

    y = doc.lastAutoTable.finalY + 6;
    if (settings.showAmountInWords !== false) {
      doc.setFont(pdfFont, 'bold');
      doc.setFontSize(8.5);
      doc.setTextColor(15, 23, 42);
      const wLines = doc.splitTextToSize(`Amount in Words: ${resolveAmountInWords(bill, settings)}`, contentWidth);
      doc.text(wLines, margin, y);
      y += wLines.length * 4 + 2;
    }
    const termsText = bill.terms || settings.defaultTerms;
    if (termsText) {
      doc.setFont('helvetica', 'normal');
      doc.setFontSize(8);
      doc.setTextColor(...MUTED);
      const lines = doc.splitTextToSize(`Note: ${termsText}`, contentWidth);
      doc.text(lines, margin, y);
      y += lines.length * 4 + 4;
    }

    if (y > pageHeight - 34) {
      doc.addPage();
      y = 25;
    }
    const sigY = Math.max(y + 14, pageHeight - 28);
    const signatories = Array.isArray(settings.signatories) ? settings.signatories : [];
    const colPositions = [margin + 28, pageWidth / 2, pageWidth - margin - 28];

    signatories.slice(0, 3).forEach((sig, i) => {
      const cx = colPositions[i];
      doc.setDrawColor(148, 163, 184);
      doc.setLineWidth(0.3);
      doc.line(cx - 24, sigY - 5, cx + 24, sigY - 5);
      doc.setFont('helvetica', 'bold');
      doc.setFontSize(8.5);
      doc.setTextColor(15, 23, 42);
      doc.text(sig.name || '', cx, sigY, { align: 'center' });
      doc.setFont('helvetica', 'normal');
      doc.setFontSize(8);
      doc.setTextColor(...MUTED);
      doc.text(sig.role || '', cx, sigY + 4, { align: 'center' });
      doc.text(sig.org || '', cx, sigY + 8, { align: 'center' });
    });

    const safeFileName = `${bill.invoiceNumber.replace(/[^a-zA-Z0-9_-]/g, '_')}.pdf`;
    if (options.returnBlob) {
      return { blob: doc.output('blob'), fileName: safeFileName };
    }
    doc.save(safeFileName);
    return { fallbackPrint: false, fileName: safeFileName };
  }

  // ==================== SHAILLY ARTS PDF (EDITORIAL IVORY) ====================
  async function downloadShaillyPDF(bill, settings, options = {}) {
    const { jsPDF } = window.jspdf;
    const doc = new jsPDF({ orientation: 'portrait', unit: 'mm', format: 'a4' });
    const pageWidth = doc.internal.pageSize.getWidth();
    const pageHeight = doc.internal.pageSize.getHeight();
    const margin = 16;
    const contentWidth = pageWidth - margin * 2;
    const sym = bill.currencySymbol || settings.currencySymbol || '₹';
    const code = bill.currencyCode || settings.currencyCode || 'INR';
    const bank = settings.bankDetails || {};
    const basePt = Math.max(8, Math.min(20, Number(settings.billFontSize) || 12));
    const pt = (delta = 0) => Math.max(7, basePt + delta);
    const pdfFont = getFontConfig(settings).pdf;

    // Ivory page background & hairline outer border
    doc.setFillColor(250, 249, 245); // #FAF9F5
    doc.rect(0, 0, pageWidth, pageHeight, 'F');
    doc.setDrawColor(195, 190, 178);
    doc.setLineWidth(0.35);
    doc.rect(10, 10, pageWidth - 20, pageHeight - 20);

    let y = 16;

    // 1. Centered Logo / Monogram + Spaced Title + Contact
    const rawLogo = settings.logoDataUrl === '__none__' ? '' : (settings.logoDataUrl || 'assets/shailly-logo.png');
    const logoUrl = sanitizeImageUrl(rawLogo);
    const logoAsset = logoUrl && !logoUrl.endsWith('.svg') ? await loadImageForPdf(logoUrl) : null;
    let logoRendered = false;

    if (logoAsset && logoAsset.dataUrl) {
      try {
        const aspect = logoAsset.width / logoAsset.height;
        let drawH = 16;
        let drawW = drawH * aspect;
        if (drawW > 92) {
          drawW = 92;
          drawH = drawW / aspect;
        }
        doc.addImage(logoAsset.dataUrl, 'PNG', pageWidth / 2 - drawW / 2, y, drawW, drawH);
        y += drawH + 5;
        logoRendered = true;
      } catch (e) {
        console.warn('Could not embed logo:', e);
      }
    }

    if (!logoRendered) {
      doc.setFont(pdfFont, 'bold');
      doc.setFontSize(26);
      doc.setTextColor(28, 25, 23);
      doc.text('SA', pageWidth / 2, y + 6, { align: 'center' });
      y += 12;
    }

    doc.setFont(pdfFont, 'normal');
    doc.setFontSize(pt(-1));
    doc.setTextColor(28, 25, 23);
    const spacedBrand = `${(settings.businessName || 'SHAILLY').toUpperCase().split('').join(' ')}  —  ${(settings.businessTagline || "THE SIGN ART'S").toUpperCase().split('').join(' ')}`;
    doc.text(spacedBrand, pageWidth / 2, y, { align: 'center' });
    y += 6;

    doc.setFontSize(pt(-1.5));
    doc.setTextColor(87, 83, 78);
    const line1 = [settings.proprietorName, settings.address].filter(Boolean).join(' | ');
    if (line1) {
      const l1 = doc.splitTextToSize(line1, contentWidth - 10);
      doc.text(l1, pageWidth / 2, y, { align: 'center' });
      y += l1.length * 4.5;
    }
    const line2 = [
      settings.mobile ? `Contact: ${settings.mobile}` : '',
      settings.email ? `Email: ${settings.email}` : '',
      settings.gstNumber ? `GSTIN: ${settings.gstNumber}` : ''
    ].filter(Boolean).join(' | ');
    if (line2) {
      doc.text(line2, pageWidth / 2, y, { align: 'center' });
      y += 5.5;
    }

    doc.setDrawColor(184, 179, 166);
    doc.setLineWidth(0.3);
    doc.line(margin, y, pageWidth - margin, y);
    y += 9;

    // 2. INVOICE + CLIENT BILL TO (Left) & INVOICE # / DATE / REFERENCE (Right)
    const leftW = 92;
    const rightX = margin + leftW + 14;
    const rightW = contentWidth - leftW - 14;

    doc.setFont(pdfFont, 'normal');
    doc.setFontSize(pt(5));
    doc.setTextColor(28, 25, 23);
    doc.text('INVOICE', margin, y);

    doc.setFont(pdfFont, 'bold');
    doc.setFontSize(pt(-3));
    doc.setTextColor(87, 83, 78);
    doc.text('CLIENT BILL TO', margin, y + 8);

    const custName = bill.customer?.name || bill.eventName || '-';
    doc.setFont(pdfFont, 'bold');
    doc.setFontSize(pt(0));
    doc.setTextColor(28, 25, 23);
    doc.text(custName, margin, y + 14);
    doc.setDrawColor(180, 175, 165);
    doc.line(margin, y + 16, margin + leftW, y + 16);

    const custSub = [bill.customer?.address, bill.customer?.mobile ? `Ph: ${bill.customer.mobile}` : ''].filter(Boolean).join(' | ');
    doc.setFont(pdfFont, 'normal');
    doc.setFontSize(pt(-1));
    if (custSub) doc.text(custSub, margin, y + 21);
    doc.line(margin, y + 23, margin + leftW, y + 23);

    // Right metadata rows
    const metaRows = [
      ['INVOICE #', bill.invoiceNumber],
      ['DATE', formatDotDate(bill.billDate)],
      ['REFERENCE', bill.receiverName || '-']
    ];
    metaRows.forEach(([lbl, val], idx) => {
      const ry = y + idx * 9;
      doc.setFont(pdfFont, 'normal');
      doc.setFontSize(pt(-2));
      doc.setTextColor(87, 83, 78);
      doc.text(lbl, rightX, ry);
      doc.setFont(pdfFont, 'bold');
      doc.setFontSize(pt(0));
      doc.setTextColor(28, 25, 23);
      doc.text(String(val), rightX + rightW, ry, { align: 'right' });
      doc.line(rightX, ry + 2, rightX + rightW, ry + 2);
    });

    y += 28;

    // 3. 4-Column Table: DESCRIPTION | QTY | PRICE | TOTAL
    const itemRows = bill.items.map((item) => {
      const desc = [item.name, item.description, item.unitSize ? `(${item.unitSize})` : ''].filter(Boolean).join(' - ');
      const unitRate = item.unitPrice > 0 ? formatPdfMoney(item.unitPrice, sym, code) : '-';
      return [desc, String(item.quantity), unitRate, formatPdfMoney(item.total, sym, code)];
    });
    while (itemRows.length < 5) {
      itemRows.push([' ', '', '', '']);
    }

    doc.autoTable({
      startY: y,
      margin: { left: margin, right: margin },
      head: [['DESCRIPTION', 'QTY', 'PRICE', 'TOTAL']],
      body: itemRows,
      theme: 'grid',
      styles: { font: pdfFont, fillColor: [250, 249, 245] },
      headStyles: {
        fillColor: [242, 239, 233],
        textColor: [28, 25, 23],
        fontStyle: 'bold',
        fontSize: pt(-1),
        cellPadding: 2.5,
        lineColor: [120, 113, 108],
        lineWidth: 0.3
      },
      bodyStyles: {
        fontSize: pt(0),
        textColor: [28, 25, 23],
        cellPadding: 2.3,
        lineColor: [200, 196, 184],
        lineWidth: 0.25
      },
      columnStyles: {
        0: { cellWidth: 'auto' },
        1: { cellWidth: 20, halign: 'center' },
        2: { cellWidth: 30, halign: 'right' },
        3: { cellWidth: 34, halign: 'right', fontStyle: 'bold' }
      }
    });

    y = doc.lastAutoTable.finalY + 6;

    // 4. AMOUNT IN WORDS (Left) & Subtotal / Tax / Grand Total (Right)
    let wordsBottomY = y;
    if (settings.showAmountInWords !== false) {
      doc.setFont(pdfFont, 'bold');
      doc.setFontSize(pt(-2));
      doc.setTextColor(87, 83, 78);
      doc.text('AMOUNT IN WORDS', margin, y);

      doc.setFont(pdfFont, 'bold');
      doc.setFontSize(pt(0));
      doc.setTextColor(28, 25, 23);
      const wordsLines = doc.splitTextToSize(resolveAmountInWords(bill, settings), leftW);
      doc.text(wordsLines, margin, y + 6);
      const lineY = y + 6 + (wordsLines.length - 1) * 5 + 2.5;
      doc.setDrawColor(184, 179, 166);
      doc.line(margin, lineY, margin + leftW, lineY);
      wordsBottomY = lineY + 6;
    }

    if (settings.productNote) {
      doc.setFont(pdfFont, 'normal');
      doc.setFontSize(pt(-1.5));
      doc.setTextColor(87, 83, 78);
      const noteText = `Note: ${settings.productNote.replace(/^NOTE-\s*/i, '')}`;
      doc.text(doc.splitTextToSize(noteText, leftW), margin, wordsBottomY);
    }

    // Right totals
    const totRows = [
      ['Subtotal', formatPdfMoney(bill.subtotal, sym, code)],
      ...(bill.discountAmount > 0 ? [['Discount', `-${formatPdfMoney(bill.discountAmount, sym, code)}`]] : []),
      [`Tax${bill.applyGst ? ` (${bill.gstRate}%)` : ''}`, formatPdfMoney(bill.gstAmount || 0, sym, code)]
    ];
    let ty = y;
    totRows.forEach(([lbl, val]) => {
      doc.setFont(pdfFont, 'normal');
      doc.setFontSize(pt(0));
      doc.setTextColor(68, 64, 60);
      doc.text(lbl, rightX, ty);
      doc.text(val, rightX + rightW, ty, { align: 'right' });
      doc.setDrawColor(200, 196, 184);
      doc.line(rightX, ty + 2, rightX + rightW, ty + 2);
      ty += 8;
    });

    doc.setFont(pdfFont, 'bold');
    doc.setFontSize(pt(1));
    doc.setTextColor(28, 25, 23);
    if (settings.highlightGrandTotal !== false) {
      const boxTop = ty - 3.5;
      const boxH = 9.5;
      doc.setFillColor(242, 239, 233);
      doc.setDrawColor(28, 25, 23);
      doc.setLineWidth(0.5);
      doc.rect(rightX, boxTop, rightW, boxH, 'FD');
      doc.text('Grand Total', rightX + 3, boxTop + 6.3);
      doc.text(formatPdfMoney(bill.grandTotal, sym, code), rightX + rightW - 3, boxTop + 6.3, { align: 'right' });
      ty = boxTop + boxH + 2;
    } else {
      doc.text('Grand Total', rightX, ty + 1);
      doc.text(formatPdfMoney(bill.grandTotal, sym, code), rightX + rightW, ty + 1, { align: 'right' });
      doc.setDrawColor(28, 25, 23);
      doc.setLineWidth(0.6);
      doc.line(rightX, ty + 3.5, rightX + rightW, ty + 3.5);
    }

    y = Math.max(y + 22, ty + 11);
    if (y > pageHeight - 36) {
      doc.addPage();
      y = 20;
    }

    // 5. BANK DETAILS & PAYMENT INSTRUCTIONS (Left) & AUTHORIZED SIGNATURE (Right)
    doc.setFont(pdfFont, 'bold');
    doc.setFontSize(pt(-2));
    doc.setTextColor(87, 83, 78);
    doc.text('BANK DETAILS & PAYMENT INSTRUCTIONS', margin, y);

    doc.setFont(pdfFont, 'normal');
    doc.setFontSize(pt(-1));
    doc.setTextColor(41, 37, 36);
    const hasQr = Boolean(settings.qrDataUrl && settings.qrDataUrl.startsWith('data:image/'));
    const bankTextW = hasQr ? leftW - 21 : leftW;
    const bankLines = [
      bank.accountName ? `A/C Name: ${bank.accountName}` : '',
      bank.bankName || bank.branchName ? `Bank: ${[bank.bankName, bank.branchName].filter(Boolean).join(', ')}` : '',
      bank.ifscCode ? `IFSC: ${bank.ifscCode}` : '',
      bank.accountNumber ? `A/C No.: ${bank.accountNumber}` : '',
      bank.gpayNumber ? `Google Pay: ${bank.gpayNumber}` : ''
    ].filter(Boolean);
    const bankLineHeight = Math.max(4.5, pt(-1) * 0.45);
    let bankY = y + 6;
    bankLines.forEach((line) => {
      const wrapped = doc.splitTextToSize(line, bankTextW);
      doc.text(wrapped, margin, bankY);
      bankY += wrapped.length * bankLineHeight;
    });

    const payLines = (settings.paymentInstruction || '').split('\n').filter(Boolean);
    if (payLines.length) {
      doc.setTextColor(87, 83, 78);
      bankY += 2;
      payLines.forEach((line) => {
        const wrapped = doc.splitTextToSize(line, bankTextW);
        doc.text(wrapped, margin, bankY);
        bankY += wrapped.length * bankLineHeight;
      });
    }

    if (hasQr) {
      try {
        const qFmt = settings.qrDataUrl.includes('png') ? 'PNG' : 'JPEG';
        doc.addImage(settings.qrDataUrl, qFmt, margin + leftW - 18, y + 5, 18, 18);
      } catch (e) {
        console.warn('Could not embed QR:', e);
      }
    }

    // Signature block (Right)
    const sigCenter = rightX + rightW / 2;
    const sigBaseY = y + 18;
    doc.setFont(pdfFont, 'bold');
    doc.setFontSize(pt(0));
    doc.setTextColor(28, 25, 23);
    doc.text(settings.signatoryRightName || 'Authorized Signatory', sigCenter, sigBaseY, { align: 'center' });

    doc.setDrawColor(28, 25, 23);
    doc.setLineWidth(0.45);
    doc.line(rightX + 4, sigBaseY + 2, rightX + rightW - 4, sigBaseY + 2);

    doc.setFontSize(pt(-2));
    doc.text('AUTHORIZED SIGNATURE', sigCenter, sigBaseY + 7, { align: 'center' });
    doc.setFont(pdfFont, 'normal');
    doc.setFontSize(pt(-1.5));
    doc.setTextColor(87, 83, 78);
    const sigSub = `${(settings.signatoryRightTitle || 'For Shailly Design').replace(/:$/, '')} | ${settings.defaultTerms || '~ Thank You'}`;
    doc.text(sigSub, sigCenter, sigBaseY + 12, { align: 'center' });

    const safeFileName = `Shailly_Invoice_${bill.invoiceNumber.replace(/[^a-zA-Z0-9_-]/g, '_')}.pdf`;
    if (options.returnBlob) {
      return { blob: doc.output('blob'), fileName: safeFileName };
    }
    doc.save(safeFileName);
    return { fallbackPrint: false, fileName: safeFileName };
  }

  async function generateInvoicePDFBlob(bill, settings) {
    if (!window.jspdf || !window.jspdf.jsPDF) {
      return null;
    }
    const tplId = bill.templateId || settings.id || 'prism';
    const res =
      tplId === 'shailly'
        ? await downloadShaillyPDF(bill, settings, { returnBlob: true })
        : await downloadPrismPDF(bill, settings, { returnBlob: true });
    return res?.blob || null;
  }

  async function downloadInvoicePDF(bill, settings) {
    if (!window.jspdf || !window.jspdf.jsPDF) {
      window.print();
      return { fallbackPrint: true };
    }
    const tplId = bill.templateId || settings.id || 'prism';
    if (tplId === 'shailly') {
      return downloadShaillyPDF(bill, settings);
    }
    return downloadPrismPDF(bill, settings);
  }

  return {
    renderPreviewHTML,
    downloadInvoicePDF,
    generateInvoicePDFBlob,
    formatDisplayMoney,
    formatDate,
    formatLongDate,
    numberToWordsINR
  };
})();
