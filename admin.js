/* =====================================================================
   NOOLIZHAI WORKS  |  admin.js
   Admin area:  #/admin/login  and  #/admin/dashboard  (and the other modules).
   The buttons you see here depend on your role, but the REAL protection is in the database:
   every change is checked again by Supabase using the rules in supabase-schema.sql.
   ===================================================================== */
(() => {
  'use strict';
  const { S, h, raw, esc, $, $$, money, fmtDate, label, toast, modal, confirmBox, busy, route, render, go, slugify, biz, setMeta } = NW;

  /* ---------------- modules and roles ---------------- */
  const ANY = ['inventory_manager', 'order_manager', 'production_manager'];
  const MODULES = [
    ['dashboard', 'Dashboard', ANY], ['products', 'Products', ['inventory_manager']], ['categories', 'Categories', ['inventory_manager']],
    ['inventory', 'Inventory', ['inventory_manager']], ['orders', 'Orders', ['order_manager', 'production_manager']], ['customers', 'Customers', ['order_manager']],
    ['enquiries', 'Custom Saree Enquiries', ['order_manager']], ['dye', 'Natural Dye Enquiries', ['order_manager']],
    ['production', 'Production', ['production_manager']], ['artisans', 'Artisans', ['production_manager']], ['units', 'Weaving Units', ['production_manager']],
    ['packaging', 'Packaging', ['order_manager', 'production_manager']], ['provenance', 'Provenance', ['inventory_manager', 'production_manager']],
    ['shipping', 'Shipping', ['order_manager']], ['discounts', 'Discounts', ['order_manager']], ['options', 'Colours and Options', ['inventory_manager']],
    ['analytics', 'Analytics', ANY], ['notifications', 'Notifications', ANY], ['content', 'Website Content', ['inventory_manager']],
    ['settings', 'Business Settings', []], ['staff', 'Staff and Roles', []], ['logs', 'Admin Activity Logs', []]
  ];
  const can = roles => S.roles.includes('super_admin') || roles.some(r => S.roles.includes(r));
  const ORDER_STATUSES = NW.STAGES.map(s => s[0]).concat('cancelled');

  /* ---------------- helpers ---------------- */
  const num = v => (v === '' || v == null ? null : Number(v));
  function csvDownload(name, rows) {
    if (!rows.length) return toast('Nothing to export.', 'bad');
    const cols = [...new Set(rows.flatMap(r => Object.keys(r)))];
    const cell = v => { if (v == null) return ''; v = typeof v === 'object' ? JSON.stringify(v) : String(v); if (/^[=+\-@\t\r]/.test(v)) v = "'" + v; return '"' + v.replace(/"/g, '""') + '"'; };
    const text = [cols.join(','), ...rows.map(r => cols.map(c => cell(r[c])).join(','))].join('\r\n');
    const a = document.createElement('a'); a.href = URL.createObjectURL(new Blob(['﻿' + text], { type: 'text/csv;charset=utf-8' }));
    a.download = name + '-' + new Date().toISOString().slice(0, 10) + '.csv'; document.body.appendChild(a); a.click(); a.remove();
  }
  const day = d => new Date(d).toLocaleDateString('en-CA', { timeZone: 'Asia/Kolkata' });
  const err = e => toast(e.message || String(e), 'bad');

  /* form builder */
  function formHtml(fields, v = {}) {
    return fields.map(f => {
      const val = v[f.k] ?? f.def ?? '', id = 'f_' + f.k, req = f.req ? 'required' : '', ro = f.ro ? 'disabled' : '';
      const help = f.help ? h`<div class="small muted">${f.help}</div>` : '';
      let inp;
      if (f.t === 'textarea') inp = h`<textarea id="${id}" ${raw(req)} ${raw(ro)}>${val}</textarea>`;
      else if (f.t === 'select') inp = h`<select id="${id}" ${raw(req)} ${raw(ro)}>${f.req ? '' : h`<option value="">None</option>`}${(f.opts || []).map(o => h`<option value="${o[0]}" ${String(o[0]) === String(val) ? 'selected' : ''}>${o[1]}</option>`)}</select>`;
      else if (f.t === 'checkbox') return h`<div class="field"><label class="check"><input type="checkbox" id="${id}" ${val === true || val === 'true' ? 'checked' : ''} ${raw(ro)}> ${f.l}</label>${help}</div>`;
      else inp = h`<input id="${id}" type="${f.t === 'number' ? 'number' : f.t === 'date' ? 'date' : f.t === 'color' ? 'color' : f.t === 'email' ? 'email' : 'text'}" ${f.t === 'number' ? raw('step="any"') : ''} value="${f.t === 'date' && val ? String(val).slice(0, 10) : val}" ${raw(req)} ${raw(ro)}>`;
      return h`<div class="field"><label for="${id}">${f.l}${f.req ? ' *' : ''}</label>${inp}${help}</div>`;
    });
  }
  function readForm(root, fields) {
    const o = {};
    for (const f of fields) {
      if (f.ro) continue; const el = $('#f_' + f.k, root); if (!el) continue;
      if (f.t === 'checkbox') o[f.k] = el.checked;
      else if (f.t === 'number') o[f.k] = num(el.value);
      else { const t = el.value.trim(); o[f.k] = t === '' && !f.req ? null : t; }
    }
    return o;
  }
  async function loadRefs(fields) {
    for (const f of fields) if (f.ref) { const rows = await DB.list(f.ref.table, { select: `${f.ref.value || 'id'},${f.ref.label}`, order: f.ref.label, limit: 1000 }); f.opts = rows.map(r => [r[f.ref.value || 'id'], r[f.ref.label]]); }
  }

  /* ---------------- generic list / add / edit screen ---------------- */
  async function crud(box, cfg) {
    await loadRefs(cfg.fields);
    const refMap = {}; for (const f of cfg.fields) if (f.opts) refMap[f.k] = Object.fromEntries(f.opts.map(o => [o[0], o[1]]));
    const rows = await DB.list(cfg.table, { select: cfg.select || '*', order: cfg.order || 'created_at', ascending: cfg.asc ?? false, limit: 1000 });
    const cols = cfg.cols || cfg.fields.slice(0, 5).map(f => ({ k: f.k, l: f.l }));
    const cellv = (r, c) => { const x = r[c.k]; if (refMap[c.k]) return refMap[c.k][x] ?? ''; if (c.hex) return h`<i style="display:inline-block;width:16px;height:16px;border-radius:50%;background:${x};border:1px solid #0004;vertical-align:-3px"></i> ${x}`; if (typeof x === 'boolean') return x ? 'Yes' : 'No'; if (c.money) return money(x); if (c.date) return fmtDate(x); return x == null ? '' : String(x); };
    box.innerHTML = h`<div class="row" style="justify-content:space-between"><h2>${cfg.title}</h2><div class="row">${cfg.readonly ? '' : h`<button class="btn sm" id="add">Add new</button>`}<button class="btn ghost sm" id="exp">Export CSV</button></div></div>${cfg.note ? h`<p class="small muted">${cfg.note}</p>` : ''}
      <div class="tablewrap"><table class="table"><thead><tr>${cols.map(c => h`<th>${c.l}</th>`)}<th></th></tr></thead><tbody>${rows.length ? rows.map((r, i) => h`<tr>${cols.map(c => h`<td>${cellv(r, c)}</td>`)}<td>${cfg.readonly ? '' : h`<button class="btn ghost sm" data-i="${i}">Edit</button>`}</td></tr>`) : h`<tr><td colspan="${cols.length + 1}" class="muted">Nothing here yet.</td></tr>`}</tbody></table></div>`.s;
    $('#exp', box).onclick = () => csvDownload(cfg.table, rows.map(r => Object.fromEntries(Object.entries(r).filter(([, v]) => typeof v !== 'object' || v === null))));
    const open = row => {
      const m = modal(h`<h3>${row ? 'Edit' : 'Add'}: ${cfg.title}</h3><form id="cf">${formHtml(cfg.fields, row || {})}<p class="err form-msg" role="alert"></p><div class="row"><button class="btn">Save</button>${row && cfg.del ? h`<button type="button" class="btn danger" id="del">Delete</button>` : ''}</div></form>`);
      $('#cf', m.el).onsubmit = async ev => {
        ev.preventDefault(); const b = $('button', ev.target), e = $('.form-msg', ev.target);
        try { busy(b, true); let p = readForm(m.el, cfg.fields); if (cfg.before) p = cfg.before(p, row);
          if (row) await DB.update(cfg.table, row[cfg.key || 'id'], p, cfg.key || 'id'); else await DB.insert(cfg.table, p);
          m.close(); toast('Saved.', 'good'); crud(box, cfg); } catch (x) { e.textContent = x.message; busy(b, false); }
      };
      const d = $('#del', m.el); if (d) d.onclick = async () => { if (await confirmBox('Delete this record permanently?', 'Delete')) { try { await DB.remove(cfg.table, row[cfg.key || 'id'], cfg.key || 'id'); m.close(); crud(box, cfg); } catch (x) { err(x); } } };
    };
    const a = $('#add', box); if (a) a.onclick = () => open(null);
    $$('[data-i]', box).forEach(b => b.onclick = () => open(rows[+b.dataset.i]));
  }

  /* ---------------- shell, login, guards ---------------- */
  function shell(active, inner) {
    render(h`<div class="wrap admin"><nav class="admin-nav" aria-label="Admin">${MODULES.filter(m => can(m[2])).map(m => h`<a href="#/admin/${m[0]}" class="${m[0] === active ? 'on' : ''}">${m[1]}</a>`)}</nav><div id="adm">${inner || ''}</div></div>`);
  }
  function guard(live) {
    if (!DB.configured) { render(h`<section class="section"><div class="wrap"><h2>Not connected</h2><p>Add your Supabase details to supabase.js first.</p></div></section>`); return false; }
    if (!S.user) { go('/admin/login'); return false; }
    if (!S.roles.length) { render(h`<section class="section"><div class="wrap center" style="max-width:520px"><h2>No admin access</h2><p>This account is not an administrator.</p><a class="btn" href="#/">Back to the shop</a></div></section>`); return false; }
    return true;
  }
  route('/admin/login', async () => {
    setMeta('Admin sign in');
    if (!DB.configured) return render(h`<section class="section"><div class="wrap"><h2>Not connected</h2><p>Add your Supabase details to supabase.js first.</p></div></section>`);
    if (S.user && S.roles.length) return go('/admin/dashboard');
    render(h`<section class="section"><div class="wrap" style="max-width:460px"><p class="eyebrow">Staff only</p><h1 style="font-size:2.8rem">Admin sign in</h1>
      <form id="al"><div class="field"><label for="ae">Admin email</label><input id="ae" type="email" autocomplete="username" required><div class="small muted">Sign in with your admin email address. Your admin name is <strong>noolizhai</strong>.</div></div>
      <div class="field"><label for="ap">Password</label><input id="ap" type="password" autocomplete="current-password" required></div><p class="err form-msg" role="alert"></p><button class="btn">Sign in</button></form></div></section>`);
    $('#al').onsubmit = async ev => {
      ev.preventDefault(); const b = $('button', ev.target), e = $('.form-msg', ev.target);
      try { busy(b, true, 'Signing in…'); await DB.signIn({ email: $('#ae').value.trim(), password: $('#ap').value }); await NW.wait(300);
        if (!S.roles.length) { const r = await DB.myRoles(); if (!r.length) { await DB.signOut(); e.textContent = 'This account does not have admin access.'; busy(b, false); return; } S.roles = r; }
        go('/admin/dashboard'); } catch (x) { e.textContent = x.message; busy(b, false); }
    };
  });

  /* ---------------- dashboard ---------------- */
  route('/admin/dashboard', async (p, q, live) => {
    if (!guard()) return; setMeta('Admin dashboard'); shell('dashboard', h`<h2>Dashboard</h2><p class="muted">Loading real figures…</p>`);
    const safe = f => f().catch(() => null);
    const [prods, orders, newOrders, unpaid, ce, de, notif, inv, paid, recent, rn] = await Promise.all([
      safe(() => DB.count('products', [['status', 'eq', 'published']])), safe(() => DB.count('orders')), safe(() => DB.count('orders', [['status', 'eq', 'order_received']])),
      safe(() => DB.count('orders', [['payment_status', 'eq', 'pending'], ['status', 'neq', 'cancelled']])), safe(() => DB.count('custom_saree_enquiries', [['status', 'eq', 'new']])),
      safe(() => DB.count('natural_dye_enquiries', [['status', 'eq', 'new']])), safe(() => DB.count('notifications', [['is_read', 'eq', false]])),
      safe(() => DB.list('inventory', { select: 'on_hand,reserved,low_threshold', limit: 5000 })), safe(() => DB.list('orders', { select: 'total', filters: [['payment_status', 'eq', 'paid'], ['status', 'neq', 'cancelled']], limit: 5000 })),
      safe(() => DB.list('orders', { select: 'id,order_no,status,total,created_at', order: 'created_at', ascending: false, limit: 5 })), safe(() => DB.list('notifications', { order: 'created_at', ascending: false, limit: 6 }))]);
    if (!live()) return;
    const low = inv ? inv.filter(i => i.on_hand - i.reserved <= i.low_threshold && i.on_hand - i.reserved > 0).length : '?', out = inv ? inv.filter(i => i.on_hand - i.reserved <= 0).length : '?';
    const st = (n, l) => h`<div class="stat"><b>${n ?? '?'}</b><span>${l}</span></div>`;
    $('#adm').innerHTML = h`<h2>Dashboard</h2><p class="muted small">Signed in as ${S.user.email} (${S.roles.map(label).join(', ')})</p>
      <div class="cards">${st(prods, 'Published products')}${st(orders, 'Total orders')}${st(newOrders, 'New orders')}${st(unpaid, 'Awaiting payment')}${st(paid ? money(paid.reduce((n, o) => n + Number(o.total), 0)) : null, 'Revenue (paid, not cancelled)')}${st(ce, 'New custom enquiries')}${st(de, 'New dye enquiries')}${st(low, 'Low-stock items')}${st(out, 'Out of stock')}${st(notif, 'Unread notifications')}</div>
      <div class="split"><div><h3>Recent orders</h3>${recent && recent.length ? h`<table class="table"><tbody>${recent.map(o => h`<tr><td><a href="#/admin/orders?open=${o.id}">${o.order_no}</a></td><td>${label(o.status)}</td><td>${money(o.total)}</td></tr>`)}</tbody></table>` : h`<p class="muted">No orders yet.</p>`}</div>
      <div><h3>Latest notifications</h3>${rn && rn.length ? h`<ul>${rn.map(n => h`<li><strong>${n.title}</strong> <span class="muted small">${fmtDate(n.created_at)}</span></li>`)}</ul>` : h`<p class="muted">Nothing new.</p>`}</div></div>`.s;
  });

  /* ---------------- module router ---------------- */
  route('/admin/:module', async ({ module }, q, live) => {
    if (module === 'login' || module === 'dashboard') return;
    if (!guard()) return; const m = MODULES.find(x => x[0] === module);
    if (!m || !can(m[2])) { shell('', h`<h2>Not available</h2><p>Your role cannot open this section.</p>`); return; }
    setMeta('Admin: ' + m[1]); shell(module, h`<p class="muted">Loading…</p>`);
    const box = $('#adm'); try { await (MODS[module] || (() => { box.innerHTML = '<p>Unknown section.</p>'; }))(box, q); } catch (e) { box.innerHTML = h`<h2>${m[1]}</h2><p class="err">${e.message}</p>`.s; }
  });

  /* ---------------- field sets for the simple modules ---------------- */
  const F = {
    categories: [{ k: 'name', l: 'Name', t: 'text', req: 1 }, { k: 'slug', l: 'Web address name (lowercase, hyphens)', t: 'text', req: 1, help: 'Example: cotton-sarees' }, { k: 'parent_id', l: 'Parent category (for a subcategory)', t: 'select', ref: { table: 'product_categories', label: 'name' } }, { k: 'description', l: 'Short description', t: 'textarea' }, { k: 'image_url', l: 'Image address (optional)', t: 'text' }, { k: 'sort_order', l: 'Order (smaller shows first)', t: 'number', def: 100 }, { k: 'is_active', l: 'Shown on the website', t: 'checkbox', def: true }],
    artisans: [{ k: 'artisan_code', l: 'Artisan ID', t: 'text', req: 1 }, { k: 'name', l: 'Name', t: 'text', req: 1 }, { k: 'phone', l: 'Phone (private)', t: 'text' }, { k: 'email', l: 'Email (private)', t: 'text' }, { k: 'location', l: 'Location', t: 'text' }, { k: 'specialisation', l: 'Specialisation', t: 'text' }, { k: 'unit_id', l: 'Weaving unit', t: 'select', ref: { table: 'weaving_units', label: 'name' } }, { k: 'is_active', l: 'Active', t: 'checkbox', def: true }],
    units: [{ k: 'unit_code', l: 'Unit ID', t: 'text', req: 1 }, { k: 'name', l: 'Unit name', t: 'text', req: 1 }, { k: 'location', l: 'Location', t: 'text' }, { k: 'contact', l: 'Contact (private)', t: 'text' }, { k: 'capabilities', l: 'Capabilities', t: 'textarea' }, { k: 'capacity', l: 'Production capacity', t: 'text' }, { k: 'current_workload', l: 'Current workload', t: 'text' }, { k: 'status', l: 'Status', t: 'select', req: 1, opts: ['active', 'busy', 'inactive'].map(x => [x, label(x)]), def: 'active' }],
    production: [{ k: 'description', l: 'Work description', t: 'textarea', req: 1 }, { k: 'order_id', l: 'Order', t: 'select', ref: { table: 'orders', label: 'order_no' } }, { k: 'enquiry_id', l: 'Custom enquiry', t: 'select', ref: { table: 'custom_saree_enquiries', label: 'enquiry_code' } }, { k: 'artisan_id', l: 'Artisan', t: 'select', ref: { table: 'artisans', label: 'name' } }, { k: 'unit_id', l: 'Weaving unit', t: 'select', ref: { table: 'weaving_units', label: 'name' } }, { k: 'status', l: 'Status', t: 'select', req: 1, opts: ['assigned', 'in_progress', 'delayed', 'completed'].map(x => [x, label(x)]), def: 'assigned' }, { k: 'expected_date', l: 'Expected completion', t: 'date' }, { k: 'completed_date', l: 'Completed on', t: 'date' }, { k: 'delay_note', l: 'Delay note', t: 'textarea' }],
    packaging: [{ k: 'order_id', l: 'Order', t: 'select', req: 1, ref: { table: 'orders', label: 'order_no' } }, { k: 'packaging_type', l: 'Packaging', t: 'select', req: 1, opts: [['standard', 'Standard'], ['branded_premium', 'Premium branded'], ['gift', 'Gift packaging'], ['special', 'Special packaging']], def: 'standard' }, { k: 'status', l: 'Status', t: 'select', req: 1, opts: ['pending', 'in_preparation', 'packed', 'quality_checked', 'ready_for_dispatch'].map(x => [x, label(x)]), def: 'pending' }, { k: 'assigned_staff', l: 'Assigned staff', t: 'text' }, { k: 'prepared_on', l: 'Preparation date', t: 'date' }, { k: 'notes', l: 'Preparation notes (private)', t: 'textarea' }, { k: 'photo_url', l: 'Photo address (optional)', t: 'text' }],
    shipping: [{ k: 'order_id', l: 'Order', t: 'select', req: 1, ref: { table: 'orders', label: 'order_no' } }, { k: 'courier', l: 'Courier', t: 'text' }, { k: 'tracking_no', l: 'Tracking number', t: 'text' }, { k: 'tracking_url', l: 'Tracking link', t: 'text' }, { k: 'dispatch_date', l: 'Dispatch date', t: 'date' }, { k: 'est_delivery', l: 'Estimated delivery', t: 'date' }, { k: 'status', l: 'Status', t: 'select', req: 1, opts: ['pending', 'dispatched', 'in_transit', 'delivered', 'returned'].map(x => [x, label(x)]), def: 'pending' }],
    provenance: [{ k: 'product_id', l: 'Product', t: 'select', req: 1, ref: { table: 'products', label: 'name' } }, { k: 'story', l: 'Story shown to customers', t: 'textarea' }, { k: 'material_source', l: 'Material source', t: 'text' }, { k: 'supplier', l: 'Supplier', t: 'text' }, { k: 'sourcing_location', l: 'Sourcing location', t: 'text' }, { k: 'dyeing_location', l: 'Dyeing location', t: 'text' }, { k: 'weaving_location', l: 'Weaving location', t: 'text' }, { k: 'artisan_or_unit', l: 'Artisan or weaving unit', t: 'text' }, { k: 'production_dates', l: 'Production dates', t: 'text' }, { k: 'quality_check', l: 'Quality check', t: 'text' }, { k: 'finishing', l: 'Finishing details', t: 'text' }, { k: 'verified', l: 'VERIFIED (only verified details are shown to customers)', t: 'checkbox' }],
    discounts: [{ k: 'code', l: 'Code (capital letters)', t: 'text', req: 1 }, { k: 'kind', l: 'Type', t: 'select', req: 1, opts: [['percent', 'Percentage'], ['fixed', 'Fixed amount (INR)']] }, { k: 'value', l: 'Value', t: 'number', req: 1 }, { k: 'min_purchase', l: 'Minimum purchase (INR)', t: 'number', def: 0 }, { k: 'starts_at', l: 'Starts (date)', t: 'date' }, { k: 'expires_at', l: 'Expires (date)', t: 'date' }, { k: 'usage_limit', l: 'Usage limit (blank = unlimited)', t: 'number' }, { k: 'category_id', l: 'Only for category', t: 'select', ref: { table: 'product_categories', label: 'name' } }, { k: 'is_active', l: 'Active', t: 'checkbox', def: true }],
    colours: [{ k: 'name', l: 'Name', t: 'text', req: 1 }, { k: 'hex', l: 'Colour', t: 'color', req: 1, def: '#800000' }, { k: 'family', l: 'Family', t: 'text' }, { k: 'group_name', l: 'Group', t: 'select', opts: ['basic', 'traditional', 'pastel', 'jewel', 'earthy', 'neutral'].map(x => [x, label(x)]) }, { k: 'shade_level', l: 'Shade', t: 'select', req: 1, opts: [['light', 'Light'], ['medium', 'Medium'], ['dark', 'Dark']], def: 'medium' }, { k: 'sort_order', l: 'Order', t: 'number', def: 1000 }, { k: 'is_active', l: 'Available to customers', t: 'checkbox', def: true }],
    materials: [{ k: 'name', l: 'Material name', t: 'text', req: 1 }, { k: 'sort_order', l: 'Order', t: 'number', def: 100 }, { k: 'is_active', l: 'Available', t: 'checkbox', def: true }],
    designs: [{ k: 'name', l: 'Design name', t: 'text', req: 1 }, { k: 'description', l: 'Description', t: 'text' }, { k: 'sort_order', l: 'Order', t: 'number', def: 100 }, { k: 'is_active', l: 'Available', t: 'checkbox', def: true }],
    zari_options: [{ k: 'name', l: 'Zari name', t: 'text', req: 1 }, { k: 'hex', l: 'Preview colour', t: 'color', def: '#d4af37' }, { k: 'sort_order', l: 'Order', t: 'number', def: 100 }, { k: 'is_active', l: 'Available', t: 'checkbox', def: true }],
    customisation_options: [{ k: 'name', l: 'Option name', t: 'text', req: 1 }, { k: 'kind', l: 'Kind', t: 'text', def: 'imprinting' }, { k: 'description', l: 'Description', t: 'text' }, { k: 'sort_order', l: 'Order', t: 'number', def: 100 }, { k: 'is_active', l: 'Available', t: 'checkbox', def: true }],
    testimonials: [{ k: 'author', l: 'Customer name', t: 'text', req: 1 }, { k: 'location', l: 'Place', t: 'text' }, { k: 'body', l: 'What they said (real feedback only)', t: 'textarea', req: 1 }, { k: 'is_published', l: 'Show on website', t: 'checkbox' }]
  };

  /* ---------------- module implementations ---------------- */
  const MODS = {};
  MODS.categories = box => crud(box, { table: 'product_categories', title: 'Categories', fields: F.categories, order: 'sort_order', asc: true, del: true, cols: [{ k: 'name', l: 'Name' }, { k: 'slug', l: 'Address' }, { k: 'parent_id', l: 'Parent' }, { k: 'sort_order', l: 'Order' }, { k: 'is_active', l: 'Shown' }], note: 'Add, rename, hide or reorder categories here. New categories appear on the website straight away.' });
  MODS.artisans = box => crud(box, { table: 'artisans', title: 'Artisans', fields: F.artisans, del: true, cols: [{ k: 'artisan_code', l: 'ID' }, { k: 'name', l: 'Name' }, { k: 'location', l: 'Location' }, { k: 'specialisation', l: 'Specialisation' }, { k: 'unit_id', l: 'Unit' }, { k: 'is_active', l: 'Active' }], note: 'Private. Contact details are only visible to production managers and Super Admins.' });
  MODS.units = box => crud(box, { table: 'weaving_units', title: 'Weaving Units', fields: F.units, del: true, cols: [{ k: 'unit_code', l: 'Unit ID' }, { k: 'name', l: 'Name' }, { k: 'location', l: 'Location' }, { k: 'capacity', l: 'Capacity' }, { k: 'current_workload', l: 'Workload' }, { k: 'status', l: 'Status' }] });
  MODS.production = box => crud(box, { table: 'production_assignments', title: 'Production', fields: F.production, del: true, cols: [{ k: 'description', l: 'Work' }, { k: 'order_id', l: 'Order' }, { k: 'artisan_id', l: 'Artisan' }, { k: 'status', l: 'Status' }, { k: 'expected_date', l: 'Expected' }, { k: 'delay_note', l: 'Delay' }] });
  MODS.packaging = box => crud(box, { table: 'packaging_records', title: 'Packaging', fields: F.packaging, del: true, cols: [{ k: 'order_id', l: 'Order' }, { k: 'packaging_type', l: 'Type' }, { k: 'status', l: 'Status' }, { k: 'assigned_staff', l: 'Staff' }, { k: 'prepared_on', l: 'Prepared' }] });
  MODS.shipping = box => crud(box, { table: 'shipping_records', title: 'Shipping', fields: F.shipping, del: true, cols: [{ k: 'order_id', l: 'Order' }, { k: 'courier', l: 'Courier' }, { k: 'tracking_no', l: 'Tracking' }, { k: 'dispatch_date', l: 'Dispatched' }, { k: 'est_delivery', l: 'Estimated' }, { k: 'status', l: 'Status' }], note: 'Shipping charges themselves are set in Business Settings. This page records courier and tracking details. Customers see these on their order.' });
  MODS.provenance = box => crud(box, { table: 'provenance_records', title: 'Product Provenance', fields: F.provenance, del: true, key: 'id', cols: [{ k: 'product_id', l: 'Product' }, { k: 'supplier', l: 'Supplier' }, { k: 'weaving_location', l: 'Weaving location' }, { k: 'verified', l: 'Verified' }], note: 'Only records marked VERIFIED are shown to customers as "The story behind your saree".' });
  MODS.discounts = box => crud(box, { table: 'discounts', title: 'Discounts', fields: F.discounts, order: 'code', asc: true, del: true, before: p => { p.code = (p.code || '').toUpperCase(); p.starts_at = p.starts_at ? p.starts_at + 'T00:00:00+05:30' : null; p.expires_at = p.expires_at ? p.expires_at + 'T23:59:59+05:30' : null; return p; }, cols: [{ k: 'code', l: 'Code' }, { k: 'kind', l: 'Type' }, { k: 'value', l: 'Value' }, { k: 'min_purchase', l: 'Minimum' }, { k: 'used_count', l: 'Used' }, { k: 'is_active', l: 'Active' }], note: 'Discount codes are checked by the database when an order is placed.' });
  MODS.customers = box => crud(box, { table: 'profiles', title: 'Customers', fields: [], readonly: true, cols: [{ k: 'full_name', l: 'Name' }, { k: 'email', l: 'Email' }, { k: 'mobile', l: 'Mobile' }, { k: 'created_at', l: 'Joined', date: true }] });
  MODS.logs = box => crud(box, { table: 'admin_activity_logs', title: 'Admin Activity Logs', fields: [], readonly: true, cols: [{ k: 'created_at', l: 'When', date: true }, { k: 'action', l: 'Action' }, { k: 'entity', l: 'Record type' }, { k: 'entity_id', l: 'Record' }, { k: 'admin_id', l: 'Admin' }] });

  MODS.options = async box => {
    const tabs = [['colours', 'Colours'], ['materials', 'Materials'], ['designs', 'Designs'], ['zari_options', 'Zari'], ['customisation_options', 'Extras']];
    const cur = (new URLSearchParams((location.hash.split('?')[1]) || '')).get('t') || 'colours';
    box.innerHTML = h`<div class="row" style="margin-bottom:12px">${tabs.map(t => h`<a class="chip ${t[0] === cur ? 'on' : ''}" href="#/admin/options?t=${t[0]}" style="text-decoration:none">${t[1]}</a>`)}</div><div id="sub"></div>`.s;
    const cols = { colours: [{ k: 'name', l: 'Name' }, { k: 'hex', l: 'Colour', hex: true }, { k: 'group_name', l: 'Group' }, { k: 'shade_level', l: 'Shade' }, { k: 'is_active', l: 'Available' }], materials: [{ k: 'name', l: 'Name' }, { k: 'is_active', l: 'Available' }], designs: [{ k: 'name', l: 'Name' }, { k: 'is_active', l: 'Available' }], zari_options: [{ k: 'name', l: 'Name' }, { k: 'hex', l: 'Colour', hex: true }, { k: 'is_active', l: 'Available' }], customisation_options: [{ k: 'name', l: 'Name' }, { k: 'is_active', l: 'Available' }] }[cur];
    await crud($('#sub', box), { table: cur, title: tabs.find(t => t[0] === cur)[1], fields: F[cur], order: 'sort_order', asc: true, del: true, cols, note: 'Customers can also pick any shade with the colour picker. Named colours are shortcuts. Untick "Available" to hide one.' });
  };
  MODS.content = async box => {
    const cur = (new URLSearchParams((location.hash.split('?')[1]) || '')).get('t') || 'testimonials';
    box.innerHTML = h`<div class="row" style="margin-bottom:12px"><a class="chip ${cur === 'testimonials' ? 'on' : ''}" href="#/admin/content?t=testimonials" style="text-decoration:none">Testimonials</a><a class="chip ${cur === 'subscribers' ? 'on' : ''}" href="#/admin/content?t=subscribers" style="text-decoration:none">Newsletter subscribers</a></div><div id="sub"></div><p class="small muted">Homepage text, hero video and Handloom Mark logo are in Business Settings (Super Admin).</p>`.s;
    if (cur === 'testimonials') await crud($('#sub', box), { table: 'testimonials', title: 'Testimonials', fields: F.testimonials, del: true, cols: [{ k: 'author', l: 'Name' }, { k: 'body', l: 'Comment' }, { k: 'is_published', l: 'Shown' }], note: 'Only add real customer feedback. Nothing is shown until you tick "Show on website".' });
    else await crud($('#sub', box), { table: 'newsletter_subscribers', title: 'Newsletter subscribers', fields: [], readonly: true, cols: [{ k: 'email', l: 'Email' }, { k: 'created_at', l: 'Subscribed', date: true }] });
  };

  /* ---- settings (Super Admin) ---- */
  MODS.settings = async box => {
    const s = await DB.settings();
    const keys = [['business_name', 'Business name'], ['business_email', 'Business email'], ['business_phone', 'Business mobile (shown to customers)'], ['business_whatsapp', 'WhatsApp number (digits only, with country code, e.g. 917604957571)'], ['tagline', 'Tagline'], ['shipping_flat', 'Shipping charge (INR, 0 = free)'], ['free_shipping_above', 'Free shipping above (INR, leave blank for never)']];
    box.innerHTML = h`<h2>Business Settings</h2><form id="sf">${keys.map(k => h`<div class="field"><label for="s_${k[0]}">${k[1]}</label><input id="s_${k[0]}" value="${s[k[0]] || ''}"></div>`)}
      <div class="field"><label for="s_story_text">Our story text</label><textarea id="s_story_text">${s.story_text || ''}</textarea></div><div class="field"><label for="s_craftsmanship_text">Craftsmanship text</label><textarea id="s_craftsmanship_text">${s.craftsmanship_text || ''}</textarea></div>
      <p class="err form-msg" role="alert"></p><button class="btn">Save settings</button></form>
      <h3 style="margin-top:36px">Official Handloom Mark logo</h3><p class="small muted">Upload the genuine logo file you are authorised to use. It is shown only on verified handloom products.</p>${s.handloom_mark_url ? h`<img src="${s.handloom_mark_url}" alt="Current Handloom Mark" style="width:90px;margin:8px 0">` : h`<p class="muted">No logo uploaded yet.</p>`}<input type="file" id="mk" accept="image/png,image/jpeg,image/webp,image/svg+xml">
      <h3 style="margin-top:30px">Homepage hero video</h3><p class="small muted">Optional. MP4 or WebM, up to 50 MB. Without one, the hero picture is used.</p>${s.hero_video_url ? h`<p class="small">Current video: <a href="${s.hero_video_url}" target="_blank" rel="noopener">view</a> <button class="btn ghost sm" id="rmv" type="button">Remove</button></p>` : ''}<input type="file" id="hv" accept="video/mp4,video/webm">`.s;
    const save = async o => DB.upsert('business_settings', Object.entries(o).map(([key, value]) => ({ key, value: String(value ?? '') })), 'key');
    $('#sf', box).onsubmit = async ev => { ev.preventDefault(); const b = $('button', ev.target), e = $('.form-msg', ev.target); try { busy(b, true); const o = {}; for (const el of $$('[id^=s_]', ev.target)) o[el.id.slice(2)] = el.value.trim(); if (o.business_whatsapp && !/^\d{10,15}$/.test(o.business_whatsapp)) throw new Error('WhatsApp number must be digits only, for example 917604957571.'); if (o.business_email && !/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(o.business_email)) throw new Error('Enter a valid business email.'); await save(o); Object.assign(S.settings, o); toast('Settings saved.', 'good'); } catch (x) { e.textContent = x.message; } finally { busy(b, false); } };
    $('#mk', box).onchange = async ev => { const f = ev.target.files[0]; if (!f) return; try { const url = await DB.uploadPublic('site-media', 'handloom-mark/mark-' + Date.now() + '.' + (f.name.split('.').pop() || 'png').toLowerCase(), f); await save({ handloom_mark_url: url }); S.settings.handloom_mark_url = url; toast('Logo saved.', 'good'); MODS.settings(box); } catch (x) { err(x); } };
    $('#hv', box).onchange = async ev => { const f = ev.target.files[0]; if (!f) return; try { toast('Uploading video…'); const url = await DB.uploadPublic('site-media', 'hero/hero-' + Date.now() + '.' + (f.type === 'video/webm' ? 'webm' : 'mp4'), f); await save({ hero_video_url: url }); S.settings.hero_video_url = url; toast('Video saved.', 'good'); MODS.settings(box); } catch (x) { err(x); } };
    const rm = $('#rmv', box); if (rm) rm.onclick = async () => { await save({ hero_video_url: '' }); S.settings.hero_video_url = ''; MODS.settings(box); };
  };

  /* ---- staff and roles (Super Admin) ---- */
  MODS.staff = async box => {
    const [roles, profs] = await Promise.all([DB.list('user_roles', { limit: 500 }), DB.list('profiles', { select: 'id,email,full_name', limit: 5000 })]);
    const em = Object.fromEntries(profs.map(p => [p.id, p.email]));
    box.innerHTML = h`<h2>Staff and Roles</h2><p class="small muted">Only a Super Admin can change roles, and the database checks this. The person must already have an account on the website.</p>
      <table class="table"><thead><tr><th>Email</th><th>Role</th><th></th></tr></thead><tbody>${roles.map(r => h`<tr><td>${em[r.user_id] || r.user_id}</td><td>${label(r.role)}</td><td><button class="btn ghost sm" data-e="${em[r.user_id] || ''}" data-r="${r.role}">Remove</button></td></tr>`)}</tbody></table>
      <h3>Give a role</h3><form id="gr" class="row"><input id="ge" type="email" placeholder="Account email" required style="max-width:280px"><select id="gro" style="max-width:220px">${['inventory_manager', 'order_manager', 'production_manager', 'super_admin'].map(r => h`<option value="${r}">${label(r)}</option>`)}</select><button class="btn sm">Give role</button></form>`.s;
    $('#gr', box).onsubmit = async ev => { ev.preventDefault(); try { await DB.rpc('admin_grant_role', { p_email: $('#ge').value.trim(), p_role: $('#gro').value }); toast('Role given.', 'good'); MODS.staff(box); } catch (x) { err(x); } };
    $$('[data-e]', box).forEach(b => b.onclick = async () => { if (await confirmBox('Remove this role?', 'Remove')) try { await DB.rpc('admin_revoke_role', { p_email: b.dataset.e, p_role: b.dataset.r }); MODS.staff(box); } catch (x) { err(x); } });
  };

  /* ---- notifications ---- */
  MODS.notifications = async box => {
    const rows = await DB.list('notifications', { order: 'created_at', ascending: false, limit: 200 });
    box.innerHTML = h`<div class="row" style="justify-content:space-between"><h2>Notifications</h2><button class="btn ghost sm" id="allread">Mark all read</button></div><p class="small muted">New orders, enquiries, low stock and cancellations appear here. (Email and WhatsApp alerts need extra setup. See the README.)</p>
      ${rows.length ? h`<table class="table"><tbody>${rows.map(n => h`<tr style="${n.is_read ? 'opacity:.6' : 'font-weight:600'}"><td>${fmtDate(n.created_at)}</td><td>${label(n.kind)}</td><td>${n.title}<div class="small muted" style="font-weight:400">${n.body || ''}</div></td></tr>`)}</tbody></table>` : h`<p class="muted">Nothing yet.</p>`}`.s;
    $('#allread', box).onclick = async () => { try { await needUpdate(); MODS.notifications(box); } catch (x) { err(x); } };
    async function needUpdate() { const { error } = await DB.client.from('notifications').update({ is_read: true }).eq('is_read', false); if (error) throw error; }
  };

  /* ---------------- products ---------------- */
  const SKU_PREFIX = { 'kanchipuram-silk-sarees': 'KS', 'pure-silk-sarees': 'PS', 'raw-silk-sarees': 'RS', 'cotton-sarees': 'CT', 'cora-cotton-sarees': 'CC', 'exclusive-handloom-sarees': 'EH', 'custom-sarees': 'CU', 'natural-dyed-sarees': 'ND', 'handloom-shirts': 'HS', 'natural-dyed-shirts': 'NS', 'natural-dyed-jeans': 'NJ', 'other-textiles': 'OT' };
  async function compress(file) {
    try { const bmp = await createImageBitmap(file); const r = Math.min(1, 1600 / Math.max(bmp.width, bmp.height)); const c = document.createElement('canvas'); c.width = Math.round(bmp.width * r); c.height = Math.round(bmp.height * r); c.getContext('2d').drawImage(bmp, 0, 0, c.width, c.height);
      const blob = await new Promise(res => c.toBlob(res, 'image/webp', 0.82)); return blob && blob.size < file.size ? new File([blob], 'p.webp', { type: 'image/webp' }) : file; } catch (e) { return file; }
  }
  MODS.products = async (box) => {
    const [cats, mats, prods] = await Promise.all([DB.list('product_categories', { order: 'sort_order' }), DB.list('materials', { order: 'name' }), DB.list('products', { select: 'id,sku,name,status,featured,price,discount_price,category_id,handloom_verified,weaving_type,created_at,updated_at', order: 'created_at', ascending: false, limit: 1000 })]);
    const cm = Object.fromEntries(cats.map(c => [c.id, c.name]));
    box.innerHTML = h`<div class="row" style="justify-content:space-between"><h2>Products</h2><div class="row"><button class="btn sm" id="newp">Add product</button><button class="btn ghost sm" id="expp">Export CSV</button></div></div>
      <div class="toolbar"><input id="ps" type="search" placeholder="Search name or SKU" aria-label="Search"><select id="pst" aria-label="Status"><option value="">All statuses</option><option>published</option><option>draft</option><option>archived</option></select><select id="pc" aria-label="Category"><option value="">All categories</option>${cats.map(c => h`<option value="${c.id}">${c.name}</option>`)}</select></div><div id="pl"></div>`.s;
    const draw = () => { const t = $('#ps', box).value.toLowerCase(), s = $('#pst', box).value, c = $('#pc', box).value; const l = prods.filter(p => (!t || p.name.toLowerCase().includes(t) || p.sku.toLowerCase().includes(t)) && (!s || p.status === s) && (!c || p.category_id === c));
      $('#pl', box).innerHTML = h`<div class="tablewrap"><table class="table"><thead><tr><th>SKU</th><th>Name</th><th>Category</th><th>Price</th><th>Status</th><th></th></tr></thead><tbody>${l.length ? l.map(p => h`<tr><td>${p.sku}</td><td>${p.name}${p.featured ? ' ★' : ''}${p.handloom_verified ? ' (Handloom Mark)' : ''}</td><td>${cm[p.category_id] || ''}</td><td>${money(p.discount_price ?? p.price)}</td><td><span class="status ${p.status === 'published' ? 'good' : ''}">${label(p.status)}</span></td><td><button class="btn ghost sm" data-p="${p.id}">Edit</button></td></tr>`) : h`<tr><td colspan="6" class="muted">No products yet. Click "Add product".</td></tr>`}</tbody></table></div>`.s;
      $$('[data-p]', box).forEach(b => b.onclick = () => productForm(b.dataset.p)); };
    ['input', 'change'].forEach(ev => ['ps', 'pst', 'pc'].forEach(i => $('#' + i, box).addEventListener(ev, draw))); draw();
    $('#newp', box).onclick = () => productForm(null);
    $('#expp', box).onclick = () => csvDownload('products', prods);

    async function productForm(id) {
      const colours = await DB.list('colours', { select: 'name,hex', order: 'sort_order', limit: 500 });
      let p = {}, imgs = [], vars = [], inv = {}, tx = [];
      if (id) {
        [p] = await DB.list('products', { filters: [['id', 'eq', id]] });
        imgs = await DB.list('product_images', { filters: [['product_id', 'eq', id]], order: 'sort_order' });
        vars = await DB.list('product_variants', { filters: [['product_id', 'eq', id]], order: 'created_at' });
        if (vars.length) { const iv = await DB.list('inventory', { filters: [['variant_id', 'in', vars.map(v => v.id)]] }); inv = Object.fromEntries(iv.map(i => [i.variant_id, i]));
          tx = await DB.list('inventory_transactions', { filters: [['variant_id', 'in', vars.map(v => v.id)]], order: 'created_at', ascending: false, limit: 40 }); }
      }
      const m = modal(h`<h3>${id ? 'Edit product' : 'Add product'}</h3><form id="pf2">
        <div class="grid2"><div class="field"><label for="p_name">Product name *</label><input id="p_name" value="${p.name || ''}" required></div>
        <div class="field"><label for="p_sku">SKU * (unique)</label><div class="row" style="flex-wrap:nowrap"><input id="p_sku" value="${p.sku || ''}" required ${id ? 'disabled' : ''}>${id ? '' : h`<button type="button" class="btn ghost sm" id="sugsku">Suggest</button>`}</div></div></div>
        <div class="grid3"><div class="field"><label for="p_cat">Category / subcategory *</label><select id="p_cat" required><option value="">Choose…</option>${cats.map(c => h`<option value="${c.id}" ${c.id === p.category_id ? 'selected' : ''}>${c.name}</option>`)}</select></div>
        <div class="field"><label for="p_status">Status</label><select id="p_status">${['draft', 'published', 'archived'].map(s => h`<option value="${s}" ${s === (p.status || 'draft') ? 'selected' : ''}>${label(s)}</option>`)}</select><div class="small muted">Only "Published" products appear on the website.</div></div>
        <div class="field"><label for="p_mat">Material</label><select id="p_mat"><option value="">None</option>${mats.map(x => h`<option value="${x.id}" ${x.id === p.material_id ? 'selected' : ''}>${x.name}</option>`)}</select></div></div>
        <div class="grid3"><div class="field"><label for="p_price">Selling price (INR) *</label><input id="p_price" type="number" step="0.01" min="0" value="${p.price ?? ''}" required></div><div class="field"><label for="p_disc">Discount price (optional)</label><input id="p_disc" type="number" step="0.01" min="0" value="${p.discount_price ?? ''}"></div>
        <div class="field"><label for="p_weave">Weaving type</label><select id="p_weave">${[['handloom', 'Handloom'], ['powerloom', 'Powerloom'], ['not_applicable', 'Not applicable']].map(o => h`<option value="${o[0]}" ${o[0] === (p.weaving_type || 'not_applicable') ? 'selected' : ''}>${o[1]}</option>`)}</select></div></div>
        <div class="grid3"><div class="field"><label for="p_col">Colour name</label><input id="p_col" list="clist" value="${p.colour_name || ''}"><datalist id="clist">${colours.map(c => h`<option value="${c.name}">`)}</datalist></div><div class="field"><label for="p_hex">Colour swatch</label><input id="p_hex" type="color" value="${p.colour_hex || '#800000'}"></div><div class="field"><label for="p_shade">Shade (for example light, deep)</label><input id="p_shade" value="${p.shade || ''}"></div></div>
        <div class="field"><label for="p_desc">Description</label><textarea id="p_desc">${p.description || ''}</textarea></div>
        <div class="grid2"><div class="field"><label for="p_spec">Specifications</label><textarea id="p_spec">${p.specifications || ''}</textarea></div><div class="field"><label for="p_care">Care instructions</label><textarea id="p_care">${p.care_instructions || ''}</textarea></div></div>
        <div class="field"><label for="p_ship">Shipping information</label><textarea id="p_ship">${p.shipping_info || ''}</textarea></div>
        <div class="panel" style="margin-bottom:16px"><label class="check"><input type="checkbox" id="p_dye" ${p.natural_dye ? 'checked' : ''}> Natural-dyed product</label><div class="field" style="margin-top:8px"><label for="p_dyei">Natural dye information</label><textarea id="p_dyei">${p.natural_dye_info || ''}</textarea></div></div>
        <div class="panel" style="margin-bottom:16px"><label class="check"><input type="checkbox" id="p_hm" ${p.handloom_verified ? 'checked' : ''}> Handloom Mark eligible and VERIFIED</label><div class="small muted">Tick only after you have verified this product is a genuine handloom product eligible for the mark. It only works when weaving type is Handloom, and is never customer-selectable.</div></div>
        <label class="check" style="margin-bottom:16px"><input type="checkbox" id="p_feat" ${p.featured ? 'checked' : ''}> Feature on the homepage</label>
        ${id ? '' : h`<div class="field" style="max-width:260px"><label for="p_open">Opening stock (number of pieces)</label><input id="p_open" type="number" min="0" value="0"></div>`}
        <p class="err form-msg" role="alert"></p><div class="row"><button class="btn">${id ? 'Save changes' : 'Create product'}</button>${id && p.status !== 'archived' ? h`<button type="button" class="btn ghost" id="arch">Archive product</button>` : ''}</div></form>
        ${id ? h`<hr class="rule" style="margin:26px 0"><h3>Photographs</h3><p class="small muted">Pictures are resized automatically. The first picture is the main one.</p><div class="imgrow" id="imgs"></div><input type="file" id="pimg" accept="image/jpeg,image/png,image/webp" multiple>
          <hr class="rule" style="margin:26px 0"><h3>Sizes and variants</h3><p class="small muted">Each variant has its own stock. Change stock in the Inventory section.</p><div class="tablewrap"><table class="table"><thead><tr><th>SKU</th><th>Size / option</th><th>Price override</th><th>On hand</th><th>Reserved</th><th>Active</th></tr></thead><tbody>${vars.map(v => h`<tr><td>${v.sku}</td><td>${v.size || ''}</td><td>${v.price_override ?? ''}</td><td>${inv[v.id]?.on_hand ?? 0}</td><td>${inv[v.id]?.reserved ?? 0}</td><td>${v.is_active ? 'Yes' : 'No'} <button class="btn ghost sm" data-tg="${v.id}" data-on="${v.is_active}">${v.is_active ? 'Hide' : 'Show'}</button></td></tr>`)}</tbody></table></div>
          <form id="vf" class="row" style="margin-top:10px"><input id="v_size" placeholder="New size, e.g. M" required style="max-width:150px"><input id="v_sku" placeholder="SKU (auto)" style="max-width:190px"><input id="v_price" type="number" step="0.01" placeholder="Price override" style="max-width:150px"><input id="v_open" type="number" min="0" placeholder="Opening stock" style="max-width:140px"><button class="btn ghost sm">Add variant</button></form>
          <hr class="rule" style="margin:26px 0"><h3>Stock history</h3>${tx.length ? h`<div class="tablewrap"><table class="table"><thead><tr><th>When</th><th>SKU</th><th>What</th><th>Before</th><th>Change</th><th>After</th><th>Reason</th></tr></thead><tbody>${tx.map(t => h`<tr><td>${fmtDate(t.created_at)}</td><td>${t.sku}</td><td>${label(t.kind)} (${t.bucket})</td><td>${t.prev_quantity}</td><td>${t.change > 0 ? '+' : ''}${t.change}</td><td>${t.new_quantity}</td><td>${t.reason || ''}</td></tr>`)}</tbody></table></div>` : h`<p class="muted">No stock changes yet.</p>`}` : ''}`, { wide: true });
      const E = sel => $(sel, m.el);
      E('#p_col').addEventListener('change', () => { const c = colours.find(x => x.name.toLowerCase() === E('#p_col').value.trim().toLowerCase()); if (c) E('#p_hex').value = c.hex; });
      const sug = E('#sugsku'); if (sug) sug.onclick = async () => { const cat = cats.find(c => c.id === E('#p_cat').value); const pre = 'NW-' + (SKU_PREFIX[cat?.slug] || 'XX') + '-'; try { const r = await DB.list('products', { select: 'sku', filters: [['sku', 'ilike', pre + '%']], order: 'sku', ascending: false, limit: 1 }); const n = r.length ? (parseInt(r[0].sku.slice(pre.length)) || 0) + 1 : 1; E('#p_sku').value = pre + String(n).padStart(3, '0'); } catch (x) { err(x); } };
      E('#pf2').onsubmit = async ev => {
        ev.preventDefault(); const b = E('#pf2 .btn'), e = E('.form-msg');
        try {
          busy(b, true); const weave = E('#p_weave').value, hm = E('#p_hm').checked; if (hm && weave !== 'handloom') throw new Error('The Handloom Mark can only be set on products with weaving type "Handloom".');
          const price = num(E('#p_price').value), disc = num(E('#p_disc').value); if (disc != null && disc >= price) throw new Error('Discount price must be lower than the selling price.');
          const sku = E('#p_sku').value.trim().toUpperCase(); if (!/^[A-Z0-9._-]{3,40}$/.test(sku)) throw new Error('SKU may use letters, numbers, dots, dashes and underscores (3 to 40 characters).');
          const row = { name: E('#p_name').value.trim(), category_id: E('#p_cat').value || null, status: E('#p_status').value, material_id: E('#p_mat').value || null, price, discount_price: disc, weaving_type: weave, colour_name: E('#p_col').value.trim() || null, colour_hex: E('#p_hex').value, shade: E('#p_shade').value.trim() || null, description: E('#p_desc').value.trim() || null, specifications: E('#p_spec').value.trim() || null, care_instructions: E('#p_care').value.trim() || null, shipping_info: E('#p_ship').value.trim() || null, natural_dye: E('#p_dye').checked, natural_dye_info: E('#p_dyei').value.trim() || null, handloom_verified: hm, featured: E('#p_feat').checked };
          if (!row.name || !row.category_id) throw new Error('Please enter a name and choose a category.');
          if (id) { await DB.update('products', id, row); toast('Product saved.', 'good'); m.close(); MODS.products(box); }
          else { row.sku = sku; row.slug = slugify(row.name) + '-' + sku.toLowerCase().replace(/[^a-z0-9]/g, ''); const created = await DB.insert('products', row); const open = parseInt(E('#p_open').value) || 0;
            if (open > 0) { const [v] = await DB.list('product_variants', { filters: [['product_id', 'eq', created.id]] }); await DB.rpc('admin_adjust_stock', { p_variant: v.id, p_action: 'add', p_qty: open, p_reason: 'Opening stock' }); }
            toast('Product created. Now add photographs.', 'good'); m.close(); productForm(created.id); }
        } catch (x) { e.textContent = x.message; busy(b, false); }
      };
      const ar = E('#arch'); if (ar) ar.onclick = async () => { if (await confirmBox('Archive this product? It disappears from the website but its history is kept.', 'Archive')) { try { await DB.update('products', id, { status: 'archived', featured: false }); m.close(); MODS.products(box); } catch (x) { err(x); } } };
      if (!id) return;
      const drawImgs = () => { E('#imgs').innerHTML = imgs.map((i, n) => `<figure><img src="${esc(i.url)}" alt=""><figcaption><button type="button" data-u="${n}" aria-label="Move earlier">←</button><button type="button" data-d="${n}" aria-label="Move later">→</button><button type="button" data-x="${n}" aria-label="Delete picture">✕</button></figcaption></figure>`).join('') || '<p class="muted small">No photographs yet.</p>'; };
      drawImgs();
      E('#imgs').onclick = async ev => {
        const b = ev.target.closest('button'); if (!b) return;
        try {
          if (b.dataset.x != null) { const i = imgs[+b.dataset.x]; if (!await confirmBox('Delete this picture?', 'Delete')) return; await DB.remove('product_images', i.id); const path = i.url.split('/product-images/')[1]; if (path) await DB.removeFile('product-images', decodeURIComponent(path)).catch(() => {}); imgs.splice(+b.dataset.x, 1); }
          else { const n = +(b.dataset.u ?? b.dataset.d), t = b.dataset.u != null ? n - 1 : n + 1; if (t < 0 || t >= imgs.length) return; [imgs[n], imgs[t]] = [imgs[t], imgs[n]]; for (let k = 0; k < imgs.length; k++) { imgs[k].sort_order = k; await DB.update('product_images', imgs[k].id, { sort_order: k }); } }
          drawImgs();
        } catch (x) { err(x); }
      };
      E('#pimg').onchange = async ev => {
        const files = [...ev.target.files]; if (!files.length) return;
        try { for (const f of files) { toast('Uploading ' + f.name + '…'); const c = await compress(f); const ext = c.type === 'image/webp' ? 'webp' : c.type === 'image/png' ? 'png' : 'jpg';
            const url = await DB.uploadPublic('product-images', `${id}/${crypto.randomUUID()}.${ext}`, c); const row = await DB.insert('product_images', { product_id: id, url, alt: p.name, sort_order: imgs.length }); imgs.push(row); drawImgs(); }
          toast('Photographs added.', 'good'); } catch (x) { err(x); } finally { ev.target.value = ''; }
      };
      $$('[data-tg]', m.el).forEach(b => b.onclick = async () => { try { await DB.update('product_variants', b.dataset.tg, { is_active: b.dataset.on !== 'true' }); m.close(); productForm(id); } catch (x) { err(x); } });
      E('#vf').onsubmit = async ev => { ev.preventDefault(); try { const size = E('#v_size').value.trim(); const vsku = (E('#v_sku').value.trim() || p.sku + '-' + size.toUpperCase().replace(/[^A-Z0-9]/g, '')).toUpperCase(); const v = await DB.insert('product_variants', { product_id: id, sku: vsku, size, price_override: num(E('#v_price').value) }); const o = parseInt(E('#v_open').value) || 0; if (o > 0) await DB.rpc('admin_adjust_stock', { p_variant: v.id, p_action: 'add', p_qty: o, p_reason: 'Opening stock' }); toast('Variant added.', 'good'); m.close(); productForm(id); } catch (x) { err(x); } };
    }
  };

  /* ---------------- inventory ---------------- */
  MODS.inventory = async box => {
    const [rows, cats, mats, tx] = await Promise.all([
      DB.list('inventory', { select: '*, product_variants(id,sku,size,products(id,name,category_id,material_id,colour_name,status))', limit: 5000 }),
      DB.list('product_categories', { select: 'id,name', order: 'name' }), DB.list('materials', { select: 'id,name', order: 'name' }),
      DB.list('inventory_transactions', { order: 'created_at', ascending: false, limit: 15 })]);
    const items = rows.map(r => ({ ...r, v: r.product_variants, p: r.product_variants?.products, avail: r.on_hand - r.reserved })).filter(r => r.p);
    const sum = k => items.reduce((n, i) => n + i[k], 0), prodCount = new Set(items.map(i => i.p.id)).size;
    const lowN = items.filter(i => i.avail > 0 && i.avail <= i.low_threshold).length, outN = items.filter(i => i.avail <= 0).length;
    const st = (n, l) => h`<div class="stat"><b>${n}</b><span>${l}</span></div>`;
    box.innerHTML = h`<div class="row" style="justify-content:space-between"><h2>Inventory</h2><button class="btn ghost sm" id="expi">Export CSV</button></div>
      <div class="cards">${st(prodCount, 'Total products')}${st(sum('on_hand'), 'Total stock')}${st(items.reduce((n, i) => n + i.avail, 0), 'Available')}${st(sum('reserved'), 'Reserved')}${st(sum('sold'), 'Sold')}${st(sum('damaged'), 'Damaged')}${st(sum('returned'), 'Returned')}${st(lowN, 'Low stock')}${st(outN, 'Out of stock')}</div>
      <div class="toolbar"><input id="is" type="search" placeholder="Search SKU or product" aria-label="Search"><select id="ic" aria-label="Category"><option value="">All categories</option>${cats.map(c => h`<option value="${c.id}">${c.name}</option>`)}</select><select id="im" aria-label="Material"><option value="">All materials</option>${mats.map(c => h`<option value="${c.id}">${c.name}</option>`)}</select><input id="icol" placeholder="Colour" aria-label="Colour" style="min-width:110px"><select id="ist" aria-label="Stock status"><option value="">All stock</option><option value="in">In stock</option><option value="low">Low stock</option><option value="out">Out of stock</option></select></div>
      <div id="il"></div><h3 style="margin-top:30px">Recent stock changes</h3>${tx.length ? h`<div class="tablewrap"><table class="table"><thead><tr><th>When</th><th>SKU</th><th>What</th><th>Change</th><th>New</th><th>Reason</th></tr></thead><tbody>${tx.map(t => h`<tr><td>${fmtDate(t.created_at)}</td><td>${t.sku}</td><td>${label(t.kind)} (${t.bucket})</td><td>${t.change > 0 ? '+' : ''}${t.change}</td><td>${t.new_quantity}</td><td>${t.reason || ''}</td></tr>`)}</tbody></table></div>` : h`<p class="muted">No changes yet.</p>`}`.s;
    const draw = () => {
      const t = $('#is', box).value.toLowerCase(), c = $('#ic', box).value, mt = $('#im', box).value, col = $('#icol', box).value.toLowerCase(), s = $('#ist', box).value;
      const l = items.filter(i => (!t || i.v.sku.toLowerCase().includes(t) || i.p.name.toLowerCase().includes(t)) && (!c || i.p.category_id === c) && (!mt || i.p.material_id === mt) && (!col || (i.p.colour_name || '').toLowerCase().includes(col)) && (!s || (s === 'in' ? i.avail > i.low_threshold : s === 'low' ? i.avail > 0 && i.avail <= i.low_threshold : i.avail <= 0)));
      $('#il', box).innerHTML = h`<div class="tablewrap"><table class="table"><thead><tr><th>SKU</th><th>Product</th><th>Size</th><th>On hand</th><th>Reserved</th><th>Available</th><th>Sold</th><th>Alert at</th><th></th></tr></thead><tbody>${l.length ? l.map(i => h`<tr><td>${i.v.sku}</td><td>${i.p.name}${i.p.status !== 'published' ? h` <span class="status">${label(i.p.status)}</span>` : ''}</td><td>${i.v.size || ''}</td><td>${i.on_hand}</td><td>${i.reserved}</td><td><strong class="${i.avail <= 0 ? 'err' : ''}">${i.avail}</strong></td><td>${i.sold}</td><td>${i.low_threshold}</td><td><button class="btn ghost sm" data-a="${i.variant_id}">Update</button></td></tr>`) : h`<tr><td colspan="9" class="muted">Nothing matches.</td></tr>`}</tbody></table></div>`.s;
      $$('[data-a]', box).forEach(b => b.onclick = () => adjust(items.find(i => i.variant_id === b.dataset.a)));
    };
    ['input', 'change'].forEach(ev => ['is', 'ic', 'im', 'icol', 'ist'].forEach(i => $('#' + i, box).addEventListener(ev, draw))); draw();
    $('#expi', box).onclick = () => csvDownload('inventory', items.map(i => ({ sku: i.v.sku, product: i.p.name, size: i.v.size, on_hand: i.on_hand, reserved: i.reserved, available: i.avail, sold: i.sold, damaged: i.damaged, returned: i.returned, low_threshold: i.low_threshold })));
    function adjust(i) {
      const m = modal(h`<h3>${i.p.name} <small class="muted">${i.v.sku}${i.v.size ? ' · ' + i.v.size : ''}</small></h3><p>On hand <strong>${i.on_hand}</strong> · Reserved <strong>${i.reserved}</strong> · Available <strong>${i.avail}</strong></p>
        <form id="af"><div class="grid3"><div class="field"><label for="a_act">What happened?</label><select id="a_act"><option value="add">Add stock</option><option value="reduce">Reduce stock</option><option value="damaged">Record damaged</option><option value="returned">Record returned</option><option value="correction">Stock correction (set exact count)</option></select></div><div class="field"><label for="a_q">Quantity</label><input id="a_q" type="number" min="0" required></div><div class="field"><label for="a_r">Reason</label><input id="a_r" placeholder="For example, new delivery" required></div></div><p class="small muted">Stock reserved by orders is released automatically when an order is cancelled, and deducted once when it is shipped.</p><p class="err form-msg" role="alert"></p><button class="btn">Save change</button></form>
        <hr class="rule" style="margin:20px 0"><form id="tf" class="row"><label for="a_t">Low-stock alert at</label><input id="a_t" type="number" min="0" value="${i.low_threshold}" style="max-width:100px"><button class="btn ghost sm">Save alert level</button></form>`);
      $('#af', m.el).onsubmit = async ev => { ev.preventDefault(); const b = $('button', ev.target); try { busy(b, true); await DB.rpc('admin_adjust_stock', { p_variant: i.variant_id, p_action: $('#a_act', m.el).value, p_qty: parseInt($('#a_q', m.el).value), p_reason: $('#a_r', m.el).value }); m.close(); toast('Stock updated.', 'good'); MODS.inventory(box); } catch (x) { $('.form-msg', m.el).textContent = x.message; busy(b, false); } };
      $('#tf', m.el).onsubmit = async ev => { ev.preventDefault(); try { await DB.rpc('admin_set_threshold', { p_variant: i.variant_id, p_threshold: parseInt($('#a_t', m.el).value) }); m.close(); MODS.inventory(box); } catch (x) { err(x); } };
    }
  };

  /* ---------------- orders ---------------- */
  MODS.orders = async (box, q) => {
    const rows = await DB.list('orders', { order: 'created_at', ascending: false, limit: 1000 });
    box.innerHTML = h`<div class="row" style="justify-content:space-between"><h2>Orders</h2><button class="btn ghost sm" id="expo">Export CSV</button></div>
      <div class="toolbar"><input id="os" type="search" placeholder="Search order no, name, mobile" aria-label="Search"><select id="ost" aria-label="Status"><option value="">All statuses</option>${ORDER_STATUSES.map(s => h`<option value="${s}">${NW.stageName(s)}</option>`)}</select><select id="op" aria-label="Payment"><option value="">Any payment</option>${['pending', 'paid', 'failed', 'refunded'].map(s => h`<option value="${s}">${label(s)}</option>`)}</select></div><div id="ol"></div>`.s;
    const draw = () => { const t = $('#os', box).value.toLowerCase(), s = $('#ost', box).value, p = $('#op', box).value;
      const l = rows.filter(o => (!t || [o.order_no, o.customer_name, o.customer_mobile, o.customer_email].join(' ').toLowerCase().includes(t)) && (!s || o.status === s) && (!p || o.payment_status === p));
      $('#ol', box).innerHTML = h`<div class="tablewrap"><table class="table"><thead><tr><th>Order</th><th>Date</th><th>Customer</th><th>Status</th><th>Payment</th><th>Total</th><th></th></tr></thead><tbody>${l.length ? l.map(o => h`<tr><td><strong>${o.order_no}</strong></td><td>${fmtDate(o.created_at)}</td><td>${o.customer_name || ''}<div class="small muted">${o.customer_mobile || ''}</div></td><td><span class="status ${o.status === 'cancelled' ? 'bad' : o.status === 'delivered' ? 'good' : 'warn'}">${NW.stageName(o.status)}</span></td><td>${label(o.payment_status)}</td><td>${money(o.total)}</td><td><button class="btn ghost sm" data-o="${o.id}">Manage</button></td></tr>`) : h`<tr><td colspan="7" class="muted">No orders yet.</td></tr>`}</tbody></table></div>`.s;
      $$('[data-o]', box).forEach(b => b.onclick = () => manage(b.dataset.o)); };
    ['input', 'change'].forEach(ev => ['os', 'ost', 'op'].forEach(i => $('#' + i, box).addEventListener(ev, draw))); draw();
    $('#expo', box).onclick = () => csvDownload('orders', rows);
    if (q && q.open) manage(q.open);
    async function manage(id) {
      const [[o], items, hist, notes, pack, ship] = await Promise.all([DB.list('orders', { filters: [['id', 'eq', id]] }), DB.list('order_items', { filters: [['order_id', 'eq', id]] }), DB.list('order_status_history', { filters: [['order_id', 'eq', id]], order: 'created_at', ascending: false }), DB.list('internal_notes', { filters: [['entity', 'eq', 'order'], ['entity_id', 'eq', id]], order: 'created_at', ascending: false }), DB.list('packaging_records', { filters: [['order_id', 'eq', id]] }), DB.list('shipping_records', { filters: [['order_id', 'eq', id]] })]);
      const m = modal(h`<h3>Order ${o.order_no} <span class="status">${NW.stageName(o.status)}</span></h3>
        <div class="split"><div><p><strong>${o.customer_name || ''}</strong><br>${o.customer_mobile || ''}<br>${o.customer_email || ''}</p><p class="small">${o.ship_line1 ? [o.ship_line1, o.ship_line2, o.ship_city, o.ship_state, o.ship_pincode, o.ship_country].filter(Boolean).join(', ') : 'No delivery address on file.'}</p>
          <table class="table"><tbody>${items.map(i => h`<tr><td>${i.name}<div class="small muted">${i.sku || ''} ${i.size || ''}</div></td><td>× ${i.qty}</td><td>${money(i.line_total)}</td></tr>`)}</tbody></table>
          <p>Subtotal ${money(o.subtotal)} · Discount ${money(o.discount_total)}${o.discount_code ? ' (' + o.discount_code + ')' : ''} · Shipping ${money(o.shipping_total)}<br><strong>Total ${money(o.total)}</strong></p>
          <p class="small">Stock: ${o.stock_deducted ? 'deducted (shipped)' : o.stock_released ? 'released' : o.stock_reserved ? 'reserved' : 'not tracked'}</p>
          <h4>Payment: ${label(o.payment_status)}</h4><form id="pay" class="row"><select id="pay_s" aria-label="Payment status">${['pending', 'paid', 'failed', 'refunded'].map(s => h`<option value="${s}" ${s === o.payment_status ? 'selected' : ''}>${label(s)}</option>`)}</select><input id="pay_n" placeholder="Note, e.g. UPI ref (private)" style="max-width:230px"><button class="btn ghost sm">Update payment</button></form><p class="small muted">Mark "Paid" only when you have really received the money.</p></div>
        <div><h4>Update progress</h4><form id="st"><div class="field"><label for="st_s">New stage</label><select id="st_s">${ORDER_STATUSES.map(s => h`<option value="${s}" ${s === o.status ? 'selected' : ''}>${NW.stageName(s)}</option>`)}</select></div><div class="field"><label for="st_m">Message</label><textarea id="st_m" placeholder="Written for the customer if 'visible' is ticked"></textarea></div><label class="check"><input type="checkbox" id="st_v" checked> Visible to the customer (untick for a private note)</label><div class="field" style="margin-top:10px"><label for="st_p">Progress photograph (optional)</label><input type="file" id="st_p" accept="image/jpeg,image/png,image/webp"></div><p class="err form-msg" role="alert"></p><button class="btn">Save update</button></form></div></div>
        <h4>Packaging</h4><p class="small">${pack.length ? pack.map(x => label(x.packaging_type) + ': ' + label(x.status)).join('; ') : 'No packaging record.'} <a href="#/admin/packaging">Open Packaging</a> · Shipping: ${ship.length ? ship.map(x => (x.courier || '') + ' ' + (x.tracking_no || '')).join('; ') : 'none'} <a href="#/admin/shipping">Open Shipping</a></p>
        <h4>Private notes</h4><form id="nf" class="row" style="flex-wrap:nowrap"><input id="nf_t" placeholder="Add a private note (customers never see these)"><button class="btn ghost sm">Add</button></form>${notes.map(n => h`<p class="small" style="margin:6px 0">${fmtDate(n.created_at)}: ${n.note}</p>`)}
        <h4>History</h4>${hist.map(x => h`<p class="small" style="margin:4px 0">${fmtDate(x.created_at)} · <strong>${NW.stageName(x.status)}</strong> ${x.is_public ? '' : '(private) '}${x.message || ''}</p>`)}`, { wide: true });
      $('#st', m.el).onsubmit = async ev => { ev.preventDefault(); const b = $('button', ev.target), e = $('.form-msg', ev.target);
        try { busy(b, true); let photo = null; const f = $('#st_p', m.el).files[0]; if (f) photo = await DB.uploadPublic('production-photos', id + '/' + crypto.randomUUID() + '.' + ({ 'image/png': 'png', 'image/webp': 'webp' }[f.type] || 'jpg'), await compress(f));
          await DB.rpc('admin_update_order', { p_order: id, p_status: $('#st_s', m.el).value, p_message: $('#st_m', m.el).value, p_public: $('#st_v', m.el).checked, p_photo: photo }); m.close(); toast('Order updated.', 'good'); MODS.orders(box); } catch (x) { e.textContent = x.message; busy(b, false); } };
      $('#pay', m.el).onsubmit = async ev => { ev.preventDefault(); try { await DB.rpc('admin_set_payment', { p_order: id, p_status: $('#pay_s', m.el).value, p_note: $('#pay_n', m.el).value }); m.close(); toast('Payment status saved.', 'good'); MODS.orders(box); } catch (x) { err(x); } };
      $('#nf', m.el).onsubmit = async ev => { ev.preventDefault(); const t = $('#nf_t', m.el).value.trim(); if (!t) return; try { await DB.insert('internal_notes', { entity: 'order', entity_id: id, note: t, admin_id: S.user.id }); m.close(); manage(id); } catch (x) { err(x); } };
    }
  };

  /* ---------------- enquiries (custom saree and natural dye) ---------------- */
  async function enquiryModule(box, table, title, statuses, convertible) {
    const rows = await DB.list(table, { order: 'created_at', ascending: false, limit: 1000 });
    box.innerHTML = h`<div class="row" style="justify-content:space-between"><h2>${title}</h2><button class="btn ghost sm" id="exe">Export CSV</button></div><div class="tablewrap"><table class="table"><thead><tr><th>ID</th><th>Date</th><th>Customer</th><th>Details</th><th>Status</th><th>Quote</th><th></th></tr></thead><tbody>${rows.length ? rows.map((r, i) => h`<tr><td><strong>${r.enquiry_code}</strong></td><td>${fmtDate(r.created_at)}</td><td>${r.name}<div class="small muted">${r.mobile}</div></td><td class="small">${convertible ? `${r.material || ''} · ${r.colour_name || ''} · ${r.design || ''} · ${label(r.weaving)} × ${r.quantity}` : `${r.preferred_colour || ''} ${r.custom_shade || ''}`}</td><td><span class="status warn">${label(r.status)}</span></td><td>${r.quotation_amount ? money(r.quotation_amount) : ''}</td><td><button class="btn ghost sm" data-i="${i}">Review</button></td></tr>`) : h`<tr><td colspan="7" class="muted">No enquiries yet.</td></tr>`}</tbody></table></div>`.s;
    $('#exe', box).onclick = () => csvDownload(table, rows.map(r => ({ ...r, reference_paths: (r.reference_paths || []).join(' | ') })));
    $$('[data-i]', box).forEach(b => b.onclick = () => open(rows[+b.dataset.i]));
    async function open(r) {
      const notes = await DB.list('internal_notes', { filters: [['entity', 'eq', table], ['entity_id', 'eq', r.id]], order: 'created_at', ascending: false });
      const urls = []; for (const p of r.reference_paths || []) { try { urls.push(await DB.signedUrl('reference-uploads', p)); } catch (e) { /* skip */ } }
      const fields = convertible ? [['Material', r.material], ['Colour', `${r.colour_name || ''} ${r.colour_hex || ''}`], ['Custom colour request', r.custom_colour_request], ['Design', r.design], ['Zari', r.zari], ['Natural dye', r.natural_dye ? 'Yes' : 'No'], ['Imprinting / extras', r.imprinting], ['Weaving', label(r.weaving)], ['Quantity', r.quantity], ['Customer notes', r.notes]] : [['Source', label(r.source)], ['Preferred colour', r.preferred_colour], ['Custom shade', r.custom_shade], ['Message', r.message]];
      const m = modal(h`<h3>${r.enquiry_code}</h3><p><strong>${r.name}</strong> · ${r.mobile} · ${r.email}</p>
        <dl class="specs">${fields.filter(f => f[1]).map(f => h`<dt>${f[0]}</dt><dd>${f[1]}</dd>`)}</dl>${urls.length ? h`<p class="small">Reference pictures (links expire in 10 minutes):</p><div class="imgrow">${urls.map(u => h`<a href="${u}" target="_blank" rel="noopener"><img src="${u}" alt="Reference" style="width:110px;height:110px;object-fit:cover"></a>`)}</div>` : ''}
        <form id="ef"><div class="grid3"><div class="field"><label for="e_s">Status</label><select id="e_s">${statuses.map(s => h`<option value="${s}" ${s === r.status ? 'selected' : ''}>${label(s)}</option>`)}</select></div><div class="field"><label for="e_a">Quotation (INR, total)</label><input id="e_a" type="number" step="0.01" min="0" value="${r.quotation_amount ?? ''}"></div></div><div class="field"><label for="e_n">Quotation note (the customer sees this)</label><textarea id="e_n">${r.quotation_note || ''}</textarea></div><p class="err form-msg" role="alert"></p><div class="row"><button class="btn">Save</button>${convertible && r.status === 'accepted' ? h`<button type="button" class="btn gold" id="conv">Convert to order</button>` : ''}</div></form>
        <h4 style="margin-top:20px">Private notes</h4><form id="en" class="row" style="flex-wrap:nowrap"><input id="en_t" placeholder="Add a private note"><button class="btn ghost sm">Add</button></form>${notes.map(n => h`<p class="small" style="margin:6px 0">${fmtDate(n.created_at)}: ${n.note}</p>`)}`, { wide: true });
      $('#ef', m.el).onsubmit = async ev => { ev.preventDefault(); const b = $('button', ev.target), e = $('.form-msg', ev.target); try { busy(b, true); await DB.update(table, r.id, { status: $('#e_s', m.el).value, quotation_amount: num($('#e_a', m.el).value), quotation_note: $('#e_n', m.el).value.trim() || null }); m.close(); toast('Saved.', 'good'); enquiryModule(box, table, title, statuses, convertible); } catch (x) { e.textContent = x.message; busy(b, false); } };
      const cv = $('#conv', m.el); if (cv) cv.onclick = async () => { try { const oid = await DB.rpc('admin_convert_enquiry', { p_enquiry: r.id }); m.close(); toast('Order created.', 'good'); go('/admin/orders?open=' + oid); } catch (x) { $('.form-msg', m.el).textContent = x.message; } };
      $('#en', m.el).onsubmit = async ev => { ev.preventDefault(); const t = $('#en_t', m.el).value.trim(); if (!t) return; try { await DB.insert('internal_notes', { entity: table, entity_id: r.id, note: t, admin_id: S.user.id }); m.close(); open(r); } catch (x) { err(x); } };
    }
  }
  MODS.enquiries = box => enquiryModule(box, 'custom_saree_enquiries', 'Custom Saree Enquiries', ['new', 'in_review', 'quoted', 'accepted', 'rejected', 'converted'], true);
  MODS.dye = box => enquiryModule(box, 'natural_dye_enquiries', 'Natural Dye Enquiries', ['new', 'in_review', 'quoted', 'accepted', 'rejected', 'closed'], false);

  /* ---------------- analytics ---------------- */
  MODS.analytics = async box => {
    const [orders, items, prods, mats, ce, prod, tx] = await Promise.all([
      DB.list('orders', { select: 'id,status,payment_status,total,created_at,order_type', limit: 5000 }), DB.list('order_items', { select: 'order_id,product_id,name,qty,line_total', limit: 20000 }),
      DB.list('products', { select: 'id,name,material_id,colour_name,status,created_at', limit: 5000 }), DB.list('materials', { select: 'id,name' }),
      DB.list('custom_saree_enquiries', { select: 'status,material,colour_name,created_at', limit: 5000 }), DB.list('production_assignments', { select: 'artisan_id,status,expected_date', limit: 5000 }),
      DB.list('inventory_transactions', { select: 'kind,change,created_at', order: 'created_at', ascending: false, limit: 3000 })]);
    const artisans = await DB.list('artisans', { select: 'id,name' }).catch(() => []);
    const counted = o => o.payment_status === 'paid' && o.status !== 'cancelled';           // cancelled and unpaid orders never count as revenue
    const good = new Set(orders.filter(counted).map(o => o.id));
    const byDay = {}, byMonth = {}; for (const o of orders.filter(counted)) { const d = day(o.created_at); byDay[d] = (byDay[d] || 0) + Number(o.total); const mo = d.slice(0, 7); byMonth[mo] = (byMonth[mo] || 0) + Number(o.total); }
    const days = [...Array(30)].map((_, i) => day(new Date(Date.now() - (29 - i) * 864e5))), months = [...Array(12)].map((_, i) => { const d = new Date(); d.setMonth(d.getMonth() - (11 - i), 1); return day(d).slice(0, 7); });
    const bars = (keys, map) => { const mx = Math.max(1, ...keys.map(k => map[k] || 0)); return h`<div class="bars">${keys.map(k => h`<div style="height:${Math.max(2, (map[k] || 0) / mx * 100)}%" data-tip="${k}: ${money(map[k] || 0)}"></div>`)}</div>`; };
    const tally = (arr, f) => { const m = {}; for (const x of arr) { const k = f(x); if (k) m[k] = (m[k] || 0) + (x.qty || 1); } return Object.entries(m).sort((a, b) => b[1] - a[1]).slice(0, 8); };
    const hb = list => { const mx = Math.max(1, ...list.map(x => x[1])); return list.length ? h`${list.map(x => h`<div class="hbar"><i style="width:${x[1] / mx * 160}px"></i><span>${x[0]} (${x[1]})</span></div>`)}` : h`<p class="muted small">No data yet.</p>`; };
    const sold = items.filter(i => good.has(i.order_id)), pm = Object.fromEntries(prods.map(p => [p.id, p])), mm = Object.fromEntries(mats.map(m => [m.id, m.name]));
    const best = tally(sold, i => i.name), popMat = tally(sold, i => mm[pm[i.product_id]?.material_id]), popCol = tally(sold, i => pm[i.product_id]?.colour_name);
    const soldIds = new Set(sold.filter(i => orders.find(o => o.id === i.order_id && Date.now() - new Date(o.created_at) < 90 * 864e5)).map(i => i.product_id));
    const slow = prods.filter(p => p.status === 'published' && !soldIds.has(p.id) && Date.now() - new Date(p.created_at) > 90 * 864e5).slice(0, 10);
    const rev = [...good].reduce((n, id) => n + Number(orders.find(o => o.id === id).total), 0);
    const move = {}; for (const t of tx.filter(t => Date.now() - new Date(t.created_at) < 30 * 864e5)) move[label(t.kind)] = (move[label(t.kind)] || 0) + Math.abs(t.change);
    const an = Object.fromEntries(artisans.map(a => [a.id, a.name])), work = tally(prod.filter(p => p.status !== 'completed'), p => an[p.artisan_id]);
    const delayed = prod.filter(p => p.status === 'delayed' || (p.status !== 'completed' && p.expected_date && p.expected_date < day(new Date()))).length;
    const st = (n, l) => h`<div class="stat"><b>${n}</b><span>${l}</span></div>`;
    box.innerHTML = h`<h2>Analytics</h2><p class="small muted">Revenue counts only orders that are <strong>paid</strong> and <strong>not cancelled</strong>.</p>
      <div class="cards">${st(orders.length, 'Total orders')}${st(orders.filter(o => o.status !== 'cancelled').length, 'Confirmed (not cancelled)')}${st(orders.filter(o => o.status === 'cancelled').length, 'Cancelled')}${st(orders.filter(o => !['delivered', 'cancelled'].includes(o.status)).length, 'Outstanding')}${st(money(rev), 'Revenue')}${st(ce.length, 'Custom enquiries')}${st(delayed, 'Delayed production jobs')}</div>
      <h3>Daily sales, last 30 days</h3>${bars(days, byDay)}<h3 style="margin-top:26px">Monthly sales, last 12 months</h3>${bars(months, byMonth)}
      <div class="split" style="margin-top:26px"><div><h3>Best-selling products</h3>${hb(best)}<h3>Popular materials</h3>${hb(popMat)}<h3>Popular colours</h3>${hb(popCol)}</div>
      <div><h3>Stock movement, last 30 days</h3>${hb(Object.entries(move))}<h3>Custom enquiries by status</h3>${hb(tally(ce, c => label(c.status)))}<h3>Artisan workload (open jobs)</h3>${hb(work)}<h3>Slow-moving (no sales in 90 days)</h3>${slow.length ? h`<ul>${slow.map(p => h`<li>${p.name}</li>`)}</ul>` : h`<p class="muted small">None.</p>`}</div></div>
      <div class="row" style="margin-top:20px"><button class="btn ghost sm" id="x1">Export orders</button><button class="btn ghost sm" id="x2">Export custom enquiries</button><button class="btn ghost sm" id="x3">Export production</button></div>`.s;
    $('#x1', box).onclick = () => csvDownload('orders', orders); $('#x2', box).onclick = async () => csvDownload('custom-enquiries', (await DB.list('custom_saree_enquiries', { limit: 5000 })).map(r => ({ ...r, reference_paths: (r.reference_paths || []).join(' | ') }))); $('#x3', box).onclick = async () => csvDownload('production', await DB.list('production_assignments', { limit: 5000 }));
  };
})();
/* =====================================================================
   NOOLIZHAI WORKS  |  admin.js
   Admin area:  #/admin/login  and  #/admin/dashboard  (and the other modules).
   The buttons you see here depend on your role, but the REAL protection is in the database:
   every change is checked again by Supabase using the rules in supabase-schema.sql.
   ===================================================================== */
(() => {
  'use strict';
  const { S, h, raw, esc, $, $$, money, fmtDate, label, toast, modal, confirmBox, busy, route, render, go, slugify, biz, setMeta } = NW;

  /* ---------------- modules and roles ---------------- */
  const ANY = ['inventory_manager', 'order_manager', 'production_manager'];
  const MODULES = [
    ['dashboard', 'Dashboard', ANY], ['products', 'Products', ['inventory_manager']], ['categories', 'Categories', ['inventory_manager']],
    ['inventory', 'Inventory', ['inventory_manager']], ['orders', 'Orders', ['order_manager', 'production_manager']], ['customers', 'Customers', ['order_manager']],
    ['enquiries', 'Custom Saree Enquiries', ['order_manager']], ['dye', 'Natural Dye Enquiries', ['order_manager']],
    ['production', 'Production', ['production_manager']], ['artisans', 'Artisans', ['production_manager']], ['units', 'Weaving Units', ['production_manager']],
    ['packaging', 'Packaging', ['order_manager', 'production_manager']], ['provenance', 'Provenance', ['inventory_manager', 'production_manager']],
    ['shipping', 'Shipping', ['order_manager']], ['discounts', 'Discounts', ['order_manager']], ['options', 'Colours and Options', ['inventory_manager']],
    ['analytics', 'Analytics', ANY], ['notifications', 'Notifications', ANY], ['content', 'Website Content', ['inventory_manager']],
    ['pricing', 'Custom Saree Pricing', []], ['settings', 'Business Settings', []], ['staff', 'Staff and Roles', []], ['logs', 'Admin Activity Logs', []]
  ];
  const can = roles => S.roles.includes('super_admin') || roles.some(r => S.roles.includes(r));
  const ORDER_STATUSES = NW.STAGES.map(s => s[0]).concat('cancelled');

  /* ---------------- helpers ---------------- */
  const num = v => (v === '' || v == null ? null : Number(v));
  function csvDownload(name, rows) {
    if (!rows.length) return toast('Nothing to export.', 'bad');
    const cols = [...new Set(rows.flatMap(r => Object.keys(r)))];
    const cell = v => { if (v == null) return ''; v = typeof v === 'object' ? JSON.stringify(v) : String(v); if (/^[=+\-@\t\r]/.test(v)) v = "'" + v; return '"' + v.replace(/"/g, '""') + '"'; };
    const text = [cols.join(','), ...rows.map(r => cols.map(c => cell(r[c])).join(','))].join('\r\n');
    const a = document.createElement('a'); a.href = URL.createObjectURL(new Blob(['﻿' + text], { type: 'text/csv;charset=utf-8' }));
    a.download = name + '-' + new Date().toISOString().slice(0, 10) + '.csv'; document.body.appendChild(a); a.click(); a.remove();
  }
  const day = d => new Date(d).toLocaleDateString('en-CA', { timeZone: 'Asia/Kolkata' });
  const err = e => toast(e.message || String(e), 'bad');

  /* form builder */
  function formHtml(fields, v = {}) {
    return fields.map(f => {
      const val = v[f.k] ?? f.def ?? '', id = 'f_' + f.k, req = f.req ? 'required' : '', ro = f.ro ? 'disabled' : '';
      const help = f.help ? h`<div class="small muted">${f.help}</div>` : '';
      let inp;
      if (f.t === 'textarea') inp = h`<textarea id="${id}" ${raw(req)} ${raw(ro)}>${val}</textarea>`;
      else if (f.t === 'select') inp = h`<select id="${id}" ${raw(req)} ${raw(ro)}>${f.req ? '' : h`<option value="">None</option>`}${(f.opts || []).map(o => h`<option value="${o[0]}" ${String(o[0]) === String(val) ? 'selected' : ''}>${o[1]}</option>`)}</select>`;
      else if (f.t === 'checkbox') return h`<div class="field"><label class="check"><input type="checkbox" id="${id}" ${val === true || val === 'true' ? 'checked' : ''} ${raw(ro)}> ${f.l}</label>${help}</div>`;
      else inp = h`<input id="${id}" type="${f.t === 'number' ? 'number' : f.t === 'date' ? 'date' : f.t === 'color' ? 'color' : f.t === 'email' ? 'email' : 'text'}" ${f.t === 'number' ? raw('step="any"') : ''} value="${f.t === 'date' && val ? String(val).slice(0, 10) : val}" ${raw(req)} ${raw(ro)}>`;
      return h`<div class="field"><label for="${id}">${f.l}${f.req ? ' *' : ''}</label>${inp}${help}</div>`;
    });
  }
  function readForm(root, fields) {
    const o = {};
    for (const f of fields) {
      if (f.ro) continue; const el = $('#f_' + f.k, root); if (!el) continue;
      if (f.t === 'checkbox') o[f.k] = el.checked;
      else if (f.t === 'number') o[f.k] = num(el.value);
      else { const t = el.value.trim(); o[f.k] = t === '' && !f.req ? null : t; }
    }
    return o;
  }
  async function loadRefs(fields) {
    for (const f of fields) if (f.ref) { const rows = await DB.list(f.ref.table, { select: `${f.ref.value || 'id'},${f.ref.label}`, order: f.ref.label, limit: 1000 }); f.opts = rows.map(r => [r[f.ref.value || 'id'], r[f.ref.label]]); }
  }

  /* ---------------- generic list / add / edit screen ---------------- */
  async function crud(box, cfg) {
    await loadRefs(cfg.fields);
    const refMap = {}; for (const f of cfg.fields) if (f.opts) refMap[f.k] = Object.fromEntries(f.opts.map(o => [o[0], o[1]]));
    const rows = await DB.list(cfg.table, { select: cfg.select || '*', order: cfg.order || 'created_at', ascending: cfg.asc ?? false, limit: 1000 });
    const cols = cfg.cols || cfg.fields.slice(0, 5).map(f => ({ k: f.k, l: f.l }));
    const cellv = (r, c) => { const x = r[c.k]; if (refMap[c.k]) return refMap[c.k][x] ?? ''; if (c.hex) return h`<i style="display:inline-block;width:16px;height:16px;border-radius:50%;background:${x};border:1px solid #0004;vertical-align:-3px"></i> ${x}`; if (typeof x === 'boolean') return x ? 'Yes' : 'No'; if (c.money) return money(x); if (c.date) return fmtDate(x); return x == null ? '' : String(x); };
    box.innerHTML = h`<div class="row" style="justify-content:space-between"><h2>${cfg.title}</h2><div class="row">${cfg.readonly ? '' : h`<button class="btn sm" id="add">Add new</button>`}<button class="btn ghost sm" id="exp">Export CSV</button></div></div>${cfg.note ? h`<p class="small muted">${cfg.note}</p>` : ''}
      <div class="tablewrap"><table class="table"><thead><tr>${cols.map(c => h`<th>${c.l}</th>`)}<th></th></tr></thead><tbody>${rows.length ? rows.map((r, i) => h`<tr>${cols.map(c => h`<td>${cellv(r, c)}</td>`)}<td>${cfg.readonly ? '' : h`<button class="btn ghost sm" data-i="${i}">Edit</button>`}</td></tr>`) : h`<tr><td colspan="${cols.length + 1}" class="muted">Nothing here yet.</td></tr>`}</tbody></table></div>`.s;
    $('#exp', box).onclick = () => csvDownload(cfg.table, rows.map(r => Object.fromEntries(Object.entries(r).filter(([, v]) => typeof v !== 'object' || v === null))));
    const open = row => {
      const m = modal(h`<h3>${row ? 'Edit' : 'Add'}: ${cfg.title}</h3><form id="cf">${formHtml(cfg.fields, row || {})}<p class="err form-msg" role="alert"></p><div class="row"><button class="btn">Save</button>${row && cfg.del ? h`<button type="button" class="btn danger" id="del">Delete</button>` : ''}</div></form>`);
      $('#cf', m.el).onsubmit = async ev => {
        ev.preventDefault(); const b = $('button', ev.target), e = $('.form-msg', ev.target);
        try { busy(b, true); let p = readForm(m.el, cfg.fields); if (cfg.before) p = cfg.before(p, row);
          if (row) await DB.update(cfg.table, row[cfg.key || 'id'], p, cfg.key || 'id'); else await DB.insert(cfg.table, p);
          m.close(); toast('Saved.', 'good'); crud(box, cfg); } catch (x) { e.textContent = x.message; busy(b, false); }
      };
      const d = $('#del', m.el); if (d) d.onclick = async () => { if (await confirmBox('Delete this record permanently?', 'Delete')) { try { await DB.remove(cfg.table, row[cfg.key || 'id'], cfg.key || 'id'); m.close(); crud(box, cfg); } catch (x) { err(x); } } };
    };
    const a = $('#add', box); if (a) a.onclick = () => open(null);
    $$('[data-i]', box).forEach(b => b.onclick = () => open(rows[+b.dataset.i]));
  }

  /* ---------------- shell, login, guards ---------------- */
  function shell(active, inner) {
    render(h`<div class="wrap admin"><nav class="admin-nav" aria-label="Admin">${MODULES.filter(m => can(m[2])).map(m => h`<a href="#/admin/${m[0]}" class="${m[0] === active ? 'on' : ''}">${m[1]}</a>`)}</nav><div id="adm">${inner || ''}</div></div>`);
  }
  function guard(live) {
    if (!DB.configured) { render(h`<section class="section"><div class="wrap"><h2>Not connected</h2><p>Add your Supabase details to supabase.js first.</p></div></section>`); return false; }
    if (!S.user) { go('/admin/login'); return false; }
    if (!S.roles.length) { render(h`<section class="section"><div class="wrap center" style="max-width:520px"><h2>No admin access</h2><p>This account is not an administrator.</p><a class="btn" href="#/">Back to the shop</a></div></section>`); return false; }
    return true;
  }
  route('/admin/login', async () => {
    setMeta('Admin sign in');
    if (!DB.configured) return render(h`<section class="section"><div class="wrap"><h2>Not connected</h2><p>Add your Supabase details to supabase.js first.</p></div></section>`);
    if (S.user && S.roles.length) return go('/admin/dashboard');
    render(h`<section class="section"><div class="wrap" style="max-width:460px"><p class="eyebrow">Staff only</p><h1 style="font-size:2.8rem">Admin sign in</h1>
      <form id="al"><div class="field"><label for="ae">Admin email</label><input id="ae" type="email" autocomplete="username" required><div class="small muted">Sign in with your admin email address. Your admin name is <strong>noolizhai</strong>.</div></div>
      <div class="field"><label for="ap">Password</label><input id="ap" type="password" autocomplete="current-password" required></div><p class="err form-msg" role="alert"></p><button class="btn">Sign in</button></form></div></section>`);
    $('#al').onsubmit = async ev => {
      ev.preventDefault(); const b = $('button', ev.target), e = $('.form-msg', ev.target);
      try { busy(b, true, 'Signing in…'); await DB.signIn({ email: $('#ae').value.trim(), password: $('#ap').value }); await NW.wait(300);
        if (!S.roles.length) { const r = await DB.myRoles(); if (!r.length) { await DB.signOut(); e.textContent = 'This account does not have admin access.'; busy(b, false); return; } S.roles = r; }
        go('/admin/dashboard'); } catch (x) { e.textContent = x.message; busy(b, false); }
    };
  });

  /* ---------------- dashboard ---------------- */
  route('/admin/dashboard', async (p, q, live) => {
    if (!guard()) return; setMeta('Admin dashboard'); shell('dashboard', h`<h2>Dashboard</h2><p class="muted">Loading real figures…</p>`);
    const safe = f => f().catch(() => null);
    const [prods, orders, newOrders, unpaid, ce, de, notif, inv, paid, recent, rn] = await Promise.all([
      safe(() => DB.count('products', [['status', 'eq', 'published']])), safe(() => DB.count('orders')), safe(() => DB.count('orders', [['status', 'eq', 'order_received']])),
      safe(() => DB.count('orders', [['payment_status', 'eq', 'pending'], ['status', 'neq', 'cancelled']])), safe(() => DB.count('custom_saree_enquiries', [['status', 'eq', 'new']])),
      safe(() => DB.count('natural_dye_enquiries', [['status', 'eq', 'new']])), safe(() => DB.count('notifications', [['is_read', 'eq', false]])),
      safe(() => DB.list('inventory', { select: 'on_hand,reserved,low_threshold', limit: 5000 })), safe(() => DB.list('orders', { select: 'total', filters: [['payment_status', 'eq', 'paid'], ['status', 'neq', 'cancelled']], limit: 5000 })),
      safe(() => DB.list('orders', { select: 'id,order_no,status,total,created_at', order: 'created_at', ascending: false, limit: 5 })), safe(() => DB.list('notifications', { order: 'created_at', ascending: false, limit: 6 }))]);
    if (!live()) return;
    const low = inv ? inv.filter(i => i.on_hand - i.reserved <= i.low_threshold && i.on_hand - i.reserved > 0).length : '?', out = inv ? inv.filter(i => i.on_hand - i.reserved <= 0).length : '?';
    const st = (n, l) => h`<div class="stat"><b>${n ?? '?'}</b><span>${l}</span></div>`;
    $('#adm').innerHTML = h`<h2>Dashboard</h2><p class="muted small">Signed in as ${S.user.email} (${S.roles.map(label).join(', ')})</p>
      <div class="cards">${st(prods, 'Published products')}${st(orders, 'Total orders')}${st(newOrders, 'New orders')}${st(unpaid, 'Awaiting payment')}${st(paid ? money(paid.reduce((n, o) => n + Number(o.total), 0)) : null, 'Revenue (paid, not cancelled)')}${st(ce, 'New custom enquiries')}${st(de, 'New dye enquiries')}${st(low, 'Low-stock items')}${st(out, 'Out of stock')}${st(notif, 'Unread notifications')}</div>
      <div class="split"><div><h3>Recent orders</h3>${recent && recent.length ? h`<table class="table"><tbody>${recent.map(o => h`<tr><td><a href="#/admin/orders?open=${o.id}">${o.order_no}</a></td><td>${label(o.status)}</td><td>${money(o.total)}</td></tr>`)}</tbody></table>` : h`<p class="muted">No orders yet.</p>`}</div>
      <div><h3>Latest notifications</h3>${rn && rn.length ? h`<ul>${rn.map(n => h`<li><strong>${n.title}</strong> <span class="muted small">${fmtDate(n.created_at)}</span></li>`)}</ul>` : h`<p class="muted">Nothing new.</p>`}</div></div>`.s;
  });

  /* ---------------- module router ---------------- */
  route('/admin/:module', async ({ module }, q, live) => {
    if (module === 'login' || module === 'dashboard') return;
    if (!guard()) return; const m = MODULES.find(x => x[0] === module);
    if (!m || !can(m[2])) { shell('', h`<h2>Not available</h2><p>Your role cannot open this section.</p>`); return; }
    setMeta('Admin: ' + m[1]); shell(module, h`<p class="muted">Loading…</p>`);
    const box = $('#adm'); try { await (MODS[module] || (() => { box.innerHTML = '<p>Unknown section.</p>'; }))(box, q); } catch (e) { box.innerHTML = h`<h2>${m[1]}</h2><p class="err">${e.message}</p>`.s; }
  });

  /* ---------------- field sets for the simple modules ---------------- */
  const F = {
    categories: [{ k: 'name', l: 'Name', t: 'text', req: 1 }, { k: 'slug', l: 'Web address name (lowercase, hyphens)', t: 'text', req: 1, help: 'Example: cotton-sarees' }, { k: 'parent_id', l: 'Parent category (for a subcategory)', t: 'select', ref: { table: 'product_categories', label: 'name' } }, { k: 'description', l: 'Short description', t: 'textarea' }, { k: 'image_url', l: 'Image address (optional)', t: 'text' }, { k: 'sort_order', l: 'Order (smaller shows first)', t: 'number', def: 100 }, { k: 'is_active', l: 'Shown on the website', t: 'checkbox', def: true }],
    artisans: [{ k: 'artisan_code', l: 'Artisan ID', t: 'text', req: 1 }, { k: 'name', l: 'Name', t: 'text', req: 1 }, { k: 'phone', l: 'Phone (private)', t: 'text' }, { k: 'email', l: 'Email (private)', t: 'text' }, { k: 'location', l: 'Location', t: 'text' }, { k: 'specialisation', l: 'Specialisation', t: 'text' }, { k: 'unit_id', l: 'Weaving unit', t: 'select', ref: { table: 'weaving_units', label: 'name' } }, { k: 'is_active', l: 'Active', t: 'checkbox', def: true }],
    units: [{ k: 'unit_code', l: 'Unit ID', t: 'text', req: 1 }, { k: 'name', l: 'Unit name', t: 'text', req: 1 }, { k: 'location', l: 'Location', t: 'text' }, { k: 'contact', l: 'Contact (private)', t: 'text' }, { k: 'capabilities', l: 'Capabilities', t: 'textarea' }, { k: 'capacity', l: 'Production capacity', t: 'text' }, { k: 'current_workload', l: 'Current workload', t: 'text' }, { k: 'status', l: 'Status', t: 'select', req: 1, opts: ['active', 'busy', 'inactive'].map(x => [x, label(x)]), def: 'active' }],
    production: [{ k: 'description', l: 'Work description', t: 'textarea', req: 1 }, { k: 'order_id', l: 'Order', t: 'select', ref: { table: 'orders', label: 'order_no' } }, { k: 'enquiry_id', l: 'Custom enquiry', t: 'select', ref: { table: 'custom_saree_enquiries', label: 'enquiry_code' } }, { k: 'artisan_id', l: 'Artisan', t: 'select', ref: { table: 'artisans', label: 'name' } }, { k: 'unit_id', l: 'Weaving unit', t: 'select', ref: { table: 'weaving_units', label: 'name' } }, { k: 'status', l: 'Status', t: 'select', req: 1, opts: ['assigned', 'in_progress', 'delayed', 'completed'].map(x => [x, label(x)]), def: 'assigned' }, { k: 'expected_date', l: 'Expected completion', t: 'date' }, { k: 'completed_date', l: 'Completed on', t: 'date' }, { k: 'delay_note', l: 'Delay note', t: 'textarea' }],
    packaging: [{ k: 'order_id', l: 'Order', t: 'select', req: 1, ref: { table: 'orders', label: 'order_no' } }, { k: 'packaging_type', l: 'Packaging', t: 'select', req: 1, opts: [['standard', 'Standard'], ['branded_premium', 'Premium branded'], ['gift', 'Gift packaging'], ['special', 'Special packaging']], def: 'standard' }, { k: 'status', l: 'Status', t: 'select', req: 1, opts: ['pending', 'in_preparation', 'packed', 'quality_checked', 'ready_for_dispatch'].map(x => [x, label(x)]), def: 'pending' }, { k: 'assigned_staff', l: 'Assigned staff', t: 'text' }, { k: 'prepared_on', l: 'Preparation date', t: 'date' }, { k: 'notes', l: 'Preparation notes (private)', t: 'textarea' }, { k: 'photo_url', l: 'Photo address (optional)', t: 'text' }],
    shipping: [{ k: 'order_id', l: 'Order', t: 'select', req: 1, ref: { table: 'orders', label: 'order_no' } }, { k: 'courier', l: 'Courier', t: 'text' }, { k: 'tracking_no', l: 'Tracking number', t: 'text' }, { k: 'tracking_url', l: 'Tracking link', t: 'text' }, { k: 'dispatch_date', l: 'Dispatch date', t: 'date' }, { k: 'est_delivery', l: 'Estimated delivery', t: 'date' }, { k: 'status', l: 'Status', t: 'select', req: 1, opts: ['pending', 'dispatched', 'in_transit', 'delivered', 'returned'].map(x => [x, label(x)]), def: 'pending' }],
    provenance: [{ k: 'product_id', l: 'Product', t: 'select', req: 1, ref: { table: 'products', label: 'name' } }, { k: 'story', l: 'Story shown to customers', t: 'textarea' }, { k: 'material_source', l: 'Material source', t: 'text' }, { k: 'supplier', l: 'Supplier', t: 'text' }, { k: 'sourcing_location', l: 'Sourcing location', t: 'text' }, { k: 'dyeing_location', l: 'Dyeing location', t: 'text' }, { k: 'weaving_location', l: 'Weaving location', t: 'text' }, { k: 'artisan_or_unit', l: 'Artisan or weaving unit', t: 'text' }, { k: 'production_dates', l: 'Production dates', t: 'text' }, { k: 'quality_check', l: 'Quality check', t: 'text' }, { k: 'finishing', l: 'Finishing details', t: 'text' }, { k: 'verified', l: 'VERIFIED (only verified details are shown to customers)', t: 'checkbox' }],
    discounts: [{ k: 'code', l: 'Code (capital letters)', t: 'text', req: 1 }, { k: 'kind', l: 'Type', t: 'select', req: 1, opts: [['percent', 'Percentage'], ['fixed', 'Fixed amount (INR)']] }, { k: 'value', l: 'Value', t: 'number', req: 1 }, { k: 'min_purchase', l: 'Minimum purchase (INR)', t: 'number', def: 0 }, { k: 'starts_at', l: 'Starts (date)', t: 'date' }, { k: 'expires_at', l: 'Expires (date)', t: 'date' }, { k: 'usage_limit', l: 'Usage limit (blank = unlimited)', t: 'number' }, { k: 'category_id', l: 'Only for category', t: 'select', ref: { table: 'product_categories', label: 'name' } }, { k: 'is_active', l: 'Active', t: 'checkbox', def: true }],
    colours: [{ k: 'name', l: 'Name', t: 'text', req: 1 }, { k: 'hex', l: 'Colour', t: 'color', req: 1, def: '#800000' }, { k: 'family', l: 'Family', t: 'text' }, { k: 'group_name', l: 'Group', t: 'select', opts: ['basic', 'traditional', 'pastel', 'jewel', 'earthy', 'neutral'].map(x => [x, label(x)]) }, { k: 'shade_level', l: 'Shade', t: 'select', req: 1, opts: [['light', 'Light'], ['medium', 'Medium'], ['dark', 'Dark']], def: 'medium' }, { k: 'sort_order', l: 'Order', t: 'number', def: 1000 }, { k: 'is_active', l: 'Available to customers', t: 'checkbox', def: true }],
    materials: [{ k: 'name', l: 'Material name', t: 'text', req: 1 }, { k: 'price', l: 'Extra price (INR, 0 = included)', t: 'number', def: 0 }, { k: 'sort_order', l: 'Order', t: 'number', def: 100 }, { k: 'is_active', l: 'Available', t: 'checkbox', def: true }],
    designs: [{ k: 'name', l: 'Design name', t: 'text', req: 1 }, { k: 'description', l: 'Description', t: 'text' }, { k: 'price', l: 'Extra price (INR, 0 = included)', t: 'number', def: 0 }, { k: 'sort_order', l: 'Order', t: 'number', def: 100 }, { k: 'is_active', l: 'Available', t: 'checkbox', def: true }],
    zari_options: [{ k: 'name', l: 'Zari name', t: 'text', req: 1 }, { k: 'price', l: 'Extra price (INR, 0 = included)', t: 'number', def: 0 }, { k: 'hex', l: 'Preview colour', t: 'color', def: '#d4af37' }, { k: 'sort_order', l: 'Order', t: 'number', def: 100 }, { k: 'is_active', l: 'Available', t: 'checkbox', def: true }],
    customisation_options: [{ k: 'name', l: 'Option name', t: 'text', req: 1 }, { k: 'kind', l: 'Kind', t: 'text', def: 'imprinting' }, { k: 'description', l: 'Description', t: 'text' }, { k: 'price', l: 'Extra price (INR, 0 = included)', t: 'number', def: 0 }, { k: 'sort_order', l: 'Order', t: 'number', def: 100 }, { k: 'is_active', l: 'Available', t: 'checkbox', def: true }],
    testimonials: [{ k: 'author', l: 'Customer name', t: 'text', req: 1 }, { k: 'location', l: 'Place', t: 'text' }, { k: 'body', l: 'What they said (real feedback only)', t: 'textarea', req: 1 }, { k: 'is_published', l: 'Show on website', t: 'checkbox' }]
  };

  /* ---------------- module implementations ---------------- */
  const MODS = {};
  MODS.categories = box => crud(box, { table: 'product_categories', title: 'Categories', fields: F.categories, order: 'sort_order', asc: true, del: true, cols: [{ k: 'name', l: 'Name' }, { k: 'slug', l: 'Address' }, { k: 'parent_id', l: 'Parent' }, { k: 'sort_order', l: 'Order' }, { k: 'is_active', l: 'Shown' }], note: 'Add, rename, hide or reorder categories here. New categories appear on the website straight away.' });
  MODS.artisans = box => crud(box, { table: 'artisans', title: 'Artisans', fields: F.artisans, del: true, cols: [{ k: 'artisan_code', l: 'ID' }, { k: 'name', l: 'Name' }, { k: 'location', l: 'Location' }, { k: 'specialisation', l: 'Specialisation' }, { k: 'unit_id', l: 'Unit' }, { k: 'is_active', l: 'Active' }], note: 'Private. Contact details are only visible to production managers and Super Admins.' });
  MODS.units = box => crud(box, { table: 'weaving_units', title: 'Weaving Units', fields: F.units, del: true, cols: [{ k: 'unit_code', l: 'Unit ID' }, { k: 'name', l: 'Name' }, { k: 'location', l: 'Location' }, { k: 'capacity', l: 'Capacity' }, { k: 'current_workload', l: 'Workload' }, { k: 'status', l: 'Status' }] });
  MODS.production = box => crud(box, { table: 'production_assignments', title: 'Production', fields: F.production, del: true, cols: [{ k: 'description', l: 'Work' }, { k: 'order_id', l: 'Order' }, { k: 'artisan_id', l: 'Artisan' }, { k: 'status', l: 'Status' }, { k: 'expected_date', l: 'Expected' }, { k: 'delay_note', l: 'Delay' }] });
  MODS.packaging = box => crud(box, { table: 'packaging_records', title: 'Packaging', fields: F.packaging, del: true, cols: [{ k: 'order_id', l: 'Order' }, { k: 'packaging_type', l: 'Type' }, { k: 'status', l: 'Status' }, { k: 'assigned_staff', l: 'Staff' }, { k: 'prepared_on', l: 'Prepared' }] });
  MODS.shipping = box => crud(box, { table: 'shipping_records', title: 'Shipping', fields: F.shipping, del: true, cols: [{ k: 'order_id', l: 'Order' }, { k: 'courier', l: 'Courier' }, { k: 'tracking_no', l: 'Tracking' }, { k: 'dispatch_date', l: 'Dispatched' }, { k: 'est_delivery', l: 'Estimated' }, { k: 'status', l: 'Status' }], note: 'Shipping charges themselves are set in Business Settings. This page records courier and tracking details. Customers see these on their order.' });
  MODS.provenance = box => crud(box, { table: 'provenance_records', title: 'Product Provenance', fields: F.provenance, del: true, key: 'id', cols: [{ k: 'product_id', l: 'Product' }, { k: 'supplier', l: 'Supplier' }, { k: 'weaving_location', l: 'Weaving location' }, { k: 'verified', l: 'Verified' }], note: 'Only records marked VERIFIED are shown to customers as "The story behind your saree".' });
  MODS.discounts = box => crud(box, { table: 'discounts', title: 'Discounts', fields: F.discounts, order: 'code', asc: true, del: true, before: p => { p.code = (p.code || '').toUpperCase(); p.starts_at = p.starts_at ? p.starts_at + 'T00:00:00+05:30' : null; p.expires_at = p.expires_at ? p.expires_at + 'T23:59:59+05:30' : null; return p; }, cols: [{ k: 'code', l: 'Code' }, { k: 'kind', l: 'Type' }, { k: 'value', l: 'Value' }, { k: 'min_purchase', l: 'Minimum' }, { k: 'used_count', l: 'Used' }, { k: 'is_active', l: 'Active' }], note: 'Discount codes are checked by the database when an order is placed.' });
  MODS.customers = box => crud(box, { table: 'profiles', title: 'Customers', fields: [], readonly: true, cols: [{ k: 'full_name', l: 'Name' }, { k: 'email', l: 'Email' }, { k: 'mobile', l: 'Mobile' }, { k: 'created_at', l: 'Joined', date: true }] });
  MODS.logs = box => crud(box, { table: 'admin_activity_logs', title: 'Admin Activity Logs', fields: [], readonly: true, cols: [{ k: 'created_at', l: 'When', date: true }, { k: 'action', l: 'Action' }, { k: 'entity', l: 'Record type' }, { k: 'entity_id', l: 'Record' }, { k: 'admin_id', l: 'Admin' }] });

  MODS.options = async box => {
    const tabs = [['colours', 'Colours'], ['materials', 'Materials'], ['designs', 'Designs'], ['zari_options', 'Zari'], ['customisation_options', 'Extras']];
    const cur = (new URLSearchParams((location.hash.split('?')[1]) || '')).get('t') || 'colours';
    box.innerHTML = h`<div class="row" style="margin-bottom:12px">${tabs.map(t => h`<a class="chip ${t[0] === cur ? 'on' : ''}" href="#/admin/options?t=${t[0]}" style="text-decoration:none">${t[1]}</a>`)}</div><div id="sub"></div>`.s;
    const cols = { colours: [{ k: 'name', l: 'Name' }, { k: 'hex', l: 'Colour', hex: true }, { k: 'group_name', l: 'Group' }, { k: 'shade_level', l: 'Shade' }, { k: 'is_active', l: 'Available' }], materials: [{ k: 'name', l: 'Name' }, { k: 'price', l: 'Price (INR)' }, { k: 'is_active', l: 'Available' }], designs: [{ k: 'name', l: 'Name' }, { k: 'price', l: 'Price (INR)' }, { k: 'is_active', l: 'Available' }], zari_options: [{ k: 'name', l: 'Name' }, { k: 'hex', l: 'Colour', hex: true }, { k: 'price', l: 'Price (INR)' }, { k: 'is_active', l: 'Available' }], customisation_options: [{ k: 'name', l: 'Name' }, { k: 'price', l: 'Price (INR)' }, { k: 'is_active', l: 'Available' }] }[cur];
    await crud($('#sub', box), { table: cur, title: tabs.find(t => t[0] === cur)[1], fields: F[cur], order: 'sort_order', asc: true, del: true, cols, note: 'Customers can also pick any shade with the colour picker. Named colours are shortcuts. Untick "Available" to hide one.' });
  };
  MODS.content = async box => {
    const cur = (new URLSearchParams((location.hash.split('?')[1]) || '')).get('t') || 'testimonials';
    box.innerHTML = h`<div class="row" style="margin-bottom:12px"><a class="chip ${cur === 'testimonials' ? 'on' : ''}" href="#/admin/content?t=testimonials" style="text-decoration:none">Testimonials</a><a class="chip ${cur === 'subscribers' ? 'on' : ''}" href="#/admin/content?t=subscribers" style="text-decoration:none">Newsletter subscribers</a></div><div id="sub"></div><p class="small muted">Homepage text, hero video and Handloom Mark logo are in Business Settings (Super Admin).</p>`.s;
    if (cur === 'testimonials') await crud($('#sub', box), { table: 'testimonials', title: 'Testimonials', fields: F.testimonials, del: true, cols: [{ k: 'author', l: 'Name' }, { k: 'body', l: 'Comment' }, { k: 'is_published', l: 'Shown' }], note: 'Only add real customer feedback. Nothing is shown until you tick "Show on website".' });
    else await crud($('#sub', box), { table: 'newsletter_subscribers', title: 'Newsletter subscribers', fields: [], readonly: true, cols: [{ k: 'email', l: 'Email' }, { k: 'created_at', l: 'Subscribed', date: true }] });
  };


  /* ---- custom saree pricing (Super Admin) ---- */
  MODS.pricing = async box => {
    const T = [['materials', 'Material rates', 'Added to the price when the customer picks this material.'], ['designs', 'Design rates', 'Added when the customer picks this design.'], ['zari_options', 'Zari rates', 'Added when the customer picks this zari.'], ['customisation_options', 'Imprinting and extras', 'Added when the customer ticks this extra.']];
    const [s, ...lists] = await Promise.all([DB.settings(), ...T.map(t => DB.list(t[0], { order: 'sort_order', ascending: true, limit: 500 }))]);
    const val = v => (v === 0 || v === '0' || v == null || v === '') ? '' : v;
    box.innerHTML = h`<h2>Custom Saree Pricing</h2>
      <p class="small muted">Set the rates here. On the Customise Your Saree page, customers see the price add up as they choose, like a configurator. It is an <strong>estimate</strong>: you still send the final quotation after reviewing each enquiry. A rate of 0 (or blank) means "included". If every rate is 0, customers are told the price comes in the quotation.</p>
      <form id="pf">
        <div class="panel" style="margin-bottom:20px"><h3>Business-wide prices</h3><div class="grid2">
          <div class="field"><label for="pr_base">Base price of one saree (INR)</label><input id="pr_base" type="number" min="0" step="1" value="${val(s.custom_base_price)}" placeholder="0"><div class="small muted">Included in every customised saree, before materials and options.</div></div>
          <div class="field"><label for="pr_dye">Natural dye extra (INR per saree)</label><input id="pr_dye" type="number" min="0" step="1" value="${val(s.natural_dye_extra_price)}" placeholder="0"><div class="small muted">Added when the customer chooses natural dye.</div></div></div></div>
        ${T.map((t, i) => h`<h3 style="margin-top:26px">${t[1]}</h3><p class="small muted">${t[2]}</p>${lists[i].length ? h`<div class="tablewrap"><table class="table pricing"><thead><tr><th>Name</th><th style="width:200px">Extra price (INR)</th><th>Shown</th></tr></thead><tbody>${lists[i].map(r => h`<tr><td>${r.name}</td><td><input type="number" min="0" step="1" data-t="${t[0]}" data-id="${r.id}" data-was="${Number(r.price) || 0}" value="${val(r.price)}" placeholder="0" aria-label="Price for ${r.name}"></td><td>${r.is_active ? 'Yes' : 'Hidden'}</td></tr>`)}</tbody></table></div>` : h`<p class="muted">Nothing here yet. Add items in Colours and Options.</p>`}`)}
        <p class="err form-msg" role="alert"></p><div class="row" style="margin-top:20px"><button class="btn">Save all prices</button></div>
      </form>
      <p class="small muted" style="margin-top:14px">Want a new material, design, zari or extra? Add it in <a href="#/admin/options?t=materials">Colours and Options</a> and set its price there or here.</p>`.s;
    $('#pf', box).onsubmit = async ev => {
      ev.preventDefault(); const b = $('button', ev.target), e = $('.form-msg', ev.target); e.textContent = '';
      try {
        busy(b, true);
        const read = el => { const raw = el.value.trim(); if (raw === '') return 0; const n = Number(raw); if (!Number.isFinite(n) || n < 0 || n > 10000000) throw new Error('Every price must be a number from 0 to 10,000,000.'); return Math.round(n * 100) / 100; };
        const settings = { custom_base_price: read($('#pr_base', box)), natural_dye_extra_price: read($('#pr_dye', box)) };
        const changes = $$('[data-t]', box).map(el => ({ t: el.dataset.t, id: el.dataset.id, v: read(el), was: Number(el.dataset.was) })).filter(c => c.v !== c.was);
        await DB.upsert('business_settings', Object.entries(settings).map(([key, value]) => ({ key, value: String(value) })), 'key');
        Object.assign(S.settings, { custom_base_price: String(settings.custom_base_price), natural_dye_extra_price: String(settings.natural_dye_extra_price) });
        for (const c of changes) await DB.update(c.t, c.id, { price: c.v });
        toast(changes.length ? `Prices saved (${changes.length} changed).` : 'Prices saved.', 'good'); MODS.pricing(box);
      } catch (x) { e.textContent = x.message; } finally { busy(b, false); }
    };
  };

  /* ---- settings (Super Admin) ---- */
  MODS.settings = async box => {
    const s = await DB.settings();
    const keys = [['business_name', 'Business name'], ['business_email', 'Business email'], ['business_phone', 'Business mobile (shown to customers)'], ['business_whatsapp', 'WhatsApp number (digits only, with country code, e.g. 917604957571)'], ['tagline', 'Tagline'], ['shipping_flat', 'Shipping charge (INR, 0 = free)'], ['free_shipping_above', 'Free shipping above (INR, leave blank for never)']];
    box.innerHTML = h`<h2>Business Settings</h2><form id="sf">${keys.map(k => h`<div class="field"><label for="s_${k[0]}">${k[1]}</label><input id="s_${k[0]}" value="${s[k[0]] || ''}"></div>`)}
      <div class="field"><label for="s_story_text">Our story text</label><textarea id="s_story_text">${s.story_text || ''}</textarea></div><div class="field"><label for="s_craftsmanship_text">Craftsmanship text</label><textarea id="s_craftsmanship_text">${s.craftsmanship_text || ''}</textarea></div>
      <p class="err form-msg" role="alert"></p><button class="btn">Save settings</button></form>
      <h3 style="margin-top:36px">Official Handloom Mark logo</h3><p class="small muted">Upload the genuine logo file you are authorised to use. It is shown only on verified handloom products.</p>${s.handloom_mark_url ? h`<img src="${s.handloom_mark_url}" alt="Current Handloom Mark" style="width:90px;margin:8px 0">` : h`<p class="muted">No logo uploaded yet.</p>`}<input type="file" id="mk" accept="image/png,image/jpeg,image/webp,image/svg+xml">
      <h3 style="margin-top:30px">Homepage hero video</h3><p class="small muted">Optional. MP4 or WebM, up to 50 MB. Without one, the hero picture is used.</p>${s.hero_video_url ? h`<p class="small">Current video: <a href="${s.hero_video_url}" target="_blank" rel="noopener">view</a> <button class="btn ghost sm" id="rmv" type="button">Remove</button></p>` : ''}<input type="file" id="hv" accept="video/mp4,video/webm">`.s;
    const save = async o => DB.upsert('business_settings', Object.entries(o).map(([key, value]) => ({ key, value: String(value ?? '') })), 'key');
    $('#sf', box).onsubmit = async ev => { ev.preventDefault(); const b = $('button', ev.target), e = $('.form-msg', ev.target); try { busy(b, true); const o = {}; for (const el of $$('[id^=s_]', ev.target)) o[el.id.slice(2)] = el.value.trim(); if (o.business_whatsapp && !/^\d{10,15}$/.test(o.business_whatsapp)) throw new Error('WhatsApp number must be digits only, for example 917604957571.'); if (o.business_email && !/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(o.business_email)) throw new Error('Enter a valid business email.'); await save(o); Object.assign(S.settings, o); toast('Settings saved.', 'good'); } catch (x) { e.textContent = x.message; } finally { busy(b, false); } };
    $('#mk', box).onchange = async ev => { const f = ev.target.files[0]; if (!f) return; try { const url = await DB.uploadPublic('site-media', 'handloom-mark/mark-' + Date.now() + '.' + (f.name.split('.').pop() || 'png').toLowerCase(), f); await save({ handloom_mark_url: url }); S.settings.handloom_mark_url = url; toast('Logo saved.', 'good'); MODS.settings(box); } catch (x) { err(x); } };
    $('#hv', box).onchange = async ev => { const f = ev.target.files[0]; if (!f) return; try { toast('Uploading video…'); const url = await DB.uploadPublic('site-media', 'hero/hero-' + Date.now() + '.' + (f.type === 'video/webm' ? 'webm' : 'mp4'), f); await save({ hero_video_url: url }); S.settings.hero_video_url = url; toast('Video saved.', 'good'); MODS.settings(box); } catch (x) { err(x); } };
    const rm = $('#rmv', box); if (rm) rm.onclick = async () => { await save({ hero_video_url: '' }); S.settings.hero_video_url = ''; MODS.settings(box); };
  };

  /* ---- staff and roles (Super Admin) ---- */
  MODS.staff = async box => {
    const [roles, profs] = await Promise.all([DB.list('user_roles', { limit: 500 }), DB.list('profiles', { select: 'id,email,full_name', limit: 5000 })]);
    const em = Object.fromEntries(profs.map(p => [p.id, p.email]));
    box.innerHTML = h`<h2>Staff and Roles</h2><p class="small muted">Only a Super Admin can change roles, and the database checks this. The person must already have an account on the website.</p>
      <table class="table"><thead><tr><th>Email</th><th>Role</th><th></th></tr></thead><tbody>${roles.map(r => h`<tr><td>${em[r.user_id] || r.user_id}</td><td>${label(r.role)}</td><td><button class="btn ghost sm" data-e="${em[r.user_id] || ''}" data-r="${r.role}">Remove</button></td></tr>`)}</tbody></table>
      <h3>Give a role</h3><form id="gr" class="row"><input id="ge" type="email" placeholder="Account email" required style="max-width:280px"><select id="gro" style="max-width:220px">${['inventory_manager', 'order_manager', 'production_manager', 'super_admin'].map(r => h`<option value="${r}">${label(r)}</option>`)}</select><button class="btn sm">Give role</button></form>`.s;
    $('#gr', box).onsubmit = async ev => { ev.preventDefault(); try { await DB.rpc('admin_grant_role', { p_email: $('#ge').value.trim(), p_role: $('#gro').value }); toast('Role given.', 'good'); MODS.staff(box); } catch (x) { err(x); } };
    $$('[data-e]', box).forEach(b => b.onclick = async () => { if (await confirmBox('Remove this role?', 'Remove')) try { await DB.rpc('admin_revoke_role', { p_email: b.dataset.e, p_role: b.dataset.r }); MODS.staff(box); } catch (x) { err(x); } });
  };

  /* ---- notifications ---- */
  MODS.notifications = async box => {
    const rows = await DB.list('notifications', { order: 'created_at', ascending: false, limit: 200 });
    box.innerHTML = h`<div class="row" style="justify-content:space-between"><h2>Notifications</h2><button class="btn ghost sm" id="allread">Mark all read</button></div><p class="small muted">New orders, enquiries, low stock and cancellations appear here. (Email and WhatsApp alerts need extra setup. See the README.)</p>
      ${rows.length ? h`<table class="table"><tbody>${rows.map(n => h`<tr style="${n.is_read ? 'opacity:.6' : 'font-weight:600'}"><td>${fmtDate(n.created_at)}</td><td>${label(n.kind)}</td><td>${n.title}<div class="small muted" style="font-weight:400">${n.body || ''}</div></td></tr>`)}</tbody></table>` : h`<p class="muted">Nothing yet.</p>`}`.s;
    $('#allread', box).onclick = async () => { try { await needUpdate(); MODS.notifications(box); } catch (x) { err(x); } };
    async function needUpdate() { const { error } = await DB.client.from('notifications').update({ is_read: true }).eq('is_read', false); if (error) throw error; }
  };

  /* ---------------- products ---------------- */
  const SKU_PREFIX = { 'kanchipuram-silk-sarees': 'KS', 'pure-silk-sarees': 'PS', 'raw-silk-sarees': 'RS', 'cotton-sarees': 'CT', 'cora-cotton-sarees': 'CC', 'exclusive-handloom-sarees': 'EH', 'custom-sarees': 'CU', 'natural-dyed-sarees': 'ND', 'handloom-shirts': 'HS', 'natural-dyed-shirts': 'NS', 'natural-dyed-jeans': 'NJ', 'other-textiles': 'OT' };
  async function compress(file) {
    try { const bmp = await createImageBitmap(file); const r = Math.min(1, 1600 / Math.max(bmp.width, bmp.height)); const c = document.createElement('canvas'); c.width = Math.round(bmp.width * r); c.height = Math.round(bmp.height * r); c.getContext('2d').drawImage(bmp, 0, 0, c.width, c.height);
      const blob = await new Promise(res => c.toBlob(res, 'image/webp', 0.82)); return blob && blob.size < file.size ? new File([blob], 'p.webp', { type: 'image/webp' }) : file; } catch (e) { return file; }
  }
  MODS.products = async (box) => {
    const [cats, mats, prods] = await Promise.all([DB.list('product_categories', { order: 'sort_order' }), DB.list('materials', { order: 'name' }), DB.list('products', { select: 'id,sku,name,status,featured,price,discount_price,category_id,handloom_verified,weaving_type,created_at,updated_at', order: 'created_at', ascending: false, limit: 1000 })]);
    const cm = Object.fromEntries(cats.map(c => [c.id, c.name]));
    box.innerHTML = h`<div class="row" style="justify-content:space-between"><h2>Products</h2><div class="row"><button class="btn sm" id="newp">Add product</button><button class="btn ghost sm" id="expp">Export CSV</button></div></div>
      <div class="toolbar"><input id="ps" type="search" placeholder="Search name or SKU" aria-label="Search"><select id="pst" aria-label="Status"><option value="">All statuses</option><option>published</option><option>draft</option><option>archived</option></select><select id="pc" aria-label="Category"><option value="">All categories</option>${cats.map(c => h`<option value="${c.id}">${c.name}</option>`)}</select></div><div id="pl"></div>`.s;
    const draw = () => { const t = $('#ps', box).value.toLowerCase(), s = $('#pst', box).value, c = $('#pc', box).value; const l = prods.filter(p => (!t || p.name.toLowerCase().includes(t) || p.sku.toLowerCase().includes(t)) && (!s || p.status === s) && (!c || p.category_id === c));
      $('#pl', box).innerHTML = h`<div class="tablewrap"><table class="table"><thead><tr><th>SKU</th><th>Name</th><th>Category</th><th>Price</th><th>Status</th><th></th></tr></thead><tbody>${l.length ? l.map(p => h`<tr><td>${p.sku}</td><td>${p.name}${p.featured ? ' ★' : ''}${p.handloom_verified ? ' (Handloom Mark)' : ''}</td><td>${cm[p.category_id] || ''}</td><td>${money(p.discount_price ?? p.price)}</td><td><span class="status ${p.status === 'published' ? 'good' : ''}">${label(p.status)}</span></td><td><button class="btn ghost sm" data-p="${p.id}">Edit</button></td></tr>`) : h`<tr><td colspan="6" class="muted">No products yet. Click "Add product".</td></tr>`}</tbody></table></div>`.s;
      $$('[data-p]', box).forEach(b => b.onclick = () => productForm(b.dataset.p)); };
    ['input', 'change'].forEach(ev => ['ps', 'pst', 'pc'].forEach(i => $('#' + i, box).addEventListener(ev, draw))); draw();
    $('#newp', box).onclick = () => productForm(null);
    $('#expp', box).onclick = () => csvDownload('products', prods);

    async function productForm(id) {
      const colours = await DB.list('colours', { select: 'name,hex', order: 'sort_order', limit: 500 });
      let p = {}, imgs = [], vars = [], inv = {}, tx = [];
      if (id) {
        [p] = await DB.list('products', { filters: [['id', 'eq', id]] });
        imgs = await DB.list('product_images', { filters: [['product_id', 'eq', id]], order: 'sort_order' });
        vars = await DB.list('product_variants', { filters: [['product_id', 'eq', id]], order: 'created_at' });
        if (vars.length) { const iv = await DB.list('inventory', { filters: [['variant_id', 'in', vars.map(v => v.id)]] }); inv = Object.fromEntries(iv.map(i => [i.variant_id, i]));
          tx = await DB.list('inventory_transactions', { filters: [['variant_id', 'in', vars.map(v => v.id)]], order: 'created_at', ascending: false, limit: 40 }); }
      }
      const m = modal(h`<h3>${id ? 'Edit product' : 'Add product'}</h3><form id="pf2">
        <div class="grid2"><div class="field"><label for="p_name">Product name *</label><input id="p_name" value="${p.name || ''}" required></div>
        <div class="field"><label for="p_sku">SKU * (unique)</label><div class="row" style="flex-wrap:nowrap"><input id="p_sku" value="${p.sku || ''}" required ${id ? 'disabled' : ''}>${id ? '' : h`<button type="button" class="btn ghost sm" id="sugsku">Suggest</button>`}</div></div></div>
        <div class="grid3"><div class="field"><label for="p_cat">Category / subcategory *</label><select id="p_cat" required><option value="">Choose…</option>${cats.map(c => h`<option value="${c.id}" ${c.id === p.category_id ? 'selected' : ''}>${c.name}</option>`)}</select></div>
        <div class="field"><label for="p_status">Status</label><select id="p_status">${['draft', 'published', 'archived'].map(s => h`<option value="${s}" ${s === (p.status || 'draft') ? 'selected' : ''}>${label(s)}</option>`)}</select><div class="small muted">Only "Published" products appear on the website.</div></div>
        <div class="field"><label for="p_mat">Material</label><select id="p_mat"><option value="">None</option>${mats.map(x => h`<option value="${x.id}" ${x.id === p.material_id ? 'selected' : ''}>${x.name}</option>`)}</select></div></div>
        <div class="grid3"><div class="field"><label for="p_price">Selling price (INR) *</label><input id="p_price" type="number" step="0.01" min="0" value="${p.price ?? ''}" required></div><div class="field"><label for="p_disc">Discount price (optional)</label><input id="p_disc" type="number" step="0.01" min="0" value="${p.discount_price ?? ''}"></div>
        <div class="field"><label for="p_weave">Weaving type</label><select id="p_weave">${[['handloom', 'Handloom'], ['powerloom', 'Powerloom'], ['not_applicable', 'Not applicable']].map(o => h`<option value="${o[0]}" ${o[0] === (p.weaving_type || 'not_applicable') ? 'selected' : ''}>${o[1]}</option>`)}</select></div></div>
        <div class="grid3"><div class="field"><label for="p_col">Colour name</label><input id="p_col" list="clist" value="${p.colour_name || ''}"><datalist id="clist">${colours.map(c => h`<option value="${c.name}">`)}</datalist></div><div class="field"><label for="p_hex">Colour swatch</label><input id="p_hex" type="color" value="${p.colour_hex || '#800000'}"></div><div class="field"><label for="p_shade">Shade (for example light, deep)</label><input id="p_shade" value="${p.shade || ''}"></div></div>
        <div class="field"><label for="p_desc">Description</label><textarea id="p_desc">${p.description || ''}</textarea></div>
        <div class="grid2"><div class="field"><label for="p_spec">Specifications</label><textarea id="p_spec">${p.specifications || ''}</textarea></div><div class="field"><label for="p_care">Care instructions</label><textarea id="p_care">${p.care_instructions || ''}</textarea></div></div>
        <div class="field"><label for="p_ship">Shipping information</label><textarea id="p_ship">${p.shipping_info || ''}</textarea></div>
        <div class="panel" style="margin-bottom:16px"><label class="check"><input type="checkbox" id="p_dye" ${p.natural_dye ? 'checked' : ''}> Natural-dyed product</label><div class="field" style="margin-top:8px"><label for="p_dyei">Natural dye information</label><textarea id="p_dyei">${p.natural_dye_info || ''}</textarea></div></div>
        <div class="panel" style="margin-bottom:16px"><label class="check"><input type="checkbox" id="p_hm" ${p.handloom_verified ? 'checked' : ''}> Handloom Mark eligible and VERIFIED</label><div class="small muted">Tick only after you have verified this product is a genuine handloom product eligible for the mark. It only works when weaving type is Handloom, and is never customer-selectable.</div></div>
        <label class="check" style="margin-bottom:16px"><input type="checkbox" id="p_feat" ${p.featured ? 'checked' : ''}> Feature on the homepage</label>
        ${id ? '' : h`<div class="field" style="max-width:260px"><label for="p_open">Opening stock (number of pieces)</label><input id="p_open" type="number" min="0" value="0"></div>`}
        <p class="err form-msg" role="alert"></p><div class="row"><button class="btn">${id ? 'Save changes' : 'Create product'}</button>${id && p.status !== 'archived' ? h`<button type="button" class="btn ghost" id="arch">Archive product</button>` : ''}</div></form>
        ${id ? h`<hr class="rule" style="margin:26px 0"><h3>Photographs</h3><p class="small muted">Pictures are resized automatically. The first picture is the main one.</p><div class="imgrow" id="imgs"></div><input type="file" id="pimg" accept="image/jpeg,image/png,image/webp" multiple>
          <hr class="rule" style="margin:26px 0"><h3>Sizes and variants</h3><p class="small muted">Each variant has its own stock. Change stock in the Inventory section.</p><div class="tablewrap"><table class="table"><thead><tr><th>SKU</th><th>Size / option</th><th>Price override</th><th>On hand</th><th>Reserved</th><th>Active</th></tr></thead><tbody>${vars.map(v => h`<tr><td>${v.sku}</td><td>${v.size || ''}</td><td>${v.price_override ?? ''}</td><td>${inv[v.id]?.on_hand ?? 0}</td><td>${inv[v.id]?.reserved ?? 0}</td><td>${v.is_active ? 'Yes' : 'No'} <button class="btn ghost sm" data-tg="${v.id}" data-on="${v.is_active}">${v.is_active ? 'Hide' : 'Show'}</button></td></tr>`)}</tbody></table></div>
          <form id="vf" class="row" style="margin-top:10px"><input id="v_size" placeholder="New size, e.g. M" required style="max-width:150px"><input id="v_sku" placeholder="SKU (auto)" style="max-width:190px"><input id="v_price" type="number" step="0.01" placeholder="Price override" style="max-width:150px"><input id="v_open" type="number" min="0" placeholder="Opening stock" style="max-width:140px"><button class="btn ghost sm">Add variant</button></form>
          <hr class="rule" style="margin:26px 0"><h3>Stock history</h3>${tx.length ? h`<div class="tablewrap"><table class="table"><thead><tr><th>When</th><th>SKU</th><th>What</th><th>Before</th><th>Change</th><th>After</th><th>Reason</th></tr></thead><tbody>${tx.map(t => h`<tr><td>${fmtDate(t.created_at)}</td><td>${t.sku}</td><td>${label(t.kind)} (${t.bucket})</td><td>${t.prev_quantity}</td><td>${t.change > 0 ? '+' : ''}${t.change}</td><td>${t.new_quantity}</td><td>${t.reason || ''}</td></tr>`)}</tbody></table></div>` : h`<p class="muted">No stock changes yet.</p>`}` : ''}`, { wide: true });
      const E = sel => $(sel, m.el);
      E('#p_col').addEventListener('change', () => { const c = colours.find(x => x.name.toLowerCase() === E('#p_col').value.trim().toLowerCase()); if (c) E('#p_hex').value = c.hex; });
      const sug = E('#sugsku'); if (sug) sug.onclick = async () => { const cat = cats.find(c => c.id === E('#p_cat').value); const pre = 'NW-' + (SKU_PREFIX[cat?.slug] || 'XX') + '-'; try { const r = await DB.list('products', { select: 'sku', filters: [['sku', 'ilike', pre + '%']], order: 'sku', ascending: false, limit: 1 }); const n = r.length ? (parseInt(r[0].sku.slice(pre.length)) || 0) + 1 : 1; E('#p_sku').value = pre + String(n).padStart(3, '0'); } catch (x) { err(x); } };
      E('#pf2').onsubmit = async ev => {
        ev.preventDefault(); const b = E('#pf2 .btn'), e = E('.form-msg');
        try {
          busy(b, true); const weave = E('#p_weave').value, hm = E('#p_hm').checked; if (hm && weave !== 'handloom') throw new Error('The Handloom Mark can only be set on products with weaving type "Handloom".');
          const price = num(E('#p_price').value), disc = num(E('#p_disc').value); if (disc != null && disc >= price) throw new Error('Discount price must be lower than the selling price.');
          const sku = E('#p_sku').value.trim().toUpperCase(); if (!/^[A-Z0-9._-]{3,40}$/.test(sku)) throw new Error('SKU may use letters, numbers, dots, dashes and underscores (3 to 40 characters).');
          const row = { name: E('#p_name').value.trim(), category_id: E('#p_cat').value || null, status: E('#p_status').value, material_id: E('#p_mat').value || null, price, discount_price: disc, weaving_type: weave, colour_name: E('#p_col').value.trim() || null, colour_hex: E('#p_hex').value, shade: E('#p_shade').value.trim() || null, description: E('#p_desc').value.trim() || null, specifications: E('#p_spec').value.trim() || null, care_instructions: E('#p_care').value.trim() || null, shipping_info: E('#p_ship').value.trim() || null, natural_dye: E('#p_dye').checked, natural_dye_info: E('#p_dyei').value.trim() || null, handloom_verified: hm, featured: E('#p_feat').checked };
          if (!row.name || !row.category_id) throw new Error('Please enter a name and choose a category.');
          if (id) { await DB.update('products', id, row); toast('Product saved.', 'good'); m.close(); MODS.products(box); }
          else { row.sku = sku; row.slug = slugify(row.name) + '-' + sku.toLowerCase().replace(/[^a-z0-9]/g, ''); const created = await DB.insert('products', row); const open = parseInt(E('#p_open').value) || 0;
            if (open > 0) { const [v] = await DB.list('product_variants', { filters: [['product_id', 'eq', created.id]] }); await DB.rpc('admin_adjust_stock', { p_variant: v.id, p_action: 'add', p_qty: open, p_reason: 'Opening stock' }); }
            toast('Product created. Now add photographs.', 'good'); m.close(); productForm(created.id); }
        } catch (x) { e.textContent = x.message; busy(b, false); }
      };
      const ar = E('#arch'); if (ar) ar.onclick = async () => { if (await confirmBox('Archive this product? It disappears from the website but its history is kept.', 'Archive')) { try { await DB.update('products', id, { status: 'archived', featured: false }); m.close(); MODS.products(box); } catch (x) { err(x); } } };
      if (!id) return;
      const drawImgs = () => { E('#imgs').innerHTML = imgs.map((i, n) => `<figure><img src="${esc(i.url)}" alt=""><figcaption><button type="button" data-u="${n}" aria-label="Move earlier">←</button><button type="button" data-d="${n}" aria-label="Move later">→</button><button type="button" data-x="${n}" aria-label="Delete picture">✕</button></figcaption></figure>`).join('') || '<p class="muted small">No photographs yet.</p>'; };
      drawImgs();
      E('#imgs').onclick = async ev => {
        const b = ev.target.closest('button'); if (!b) return;
        try {
          if (b.dataset.x != null) { const i = imgs[+b.dataset.x]; if (!await confirmBox('Delete this picture?', 'Delete')) return; await DB.remove('product_images', i.id); const path = i.url.split('/product-images/')[1]; if (path) await DB.removeFile('product-images', decodeURIComponent(path)).catch(() => {}); imgs.splice(+b.dataset.x, 1); }
          else { const n = +(b.dataset.u ?? b.dataset.d), t = b.dataset.u != null ? n - 1 : n + 1; if (t < 0 || t >= imgs.length) return; [imgs[n], imgs[t]] = [imgs[t], imgs[n]]; for (let k = 0; k < imgs.length; k++) { imgs[k].sort_order = k; await DB.update('product_images', imgs[k].id, { sort_order: k }); } }
          drawImgs();
        } catch (x) { err(x); }
      };
      E('#pimg').onchange = async ev => {
        const files = [...ev.target.files]; if (!files.length) return;
        try { for (const f of files) { toast('Uploading ' + f.name + '…'); const c = await compress(f); const ext = c.type === 'image/webp' ? 'webp' : c.type === 'image/png' ? 'png' : 'jpg';
            const url = await DB.uploadPublic('product-images', `${id}/${crypto.randomUUID()}.${ext}`, c); const row = await DB.insert('product_images', { product_id: id, url, alt: p.name, sort_order: imgs.length }); imgs.push(row); drawImgs(); }
          toast('Photographs added.', 'good'); } catch (x) { err(x); } finally { ev.target.value = ''; }
      };
      $$('[data-tg]', m.el).forEach(b => b.onclick = async () => { try { await DB.update('product_variants', b.dataset.tg, { is_active: b.dataset.on !== 'true' }); m.close(); productForm(id); } catch (x) { err(x); } });
      E('#vf').onsubmit = async ev => { ev.preventDefault(); try { const size = E('#v_size').value.trim(); const vsku = (E('#v_sku').value.trim() || p.sku + '-' + size.toUpperCase().replace(/[^A-Z0-9]/g, '')).toUpperCase(); const v = await DB.insert('product_variants', { product_id: id, sku: vsku, size, price_override: num(E('#v_price').value) }); const o = parseInt(E('#v_open').value) || 0; if (o > 0) await DB.rpc('admin_adjust_stock', { p_variant: v.id, p_action: 'add', p_qty: o, p_reason: 'Opening stock' }); toast('Variant added.', 'good'); m.close(); productForm(id); } catch (x) { err(x); } };
    }
  };

  /* ---------------- inventory ---------------- */
  MODS.inventory = async box => {
    const [rows, cats, mats, tx] = await Promise.all([
      DB.list('inventory', { select: '*, product_variants(id,sku,size,products(id,name,category_id,material_id,colour_name,status))', limit: 5000 }),
      DB.list('product_categories', { select: 'id,name', order: 'name' }), DB.list('materials', { select: 'id,name', order: 'name' }),
      DB.list('inventory_transactions', { order: 'created_at', ascending: false, limit: 15 })]);
    const items = rows.map(r => ({ ...r, v: r.product_variants, p: r.product_variants?.products, avail: r.on_hand - r.reserved })).filter(r => r.p);
    const sum = k => items.reduce((n, i) => n + i[k], 0), prodCount = new Set(items.map(i => i.p.id)).size;
    const lowN = items.filter(i => i.avail > 0 && i.avail <= i.low_threshold).length, outN = items.filter(i => i.avail <= 0).length;
    const st = (n, l) => h`<div class="stat"><b>${n}</b><span>${l}</span></div>`;
    box.innerHTML = h`<div class="row" style="justify-content:space-between"><h2>Inventory</h2><button class="btn ghost sm" id="expi">Export CSV</button></div>
      <div class="cards">${st(prodCount, 'Total products')}${st(sum('on_hand'), 'Total stock')}${st(items.reduce((n, i) => n + i.avail, 0), 'Available')}${st(sum('reserved'), 'Reserved')}${st(sum('sold'), 'Sold')}${st(sum('damaged'), 'Damaged')}${st(sum('returned'), 'Returned')}${st(lowN, 'Low stock')}${st(outN, 'Out of stock')}</div>
      <div class="toolbar"><input id="is" type="search" placeholder="Search SKU or product" aria-label="Search"><select id="ic" aria-label="Category"><option value="">All categories</option>${cats.map(c => h`<option value="${c.id}">${c.name}</option>`)}</select><select id="im" aria-label="Material"><option value="">All materials</option>${mats.map(c => h`<option value="${c.id}">${c.name}</option>`)}</select><input id="icol" placeholder="Colour" aria-label="Colour" style="min-width:110px"><select id="ist" aria-label="Stock status"><option value="">All stock</option><option value="in">In stock</option><option value="low">Low stock</option><option value="out">Out of stock</option></select></div>
      <div id="il"></div><h3 style="margin-top:30px">Recent stock changes</h3>${tx.length ? h`<div class="tablewrap"><table class="table"><thead><tr><th>When</th><th>SKU</th><th>What</th><th>Change</th><th>New</th><th>Reason</th></tr></thead><tbody>${tx.map(t => h`<tr><td>${fmtDate(t.created_at)}</td><td>${t.sku}</td><td>${label(t.kind)} (${t.bucket})</td><td>${t.change > 0 ? '+' : ''}${t.change}</td><td>${t.new_quantity}</td><td>${t.reason || ''}</td></tr>`)}</tbody></table></div>` : h`<p class="muted">No changes yet.</p>`}`.s;
    const draw = () => {
      const t = $('#is', box).value.toLowerCase(), c = $('#ic', box).value, mt = $('#im', box).value, col = $('#icol', box).value.toLowerCase(), s = $('#ist', box).value;
      const l = items.filter(i => (!t || i.v.sku.toLowerCase().includes(t) || i.p.name.toLowerCase().includes(t)) && (!c || i.p.category_id === c) && (!mt || i.p.material_id === mt) && (!col || (i.p.colour_name || '').toLowerCase().includes(col)) && (!s || (s === 'in' ? i.avail > i.low_threshold : s === 'low' ? i.avail > 0 && i.avail <= i.low_threshold : i.avail <= 0)));
      $('#il', box).innerHTML = h`<div class="tablewrap"><table class="table"><thead><tr><th>SKU</th><th>Product</th><th>Size</th><th>On hand</th><th>Reserved</th><th>Available</th><th>Sold</th><th>Alert at</th><th></th></tr></thead><tbody>${l.length ? l.map(i => h`<tr><td>${i.v.sku}</td><td>${i.p.name}${i.p.status !== 'published' ? h` <span class="status">${label(i.p.status)}</span>` : ''}</td><td>${i.v.size || ''}</td><td>${i.on_hand}</td><td>${i.reserved}</td><td><strong class="${i.avail <= 0 ? 'err' : ''}">${i.avail}</strong></td><td>${i.sold}</td><td>${i.low_threshold}</td><td><button class="btn ghost sm" data-a="${i.variant_id}">Update</button></td></tr>`) : h`<tr><td colspan="9" class="muted">Nothing matches.</td></tr>`}</tbody></table></div>`.s;
      $$('[data-a]', box).forEach(b => b.onclick = () => adjust(items.find(i => i.variant_id === b.dataset.a)));
    };
    ['input', 'change'].forEach(ev => ['is', 'ic', 'im', 'icol', 'ist'].forEach(i => $('#' + i, box).addEventListener(ev, draw))); draw();
    $('#expi', box).onclick = () => csvDownload('inventory', items.map(i => ({ sku: i.v.sku, product: i.p.name, size: i.v.size, on_hand: i.on_hand, reserved: i.reserved, available: i.avail, sold: i.sold, damaged: i.damaged, returned: i.returned, low_threshold: i.low_threshold })));
    function adjust(i) {
      const m = modal(h`<h3>${i.p.name} <small class="muted">${i.v.sku}${i.v.size ? ' · ' + i.v.size : ''}</small></h3><p>On hand <strong>${i.on_hand}</strong> · Reserved <strong>${i.reserved}</strong> · Available <strong>${i.avail}</strong></p>
        <form id="af"><div class="grid3"><div class="field"><label for="a_act">What happened?</label><select id="a_act"><option value="add">Add stock</option><option value="reduce">Reduce stock</option><option value="damaged">Record damaged</option><option value="returned">Record returned</option><option value="correction">Stock correction (set exact count)</option></select></div><div class="field"><label for="a_q">Quantity</label><input id="a_q" type="number" min="0" required></div><div class="field"><label for="a_r">Reason</label><input id="a_r" placeholder="For example, new delivery" required></div></div><p class="small muted">Stock reserved by orders is released automatically when an order is cancelled, and deducted once when it is shipped.</p><p class="err form-msg" role="alert"></p><button class="btn">Save change</button></form>
        <hr class="rule" style="margin:20px 0"><form id="tf" class="row"><label for="a_t">Low-stock alert at</label><input id="a_t" type="number" min="0" value="${i.low_threshold}" style="max-width:100px"><button class="btn ghost sm">Save alert level</button></form>`);
      $('#af', m.el).onsubmit = async ev => { ev.preventDefault(); const b = $('button', ev.target); try { busy(b, true); await DB.rpc('admin_adjust_stock', { p_variant: i.variant_id, p_action: $('#a_act', m.el).value, p_qty: parseInt($('#a_q', m.el).value), p_reason: $('#a_r', m.el).value }); m.close(); toast('Stock updated.', 'good'); MODS.inventory(box); } catch (x) { $('.form-msg', m.el).textContent = x.message; busy(b, false); } };
      $('#tf', m.el).onsubmit = async ev => { ev.preventDefault(); try { await DB.rpc('admin_set_threshold', { p_variant: i.variant_id, p_threshold: parseInt($('#a_t', m.el).value) }); m.close(); MODS.inventory(box); } catch (x) { err(x); } };
    }
  };

  /* ---------------- orders ---------------- */
  MODS.orders = async (box, q) => {
    const rows = await DB.list('orders', { order: 'created_at', ascending: false, limit: 1000 });
    box.innerHTML = h`<div class="row" style="justify-content:space-between"><h2>Orders</h2><button class="btn ghost sm" id="expo">Export CSV</button></div>
      <div class="toolbar"><input id="os" type="search" placeholder="Search order no, name, mobile" aria-label="Search"><select id="ost" aria-label="Status"><option value="">All statuses</option>${ORDER_STATUSES.map(s => h`<option value="${s}">${NW.stageName(s)}</option>`)}</select><select id="op" aria-label="Payment"><option value="">Any payment</option>${['pending', 'paid', 'failed', 'refunded'].map(s => h`<option value="${s}">${label(s)}</option>`)}</select></div><div id="ol"></div>`.s;
    const draw = () => { const t = $('#os', box).value.toLowerCase(), s = $('#ost', box).value, p = $('#op', box).value;
      const l = rows.filter(o => (!t || [o.order_no, o.customer_name, o.customer_mobile, o.customer_email].join(' ').toLowerCase().includes(t)) && (!s || o.status === s) && (!p || o.payment_status === p));
      $('#ol', box).innerHTML = h`<div class="tablewrap"><table class="table"><thead><tr><th>Order</th><th>Date</th><th>Customer</th><th>Status</th><th>Payment</th><th>Total</th><th></th></tr></thead><tbody>${l.length ? l.map(o => h`<tr><td><strong>${o.order_no}</strong></td><td>${fmtDate(o.created_at)}</td><td>${o.customer_name || ''}<div class="small muted">${o.customer_mobile || ''}</div></td><td><span class="status ${o.status === 'cancelled' ? 'bad' : o.status === 'delivered' ? 'good' : 'warn'}">${NW.stageName(o.status)}</span></td><td>${label(o.payment_status)}</td><td>${money(o.total)}</td><td><button class="btn ghost sm" data-o="${o.id}">Manage</button></td></tr>`) : h`<tr><td colspan="7" class="muted">No orders yet.</td></tr>`}</tbody></table></div>`.s;
      $$('[data-o]', box).forEach(b => b.onclick = () => manage(b.dataset.o)); };
    ['input', 'change'].forEach(ev => ['os', 'ost', 'op'].forEach(i => $('#' + i, box).addEventListener(ev, draw))); draw();
    $('#expo', box).onclick = () => csvDownload('orders', rows);
    if (q && q.open) manage(q.open);
    async function manage(id) {
      const [[o], items, hist, notes, pack, ship] = await Promise.all([DB.list('orders', { filters: [['id', 'eq', id]] }), DB.list('order_items', { filters: [['order_id', 'eq', id]] }), DB.list('order_status_history', { filters: [['order_id', 'eq', id]], order: 'created_at', ascending: false }), DB.list('internal_notes', { filters: [['entity', 'eq', 'order'], ['entity_id', 'eq', id]], order: 'created_at', ascending: false }), DB.list('packaging_records', { filters: [['order_id', 'eq', id]] }), DB.list('shipping_records', { filters: [['order_id', 'eq', id]] })]);
      const m = modal(h`<h3>Order ${o.order_no} <span class="status">${NW.stageName(o.status)}</span></h3>
        <div class="split"><div><p><strong>${o.customer_name || ''}</strong><br>${o.customer_mobile || ''}<br>${o.customer_email || ''}</p><p class="small">${o.ship_line1 ? [o.ship_line1, o.ship_line2, o.ship_city, o.ship_state, o.ship_pincode, o.ship_country].filter(Boolean).join(', ') : 'No delivery address on file.'}</p>
          <table class="table"><tbody>${items.map(i => h`<tr><td>${i.name}<div class="small muted">${i.sku || ''} ${i.size || ''}</div></td><td>× ${i.qty}</td><td>${money(i.line_total)}</td></tr>`)}</tbody></table>
          <p>Subtotal ${money(o.subtotal)} · Discount ${money(o.discount_total)}${o.discount_code ? ' (' + o.discount_code + ')' : ''} · Shipping ${money(o.shipping_total)}<br><strong>Total ${money(o.total)}</strong></p>
          <p class="small">Stock: ${o.stock_deducted ? 'deducted (shipped)' : o.stock_released ? 'released' : o.stock_reserved ? 'reserved' : 'not tracked'}</p>
          <h4>Payment: ${label(o.payment_status)}</h4><form id="pay" class="row"><select id="pay_s" aria-label="Payment status">${['pending', 'paid', 'failed', 'refunded'].map(s => h`<option value="${s}" ${s === o.payment_status ? 'selected' : ''}>${label(s)}</option>`)}</select><input id="pay_n" placeholder="Note, e.g. UPI ref (private)" style="max-width:230px"><button class="btn ghost sm">Update payment</button></form><p class="small muted">Mark "Paid" only when you have really received the money.</p></div>
        <div><h4>Update progress</h4><form id="st"><div class="field"><label for="st_s">New stage</label><select id="st_s">${ORDER_STATUSES.map(s => h`<option value="${s}" ${s === o.status ? 'selected' : ''}>${NW.stageName(s)}</option>`)}</select></div><div class="field"><label for="st_m">Message</label><textarea id="st_m" placeholder="Written for the customer if 'visible' is ticked"></textarea></div><label class="check"><input type="checkbox" id="st_v" checked> Visible to the customer (untick for a private note)</label><div class="field" style="margin-top:10px"><label for="st_p">Progress photograph (optional)</label><input type="file" id="st_p" accept="image/jpeg,image/png,image/webp"></div><p class="err form-msg" role="alert"></p><button class="btn">Save update</button></form></div></div>
        <h4>Packaging</h4><p class="small">${pack.length ? pack.map(x => label(x.packaging_type) + ': ' + label(x.status)).join('; ') : 'No packaging record.'} <a href="#/admin/packaging">Open Packaging</a> · Shipping: ${ship.length ? ship.map(x => (x.courier || '') + ' ' + (x.tracking_no || '')).join('; ') : 'none'} <a href="#/admin/shipping">Open Shipping</a></p>
        <h4>Private notes</h4><form id="nf" class="row" style="flex-wrap:nowrap"><input id="nf_t" placeholder="Add a private note (customers never see these)"><button class="btn ghost sm">Add</button></form>${notes.map(n => h`<p class="small" style="margin:6px 0">${fmtDate(n.created_at)}: ${n.note}</p>`)}
        <h4>History</h4>${hist.map(x => h`<p class="small" style="margin:4px 0">${fmtDate(x.created_at)} · <strong>${NW.stageName(x.status)}</strong> ${x.is_public ? '' : '(private) '}${x.message || ''}</p>`)}`, { wide: true });
      $('#st', m.el).onsubmit = async ev => { ev.preventDefault(); const b = $('button', ev.target), e = $('.form-msg', ev.target);
        try { busy(b, true); let photo = null; const f = $('#st_p', m.el).files[0]; if (f) photo = await DB.uploadPublic('production-photos', id + '/' + crypto.randomUUID() + '.' + ({ 'image/png': 'png', 'image/webp': 'webp' }[f.type] || 'jpg'), await compress(f));
          await DB.rpc('admin_update_order', { p_order: id, p_status: $('#st_s', m.el).value, p_message: $('#st_m', m.el).value, p_public: $('#st_v', m.el).checked, p_photo: photo }); m.close(); toast('Order updated.', 'good'); MODS.orders(box); } catch (x) { e.textContent = x.message; busy(b, false); } };
      $('#pay', m.el).onsubmit = async ev => { ev.preventDefault(); try { await DB.rpc('admin_set_payment', { p_order: id, p_status: $('#pay_s', m.el).value, p_note: $('#pay_n', m.el).value }); m.close(); toast('Payment status saved.', 'good'); MODS.orders(box); } catch (x) { err(x); } };
      $('#nf', m.el).onsubmit = async ev => { ev.preventDefault(); const t = $('#nf_t', m.el).value.trim(); if (!t) return; try { await DB.insert('internal_notes', { entity: 'order', entity_id: id, note: t, admin_id: S.user.id }); m.close(); manage(id); } catch (x) { err(x); } };
    }
  };

  /* ---------------- enquiries (custom saree and natural dye) ---------------- */
  async function enquiryModule(box, table, title, statuses, convertible) {
    const rows = await DB.list(table, { order: 'created_at', ascending: false, limit: 1000 });
    box.innerHTML = h`<div class="row" style="justify-content:space-between"><h2>${title}</h2><button class="btn ghost sm" id="exe">Export CSV</button></div><div class="tablewrap"><table class="table"><thead><tr><th>ID</th><th>Date</th><th>Customer</th><th>Details</th><th>Status</th><th>Quote</th><th></th></tr></thead><tbody>${rows.length ? rows.map((r, i) => h`<tr><td><strong>${r.enquiry_code}</strong></td><td>${fmtDate(r.created_at)}</td><td>${r.name}<div class="small muted">${r.mobile}</div></td><td class="small">${convertible ? `${r.material || ''} · ${r.colour_name || ''} · ${r.design || ''} × ${r.quantity}${r.estimated_total ? ' · est. ' + money(r.estimated_total) : ''}` : `${r.preferred_colour || ''} ${r.custom_shade || ''}`}</td><td><span class="status warn">${label(r.status)}</span></td><td>${r.quotation_amount ? money(r.quotation_amount) : ''}</td><td><button class="btn ghost sm" data-i="${i}">Review</button></td></tr>`) : h`<tr><td colspan="7" class="muted">No enquiries yet.</td></tr>`}</tbody></table></div>`.s;
    $('#exe', box).onclick = () => csvDownload(table, rows.map(r => ({ ...r, reference_paths: (r.reference_paths || []).join(' | ') })));
    $$('[data-i]', box).forEach(b => b.onclick = () => open(rows[+b.dataset.i]));
    async function open(r) {
      const notes = await DB.list('internal_notes', { filters: [['entity', 'eq', table], ['entity_id', 'eq', r.id]], order: 'created_at', ascending: false });
      const urls = []; for (const p of r.reference_paths || []) { try { urls.push(await DB.signedUrl('reference-uploads', p)); } catch (e) { /* skip */ } }
      const fields = convertible ? [['Material', r.material], ['Colour', `${r.colour_name || ''} ${r.colour_hex || ''}`], ['Custom colour request', r.custom_colour_request], ['Design', r.design], ['Zari', r.zari], ['Natural dye', r.natural_dye ? 'Yes' : 'No'], ['Imprinting / extras', r.imprinting], ['Quantity', r.quantity], ['Estimated price per saree (shown to customer)', r.estimated_unit_price ? money(r.estimated_unit_price) : ''], ['Estimated total (shown to customer)', r.estimated_total ? money(r.estimated_total) : ''], ['Customer notes', r.notes]] : [['Source', label(r.source)], ['Preferred colour', r.preferred_colour], ['Custom shade', r.custom_shade], ['Message', r.message]];
      const m = modal(h`<h3>${r.enquiry_code}</h3><p><strong>${r.name}</strong> · ${r.mobile} · ${r.email}</p>
        <dl class="specs">${fields.filter(f => f[1]).map(f => h`<dt>${f[0]}</dt><dd>${f[1]}</dd>`)}</dl>${urls.length ? h`<p class="small">Reference pictures (links expire in 10 minutes):</p><div class="imgrow">${urls.map(u => h`<a href="${u}" target="_blank" rel="noopener"><img src="${u}" alt="Reference" style="width:110px;height:110px;object-fit:cover"></a>`)}</div>` : ''}
        <form id="ef"><div class="grid3"><div class="field"><label for="e_s">Status</label><select id="e_s">${statuses.map(s => h`<option value="${s}" ${s === r.status ? 'selected' : ''}>${label(s)}</option>`)}</select></div><div class="field"><label for="e_a">Quotation (INR, total)</label><input id="e_a" type="number" step="0.01" min="0" value="${r.quotation_amount ?? ''}"></div></div><div class="field"><label for="e_n">Quotation note (the customer sees this)</label><textarea id="e_n">${r.quotation_note || ''}</textarea></div><p class="err form-msg" role="alert"></p><div class="row"><button class="btn">Save</button>${convertible && r.status === 'accepted' ? h`<button type="button" class="btn gold" id="conv">Convert to order</button>` : ''}</div></form>
        <h4 style="margin-top:20px">Private notes</h4><form id="en" class="row" style="flex-wrap:nowrap"><input id="en_t" placeholder="Add a private note"><button class="btn ghost sm">Add</button></form>${notes.map(n => h`<p class="small" style="margin:6px 0">${fmtDate(n.created_at)}: ${n.note}</p>`)}`, { wide: true });
      $('#ef', m.el).onsubmit = async ev => { ev.preventDefault(); const b = $('button', ev.target), e = $('.form-msg', ev.target); try { busy(b, true); await DB.update(table, r.id, { status: $('#e_s', m.el).value, quotation_amount: num($('#e_a', m.el).value), quotation_note: $('#e_n', m.el).value.trim() || null }); m.close(); toast('Saved.', 'good'); enquiryModule(box, table, title, statuses, convertible); } catch (x) { e.textContent = x.message; busy(b, false); } };
      const cv = $('#conv', m.el); if (cv) cv.onclick = async () => { try { const oid = await DB.rpc('admin_convert_enquiry', { p_enquiry: r.id }); m.close(); toast('Order created.', 'good'); go('/admin/orders?open=' + oid); } catch (x) { $('.form-msg', m.el).textContent = x.message; } };
      $('#en', m.el).onsubmit = async ev => { ev.preventDefault(); const t = $('#en_t', m.el).value.trim(); if (!t) return; try { await DB.insert('internal_notes', { entity: table, entity_id: r.id, note: t, admin_id: S.user.id }); m.close(); open(r); } catch (x) { err(x); } };
    }
  }
  MODS.enquiries = box => enquiryModule(box, 'custom_saree_enquiries', 'Custom Saree Enquiries', ['new', 'in_review', 'quoted', 'accepted', 'rejected', 'converted'], true);
  MODS.dye = box => enquiryModule(box, 'natural_dye_enquiries', 'Natural Dye Enquiries', ['new', 'in_review', 'quoted', 'accepted', 'rejected', 'closed'], false);

  /* ---------------- analytics ---------------- */
  MODS.analytics = async box => {
    const [orders, items, prods, mats, ce, prod, tx] = await Promise.all([
      DB.list('orders', { select: 'id,status,payment_status,total,created_at,order_type', limit: 5000 }), DB.list('order_items', { select: 'order_id,product_id,name,qty,line_total', limit: 20000 }),
      DB.list('products', { select: 'id,name,material_id,colour_name,status,created_at', limit: 5000 }), DB.list('materials', { select: 'id,name' }),
      DB.list('custom_saree_enquiries', { select: 'status,material,colour_name,created_at', limit: 5000 }), DB.list('production_assignments', { select: 'artisan_id,status,expected_date', limit: 5000 }),
      DB.list('inventory_transactions', { select: 'kind,change,created_at', order: 'created_at', ascending: false, limit: 3000 })]);
    const artisans = await DB.list('artisans', { select: 'id,name' }).catch(() => []);
    const counted = o => o.payment_status === 'paid' && o.status !== 'cancelled';           // cancelled and unpaid orders never count as revenue
    const good = new Set(orders.filter(counted).map(o => o.id));
    const byDay = {}, byMonth = {}; for (const o of orders.filter(counted)) { const d = day(o.created_at); byDay[d] = (byDay[d] || 0) + Number(o.total); const mo = d.slice(0, 7); byMonth[mo] = (byMonth[mo] || 0) + Number(o.total); }
    const days = [...Array(30)].map((_, i) => day(new Date(Date.now() - (29 - i) * 864e5))), months = [...Array(12)].map((_, i) => { const d = new Date(); d.setMonth(d.getMonth() - (11 - i), 1); return day(d).slice(0, 7); });
    const bars = (keys, map) => { const mx = Math.max(1, ...keys.map(k => map[k] || 0)); return h`<div class="bars">${keys.map(k => h`<div style="height:${Math.max(2, (map[k] || 0) / mx * 100)}%" data-tip="${k}: ${money(map[k] || 0)}"></div>`)}</div>`; };
    const tally = (arr, f) => { const m = {}; for (const x of arr) { const k = f(x); if (k) m[k] = (m[k] || 0) + (x.qty || 1); } return Object.entries(m).sort((a, b) => b[1] - a[1]).slice(0, 8); };
    const hb = list => { const mx = Math.max(1, ...list.map(x => x[1])); return list.length ? h`${list.map(x => h`<div class="hbar"><i style="width:${x[1] / mx * 160}px"></i><span>${x[0]} (${x[1]})</span></div>`)}` : h`<p class="muted small">No data yet.</p>`; };
    const sold = items.filter(i => good.has(i.order_id)), pm = Object.fromEntries(prods.map(p => [p.id, p])), mm = Object.fromEntries(mats.map(m => [m.id, m.name]));
    const best = tally(sold, i => i.name), popMat = tally(sold, i => mm[pm[i.product_id]?.material_id]), popCol = tally(sold, i => pm[i.product_id]?.colour_name);
    const soldIds = new Set(sold.filter(i => orders.find(o => o.id === i.order_id && Date.now() - new Date(o.created_at) < 90 * 864e5)).map(i => i.product_id));
    const slow = prods.filter(p => p.status === 'published' && !soldIds.has(p.id) && Date.now() - new Date(p.created_at) > 90 * 864e5).slice(0, 10);
    const rev = [...good].reduce((n, id) => n + Number(orders.find(o => o.id === id).total), 0);
    const move = {}; for (const t of tx.filter(t => Date.now() - new Date(t.created_at) < 30 * 864e5)) move[label(t.kind)] = (move[label(t.kind)] || 0) + Math.abs(t.change);
    const an = Object.fromEntries(artisans.map(a => [a.id, a.name])), work = tally(prod.filter(p => p.status !== 'completed'), p => an[p.artisan_id]);
    const delayed = prod.filter(p => p.status === 'delayed' || (p.status !== 'completed' && p.expected_date && p.expected_date < day(new Date()))).length;
    const st = (n, l) => h`<div class="stat"><b>${n}</b><span>${l}</span></div>`;
    box.innerHTML = h`<h2>Analytics</h2><p class="small muted">Revenue counts only orders that are <strong>paid</strong> and <strong>not cancelled</strong>.</p>
      <div class="cards">${st(orders.length, 'Total orders')}${st(orders.filter(o => o.status !== 'cancelled').length, 'Confirmed (not cancelled)')}${st(orders.filter(o => o.status === 'cancelled').length, 'Cancelled')}${st(orders.filter(o => !['delivered', 'cancelled'].includes(o.status)).length, 'Outstanding')}${st(money(rev), 'Revenue')}${st(ce.length, 'Custom enquiries')}${st(delayed, 'Delayed production jobs')}</div>
      <h3>Daily sales, last 30 days</h3>${bars(days, byDay)}<h3 style="margin-top:26px">Monthly sales, last 12 months</h3>${bars(months, byMonth)}
      <div class="split" style="margin-top:26px"><div><h3>Best-selling products</h3>${hb(best)}<h3>Popular materials</h3>${hb(popMat)}<h3>Popular colours</h3>${hb(popCol)}</div>
      <div><h3>Stock movement, last 30 days</h3>${hb(Object.entries(move))}<h3>Custom enquiries by status</h3>${hb(tally(ce, c => label(c.status)))}<h3>Artisan workload (open jobs)</h3>${hb(work)}<h3>Slow-moving (no sales in 90 days)</h3>${slow.length ? h`<ul>${slow.map(p => h`<li>${p.name}</li>`)}</ul>` : h`<p class="muted small">None.</p>`}</div></div>
      <div class="row" style="margin-top:20px"><button class="btn ghost sm" id="x1">Export orders</button><button class="btn ghost sm" id="x2">Export custom enquiries</button><button class="btn ghost sm" id="x3">Export production</button></div>`.s;
    $('#x1', box).onclick = () => csvDownload('orders', orders); $('#x2', box).onclick = async () => csvDownload('custom-enquiries', (await DB.list('custom_saree_enquiries', { limit: 5000 })).map(r => ({ ...r, reference_paths: (r.reference_paths || []).join(' | ') }))); $('#x3', box).onclick = async () => csvDownload('production', await DB.list('production_assignments', { limit: 5000 }));
  };
})();
