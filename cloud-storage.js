/**
 * cloud-storage.js
 * Lightweight Supabase client (REST + Storage API) using native fetch().
 * Stores structured bill history in the `bills` table and generated PDFs
 * in the `invoices` Storage bucket, while keeping LocalStorage as offline cache.
 */

const CloudStorage = (() => {
  const CONFIG_KEY = 'billflow_cloud_config_v1';

  const DEFAULT_CONFIG = {
    enabled: false,
    supabaseUrl: '',
    anonKey: '',
    bucketName: 'invoices'
  };

  function normalizeSupabaseUrl(url) {
    return String(url || '')
      .trim()
      .replace(/\/(rest|storage)\/v1.*$/i, '')
      .replace(/\/+$/, '');
  }

  function getConfig() {
    try {
      const raw = localStorage.getItem(CONFIG_KEY);
      if (!raw) return { ...DEFAULT_CONFIG };
      const parsed = { ...DEFAULT_CONFIG, ...JSON.parse(raw) };
      parsed.supabaseUrl = normalizeSupabaseUrl(parsed.supabaseUrl);
      return parsed;
    } catch {
      return { ...DEFAULT_CONFIG };
    }
  }

  function saveConfig(cfg) {
    const cleanUrl = normalizeSupabaseUrl(cfg.supabaseUrl);
    const merged = {
      enabled: Boolean(cfg.enabled && cleanUrl && cfg.anonKey),
      supabaseUrl: cleanUrl,
      anonKey: String(cfg.anonKey || '').trim(),
      bucketName: String(cfg.bucketName || 'invoices').trim() || 'invoices'
    };
    localStorage.setItem(CONFIG_KEY, JSON.stringify(merged));
    return merged;
  }

  function isConfigured(cfg = getConfig()) {
    return Boolean(cfg.enabled && cfg.supabaseUrl && cfg.anonKey);
  }

  function buildHeaders(cfg, extra = {}) {
    const headers = {
      apikey: cfg.anonKey,
      ...extra
    };
    if (String(cfg.anonKey || '').startsWith('eyJ')) {
      headers.Authorization = `Bearer ${cfg.anonKey}`;
    }
    return headers;
  }

  function buildPdfPath(bill) {
    const tpl = bill.templateId === 'shailly' ? 'shailly' : 'prism';
    const safeInv = String(bill.invoiceNumber || bill.id).replace(/[^a-zA-Z0-9_-]/g, '_');
    return `${tpl}/${safeInv}.pdf`;
  }

  function getPdfPublicUrl(pdfPath, cfg = getConfig()) {
    if (!pdfPath || !cfg.supabaseUrl) return '';
    return `${cfg.supabaseUrl}/storage/v1/object/public/${encodeURIComponent(cfg.bucketName)}/${pdfPath}`;
  }

  async function testConnection(cfg = getConfig()) {
    if (!cfg.supabaseUrl || !cfg.anonKey) {
      throw new Error('Please enter both Supabase URL and Anon Key.');
    }
    const res = await fetch(`${cfg.supabaseUrl}/rest/v1/bills?select=id&limit=1`, {
      method: 'GET',
      headers: buildHeaders(cfg)
    });
    if (!res.ok) {
      const text = await res.text();
      throw new Error(`Supabase connection failed (${res.status}): ${text || res.statusText}`);
    }
    return true;
  }

  async function uploadPDF(bill, pdfBlob, cfg = getConfig()) {
    if (!isConfigured(cfg) || !pdfBlob) return null;
    const path = buildPdfPath(bill);
    const res = await fetch(
      `${cfg.supabaseUrl}/storage/v1/object/${encodeURIComponent(cfg.bucketName)}/${path}`,
      {
        method: 'POST',
        headers: buildHeaders(cfg, {
          'Content-Type': 'application/pdf',
          'x-upsert': 'true'
        }),
        body: pdfBlob
      }
    );
    if (!res.ok) {
      const text = await res.text();
      throw new Error(`PDF upload failed (${res.status}): ${text || res.statusText}`);
    }
    return path;
  }

  async function syncBill(bill, pdfBlob = null, cfg = getConfig()) {
    if (!isConfigured(cfg)) return null;

    let pdfPath = bill.pdfPath || '';
    if (pdfBlob) {
      pdfPath = await uploadPDF(bill, pdfBlob, cfg);
    }

    const row = {
      id: bill.id,
      template_id: bill.templateId || 'shailly',
      invoice_number: bill.invoiceNumber,
      bill_date: bill.billDate,
      customer_name: bill.customer?.name || bill.eventName || '',
      grand_total: Number(bill.grandTotal) || 0,
      payment_status: bill.paymentStatus || 'Unpaid',
      pdf_path: pdfPath,
      data: { ...bill, pdfPath },
      updated_at: new Date().toISOString()
    };

    const res = await fetch(`${cfg.supabaseUrl}/rest/v1/bills?on_conflict=id`, {
      method: 'POST',
      headers: buildHeaders(cfg, {
        'Content-Type': 'application/json',
        Prefer: 'resolution=merge-duplicates,return=representation'
      }),
      body: JSON.stringify(row)
    });

    if (!res.ok) {
      const text = await res.text();
      throw new Error(`Cloud sync failed (${res.status}): ${text || res.statusText}`);
    }

    return { pdfPath, pdfUrl: getPdfPublicUrl(pdfPath, cfg) };
  }

  async function fetchBills(cfg = getConfig()) {
    if (!isConfigured(cfg)) return [];
    const res = await fetch(
      `${cfg.supabaseUrl}/rest/v1/bills?select=data,pdf_path&order=bill_date.desc,updated_at.desc`,
      {
        method: 'GET',
        headers: buildHeaders(cfg)
      }
    );
    if (!res.ok) {
      const text = await res.text();
      throw new Error(`Failed to fetch cloud bills (${res.status}): ${text || res.statusText}`);
    }
    const rows = await res.json();
    return rows
      .filter((r) => r && r.data && typeof r.data === 'object')
      .map((r) => ({ ...r.data, pdfPath: r.pdf_path || r.data.pdfPath || '' }));
  }

  async function deleteBill(bill, cfg = getConfig()) {
    if (!isConfigured(cfg) || !bill) return;
    await fetch(`${cfg.supabaseUrl}/rest/v1/bills?id=eq.${encodeURIComponent(bill.id)}`, {
      method: 'DELETE',
      headers: buildHeaders(cfg)
    });

    if (bill.pdfPath) {
      await fetch(
        `${cfg.supabaseUrl}/storage/v1/object/${encodeURIComponent(cfg.bucketName)}/${bill.pdfPath}`,
        {
          method: 'DELETE',
          headers: buildHeaders(cfg)
        }
      );
    }
  }

  return {
    getConfig,
    saveConfig,
    isConfigured,
    buildPdfPath,
    getPdfPublicUrl,
    testConnection,
    uploadPDF,
    syncBill,
    fetchBills,
    deleteBill
  };
})();
