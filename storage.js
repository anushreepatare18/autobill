/**
 * storage.js
 * Multi-template LocalStorage persistence layer for BillFlow.
 * Supports independent profiles, counters, and layouts for:
 *   1. "prism"   — PRISM, ZCOER (Event Budget Bill & Expense Proposal)
 *   2. "shailly" — Shailly the sign art's (Commercial / Sign & Print Bill)
 */

const BillStorage = (() => {
  const KEYS = {
    BILLS: 'billflow_bills_v1',
    TEMPLATES: 'billflow_templates_v2',
    ACTIVE_TEMPLATE: 'billflow_active_template_v2',
    ACTIVITY: 'billflow_activity_v1',
    LEGACY_SETTINGS: 'billflow_settings_v1',
    LEGACY_COUNTER: 'billflow_counter_v1'
  };

  const DEFAULT_CATEGORIES = [
    'Printing & Xerox',
    'Craft & Decor',
    'Trophy & Awards',
    'Stationery',
    'Hardware & Elec.',
    'Refreshments',
    'Misc. & Supplies'
  ];

  const DEFAULT_TEMPLATES = {
    prism: {
      id: 'prism',
      label: 'PRISM',
      businessName: 'PRISM, ZCOER',
      documentTitle: 'EVENT BUDGET BILL & EXPENSE PROPOSAL',
      logoDataUrl: '',
      qrDataUrl: '',
      address: 'Zeal College of Engineering and Research, Pune',
      mobile: '',
      email: '',
      gstNumber: '',
      defaultGst: 18,
      billFontSize: 12,
      billFontFamily: 'sans',
      currencyCode: 'INR',
      currencySymbol: '₹',
      invoicePrefix: 'PRISM/BUD/2026-27/',
      padLength: 3,
      counter: 1,
      defaultFundingSource: 'Student Activity Fund / Dept. Budget',
      defaultTerms: 'All expenses are supported by bills/UPI receipts where applicable.',
      signatories: [
        { name: 'S.R.Chaudhari', role: 'President', org: 'PRISM,ZCOER' },
        { name: 'Prof. S.S.Savkare', role: 'Faculty Co-ordinator', org: 'PRISM,ZCOER' },
        { name: 'Dr.Mahesh S. Navale', role: 'HoD', org: 'ECE,ZCOER' }
      ]
    },
    shailly: {
      id: 'shailly',
      label: 'Shailly Arts',
      businessName: 'Shailly',
      businessTagline: "the sign art's",
      proprietorName: 'Ramesh S. Patare',
      documentTitle: 'BILL',
      blessingText: '॥ श्री गणेशाय नमः ॥',
      logoDataUrl: 'assets/shailly-logo.png',
      qrDataUrl: '',
      address: '60/1, Balaji Sneh Angan, Siddhivinayak Society, Jambhulwadi road, Ambegaon Khurd, Pune-46.',
      mobile: '9423648053',
      email: 'shaillyart24@gmail.com',
      gstNumber: '',
      defaultGst: 18,
      billFontSize: 12,
      billFontFamily: 'sans',
      currencyCode: 'INR',
      currencySymbol: '₹',
      invoicePrefix: '',
      padLength: 0,
      counter: 1,
      productNote: 'NOTE- INDOOR & OUTDOOR ALL BOARD & STICKER ARE WATER PROOF',
      paymentInstruction:
        'Advance payment 90% deposit required to job.\nBalance payment 10% paid on work/job delivery',
      bankDetails: {
        accountName: 'Ramesh Sheshrao Patare',
        bankName: 'Bank of Baroda',
        branchName: 'Sahakar Nagar pune',
        ifscCode: 'BARB0SAHPUN (Fifth character is zero)',
        accountNumber: '44220100007376',
        gpayNumber: '9423648053'
      },
      signatoryRightTitle: 'For Shailly Design:',
      signatoryRightName: 'RAMESH PATARE',
      defaultTerms: '~THANK YOU'
    }
  };

  const IMAGE_DATA_URL_RE = /^data:image\/(png|jpeg|jpg|webp|svg\+xml);base64,[A-Za-z0-9+/=]+$/;

  function sanitizeImageUrl(url) {
    if (typeof url !== 'string') return '';
    const trimmed = url.trim();
    if (!trimmed || trimmed === '__none__' || trimmed === 'assets/default-logo.svg' || trimmed === 'assets/shailly-logo.png') return trimmed;
    return IMAGE_DATA_URL_RE.test(trimmed) ? trimmed : '';
  }

  function readJSON(key, fallback) {
    try {
      const raw = localStorage.getItem(key);
      if (!raw) return fallback;
      return JSON.parse(raw);
    } catch (err) {
      console.error(`Failed to parse localStorage key "${key}":`, err);
      return fallback;
    }
  }

  function writeJSON(key, value) {
    try {
      localStorage.setItem(key, JSON.stringify(value));
      return true;
    } catch (err) {
      console.error(`Failed to write localStorage key "${key}":`, err);
      return false;
    }
  }

  // ==================== TEMPLATE PROFILES ====================
  function getActiveTemplateId() {
    const saved = localStorage.getItem(KEYS.ACTIVE_TEMPLATE);
    return saved === 'prism' ? 'prism' : 'shailly';
  }

  function setActiveTemplateId(templateId) {
    const id = templateId === 'shailly' ? 'shailly' : 'prism';
    localStorage.setItem(KEYS.ACTIVE_TEMPLATE, id);
    return id;
  }

  function getAllTemplates() {
    const saved = readJSON(KEYS.TEMPLATES, null);
    if (!saved) {
      // Migrate legacy prism settings if present
      const legacy = readJSON(KEYS.LEGACY_SETTINGS, null);
      const legacyCounter = parseInt(localStorage.getItem(KEYS.LEGACY_COUNTER) || '1', 10);
      const prismMerged = {
        ...DEFAULT_TEMPLATES.prism,
        ...(legacy || {}),
        counter: Number.isNaN(legacyCounter) ? 1 : Math.max(1, legacyCounter)
      };
      return {
        prism: prismMerged,
        shailly: { ...DEFAULT_TEMPLATES.shailly }
      };
    }

    return {
      prism: { ...DEFAULT_TEMPLATES.prism, ...(saved.prism || {}) },
      shailly: {
        ...DEFAULT_TEMPLATES.shailly,
        ...(saved.shailly || {}),
        logoDataUrl:
          saved.shailly &&
          saved.shailly.logoDataUrl &&
          saved.shailly.logoDataUrl !== 'assets/shailly-logo.jpg'
            ? saved.shailly.logoDataUrl
            : DEFAULT_TEMPLATES.shailly.logoDataUrl,
        bankDetails: {
          ...DEFAULT_TEMPLATES.shailly.bankDetails,
          ...((saved.shailly && saved.shailly.bankDetails) || {})
        }
      }
    };
  }

  function getSettings(templateId = getActiveTemplateId()) {
    const all = getAllTemplates();
    return all[templateId === 'shailly' ? 'shailly' : 'prism'];
  }

  function saveSettings(settings, templateId = getActiveTemplateId()) {
    const id = templateId === 'shailly' ? 'shailly' : 'prism';
    const all = getAllTemplates();
    const cleaned = {
      ...DEFAULT_TEMPLATES[id],
      ...all[id],
      ...settings,
      id
    };
    cleaned.logoDataUrl = sanitizeImageUrl(cleaned.logoDataUrl);
    cleaned.qrDataUrl = sanitizeImageUrl(cleaned.qrDataUrl);
    all[id] = cleaned;
    writeJSON(KEYS.TEMPLATES, all);
    logActivity(`Updated ${all[id].label} template settings`);
    return all[id];
  }

  // ==================== BILLS ====================
  function getBills() {
    const bills = readJSON(KEYS.BILLS, []);
    return Array.isArray(bills) ? bills : [];
  }

  function getBillById(id) {
    return getBills().find((b) => b.id === id) || null;
  }

  function isInvoiceNumberDuplicate(invoiceNumber, templateId = null, excludeBillId = null) {
    const normalized = String(invoiceNumber || '').trim().toLowerCase();
    if (!normalized) return false;
    return getBills().some((b) => {
      if (b.id === excludeBillId) return false;
      const bTpl = b.templateId || 'prism';
      if (templateId && bTpl !== templateId) return false;
      return String(b.invoiceNumber || '').trim().toLowerCase() === normalized;
    });
  }

  function saveBill(bill) {
    const bills = getBills();
    const tplId = bill.templateId || getActiveTemplateId();
    const record = {
      ...bill,
      templateId: tplId,
      id: bill.id || `bill_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`,
      createdAt: bill.createdAt || new Date().toISOString()
    };

    bills.unshift(record);
    writeJSON(KEYS.BILLS, bills);

    // Advance template counter if invoice number matches prefix + number
    const all = getAllTemplates();
    const tpl = all[tplId];
    const prefix = tpl.invoicePrefix || '';
    if (record.invoiceNumber.startsWith(prefix)) {
      const numPart = parseInt(record.invoiceNumber.slice(prefix.length), 10);
      if (!Number.isNaN(numPart) && numPart >= (tpl.counter || 1)) {
        tpl.counter = numPart + 1;
        writeJSON(KEYS.TEMPLATES, all);
      }
    }

    const label = record.eventName || record.customer?.name || 'Bill';
    logActivity(`[${tpl.label}] Generated ${record.invoiceNumber} for ${label}`);
    return record;
  }

  function updateBill(id, updatedFields) {
    const bills = getBills();
    const index = bills.findIndex((b) => b.id === id);
    if (index === -1) return null;

    const existing = bills[index];
    const tplId = updatedFields.templateId || existing.templateId || getActiveTemplateId();
    const updated = {
      ...existing,
      ...updatedFields,
      id: existing.id,
      templateId: tplId,
      createdAt: existing.createdAt,
      updatedAt: new Date().toISOString()
    };

    bills[index] = updated;
    writeJSON(KEYS.BILLS, bills);

    const all = getAllTemplates();
    const tpl = all[tplId];
    const label = updated.eventName || updated.customer?.name || 'Bill';
    logActivity(`[${tpl.label}] Updated ${updated.invoiceNumber} for ${label}`);
    return updated;
  }

  function mergeCloudBills(cloudBills) {
    if (!Array.isArray(cloudBills)) return getBills();
    const localBills = getBills();
    const map = new Map();
    localBills.forEach((b) => map.set(b.id, b));
    cloudBills.forEach((cb) => {
      const clean = sanitizeImportedBill(cb);
      if (clean) {
        clean.pdfPath = typeof cb.pdfPath === 'string' ? cb.pdfPath : '';
        map.set(clean.id, clean);
      }
    });
    const merged = Array.from(map.values()).sort((a, b) =>
      String(b.billDate || '').localeCompare(String(a.billDate || ''))
    );
    writeJSON(KEYS.BILLS, merged);
    logActivity(`Synced ${cloudBills.length} bills from Supabase Cloud`);
    return merged;
  }

  function deleteBill(id) {
    const bills = getBills();
    const target = bills.find((b) => b.id === id);
    const updated = bills.filter((b) => b.id !== id);
    writeJSON(KEYS.BILLS, updated);
    if (target) {
      const label = target.eventName || target.customer?.name || '';
      logActivity(`Deleted ${target.invoiceNumber} (${label})`);
    }
    return updated;
  }

  // ==================== INVOICE NUMBERING ====================
  function generateNextInvoiceNumber(templateId = getActiveTemplateId()) {
    const tpl = getSettings(templateId);
    const prefix = (tpl.invoicePrefix || '').trim();
    const padLen = tpl.padLength || 0;
    let seq = Math.max(1, parseInt(tpl.counter || 1, 10));

    const formatSeq = (n) => (padLen > 0 ? String(n).padStart(padLen, '0') : String(n));
    let candidate = `${prefix}${formatSeq(seq)}`;

    while (isInvoiceNumberDuplicate(candidate, templateId)) {
      seq += 1;
      candidate = `${prefix}${formatSeq(seq)}`;
    }

    return candidate;
  }

  // ==================== ACTIVITY LOG ====================
  function getActivity() {
    const list = readJSON(KEYS.ACTIVITY, []);
    return Array.isArray(list) ? list : [];
  }

  function logActivity(message) {
    const list = getActivity();
    list.unshift({
      id: `act_${Date.now()}`,
      message,
      timestamp: new Date().toISOString()
    });
    writeJSON(KEYS.ACTIVITY, list.slice(0, 30));
  }

  // ==================== BACKUP & RESTORE ====================
  function exportBackup() {
    return {
      app: 'BillFlow',
      version: 3,
      exportedAt: new Date().toISOString(),
      activeTemplateId: getActiveTemplateId(),
      templates: getAllTemplates(),
      bills: getBills(),
      activity: getActivity()
    };
  }

  function sanitizeImportedBill(bill) {
    if (!bill || typeof bill !== 'object' || Array.isArray(bill)) return null;
    const items = Array.isArray(bill.items)
      ? bill.items
          .filter((it) => it && typeof it === 'object')
          .map((it) => ({
            category: String(it.category ?? ''),
            name: String(it.name ?? ''),
            description: String(it.description ?? ''),
            unitSize: String(it.unitSize ?? ''),
            quantity: Math.max(0, Number(it.quantity) || 0),
            unitPrice: Math.max(0, Number(it.unitPrice) || 0),
            total: Math.max(0, Number(it.total) || 0),
            billDate: String(it.billDate ?? ''),
            remarks: String(it.remarks ?? '')
          }))
      : [];

    return {
      id: typeof bill.id === 'string' && bill.id ? bill.id : `bill_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`,
      templateId: bill.templateId === 'shailly' ? 'shailly' : 'prism',
      invoiceNumber: String(bill.invoiceNumber ?? ''),
      billDate: String(bill.billDate ?? ''),
      eventName: String(bill.eventName ?? ''),
      proposedDate: String(bill.proposedDate ?? ''),
      venue: String(bill.venue ?? ''),
      fundingSource: String(bill.fundingSource ?? ''),
      receiverName: String(bill.receiverName ?? ''),
      currencyCode: String(bill.currencyCode ?? 'INR'),
      currencySymbol: String(bill.currencySymbol ?? '₹'),
      customer: {
        name: String(bill.customer?.name ?? ''),
        mobile: String(bill.customer?.mobile ?? ''),
        address: String(bill.customer?.address ?? '')
      },
      items,
      subtotal: Math.max(0, Number(bill.subtotal) || 0),
      discountType: bill.discountType === 'flat' ? 'flat' : 'percent',
      discountValue: Math.max(0, Number(bill.discountValue) || 0),
      discountAmount: Math.max(0, Number(bill.discountAmount) || 0),
      applyGst: Boolean(bill.applyGst),
      gstRate: Math.max(0, Math.min(100, Number(bill.gstRate) || 0)),
      gstAmount: Math.max(0, Number(bill.gstAmount) || 0),
      grandTotal: Math.max(0, Number(bill.grandTotal) || 0),
      amountReceived: Math.max(0, Number(bill.amountReceived) || 0),
      balanceDue: Math.max(0, Number(bill.balanceDue) || 0),
      paymentStatus: ['Paid', 'Partial', 'Unpaid'].includes(bill.paymentStatus) ? bill.paymentStatus : 'Unpaid',
      terms: String(bill.terms ?? ''),
      createdAt: typeof bill.createdAt === 'string' ? bill.createdAt : new Date().toISOString()
    };
  }

  function importBackup(data) {
    if (!data || typeof data !== 'object' || Array.isArray(data) || !Array.isArray(data.bills)) {
      throw new Error('Invalid backup file format. Expected a BillFlow JSON backup.');
    }

    const sanitizedBills = data.bills.map(sanitizeImportedBill).filter(Boolean);

    if (data.templates && typeof data.templates === 'object' && !Array.isArray(data.templates)) {
      const safeTemplates = {
        prism: { ...DEFAULT_TEMPLATES.prism, ...(data.templates.prism || {}), id: 'prism' },
        shailly: {
          ...DEFAULT_TEMPLATES.shailly,
          ...(data.templates.shailly || {}),
          id: 'shailly',
          bankDetails: {
            ...DEFAULT_TEMPLATES.shailly.bankDetails,
            ...((data.templates.shailly && data.templates.shailly.bankDetails) || {})
          }
        }
      };
      safeTemplates.prism.logoDataUrl = sanitizeImageUrl(safeTemplates.prism.logoDataUrl);
      safeTemplates.prism.qrDataUrl = sanitizeImageUrl(safeTemplates.prism.qrDataUrl);
      safeTemplates.shailly.logoDataUrl = sanitizeImageUrl(safeTemplates.shailly.logoDataUrl);
      safeTemplates.shailly.qrDataUrl = sanitizeImageUrl(safeTemplates.shailly.qrDataUrl);
      writeJSON(KEYS.TEMPLATES, safeTemplates);
    } else if (data.settings && typeof data.settings === 'object') {
      const all = getAllTemplates();
      all.prism = {
        ...DEFAULT_TEMPLATES.prism,
        ...data.settings,
        id: 'prism',
        logoDataUrl: sanitizeImageUrl(data.settings.logoDataUrl),
        qrDataUrl: sanitizeImageUrl(data.settings.qrDataUrl)
      };
      writeJSON(KEYS.TEMPLATES, all);
    }

    if (data.activeTemplateId) {
      setActiveTemplateId(data.activeTemplateId);
    }

    writeJSON(KEYS.BILLS, sanitizedBills);
    const safeActivity = Array.isArray(data.activity)
      ? data.activity
          .filter((a) => a && typeof a === 'object')
          .slice(0, 30)
          .map((a) => ({
            id: String(a.id ?? `act_${Date.now()}`),
            message: String(a.message ?? ''),
            timestamp: String(a.timestamp ?? new Date().toISOString())
          }))
      : [];
    writeJSON(KEYS.ACTIVITY, safeActivity);

    logActivity(`Imported backup (${sanitizedBills.length} bills)`);
    return {
      billsCount: sanitizedBills.length
    };
  }

  return {
    DEFAULT_CATEGORIES,
    DEFAULT_TEMPLATES,
    getActiveTemplateId,
    setActiveTemplateId,
    getAllTemplates,
    getSettings,
    saveSettings,
    getBills,
    getBillById,
    saveBill,
    updateBill,
    mergeCloudBills,
    deleteBill,
    isInvoiceNumberDuplicate,
    generateNextInvoiceNumber,
    getActivity,
    logActivity,
    exportBackup,
    importBackup,
    sanitizeImageUrl
  };
})();
