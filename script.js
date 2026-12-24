/* =====================================================================
   NOOLIZHAI WORKS  |  script.js   (storefront, accounts, cart, checkout, customise)
   Pages use "#/" addresses (for example  #/collections) so they work on GitHub Pages.
   The admin area lives in admin.js and uses the same helpers.
   ===================================================================== */
const NW = (() => {
  'use strict';

  /* ---------------- tiny helpers ---------------- */
  const S = { settings: {}, session: null, user: null, profile: null, roles: [], cats: [], cart: [], nav: 0 };
  const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  class Raw { constructor(s) { this.s = s; } }
  const raw = s => new Raw(String(s));
  const val = v => v instanceof Raw ? v.s : Array.isArray(v) ? v.map(val).join('') : esc(v);
  const h = (strs, ...vals) => new Raw(strs.reduce((o, s, i) => o + s + (i < vals.length ? val(vals[i]) : ''), ''));
  const $ = (sel, root = document) => root.querySelector(sel);
  const $$ = (sel, root = document) => [...root.querySelectorAll(sel)];
  const money = n => new Intl.NumberFormat('en-IN', { style: 'currency', currency: 'INR', maximumFractionDigits: 2 }).format(Number(n) || 0);
  const fmtDate = d => d ? new Date(d).toLocaleString('en-IN', { dateStyle: 'medium', timeStyle: 'short' }) : '';
  const biz = (k, d = '') => (S.settings[k] ?? d) || d;
  const wait = ms => new Promise(r => setTimeout(r, ms));
  const store = {
    get(k, d) { try { const v = localStorage.getItem(k); return v ? JSON.parse(v) : d; } catch (e) { return d; } },
    set(k, v) { try { localStorage.setItem(k, JSON.stringify(v)); } catch (e) { /* storage may be blocked */ } }
  };
  const label = s => String(s || '').replace(/_/g, ' ').replace(/^./, c => c.toUpperCase());

  function toast(msg, kind = '') {
    const t = document.createElement('div'); t.className = 'toast ' + kind; t.textContent = msg; $('#toasts').appendChild(t);
    setTimeout(() => t.remove(), kind === 'bad' ? 7000 : 4000);
  }
  function setMeta(title, desc) {
    document.title = title ? title + ' | Noolizhai Works' : 'Noolizhai Works | Authentic Indian Handloom Textiles';
    const m = $('meta[name=description]'); if (m && desc) m.setAttribute('content', desc);
  }
  function modal(content, { wide } = {}) {
    const root = $('#modal-root'), prev = document.activeElement;
    const bg = document.createElement('div'); bg.className = 'modal-bg';
    bg.innerHTML = '<div class="modal" role="dialog" aria-modal="true" tabindex="-1"><button class="x" aria-label="Close">×</button><div class="mbody"></div></div>';
    const box = $('.modal', bg); if (wide) box.style.width = 'min(1100px,100%)';
    $('.mbody', bg).innerHTML = content instanceof Raw ? content.s : esc(content);
    root.appendChild(bg); box.focus();
    const close = () => { bg.remove(); document.removeEventListener('keydown', onKey); window.removeEventListener('nw-close', close); if (prev && prev.focus && prev.isConnected) prev.focus(); };
    const onKey = e => { if (e.key === 'Escape') close(); };
    document.addEventListener('keydown', onKey); window.addEventListener('nw-close', close);
    $('.x', bg).onclick = close; bg.addEventListener('mousedown', e => { if (e.target === bg) close(); });
    return { el: $('.mbody', bg), close };
  }
  function confirmBox(message, okText = 'Yes, continue') {
    return new Promise(res => {
      const m = modal(h`<p>${message}</p><div class="row"><button class="btn" id="cy">${okText}</button><button class="btn ghost" id="cn">Cancel</button></div>`);
      $('#cy', m.el).onclick = () => { m.close(); res(true); }; $('#cn', m.el).onclick = () => { m.close(); res(false); };
    });
  }
  function busy(btn, on, text) {
    if (!btn) return; if (on) { btn.dataset.t = btn.textContent; btn.disabled = true; btn.textContent = text || 'Please wait…'; } else { btn.disabled = false; btn.textContent = btn.dataset.t || btn.textContent; }
  }
  const waLink = msg => {
    const n = String(biz('business_whatsapp')).replace(/\D/g, '');
    return /^\d{10,15}$/.test(n) ? 'https://wa.me/' + n + '?text=' + encodeURIComponent(msg) : null;
  };
  const validMobile = m => /^(\+?91)?[6-9]\d{9}$/.test(String(m).replace(/[\s-]/g, ''));
  const validEmail = e => /^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(e);
  const sortImgs = p => (p.product_images || []).slice().sort((a, b) => a.sort_order - b.sort_order);
  const slugify = s => String(s).toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '').slice(0, 70);

  /* ---------------- router ---------------- */
  const routes = [];
  function route(pattern, handler) { routes.push([new RegExp('^' + pattern.replace(/:(\w+)/g, '(?<$1>[^/]+)') + '/?$'), handler]); }
  const app = () => $('#app');
  function render(html) { app().innerHTML = html instanceof Raw ? html.s : esc(html); }
  function go(path) { if (location.hash === '#' + path) router(); else location.hash = '#' + path; }
  async function router() {
    const id = ++S.nav;
    window.dispatchEvent(new Event('nw-close'));   // pop-ups never stay open on a new page
    const full = location.hash.slice(1) || '/'; const [path, qs] = full.split('?'); const query = Object.fromEntries(new URLSearchParams(qs || ''));
    $('#nav').classList.remove('open'); $('#menu-btn').setAttribute('aria-expanded', 'false');
    $$('.nav a').forEach(a => a.classList.toggle('on', a.getAttribute('href') === '#' + path));
    for (const [re, fn] of routes) {
      const m = path.match(re); if (!m) continue;
      render(h`<p class="wrap loading" role="status" style="padding:60px 20px">Loading…</p>`);
      try { await fn({ ...(m.groups || {}) }, query, () => id === S.nav); }
      catch (e) { if (id === S.nav) render(h`<section class="section"><div class="wrap"><h2>Something went wrong</h2><p class="err">${e.message}</p><button class="btn" onclick="NW.refresh()">Try again</button></div></section>`); }
      if (id === S.nav) { window.scrollTo(0, 0); app().focus({ preventScroll: true }); }
      return;
    }
    render(notFound());
  }
  const notFound = () => h`<section class="section"><div class="wrap center"><h2>Page not found</h2><p>That page does not exist.</p><a class="btn" href="#/">Return home</a></div></section>`;

  /* ---------------- cart ---------------- */
  const cart = {
    load() { S.cart = store.get('nw_cart', []).filter(i => i && i.variant_id && i.qty > 0); cart.badge(); },
    save() { store.set('nw_cart', S.cart); cart.badge(); },
    badge() { $('#cart-count').textContent = S.cart.reduce((n, i) => n + i.qty, 0); },
    add(item) {
      const ex = S.cart.find(i => i.variant_id === item.variant_id);
      if (ex) ex.qty = Math.min(50, ex.qty + item.qty); else S.cart.push(item); cart.save();
    },
    set(variant, qty) { const i = S.cart.find(x => x.variant_id === variant); if (!i) return; i.qty = Math.max(1, Math.min(50, qty)); cart.save(); },
    remove(variant) { S.cart = S.cart.filter(i => i.variant_id !== variant); cart.save(); },
    clear() { S.cart = []; cart.save(); },
    subtotal: () => S.cart.reduce((n, i) => n + i.price * i.qty, 0)
  };

  /* ---------------- shared pieces ---------------- */
  function dbMissing() {
    return h`<section class="section"><div class="wrap center"><h2>Coming online soon</h2><p class="muted">The shop is being connected to its database. Please write to <a href="mailto:${biz('business_email', 'noolizhaiworks@gmail.com')}">${biz('business_email', 'noolizhaiworks@gmail.com')}</a>.</p></div></section>`;
  }
  const empty = (msg) => h`<div class="empty"><p>${msg}</p><p class="small muted">Write to <a href="mailto:${biz('business_email', 'noolizhaiworks@gmail.com')}">${biz('business_email', 'noolizhaiworks@gmail.com')}</a> to ask what is available.</p></div>`;
  function priceHtml(p) { return p.discount_price != null ? h`<span class="price"><s>${money(p.price)}</s>${money(p.discount_price)}</span>` : h`<span class="price">${money(p.price)}</span>`; }
  function markLogo() { return biz('handloom_mark_url'); }
  function isHandloomMark(p) { return p.weaving_type === 'handloom' && p.handloom_verified === true; }
  function productCard(p) {
    const img = sortImgs(p)[0];
    return h`<a class="pcard" href="#/product/${p.slug}"><div class="ph">${img ? h`<img src="${img.url}" alt="${img.alt || p.name}" loading="lazy" width="600" height="800">` : h`<div class="nophoto">Photograph coming soon</div>`}
      ${isHandloomMark(p) ? h`<span class="badge">${markLogo() ? h`<img src="${markLogo()}" alt="Handloom Mark">` : ''}Authentic Handloom Product</span>` : ''}</div>
      <h3>${p.name}</h3>${priceHtml(p)}</a>`;
  }
  const productGrid = (list, msg) => list && list.length ? h`<div class="products">${list.map(productCard)}</div>` : empty(msg || 'No pieces are listed here yet.');
  function catTile(c) { return h`<a class="tile" href="#/collections/${c.slug}" style="background:${tileTone(c.slug)}">${c.image_url ? h`<img src="${c.image_url}" alt="" loading="lazy">` : ''}<h3>${c.name}</h3><p>${c.description || ''}</p></a>`; }
  function tileTone(slug) { let n = 0; for (const ch of slug) n = (n * 31 + ch.charCodeAt(0)) % 360; return ['#5c1424', '#7a2e3a', '#8a6a3d', '#4d5b43', '#3f2230', '#6b3a24', '#35403f', '#27344f'][n % 8]; }

  /* ---------------- colour picker (full spectrum + named palette) ---------------- */
  function colourPicker(host, { colours = [], value = { name: '', hex: '#7a1f33' }, onChange = () => {}, id = 'cp' } = {}) {
    let hex = value.hex || '#7a1f33', group = 'all', shade = 'all', term = '';
    const groups = ['all', ...new Set(colours.map(c => c.group_name).filter(Boolean))];
    const nameOf = x => { const c = colours.find(c => c.hex.toLowerCase() === x.toLowerCase()); return c ? c.name : ''; };
    host.innerHTML = '';
    const box = document.createElement('div'); box.className = 'cp'; host.appendChild(box);
    box.innerHTML = `<div class="cp-top">
      <div><label for="${id}-pick">Pick any colour</label><input type="color" id="${id}-pick" value="${esc(hex)}"></div>
      <div><label for="${id}-hex">Colour code</label><input id="${id}-hex" value="${esc(hex)}" maxlength="7" style="width:110px" inputmode="text" autocomplete="off"></div>
      <div class="cp-chosen" aria-live="polite"><i></i><div><strong class="cn"></strong><div class="small muted ch"></div></div></div></div>
      <div class="cp-filters" role="group" aria-label="Colour families">${groups.map(g => `<button type="button" class="chip${g === 'all' ? ' on' : ''}" data-g="${esc(g)}">${esc(g === 'all' ? 'All' : label(g))}</button>`).join('')}</div>
      <div class="cp-filters" role="group" aria-label="Shade"><button type="button" class="chip on" data-s="all">Any shade</button><button type="button" class="chip" data-s="light">Light</button><button type="button" class="chip" data-s="medium">Medium</button><button type="button" class="chip" data-s="dark">Dark</button>
        <input type="search" placeholder="Search colour name" aria-label="Search colour name" style="width:190px;margin-left:auto"></div>
      <div class="swatches" role="group" aria-label="Named colours"></div>`;
    const grid = $('.swatches', box), pick = $(`#${id}-pick`, box), hexIn = $(`#${id}-hex`, box);
    function chosen() {
      const n = nameOf(hex) || value.name_override || '';
      $('.cp-chosen i', box).style.background = hex; $('.cn', box).textContent = n || 'Custom colour'; $('.ch', box).textContent = hex.toUpperCase();
      $$('.sw', grid).forEach(b => b.setAttribute('aria-pressed', String(b.dataset.hex.toLowerCase() === hex.toLowerCase())));
      onChange({ name: n || 'Custom colour ' + hex.toUpperCase(), hex });
    }
    function paint() {
      const list = colours.filter(c => (group === 'all' || c.group_name === group) && (shade === 'all' || c.shade_level === shade) && (!term || c.name.toLowerCase().includes(term)));
      grid.innerHTML = list.length ? list.map(c => `<button type="button" class="sw" data-hex="${esc(c.hex)}" aria-pressed="false" title="${esc(c.name)}"><i style="background:${esc(c.hex)}"></i><span>${esc(c.name)}</span></button>`).join('') : '<p class="muted small">No named colours match. Use the colour picker above to choose any shade.</p>';
      chosen();
    }
    box.addEventListener('click', e => {
      const sw = e.target.closest('.sw'); if (sw) { hex = sw.dataset.hex; pick.value = hex; hexIn.value = hex; chosen(); return; }
      const g = e.target.closest('[data-g]'); if (g) { group = g.dataset.g; $$('[data-g]', box).forEach(x => x.classList.toggle('on', x === g)); paint(); }
      const s = e.target.closest('[data-s]'); if (s) { shade = s.dataset.s; $$('[data-s]', box).forEach(x => x.classList.toggle('on', x === s)); paint(); }
    });
    pick.addEventListener('input', () => { hex = pick.value; hexIn.value = hex; chosen(); });
    hexIn.addEventListener('input', () => { let v = hexIn.value.trim(); if (!v.startsWith('#')) v = '#' + v; if (/^#[0-9a-f]{6}$/i.test(v)) { hex = v; pick.value = v; chosen(); } });
    $('input[type=search]', box).addEventListener('input', e => { term = e.target.value.trim().toLowerCase(); paint(); });
    paint();
    return { get: () => ({ name: nameOf(hex) || 'Custom colour ' + hex.toUpperCase(), hex }) };
  }

  /* ---------------- reference image chooser ---------------- */
  function fileBox(id, text) {
    return h`<div class="field"><label for="${id}">${text || 'Reference picture (optional, up to 3 pictures, 5 MB each)'}</label><input type="file" id="${id}" accept="image/jpeg,image/png,image/webp" multiple></div>`;
  }
  async function uploadFiles(input) {
    const files = [...(input?.files || [])].slice(0, 3), paths = [];
    for (const f of files) paths.push(await DB.uploadReference(f));
    return paths;
  }

  /* ---------------- header, footer, account state ---------------- */
  function drawChrome() {
    const e = biz('business_email', 'noolizhaiworks@gmail.com'), ph = biz('business_phone', '+91 76049 57571'), tel = ph.replace(/[^\d+]/g, '');
    const wa = waLink('Hello ' + biz('business_name', 'NOOLIZHAI WORKS') + ', I would like to ask about your textiles.');
    $('#site-footer').innerHTML = h`<div class="wrap"><div class="fgrid">
      <div><img src="images/logo.webp" alt="" width="90" height="90" style="border-radius:50%;margin-bottom:10px"><h4>${biz('business_name', 'NOOLIZHAI WORKS')}</h4><p class="small">${biz('tagline', 'An Exclusive Handloom Saree Store')}</p></div>
      <div><h4>Shop</h4><ul>${S.cats.slice(0, 6).map(c => h`<li><a href="#/collections/${c.slug}">${c.name}</a></li>`)}<li><a href="#/collections">All collections</a></li></ul></div>
      <div><h4>Explore</h4><ul><li><a href="#/customise">Customise Your Saree</a></li><li><a href="#/natural-dye">Natural dye</a></li><li><a href="#/our-story">Our story</a></li><li><a href="#/account">My account</a></li><li><a href="#/contact">Contact</a></li></ul></div>
      <div><h4>Contact</h4><ul><li><a href="mailto:${e}">${e}</a></li><li><a href="tel:${tel}">${ph}</a></li>${wa ? h`<li><a href="${wa}" target="_blank" rel="noopener">WhatsApp us</a></li>` : ''}</ul></div></div>
      <div class="copy">© ${new Date().getFullYear()} ${biz('business_name', 'NOOLIZHAI WORKS')}. All rights reserved. <a href="#/admin/login">Staff login</a></div></div>`.s;
    const a = $('#acct-link'); a.textContent = S.user ? (S.profile?.full_name?.split(' ')[0] || 'Account') : 'Sign in';
    let adm = $('#admin-link');
    if (S.roles.length) { if (!adm) { adm = document.createElement('a'); adm.id = 'admin-link'; adm.className = 'textlink'; adm.href = '#/admin/dashboard'; adm.textContent = 'Admin'; a.before(adm); } }
    else if (adm) adm.remove();
  }
  async function loadUser(session) {
    S.session = session; S.user = session ? session.user : null; S.profile = null; S.roles = [];
    if (S.user) { try { [S.profile, S.roles] = await Promise.all([DB.profile(S.user.id), DB.myRoles()]); } catch (e) { /* keep going */ } }
    drawChrome();
  }
  function requireLogin(next) {
    render(h`<section class="section"><div class="wrap center" style="max-width:520px"><h2>Please sign in</h2><p>You need an account to continue. Browsing never needs one.</p><a class="btn" href="#/account?next=${encodeURIComponent(next)}">Sign in or create an account</a></div></section>`);
  }

  /* ================= PAGES ================= */
  route('/', async () => {
    if (!DB.configured) return render(homeShell([], dbMissingInline()));
    const [prods, testi] = await Promise.all([DB.products({ limit: 40 }), DB.testimonials().catch(() => [])]);
    render(homeShell(prods, null, testi));
  });
  const dbMissingInline = () => h`<div class="empty"><p>Products will appear here soon.</p></div>`;
  function homeShell(prods, placeholder, testi = []) {
    const featured = prods.filter(p => p.featured).slice(0, 8), fresh = prods.slice(0, 8), hand = prods.filter(isHandloomMark).slice(0, 4);
    const video = biz('hero_video_url');
    const e = biz('business_email', 'noolizhaiworks@gmail.com'), ph = biz('business_phone', '+91 76049 57571');
    return h`
    <section class="hero" aria-label="Welcome">
      ${video ? h`<video class="bg" autoplay muted loop playsinline poster="images/hero.webp" aria-hidden="true"><source src="${video}"></video>` : h`<img class="bg" src="images/hero.webp" alt="A burgundy and gold handloom saree on a wooden loom">`}
      <div class="inner"><p class="eyebrow" style="color:var(--gold-2)">Noolizhai Works</p><h1>Threads of Tradition. Woven for Generations.</h1>
        <p>Discover the beauty of authentic Indian textiles, where heritage craftsmanship meets timeless elegance.</p>
        <div class="row"><a class="btn gold" href="#/collections">Explore collections</a><a class="btn ghost" style="color:#fff;border-color:#fff" href="#/customise">Customise Your Saree</a></div></div>
    </section>
    <section class="section"><div class="wrap"><p class="eyebrow">Collections</p><h2>Explore our collections</h2>
      ${S.cats.length ? h`<div class="tiles">${S.cats.slice(0, 6).map(catTile)}</div><p style="margin-top:22px"><a class="btn ghost" href="#/collections">All collections</a></p>` : empty('Collections will appear here soon.')}</div></section>
    <section class="section paper"><div class="wrap"><p class="eyebrow">Featured</p><h2>Featured products</h2>${placeholder || productGrid(featured.length ? featured : fresh, 'Our first pieces are being prepared.')}</div></section>
    <section class="section dark"><div class="wrap split"><div><p class="eyebrow">Craftsmanship</p><h2>Handwoven, made with care</h2><p>${biz('craftsmanship_text')}</p><a class="btn gold" href="#/our-story">Our story</a></div>
      <div><h3>Authentic Handloom Products</h3><p>Eligible handloom pieces carry the official Handloom Mark, shown only after we have verified them. It is never shown on powerloom products.</p></div></div></section>
    <section class="section"><div class="wrap split"><div><p class="eyebrow">Made for you</p><h2>Customise Your Saree</h2><p>Choose your material, colour, design, zari and weaving style. Watch your saree unfold in a 3D preview. We review your request and send a quotation. No payment is required until you approve the quotation.</p><a class="btn" href="#/customise">Start customising</a></div>
      <div class="panel"><h3>New: 3D preview</h3><p class="small">An illustrative preview of your colour, border and zari. Powerloom orders start at 100 sarees.</p></div></div></section>
    <section class="section leaf"><div class="wrap split"><div><p class="eyebrow" style="color:var(--gold-2)">Natural dye</p><h2>Colour from natural sources</h2><p>Natural dye shades vary depending on the dye materials, fibre and dyeing process, and not every colour can be achieved. Tell us what you have in mind and we will tell you honestly what is possible.</p><a class="btn gold" href="#/natural-dye">Explore natural dye</a></div><div></div></div></section>
    ${hand.length ? h`<section class="section"><div class="wrap"><p class="eyebrow">Verified</p><h2>Featured handloom products</h2>${productGrid(hand)}</div></section>` : ''}
    ${testi.length ? h`<section class="section paper"><div class="wrap"><h2>What customers say</h2><div class="tiles">${testi.map(t => h`<blockquote style="margin:0" class="panel"><p>“${t.body}”</p><footer class="small muted">${t.author}${t.location ? ', ' + t.location : ''}</footer></blockquote>`)}</div></div></section>` : ''}
    <section class="section"><div class="wrap split"><div><h2>Stay in touch</h2><p>Receive new arrivals and stories from the loom directly in your inbox. No spam.</p>
      <form id="news" class="row" style="flex-wrap:nowrap"><label class="hide" for="nm">Email</label><input id="nm" type="email" required placeholder="Your email" autocomplete="email"><button class="btn">Subscribe</button></form><p class="form-msg small" id="news-msg"></p></div>
      <div><h2>Contact</h2><p><a href="mailto:${e}">${e}</a><br><a href="tel:${ph.replace(/[^\d+]/g, '')}">${ph}</a></p><a class="btn ghost" href="#/contact">Contact us</a></div></div></section>`;
  }
  document.addEventListener('submit', async e => {
    if (e.target.id !== 'news') return; e.preventDefault();
    const btn = $('button', e.target), msg = $('#news-msg');
    try { busy(btn, true); await DB.subscribe($('#nm').value); msg.textContent = 'Thank you. You are subscribed.'; msg.className = 'form-msg small ok'; e.target.reset(); }
    catch (er) { msg.textContent = /duplicate|exists/i.test(er.message) ? 'You are already subscribed.' : er.message; msg.className = 'form-msg small err'; }
    finally { busy(btn, false); }
  });

  route('/collections', async () => {
    setMeta('Collections', 'Browse sarees, handloom shirts and natural-dyed clothing.');
    render(h`<section class="section"><div class="wrap"><h1 style="font-size:clamp(2.4rem,6vw,4rem)">Collections</h1>${S.cats.length ? h`<div class="tiles">${S.cats.map(catTile)}</div>` : (DB.configured ? empty('No collections yet.') : dbMissingInline())}</div></section>`);
  });

  route('/collections/:slug', async ({ slug }, q, live) => {
    const c = S.cats.find(x => x.slug === slug); if (!c) return render(notFound());
    setMeta(c.name, c.description);
    const prods = await DB.products({ categoryId: c.id, limit: 200 }); if (!live()) return;
    const mats = [...new Set(prods.map(p => p.materials?.name).filter(Boolean))];
    const draw = () => {
      const m = $('#f-mat').value, s = $('#f-sort').value, t = $('#f-q').value.trim().toLowerCase();
      let l = prods.filter(p => (!m || p.materials?.name === m) && (!t || p.name.toLowerCase().includes(t)));
      if (s === 'low') l.sort((a, b) => (a.discount_price ?? a.price) - (b.discount_price ?? b.price)); if (s === 'high') l.sort((a, b) => (b.discount_price ?? b.price) - (a.discount_price ?? a.price));
      $('#plist').innerHTML = productGrid(l, 'Nothing matches those filters.').s;
    };
    render(h`<section class="section"><div class="wrap"><p class="eyebrow"><a href="#/collections">Collections</a></p><h1 style="font-size:clamp(2.4rem,6vw,4rem)">${c.name}</h1><p class="muted">${c.description || ''}</p>
      <div class="toolbar"><input id="f-q" type="search" placeholder="Search this collection" aria-label="Search"><select id="f-mat" aria-label="Material"><option value="">All materials</option>${mats.map(m => h`<option>${m}</option>`)}</select>
      <select id="f-sort" aria-label="Sort"><option value="">Newest</option><option value="low">Price: low to high</option><option value="high">Price: high to low</option></select></div><div id="plist"></div></div></section>`);
    ['f-q', 'f-mat', 'f-sort'].forEach(i => $('#' + i).addEventListener('input', draw)); draw();
  });

  route('/product/:slug', async ({ slug }, q, live) => {
    const p = await DB.product(slug); if (!live()) return; if (!p) return render(notFound());
    const [avail, prov] = await Promise.all([DB.availability(p.id), DB.provenance(p.id)]); if (!live()) return;
    const av = Object.fromEntries(avail.map(a => [a.variant_id, a.available]));
    const variants = (p.product_variants || []).filter(v => v.is_active).sort((a, b) => (b.is_default ? 1 : 0) - (a.is_default ? 1 : 0));
    const imgs = sortImgs(p); const hm = isHandloomMark(p);
    setMeta(p.name, (p.description || '').slice(0, 155));
    const price = p.discount_price ?? p.price;
    const ld = { '@context': 'https://schema.org', '@type': 'Product', name: p.name, sku: p.sku, description: p.description || '', image: imgs.map(i => i.url), offers: { '@type': 'Offer', priceCurrency: 'INR', price: String(price), availability: variants.some(v => av[v.id] > 0) ? 'https://schema.org/InStock' : 'https://schema.org/OutOfStock' } };
    const anyStock = variants.some(v => (av[v.id] || 0) > 0);
    render(h`<section class="section tight"><div class="wrap split">
      <div class="gallery"><div class="main">${imgs[0] ? h`<img id="mainimg" src="${imgs[0].url}" alt="${imgs[0].alt || p.name}">` : h`<div class="nophoto">Photograph coming soon</div>`}</div>
        <div class="thumbs">${imgs.map((i, n) => h`<button type="button" class="${n ? '' : 'on'}" data-src="${i.url}" aria-label="Photo ${n + 1}"><img src="${i.url}" alt=""></button>`)}</div></div>
      <div><p class="eyebrow"><a href="#/collections/${p.product_categories?.slug || ''}">${p.product_categories?.name || 'Collection'}</a></p><h1 style="font-size:clamp(2.2rem,5vw,3.4rem)">${p.name}</h1>
        <p style="font-size:1.4rem">${priceHtml(p)}</p>
        ${hm ? h`<div class="mark-box">${markLogo() ? h`<img src="${markLogo()}" alt="Official Handloom Mark">` : ''}<div><h3>Authentic Handloom Product</h3><p class="small" style="margin:0">Verified by Noolizhai Works as eligible for the Handloom Mark.</p></div></div>` : ''}
        <p>${p.description || ''}</p>
        <form id="addform">
          ${variants.length > 1 ? h`<fieldset style="border:0;padding:0;margin:0 0 14px"><legend class="small">Choose size / option</legend><div class="sizes">${variants.map((v, n) => h`<label><input type="radio" name="variant" value="${v.id}" ${av[v.id] > 0 && n === variants.findIndex(x => av[x.id] > 0) ? 'checked' : ''} ${av[v.id] > 0 ? '' : 'disabled'}><span>${v.size || v.sku}</span></label>`)}</div></fieldset>` : ''}
          <p id="stock" class="small ${anyStock ? 'ok' : 'err'}">${anyStock ? 'In stock' : 'Currently out of stock. Write to us to ask about this piece.'}</p>
          ${anyStock ? h`<div class="row"><div class="qty"><button type="button" id="qm" aria-label="Fewer">−</button><input id="qty" type="number" value="1" min="1" max="50" aria-label="Quantity"><button type="button" id="qp" aria-label="More">+</button></div><button class="btn" id="addbtn">Add to cart</button></div>` : ''}
        </form>
        <div class="row" style="margin-top:14px">${waLink(`Hello, I would like to ask about ${p.name} (${p.sku}).`) ? h`<a class="btn ghost sm" target="_blank" rel="noopener" href="${waLink(`Hello, I would like to ask about ${p.name} (${p.sku}).`)}">Ask on WhatsApp</a>` : ''}<a class="btn ghost sm" href="mailto:${biz('business_email')}?subject=${encodeURIComponent('Enquiry: ' + p.name + ' (' + p.sku + ')')}">Email us</a>${p.natural_dye ? h`<button class="btn ghost sm" id="dyeask" type="button">Ask about natural dye colours</button>` : ''}</div>
        <dl class="specs"><dt>SKU</dt><dd>${p.sku}</dd>${p.materials?.name ? h`<dt>Material</dt><dd>${p.materials.name}</dd>` : ''}${p.colour_name ? h`<dt>Colour</dt><dd>${p.colour_hex ? h`<span style="display:inline-block;width:14px;height:14px;border-radius:50%;background:${p.colour_hex};border:1px solid #0004;vertical-align:-2px"></span> ` : ''}${p.colour_name}${p.shade ? ' (' + p.shade + ')' : ''}</dd>` : ''}
          <dt>Weaving</dt><dd>${p.weaving_type === 'not_applicable' ? 'Not applicable' : label(p.weaving_type)}</dd>${p.natural_dye ? h`<dt>Natural dye</dt><dd>Yes</dd>` : ''}</dl>
        ${p.natural_dye ? h`<div class="panel small"><strong>About natural dye.</strong> ${p.natural_dye_info || ''} Shades can vary between batches.</div>` : ''}
        ${p.specifications ? h`<h4 style="margin-top:22px">Specifications</h4><p style="white-space:pre-line">${p.specifications}</p>` : ''}
        ${p.care_instructions ? h`<h4>Care instructions</h4><p style="white-space:pre-line">${p.care_instructions}</p>` : ''}
        ${p.shipping_info ? h`<h4>Shipping</h4><p style="white-space:pre-line">${p.shipping_info}</p>` : ''}
        ${prov ? h`<div class="story"><h3>THE STORY BEHIND YOUR SAREE</h3>${prov.story ? h`<p>${prov.story}</p>` : ''}<dl>${[['Material source', prov.material_source], ['Supplier', prov.supplier], ['Sourcing location', prov.sourcing_location], ['Dyeing location', prov.dyeing_location], ['Weaving location', prov.weaving_location], ['Artisan or weaving unit', prov.artisan_or_unit], ['Production dates', prov.production_dates], ['Quality check', prov.quality_check], ['Finishing', prov.finishing]].filter(r => r[1]).map(r => h`<dt>${r[0]}</dt><dd>${r[1]}</dd>`)}</dl></div>` : ''}
        ${hm ? h`<details class="panel small"><summary><strong>What is the Handloom Mark?</strong></summary><p style="margin-top:10px">The Handloom Mark is an official mark of the Government of India (Ministry of Textiles) that identifies genuine handloom products. We show it only on products we have verified as eligible. It is not a choice a buyer makes, and it is never shown on powerloom products.</p></details>` : ''}
      </div></div></section><script type="application/ld+json">${raw(JSON.stringify(ld).replace(/</g, '\\u003c'))}</script>`);
    $$('.thumbs button').forEach(b => b.onclick = () => { $('#mainimg').src = b.dataset.src; $$('.thumbs button').forEach(x => x.classList.toggle('on', x === b)); });
    const qty = $('#qty');
    if (qty) { $('#qm').onclick = () => qty.value = Math.max(1, +qty.value - 1); $('#qp').onclick = () => qty.value = Math.min(50, +qty.value + 1); }
    $('#addform').onsubmit = ev => {
      ev.preventDefault();
      const vid = variants.length > 1 ? ($('input[name=variant]:checked')?.value) : variants[0]?.id; if (!vid) return toast('Please choose a size or option.', 'bad');
      const n = Math.max(1, Math.min(50, parseInt(qty.value) || 1)), a = av[vid] || 0, v = variants.find(x => x.id === vid);
      const inCart = S.cart.find(i => i.variant_id === vid)?.qty || 0;
      if (n + inCart > a) return toast(`Only ${a} available${inCart ? ` (you already have ${inCart} in your cart)` : ''}.`, 'bad');
      cart.add({ variant_id: vid, product_id: p.id, slug: p.slug, name: p.name, size: v.size, sku: v.sku, price: v.price_override ?? price, image: imgs[0]?.url || '', qty: n });
      toast('Added to your cart.', 'good');
    };
    const dye = $('#dyeask'); if (dye) dye.onclick = () => dyeModal({ product_id: p.id, source: 'product', message: `About ${p.name} (${p.sku})` });
  });

  /* ---- cart ---- */
  route('/cart', async () => {
    setMeta('Your cart');
    const draw = () => render(h`<section class="section"><div class="wrap"><h1 style="font-size:3rem">Your cart</h1>${!S.cart.length ? h`<div class="empty"><p>Your cart is empty.</p><a class="btn" href="#/collections">Browse collections</a></div>` : h`
      <div>${S.cart.map(i => h`<div class="cartline"><img src="${i.image}" alt="" onerror="this.style.visibility='hidden'"><div><a href="#/product/${i.slug}"><strong>${i.name}</strong></a><div class="small muted">${i.sku}${i.size && i.size !== 'Standard' ? ' · ' + i.size : ''}</div><div>${money(i.price)}</div></div>
        <div style="text-align:right"><div class="qty"><button data-d="-1" data-v="${i.variant_id}" aria-label="Fewer">−</button><input value="${i.qty}" readonly aria-label="Quantity"><button data-d="1" data-v="${i.variant_id}" aria-label="More">+</button></div><div><button class="btn ghost sm" style="margin-top:8px" data-rm="${i.variant_id}">Remove</button></div></div></div>`)}</div>
      <div class="totals"><div><span>Subtotal (estimate)</span><span>${money(cart.subtotal())}</span></div><p class="small muted">Final prices, stock, discounts and shipping are confirmed securely when you place the order.</p><a class="btn" href="#/checkout" style="width:100%;text-align:center">Checkout</a></div>`}</div></section>`);
    draw();
    app().onclick = e => { const b = e.target.closest('[data-d],[data-rm]'); if (!b) return; if (b.dataset.rm) cart.remove(b.dataset.rm); else { const it = S.cart.find(i => i.variant_id === b.dataset.v); cart.set(b.dataset.v, it.qty + +b.dataset.d); } draw(); };
  });

  /* ---- checkout ---- */
  route('/checkout', async (p, q, live) => {
    setMeta('Checkout');
    if (!S.cart.length) return render(h`<section class="section"><div class="wrap center"><h2>Your cart is empty</h2><a class="btn" href="#/collections">Browse collections</a></div></section>`);
    if (!S.user) return requireLogin('/checkout');
    const addrs = await DB.addresses().catch(() => []); if (!live()) return;
    let key = store.get('nw_idem', null); if (!key) { key = crypto.randomUUID(); store.set('nw_idem', key); }
    const a0 = addrs[0] || {};
    render(h`<section class="section"><div class="wrap split"><form id="co" novalidate><h1 style="font-size:2.6rem">Checkout</h1>
      ${addrs.length ? h`<div class="field"><label for="saved">Saved address</label><select id="saved"><option value="">Enter a new address</option>${addrs.map(a => h`<option value="${a.id}" ${a.id === a0.id ? 'selected' : ''}>${a.label || 'Address'}: ${a.line1}, ${a.city}</option>`)}</select></div>` : ''}
      <div class="grid2"><div class="field"><label for="a-name">Full name</label><input id="a-name" autocomplete="name" value="${a0.full_name || S.profile?.full_name || ''}"></div><div class="field"><label for="a-mobile">Mobile number</label><input id="a-mobile" autocomplete="tel" inputmode="tel" value="${a0.mobile || S.profile?.mobile || ''}"></div></div>
      <div class="field"><label for="a-l1">Address line 1</label><input id="a-l1" autocomplete="address-line1" value="${a0.line1 || ''}"></div><div class="field"><label for="a-l2">Address line 2 (optional)</label><input id="a-l2" autocomplete="address-line2" value="${a0.line2 || ''}"></div>
      <div class="grid3"><div class="field"><label for="a-city">City</label><input id="a-city" autocomplete="address-level2" value="${a0.city || ''}"></div><div class="field"><label for="a-state">State</label><input id="a-state" autocomplete="address-level1" value="${a0.state || ''}"></div><div class="field"><label for="a-pin">PIN code</label><input id="a-pin" inputmode="numeric" maxlength="6" autocomplete="postal-code" value="${a0.pincode || ''}"></div></div>
      <div class="field"><label for="a-country">Country</label><input id="a-country" value="${a0.country || 'India'}" autocomplete="country-name"></div>
      <label class="check"><input type="checkbox" id="a-save" ${addrs.length ? '' : 'checked'}> Save this address to my account</label>
      <div class="field" style="margin-top:16px"><label for="coupon">Discount code (optional)</label><input id="coupon" style="text-transform:uppercase"></div>
      <p class="err form-msg" id="co-err" role="alert"></p><button class="btn" id="place">Place order</button>
      <p class="small muted" style="margin-top:12px">Placing an order reserves your items. <strong>Payment is not taken on this website yet.</strong> We will contact you with payment details, and your order is marked paid only after we receive payment.</p></form>
      <aside class="panel"><h3>Order summary</h3>${S.cart.map(i => h`<div class="row" style="justify-content:space-between;flex-wrap:nowrap"><span>${i.name} × ${i.qty}</span><span>${money(i.price * i.qty)}</span></div>`)}<hr class="rule" style="margin:12px 0"><div class="row" style="justify-content:space-between"><strong>Estimated subtotal</strong><strong>${money(cart.subtotal())}</strong></div><p class="small muted">Shipping and discounts are added when the order is placed.</p></aside></div></section>`);
    const byId = Object.fromEntries(addrs.map(a => [a.id, a]));
    const sv = $('#saved'); if (sv) sv.onchange = () => { const a = byId[sv.value] || {}; for (const [id, k] of [['a-name', 'full_name'], ['a-mobile', 'mobile'], ['a-l1', 'line1'], ['a-l2', 'line2'], ['a-city', 'city'], ['a-state', 'state'], ['a-pin', 'pincode'], ['a-country', 'country']]) $('#' + id).value = a[k] || (k === 'country' ? 'India' : ''); };
    $('#co').onsubmit = async ev => {
      ev.preventDefault(); const err = $('#co-err'), btn = $('#place'); err.textContent = '';
      const A = { full_name: $('#a-name').value.trim(), mobile: $('#a-mobile').value.trim(), line1: $('#a-l1').value.trim(), line2: $('#a-l2').value.trim(), city: $('#a-city').value.trim(), state: $('#a-state').value.trim(), pincode: $('#a-pin').value.trim(), country: $('#a-country').value.trim() || 'India' };
      if (!A.full_name || !A.line1 || !A.city || !A.state) return err.textContent = 'Please complete your name and address.';
      if (A.country.toLowerCase() === 'india') { A.country = 'India'; if (!validMobile(A.mobile)) return err.textContent = 'Enter a valid 10-digit Indian mobile number.'; if (!/^[1-9]\d{5}$/.test(A.pincode)) return err.textContent = 'Enter a valid 6-digit PIN code.'; }
      try {
        busy(btn, true, 'Placing order…');
        const id = await DB.placeOrder(key, S.cart.map(i => ({ variant_id: i.variant_id, qty: i.qty })), A, $('#coupon').value);
        if ($('#a-save').checked && !$('#saved')?.value) { try { await DB.saveAddress({ ...A, user_id: S.user.id, label: 'Home', is_default: !addrs.length }); } catch (e) { /* not critical */ } }
        cart.clear(); store.set('nw_idem', null); go('/orders/' + id + '?new=1');
      } catch (e) { err.textContent = e.message; busy(btn, false); }
    };
  });

  /* ---- orders and tracking ---- */
  const STAGES = [['order_received', 'Order Received'], ['order_confirmed', 'Order Confirmed'], ['material_sourced', 'Material Sourced'], ['material_dyed', 'Material Dyed'], ['material_prepared', 'Material Prepared'], ['weaving_started', 'Weaving Started'], ['weaving_in_progress', 'Weaving in Progress'], ['weaving_completed', 'Weaving Completed'], ['quality_check', 'Quality Check'], ['finishing', 'Finishing'], ['ready_for_dispatch', 'Ready for Dispatch'], ['shipped', 'Shipped'], ['delivered', 'Delivered']];
  const READY = ['order_received', 'order_confirmed', 'quality_check', 'ready_for_dispatch', 'shipped', 'delivered'];
  const stageName = k => (STAGES.find(s => s[0] === k) || [k, label(k)])[1];
  const statusTone = s => s === 'cancelled' ? 'bad' : s === 'delivered' ? 'good' : 'warn';
  function timeline(order, history) {
    const idx = k => STAGES.findIndex(s => s[0] === k), cur = idx(order.status);
    let keys = order.order_type === 'custom' ? STAGES.map(s => s[0]) : READY.slice();
    if (order.status !== 'cancelled' && !keys.includes(order.status)) keys.push(order.status);
    keys.sort((a, b) => idx(a) - idx(b));
    const when = k => history.filter(x => x.status === k).pop()?.created_at;
    return h`<ol class="timeline">${keys.map(k => { const done = order.status !== 'cancelled' && (idx(k) < cur || (k === order.status && k === 'delivered')); const now = k === order.status && !done; return h`<li class="${done ? 'done' : now ? 'now' : ''}"><span class="dot"></span><strong>${stageName(k)}</strong>${when(k) ? h`<div class="small muted">${fmtDate(when(k))}</div>` : ''}</li>`; })}</ol>`;
  }
  route('/orders', async () => {
    setMeta('My orders'); if (!S.user) return requireLogin('/orders');
    const list = await DB.myOrders();
    render(h`<section class="section"><div class="wrap"><h1 style="font-size:3rem">My orders</h1>${list.length ? h`<div class="tablewrap"><table class="table"><thead><tr><th>Order</th><th>Date</th><th>Status</th><th>Payment</th><th>Total</th></tr></thead><tbody>${list.map(o => h`<tr><td><a href="#/orders/${o.id}"><strong>${o.order_no}</strong></a></td><td>${fmtDate(o.created_at)}</td><td><span class="status ${statusTone(o.status)}">${stageName(o.status)}</span></td><td>${label(o.payment_status)}</td><td>${money(o.total)}</td></tr>`)}</tbody></table></div>` : h`<div class="empty"><p>You have no orders yet.</p><a class="btn" href="#/collections">Browse collections</a></div>`}</div></section>`);
  });
  route('/orders/:id', async ({ id }, q, live) => {
    if (!S.user) return requireLogin('/orders/' + id);
    const d = await DB.orderDetail(id); if (!live()) return; if (!d) return render(notFound());
    const { order: o, items, history, shipping } = d; setMeta('Order ' + o.order_no);
    const canCancel = o.status === 'order_received' && o.payment_status !== 'paid';
    render(h`<section class="section"><div class="wrap">
      ${q.new ? h`<div class="panel" style="border-color:var(--ok);margin-bottom:24px"><h3>Thank you. We have received your order.</h3><p>Your items are reserved. <strong>Payment is still pending.</strong> We will contact you on ${o.customer_mobile} or ${o.customer_email} to arrange it. We mark an order as paid only after we receive the payment.</p></div>` : ''}
      <p class="eyebrow"><a href="#/orders">My orders</a></p><h1 style="font-size:2.6rem">Order ${o.order_no}</h1>
      <p><span class="status ${statusTone(o.status)}">${stageName(o.status)}</span> <span class="status">Payment: ${label(o.payment_status)}</span> <span class="small muted">Placed ${fmtDate(o.created_at)}</span></p>
      <div class="split"><div><h3>Progress</h3>${o.status === 'cancelled' ? h`<p class="err">This order was cancelled.</p>` : ''}${timeline(o, history)}
        ${history.filter(x => x.message || x.photo_url).length ? h`<h3>Updates from us</h3>${history.filter(x => x.message || x.photo_url).reverse().map(x => h`<div class="panel" style="margin-bottom:10px"><div class="small muted">${fmtDate(x.created_at)} · ${stageName(x.status)}</div>${x.message ? h`<p style="margin:6px 0 0">${x.message}</p>` : ''}${x.photo_url ? h`<img src="${x.photo_url}" alt="Progress photograph" style="max-width:260px;margin-top:8px">` : ''}</div>`)}` : ''}</div>
      <div><h3>Items</h3><div class="tablewrap"><table class="table"><tbody>${items.map(i => h`<tr><td>${i.name}<div class="small muted">${i.sku || ''}${i.size && i.size !== 'Standard' ? ' · ' + i.size : ''}</div></td><td>× ${i.qty}</td><td style="text-align:right">${money(i.line_total)}</td></tr>`)}</tbody></table></div>
        <div class="totals"><div><span>Subtotal</span><span>${money(o.subtotal)}</span></div>${o.discount_total > 0 ? h`<div><span>Discount</span><span>−${money(o.discount_total)}</span></div>` : ''}<div><span>Shipping</span><span>${money(o.shipping_total)}</span></div><div class="grand"><span>Total</span><span>${money(o.total)}</span></div></div>
        ${o.ship_line1 ? h`<h3>Delivery address</h3><p>${o.customer_name}<br>${o.ship_line1}${o.ship_line2 ? ', ' + o.ship_line2 : ''}<br>${o.ship_city}, ${o.ship_state} ${o.ship_pincode}<br>${o.ship_country}</p>` : ''}
        ${shipping && (shipping.courier || shipping.tracking_no) ? h`<h3>Shipping</h3><p>${shipping.courier || ''} ${shipping.tracking_no ? h`· Tracking: <strong>${shipping.tracking_no}</strong>` : ''}${shipping.tracking_url ? h` · <a href="${shipping.tracking_url}" target="_blank" rel="noopener">Track parcel</a>` : ''}${shipping.est_delivery ? h`<br>Estimated delivery: ${shipping.est_delivery}` : ''}</p>` : ''}
        <div class="row">${canCancel ? h`<button class="btn danger sm" id="cancel">Cancel order</button>` : ''}${waLink(`Hello, I have a question about order ${o.order_no}.`) ? h`<a class="btn ghost sm" target="_blank" rel="noopener" href="${waLink(`Hello, I have a question about order ${o.order_no}.`)}">Message us on WhatsApp</a>` : ''}</div></div></div></div></section>`);
    const c = $('#cancel'); if (c) c.onclick = async () => { if (!await confirmBox('Cancel this order? Your reserved items will be released.', 'Yes, cancel order')) return; try { await DB.cancelOrder(o.id); toast('Order cancelled.', 'good'); router(); } catch (e) { toast(e.message, 'bad'); } };
  });
  route('/enquiries', async () => {
    setMeta('My enquiries'); if (!S.user) return requireLogin('/enquiries');
    const e = await DB.myEnquiries();
    render(h`<section class="section"><div class="wrap"><h1 style="font-size:3rem">My enquiries</h1><p class="muted">Custom and natural dye enquiries are not orders. When we send a quotation it appears here.</p>
      <h3>Custom saree enquiries</h3>${e.custom.length ? h`<div class="tablewrap"><table class="table"><thead><tr><th>ID</th><th>Date</th><th>Qty</th><th>Status</th><th>Quotation</th></tr></thead><tbody>${e.custom.map(x => h`<tr><td>${x.enquiry_code}</td><td>${fmtDate(x.created_at)}</td><td>${x.quantity} (${x.weaving})</td><td><span class="status">${label(x.status)}</span></td><td>${x.quotation_amount ? money(x.quotation_amount) : '—'}${x.quotation_note ? h`<div class="small muted">${x.quotation_note}</div>` : ''}</td></tr>`)}</tbody></table></div>` : h`<p class="muted">None yet.</p>`}
      <h3 style="margin-top:30px">Natural dye enquiries</h3>${e.dye.length ? h`<div class="tablewrap"><table class="table"><thead><tr><th>ID</th><th>Date</th><th>Status</th><th>Quotation</th></tr></thead><tbody>${e.dye.map(x => h`<tr><td>${x.enquiry_code}</td><td>${fmtDate(x.created_at)}</td><td><span class="status">${label(x.status)}</span></td><td>${x.quotation_amount ? money(x.quotation_amount) : '—'}${x.quotation_note ? h`<div class="small muted">${x.quotation_note}</div>` : ''}</td></tr>`)}</tbody></table></div>` : h`<p class="muted">None yet.</p>`}</div></section>`);
  });

  /* ---- account ---- */
  route('/account', async (p, q) => {
    setMeta('Account');
    if (!DB.configured) return render(dbMissing());
    if (!S.user) return authPage(q.next);
    const addrs = await DB.addresses().catch(() => []);
    render(h`<section class="section"><div class="wrap"><h1 style="font-size:3rem">My account</h1>
      <div class="row" style="margin-bottom:24px"><a class="btn ghost sm" href="#/orders">My orders</a><a class="btn ghost sm" href="#/enquiries">My enquiries</a>${S.roles.length ? h`<a class="btn sm" href="#/admin/dashboard">Open admin</a>` : ''}<button class="btn ghost sm" id="out">Sign out</button></div>
      <div class="split"><form id="pf"><h3>Profile</h3><div class="field"><label>Email</label><input value="${S.user.email}" disabled></div><div class="field"><label for="pn">Full name</label><input id="pn" value="${S.profile?.full_name || ''}" autocomplete="name"></div><div class="field"><label for="pm">Mobile number</label><input id="pm" value="${S.profile?.mobile || ''}" autocomplete="tel" inputmode="tel"></div><p class="form-msg" id="pf-msg" role="status"></p><button class="btn">Save profile</button></form>
      <div><h3>Saved addresses</h3>${addrs.length ? addrs.map(a => h`<div class="panel" style="margin-bottom:10px"><strong>${a.label || 'Address'}</strong><br>${a.full_name}, ${a.mobile}<br>${a.line1}${a.line2 ? ', ' + a.line2 : ''}, ${a.city}, ${a.state} ${a.pincode}, ${a.country}<br><button class="btn ghost sm" data-del="${a.id}" style="margin-top:8px">Delete</button></div>`) : h`<p class="muted">No saved addresses yet. You can save one at checkout.</p>`}
      <details style="margin-top:14px"><summary><strong>Change password</strong></summary><form id="pw" style="margin-top:10px"><div class="field"><label for="np">New password (8 or more characters)</label><input id="np" type="password" autocomplete="new-password" minlength="8"></div><p class="form-msg" id="pw-msg" role="status"></p><button class="btn sm">Update password</button></form></details></div></div></div></section>`);
    $('#out').onclick = async () => { await DB.signOut(); toast('Signed out.'); go('/'); };
    $('#pf').onsubmit = async ev => { ev.preventDefault(); const m = $('#pf-msg'), mob = $('#pm').value.trim(); if (mob && !validMobile(mob)) { m.textContent = 'Enter a valid 10-digit mobile number.'; m.className = 'form-msg err'; return; } try { await DB.updateProfile(S.user.id, { full_name: $('#pn').value.trim(), mobile: mob }); S.profile = await DB.profile(S.user.id); drawChrome(); m.textContent = 'Saved.'; m.className = 'form-msg ok'; } catch (e) { m.textContent = e.message; m.className = 'form-msg err'; } };
    $$('[data-del]').forEach(b => b.onclick = async () => { if (await confirmBox('Delete this address?', 'Delete')) { try { await DB.deleteAddress(b.dataset.del); router(); } catch (e) { toast(e.message, 'bad'); } } });
    $('#pw').onsubmit = async ev => { ev.preventDefault(); const m = $('#pw-msg'), v = $('#np').value; if (v.length < 8) { m.textContent = 'Use at least 8 characters.'; m.className = 'form-msg err'; return; } try { await DB.setPassword(v); m.textContent = 'Password updated.'; m.className = 'form-msg ok'; ev.target.reset(); } catch (e) { m.textContent = e.message; m.className = 'form-msg err'; } };
  });
  function authPage(next) {
    render(h`<section class="section"><div class="wrap" style="max-width:520px"><h1 style="font-size:3rem">Account</h1>
      <div class="row" role="tablist" style="margin-bottom:20px"><button class="chip on" data-tab="in">Sign in</button><button class="chip" data-tab="up">Create account</button><button class="chip" data-tab="fp">Forgot password</button></div>
      <form id="f-in" data-pane="in"><div class="field"><label for="i-e">Email</label><input id="i-e" type="email" autocomplete="email" required></div><div class="field"><label for="i-p">Password</label><input id="i-p" type="password" autocomplete="current-password" required></div><p class="err form-msg" role="alert"></p><button class="btn">Sign in</button></form>
      <form id="f-up" data-pane="up" class="hide"><div class="field"><label for="u-n">Full name</label><input id="u-n" autocomplete="name" required></div><div class="field"><label for="u-e">Email</label><input id="u-e" type="email" autocomplete="email" required></div><div class="field"><label for="u-m">Mobile number</label><input id="u-m" inputmode="tel" autocomplete="tel" required></div><div class="field"><label for="u-p">Password (8 or more characters)</label><input id="u-p" type="password" autocomplete="new-password" minlength="8" required></div><div class="field"><label for="u-c">Confirm password</label><input id="u-c" type="password" autocomplete="new-password" required></div><p class="err form-msg" role="alert"></p><button class="btn">Create account</button></form>
      <form id="f-fp" data-pane="fp" class="hide"><p>Enter your email and we will send a link to choose a new password.</p><div class="field"><label for="f-e">Email</label><input id="f-e" type="email" autocomplete="email" required></div><p class="form-msg" role="status"></p><button class="btn">Send reset link</button></form></div></section>`);
    $$('[data-tab]').forEach(b => b.onclick = () => { $$('[data-tab]').forEach(x => x.classList.toggle('on', x === b)); $$('[data-pane]').forEach(f => f.classList.toggle('hide', f.dataset.pane !== b.dataset.tab)); });
    const fail = (f, m, ok) => { const el = $('.form-msg', f); el.textContent = m; el.className = 'form-msg ' + (ok ? 'ok' : 'err'); };
    $('#f-in').onsubmit = async ev => { ev.preventDefault(); const f = ev.target, b = $('button', f); try { busy(b, true, 'Signing in…'); await DB.signIn({ email: $('#i-e').value.trim(), password: $('#i-p').value }); await wait(150); go(next ? decodeURIComponent(next) : '/account'); } catch (e) { fail(f, e.message); } finally { busy(b, false); } };
    $('#f-up').onsubmit = async ev => {
      ev.preventDefault(); const f = ev.target, b = $('button', f), pw = $('#u-p').value;
      if (!$('#u-n').value.trim()) return fail(f, 'Please enter your full name.'); if (!validEmail($('#u-e').value.trim())) return fail(f, 'Enter a valid email.'); if (!validMobile($('#u-m').value)) return fail(f, 'Enter a valid 10-digit mobile number.');
      if (pw.length < 8) return fail(f, 'Password must be at least 8 characters.'); if (pw !== $('#u-c').value) return fail(f, 'The two passwords do not match.');
      try { busy(b, true, 'Creating…'); const r = await DB.signUp({ email: $('#u-e').value.trim(), password: pw, full_name: $('#u-n').value.trim(), mobile: $('#u-m').value.trim() });
        if (r.session) { await wait(200); go(next ? decodeURIComponent(next) : '/account'); } else fail(f, 'Account created. Please check your email and click the confirmation link, then sign in.', true); }
      catch (e) { fail(f, e.message); } finally { busy(b, false); }
    };
    $('#f-fp').onsubmit = async ev => { ev.preventDefault(); const f = ev.target, b = $('button', f); try { busy(b, true); await DB.resetRequest($('#f-e').value.trim()); fail(f, 'If an account exists for that email, a reset link is on its way.', true); } catch (e) { fail(f, e.message); } finally { busy(b, false); } };
  }
  route('/reset', async () => {
    setMeta('Choose a new password');
    render(h`<section class="section"><div class="wrap" style="max-width:480px"><h1 style="font-size:2.6rem">Choose a new password</h1>${S.user ? h`<form id="rp"><div class="field"><label for="r1">New password (8 or more characters)</label><input id="r1" type="password" minlength="8" autocomplete="new-password"></div><div class="field"><label for="r2">Confirm password</label><input id="r2" type="password" autocomplete="new-password"></div><p class="form-msg" role="alert"></p><button class="btn">Save password</button></form>` : h`<p>This reset link has expired or was opened in a different browser. <a href="#/account">Request a new link</a>.</p>`}</div></section>`);
    const f = $('#rp'); if (f) f.onsubmit = async ev => { ev.preventDefault(); const m = $('.form-msg', f); if ($('#r1').value.length < 8) { m.textContent = 'Use at least 8 characters.'; m.className = 'form-msg err'; return; } if ($('#r1').value !== $('#r2').value) { m.textContent = 'The passwords do not match.'; m.className = 'form-msg err'; return; } try { await DB.setPassword($('#r1').value); toast('Password updated.', 'good'); go('/account'); } catch (e) { m.textContent = e.message; m.className = 'form-msg err'; } };
  });

  /* ---- natural dye ---- */
  function dyeModal(pre = {}) {
    const m = modal(h`<h3>Natural dye enquiry</h3><p class="small muted">Natural dye shades depend on the dye materials, the fibre and the process, so we cannot promise every colour. Tell us what you want and we will reply honestly.</p>
      <form id="dyef"><div class="grid2"><div class="field"><label for="d-n">Name</label><input id="d-n" value="${S.profile?.full_name || ''}" required></div><div class="field"><label for="d-m">Mobile</label><input id="d-m" value="${S.profile?.mobile || ''}" required></div></div>
      <div class="field"><label for="d-e">Email</label><input id="d-e" type="email" value="${S.user?.email || ''}" required></div>
      <div class="grid2"><div class="field"><label for="d-c">Preferred colour</label><input id="d-c" placeholder="For example, indigo blue"></div><div class="field"><label for="d-s">Custom shade request</label><input id="d-s" placeholder="Describe the shade"></div></div>
      <div class="field"><label for="d-msg">Message</label><textarea id="d-msg">${pre.message || ''}</textarea></div>${fileBox('d-f')}
      <p class="err form-msg" role="alert"></p><div class="row"><button class="btn">Send enquiry</button></div></form>`);
    $('#dyef', m.el).onsubmit = async ev => {
      ev.preventDefault(); const f = ev.target, er = $('.form-msg', f), b = $('button', f);
      if (!$('#d-n').value.trim() || !validEmail($('#d-e').value.trim()) || !validMobile($('#d-m').value)) return er.textContent = 'Please enter your name, a valid email and a valid 10-digit mobile number.';
      try { busy(b, true, 'Sending…'); const paths = await uploadFiles($('#d-f'));
        const code = await DB.submitDye({ name: $('#d-n').value.trim(), email: $('#d-e').value.trim(), mobile: $('#d-m').value.trim(), source: pre.source || 'contact', product_id: pre.product_id, preferred_colour: $('#d-c').value, custom_shade: $('#d-s').value, message: $('#d-msg').value, reference_paths: paths });
        const wa = waLink(`Hello, I sent natural dye enquiry ${code}. Preferred colour: ${$('#d-c').value || '-'}. ${$('#d-msg').value}`);
        m.el.innerHTML = h`<h3>Enquiry saved</h3><p>Your enquiry number is <strong>${code}</strong>. We will reply by email or phone. This is an enquiry, not an order.</p>${wa ? h`<a class="btn ghost" target="_blank" rel="noopener" href="${wa}">Also message us on WhatsApp</a><p class="small muted">Opening WhatsApp does not send anything until you press send there.</p>` : ''}`.s;
      } catch (e) { er.textContent = e.message; busy(b, false); }
    };
  }
  route('/natural-dye', async (p, q, live) => {
    setMeta('Natural dye', 'Natural-dyed shirts, jeans, sarees and made-to-order natural dye colours.');
    const cats = S.cats.filter(c => /natural/.test(c.slug)); let prods = [];
    if (DB.configured) { prods = (await DB.products({ limit: 120 })).filter(p => p.natural_dye); if (!live()) return; }
    render(h`<section class="section"><div class="wrap"><p class="eyebrow">Natural dye collection</p><h1 style="font-size:clamp(2.4rem,6vw,4.4rem)">Colour from natural sources</h1>
      <div class="split"><div><p>Natural dyeing draws colour from sources such as plants and minerals. The cloth is prepared, dyed and dried by hand, and the result is a colour with depth that shifts gently from batch to batch.</p><p><strong>Please note:</strong> natural-dye results and shades vary. Which shade is possible depends on the dye materials, the fibre and the dyeing process, so we cannot promise that every colour can be made with natural dyes.</p></div>
      <div class="panel"><h3>Contact us for natural dye customisation</h3><p class="small">Choose a colour, ask for a custom shade or share a reference picture. We save your enquiry and reply with what is possible and a quotation.</p><div class="row"><button class="btn" id="dyebtn">Send a natural dye enquiry</button>${waLink('Hello, I would like to ask about natural dye customisation.') ? h`<a class="btn ghost" target="_blank" rel="noopener" href="${waLink('Hello, I would like to ask about natural dye customisation.')}">WhatsApp</a>` : ''}</div></div></div>
      ${cats.length ? h`<h2 style="margin-top:50px">Natural-dyed collections</h2><div class="tiles">${cats.map(catTile)}</div>` : ''}
      <h2 style="margin-top:50px">Natural-dyed products</h2>${productGrid(prods, 'No natural-dyed products are listed yet.')}</div></section>`);
    $('#dyebtn').onclick = () => DB.configured ? dyeModal({}) : toast('The database is not connected yet.', 'bad');
  });

  /* ---- story, contact ---- */
  route('/our-story', async () => {
    setMeta('Our story');
    render(h`<section class="section"><div class="wrap" style="max-width:760px"><p class="eyebrow">Our story</p><h1 style="font-size:clamp(2.4rem,6vw,4rem)">Noolizhai Works</h1><p style="font-size:1.15rem">${biz('story_text')}</p><h2>Craftsmanship</h2><p>${biz('craftsmanship_text')}</p>
      <h2>The Handloom Mark</h2><p>The Handloom Mark is an official mark of the Government of India that identifies genuine handloom products. We display it only on products that we have verified as eligible, and never on powerloom products.</p><h2>Our Leadership</h2><div class="tiles" style="margin:18px 0 30px"><div class="panel"><h3>Karthik Balaji A V</h3><p class="small muted">Founder and Director</p></div><div class="panel"><h3>Latha V</h3><p class="small muted">Managing Director and CEO</p></div><div class="panel"><h3>Venkateswaran A</h3><p class="small muted">Chairperson</p></div></div><a class="btn" href="#/collections">Explore collections</a></div></section>`);
  });
  route('/contact', async () => {
    setMeta('Contact');
    const e = biz('business_email', 'noolizhaiworks@gmail.com'), ph = biz('business_phone', '+91 76049 57571'), wa = waLink('Hello ' + biz('business_name', 'NOOLIZHAI WORKS') + ', I would like to ask about your textiles.');
    render(h`<section class="section"><div class="wrap" style="max-width:760px"><p class="eyebrow">Contact</p><h1 style="font-size:clamp(2.4rem,6vw,4rem)">We would love to hear from you</h1>
      <p>For products, custom sarees, bulk and powerloom orders (minimum 100 sarees) and natural dye requests, reach us directly.</p>
      <dl class="specs"><dt>Email</dt><dd><a href="mailto:${e}">${e}</a></dd><dt>Mobile</dt><dd><a href="tel:${ph.replace(/[^\d+]/g, '')}">${ph}</a></dd><dt>WhatsApp</dt><dd>${ph}</dd></dl>
      <div class="row"><a class="btn" href="mailto:${e}">Email us</a><a class="btn ghost" href="tel:${ph.replace(/[^\d+]/g, '')}">Call us</a>${wa ? h`<a class="btn ghost" target="_blank" rel="noopener" href="${wa}">WhatsApp us</a>` : ''}</div><p class="small muted" style="margin-top:14px">Opening WhatsApp or email does not send anything until you press send.</p></div></section>`);
  });

  /* ================= CUSTOMISE YOUR SAREE ================= */
  route('/customise', async (p, q, live) => {
    setMeta('Customise Your Saree', 'Choose material, colour, design and zari, preview in 3D and send an enquiry.');
    if (!DB.configured) return render(dbMissing());
    const [mats, colours, designs, zaris, opts] = await Promise.all(['materials', 'colours', 'designs', 'zari_options', 'customisation_options'].map(t => DB.lookup(t))); if (!live()) return;
    const st = { step: 0, material: '', colour: { name: 'Maroon', hex: '#800000' }, customColour: '', design: designs[0]?.name || 'Traditional', zari: zaris[0]?.name || 'Normal', dye: false, dyeColour: '', dyeShade: '', options: [], imprintText: '', weaving: 'handloom', qty: 1, name: S.profile?.full_name || '', email: S.user?.email || '', mobile: S.profile?.mobile || '', notes: '' };
    const STEPS = ['Material', 'Colour', 'Design', 'Zari', 'Natural dye', 'Imprinting', 'Weaving', 'Quantity', 'Summary'];
    const zariHex = () => (zaris.find(z => z.name === st.zari)?.hex) || '#d4af37';
    render(h`<section class="section tight"><div class="wrap"><p class="eyebrow">Made for you</p><h1 style="font-size:clamp(2.4rem,6vw,4rem)">Customise Your Saree</h1><p class="muted">This is an enquiry, not a paid order. We review it, send a quotation and only then confirm an order with you.</p>
      <div class="split" style="margin-top:20px"><div><ol class="steps" id="steps">${STEPS.map((s, i) => h`<li>${i + 1}. ${s}</li>`)}</ol><div id="stepbox"></div></div>
      <div style="position:sticky;top:84px"><h3>3D preview</h3><div class="viz" id="viz" role="img" aria-label="3D preview of your saree"><p class="small muted" style="padding:20px">Loading 3D preview…</p></div><div class="viz-controls" id="vizc"></div></div></div></div></section>`);
    let viz = null; const colourRef = {};
    const preview = () => viz && viz.update({ body: st.colour.hex, border: NWViz.darken(st.colour.hex, .4), zari: zariHex(), design: st.design });
    NWViz.mount($('#viz'), { body: st.colour.hex, border: NWViz.darken(st.colour.hex, .4), zari: zariHex(), design: st.design }).then(v => { viz = v; NWViz.controls($('#vizc'), v); });
    const radio = (name, items, cur, desc) => h`<div class="opts" role="radiogroup">${items.map(i => h`<label class="opt"><input type="radio" name="${name}" value="${i.name}" ${i.name === cur ? 'checked' : ''}><span>${i.hex ? h`<i style="display:inline-block;width:14px;height:14px;border-radius:50%;background:${i.hex};border:1px solid #0004;margin-right:6px;vertical-align:-2px"></i>` : ''}<strong>${i.name}</strong>${desc && i[desc] ? h`<small>${i[desc]}</small>` : ''}</span></label>`)}</div>`;
    const err = () => $('#sb-err');
    function draw() {
      $$('#steps li').forEach((li, i) => { li.className = i === st.step ? 'on' : i < st.step ? 'done' : ''; });
      const box = $('#stepbox'); let body;
      switch (st.step) {
        case 0: body = h`<h2>Material</h2>${radio('material', mats, st.material)}<div class="field" style="margin-top:14px"><label for="mat-o">Other material (optional)</label><input id="mat-o" placeholder="Tell us if you want something else" value="${mats.some(m => m.name === st.material) ? '' : st.material}"></div>`; break;
        case 1: body = h`<h2>Colour</h2><div id="cpbox"></div><div class="field" style="margin-top:14px"><label for="cc">Custom colour request (optional)</label><input id="cc" placeholder="Describe the colour you want, or share a picture below" value="${st.customColour}"></div>${fileBox('ref-colour', 'Reference picture for colour (optional)')}`; break;
        case 2: body = h`<h2>Design</h2>${radio('design', [...designs, { name: 'Custom reference', description: 'Use my own reference picture' }], st.design, 'description')}${st.design === 'Custom reference' ? fileBox('ref-design', 'Upload your design reference') : ''}`; break;
        case 3: body = h`<h2>Zari</h2>${radio('zari', zaris, st.zari)}`; break;
        case 4: body = h`<h2>Natural dye</h2><div class="opts"><label class="opt"><input type="radio" name="dye" value="no" ${st.dye ? '' : 'checked'}><span><strong>No</strong><small>Standard dyes</small></span></label><label class="opt"><input type="radio" name="dye" value="yes" ${st.dye ? 'checked' : ''}><span><strong>Yes, natural dye</strong><small>Contact us for details</small></span></label></div>
          ${st.dye ? h`<div class="panel" style="margin-top:16px"><h3>Contact us for natural dye customisation</h3><p class="small">Natural dye shades depend on the dye materials, the fibre and the process, and results can vary between batches. We cannot promise every shade. We will tell you what is possible.</p>
            <div class="grid2"><div class="field"><label for="dc">Preferred colour</label><input id="dc" value="${st.dyeColour || st.colour.name}"></div><div class="field"><label for="ds">Custom shade request</label><input id="ds" value="${st.dyeShade}"></div></div>${fileBox('ref-dye', 'Reference picture (optional)')}
            ${waLink(waText()) ? h`<a class="btn ghost sm" id="dwa" target="_blank" rel="noopener" href="${waLink(waText())}">WhatsApp about natural dye</a><p class="small muted">Opening WhatsApp sends nothing until you press send. Your enquiry is saved when you submit on the last step.</p>` : ''}</div>` : ''}`; break;
        case 5: body = h`<h2>Imprinting and extras</h2>${opts.length ? h`<div class="opts">${opts.map(o => h`<label class="opt"><input type="checkbox" name="opt" value="${o.name}" ${st.options.includes(o.name) ? 'checked' : ''}><span><strong>${o.name}</strong><small>${o.description || ''}</small></span></label>`)}</div>` : h`<p class="muted">No extra options are set up yet. Describe what you need below.</p>`}<div class="field" style="margin-top:14px"><label for="imp">Imprint text or details (optional)</label><textarea id="imp">${st.imprintText}</textarea></div>`; break;
        case 6: body = h`<h2>Weaving</h2><div class="opts"><label class="opt"><input type="radio" name="weaving" value="handloom" ${st.weaving === 'handloom' ? 'checked' : ''}><span><strong>Handloom</strong><small>Woven by hand. Eligible, verified pieces carry the Handloom Mark.</small></span></label><label class="opt"><input type="radio" name="weaving" value="powerloom" ${st.weaving === 'powerloom' ? 'checked' : ''}><span><strong>Powerloom</strong><small>Minimum order: 100 sarees. No Handloom Mark.</small></span></label></div>`; break;
        case 7: body = h`<h2>Quantity</h2><div class="field" style="max-width:220px"><label for="q">Number of sarees</label><input id="q" type="number" min="${st.weaving === 'powerloom' ? 100 : 1}" value="${st.qty}"></div>${st.weaving === 'powerloom' ? h`<p class="small">Powerloom orders have a minimum of <strong>100 sarees</strong>.</p>` : ''}`; break;
        default: body = h`<h2>Review and send</h2>${summary()}<div class="grid2" style="margin-top:18px"><div class="field"><label for="c-n">Your name</label><input id="c-n" value="${st.name}" autocomplete="name"></div><div class="field"><label for="c-m">Mobile</label><input id="c-m" value="${st.mobile}" autocomplete="tel"></div></div><div class="field"><label for="c-e">Email</label><input id="c-e" type="email" value="${st.email}" autocomplete="email"></div><div class="field"><label for="c-notes">Anything else we should know?</label><textarea id="c-notes">${st.notes}</textarea></div>`;
      }
      box.innerHTML = h`${body}<p class="err form-msg" id="sb-err" role="alert"></p><div class="row" style="margin-top:20px">${st.step ? h`<button class="btn ghost" id="back" type="button">Back</button>` : ''}${st.step < 8 ? h`<button class="btn" id="next" type="button">Next</button>` : h`<button class="btn" id="send" type="button">Send enquiry</button>`}</div>`.s;
      if (st.step === 1) colourRef.cp = colourPicker($('#cpbox'), { colours, value: st.colour, onChange: c => { st.colour = c; preview(); } });
      if (st.step === 4) { $$('[name=dye]').forEach(r => r.onchange = () => { st.dye = r.value === 'yes'; draw(); }); const dwa = () => { st.dyeColour = $('#dc')?.value || ''; st.dyeShade = $('#ds')?.value || ''; const a = $('#dwa'); if (a) a.href = waLink(waText()); }; ['dc', 'ds'].forEach(i => $('#' + i)?.addEventListener('input', dwa)); }
      if (st.step === 2) $$('[name=design]').forEach(r => r.onchange = () => { st.design = r.value; preview(); draw(); });
      if (st.step === 3) $$('[name=zari]').forEach(r => r.onchange = () => { st.zari = r.value; preview(); });
      if (st.step === 6) $$('[name=weaving]').forEach(r => r.onchange = () => { st.weaving = r.value; if (r.value === 'powerloom' && st.qty < 100) st.qty = 100; });
      $('#back') && ($('#back').onclick = () => { collect(); st.step--; draw(); });
      $('#next') && ($('#next').onclick = () => { collect(); const m = check(); if (m) return err().textContent = m; st.step++; draw(); });
      $('#send') && ($('#send').onclick = submit);
    }
    function waText() { return `Hello, I would like natural dye customisation for a saree. Material: ${st.material || '-'}. Colour: ${st.dyeColour || st.colour.name}. Custom shade: ${st.dyeShade || '-'}. Quantity: ${st.qty}. Weaving: ${st.weaving}.`; }
    function collect() {
      const v = n => $(`[name=${n}]:checked`)?.value;
      if (st.step === 0) st.material = $('#mat-o')?.value.trim() || v('material') || '';
      if (st.step === 1) { st.customColour = $('#cc').value.trim(); st.files1 = $('#ref-colour')?.files; }
      if (st.step === 2) { st.design = v('design') || st.design; st.files2 = $('#ref-design')?.files; }
      if (st.step === 3) st.zari = v('zari') || st.zari;
      if (st.step === 4) { st.dye = v('dye') === 'yes'; st.dyeColour = $('#dc')?.value.trim() || ''; st.dyeShade = $('#ds')?.value.trim() || ''; st.files3 = $('#ref-dye')?.files; }
      if (st.step === 5) { st.options = $$('[name=opt]:checked').map(x => x.value); st.imprintText = $('#imp').value.trim(); }
      if (st.step === 6) st.weaving = v('weaving') || st.weaving;
      if (st.step === 7) st.qty = parseInt($('#q').value) || 0;
      if (st.step === 8) { st.name = $('#c-n').value.trim(); st.mobile = $('#c-m').value.trim(); st.email = $('#c-e').value.trim(); st.notes = $('#c-notes').value.trim(); }
    }
    function check() {
      if (st.step === 0 && !st.material) return 'Please choose a material.';
      if (st.step === 7) { if (st.qty < 1) return 'Enter how many sarees you want.'; if (st.weaving === 'powerloom' && st.qty < 100) return 'Powerloom orders have a minimum of 100 sarees.'; }
      if (st.step === 8) { if (!st.name) return 'Please enter your name.'; if (!validEmail(st.email)) return 'Enter a valid email.'; if (!validMobile(st.mobile)) return 'Enter a valid 10-digit mobile number.'; }
      return '';
    }
    function summary() {
      const rows = [['Material', st.material], ['Colour', `${st.colour.name} (${st.colour.hex})`], ['Custom colour request', st.customColour], ['Design', st.design], ['Zari', st.zari], ['Natural dye', st.dye ? `Yes. Preferred colour: ${st.dyeColour || st.colour.name}${st.dyeShade ? '. Shade request: ' + st.dyeShade : ''}` : 'No'], ['Extras', [...st.options, st.imprintText].filter(Boolean).join('; ')], ['Weaving', label(st.weaving)], ['Quantity', st.qty]].filter(r => r[1] !== '' && r[1] != null);
      return h`<div class="summary"><dl>${rows.map(r => h`<dt>${r[0]}</dt><dd>${r[1]}</dd>`)}</dl><p class="small muted" style="margin:12px 0 0">The 3D picture is illustrative, not an exact picture of the finished saree.</p></div>`;
    }
    async function submit() {
      collect(); const m = check(); if (m) return err().textContent = m;
      for (const s of [0, 7]) { const save = st.step; st.step = s; const mm = check(); st.step = save; if (mm) return err().textContent = mm; }
      const b = $('#send'); try {
        busy(b, true, 'Sending…');
        const paths = []; for (const f of [st.files1, st.files2, st.files3]) { if (f && f.length) paths.push(...await uploadFiles({ files: f })); }
        const code = await DB.submitCustom({ name: st.name, email: st.email, mobile: st.mobile, material: st.material, colour_name: st.colour.name, colour_hex: st.colour.hex, custom_colour_request: st.customColour, design: st.design, zari: st.zari, natural_dye: st.dye, imprinting: [...st.options, st.imprintText].filter(Boolean).join('; '), weaving: st.weaving, quantity: st.qty, notes: st.notes, reference_paths: paths.slice(0, 5) });
        let dyeCode = '';
        if (st.dye) dyeCode = await DB.submitDye({ name: st.name, email: st.email, mobile: st.mobile, source: 'custom_saree', preferred_colour: st.dyeColour || st.colour.name, custom_shade: st.dyeShade, message: `Linked to custom saree enquiry ${code}`, reference_paths: paths.slice(0, 5) });
        const wa = waLink(`Hello, I submitted custom saree enquiry ${code}. ${summaryText()}`);
        $('#stepbox').innerHTML = h`<div class="panel" style="border-color:var(--ok)"><h2>Enquiry saved</h2><p>Your enquiry number is <strong>${code}</strong>${dyeCode ? h` and your natural dye enquiry number is <strong>${dyeCode}</strong>` : ''}.</p><p>This is an <strong>enquiry, not an order</strong>. We will review it, send you a quotation, and confirm an order only after you accept.</p>${wa ? h`<a class="btn ghost" target="_blank" rel="noopener" href="${wa}">Message us about it on WhatsApp</a><p class="small muted">Opening WhatsApp sends nothing until you press send there.</p>` : ''}<p><a href="#/enquiries">View my enquiries</a> (needs sign in)</p></div>`.s;
      } catch (e) { err().textContent = e.message; busy(b, false); }
    }
    const summaryText = () => `Material ${st.material}, colour ${st.colour.name}, design ${st.design}, zari ${st.zari}, natural dye ${st.dye ? 'yes' : 'no'}, ${st.weaving}, quantity ${st.qty}.`;
    draw();
  });

  /* ---------------- start up ---------------- */
  async function refresh() { await router(); }
  async function start() {
    $('#menu-btn').onclick = () => { const o = $('#nav').classList.toggle('open'); $('#menu-btn').setAttribute('aria-expanded', String(o)); };
    cart.load();
    if (!DB.configured) $('#notice').textContent = window.supabase ? 'Setup needed: add your Supabase URL and key in supabase.js. Until then this site cannot show products or accept sign-ins.' : 'The website could not load its database library. Check your internet connection and reload.';
    if (DB.configured) {
      try { S.settings = await DB.settings(); } catch (e) { $('#notice').textContent = 'Could not load the shop: ' + e.message + ' (Have you run supabase-schema.sql?)'; }
      try { S.cats = await DB.categories(); } catch (e) { /* shown by notice */ }
      await loadUser(await DB.session());
      DB.client.auth.onAuthStateChange((ev, session) => {
        setTimeout(async () => { if (ev === 'PASSWORD_RECOVERY') { await loadUser(session); go('/reset'); } else if (ev === 'SIGNED_IN' || ev === 'SIGNED_OUT' || ev === 'TOKEN_REFRESHED' || ev === 'USER_UPDATED') { if (!S.user !== !session || (session && S.user?.id !== session.user.id)) await loadUser(session); } }, 0);
      });
    } else drawChrome();
    window.addEventListener('hashchange', router);
    router();
  }

  return { start, refresh, S, h, raw, esc, $, $$, money, fmtDate, label, toast, modal, confirmBox, busy, route, render, go, router, DBX: null, biz, slugify, store, colourPicker, setMeta, requireLogin, stageName, STAGES, waLink, notFound, wait };
})();
window.NW = NW;
/* =====================================================================
   NOOLIZHAI WORKS  |  script.js   (storefront, accounts, cart, checkout, customise)
   Pages use "#/" addresses (for example  #/collections) so they work on GitHub Pages.
   The admin area lives in admin.js and uses the same helpers.
   ===================================================================== */
const NW = (() => {
  'use strict';

  /* ---------------- tiny helpers ---------------- */
  const S = { settings: {}, session: null, user: null, profile: null, roles: [], cats: [], cart: [], nav: 0 };
  const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  class Raw { constructor(s) { this.s = s; } }
  const raw = s => new Raw(String(s));
  const val = v => v instanceof Raw ? v.s : Array.isArray(v) ? v.map(val).join('') : esc(v);
  const h = (strs, ...vals) => new Raw(strs.reduce((o, s, i) => o + s + (i < vals.length ? val(vals[i]) : ''), ''));
  const $ = (sel, root = document) => root.querySelector(sel);
  const $$ = (sel, root = document) => [...root.querySelectorAll(sel)];
  const money = n => new Intl.NumberFormat('en-IN', { style: 'currency', currency: 'INR', maximumFractionDigits: 2 }).format(Number(n) || 0);
  const priceTag = n => Number(n) > 0 ? h`<em class="pr">+ ${money(n)}</em>` : '';
  const fmtDate = d => d ? new Date(d).toLocaleString('en-IN', { dateStyle: 'medium', timeStyle: 'short' }) : '';
  const biz = (k, d = '') => (S.settings[k] ?? d) || d;
  const wait = ms => new Promise(r => setTimeout(r, ms));
  const store = {
    get(k, d) { try { const v = localStorage.getItem(k); return v ? JSON.parse(v) : d; } catch (e) { return d; } },
    set(k, v) { try { localStorage.setItem(k, JSON.stringify(v)); } catch (e) { /* storage may be blocked */ } }
  };
  const label = s => String(s || '').replace(/_/g, ' ').replace(/^./, c => c.toUpperCase());

  function toast(msg, kind = '') {
    const t = document.createElement('div'); t.className = 'toast ' + kind; t.textContent = msg; $('#toasts').appendChild(t);
    setTimeout(() => t.remove(), kind === 'bad' ? 7000 : 4000);
  }
  function setMeta(title, desc) {
    document.title = title ? title + ' | Noolizhai Works' : 'Noolizhai Works | Authentic Indian Handloom Textiles';
    const m = $('meta[name=description]'); if (m && desc) m.setAttribute('content', desc);
  }
  function modal(content, { wide } = {}) {
    const root = $('#modal-root'), prev = document.activeElement;
    const bg = document.createElement('div'); bg.className = 'modal-bg';
    bg.innerHTML = '<div class="modal" role="dialog" aria-modal="true" tabindex="-1"><button class="x" aria-label="Close">×</button><div class="mbody"></div></div>';
    const box = $('.modal', bg); if (wide) box.style.width = 'min(1100px,100%)';
    $('.mbody', bg).innerHTML = content instanceof Raw ? content.s : esc(content);
    root.appendChild(bg); box.focus();
    const close = () => { bg.remove(); document.removeEventListener('keydown', onKey); window.removeEventListener('nw-close', close); if (prev && prev.focus && prev.isConnected) prev.focus(); };
    const onKey = e => { if (e.key === 'Escape') close(); };
    document.addEventListener('keydown', onKey); window.addEventListener('nw-close', close);
    $('.x', bg).onclick = close; bg.addEventListener('mousedown', e => { if (e.target === bg) close(); });
    return { el: $('.mbody', bg), close };
  }
  function confirmBox(message, okText = 'Yes, continue') {
    return new Promise(res => {
      const m = modal(h`<p>${message}</p><div class="row"><button class="btn" id="cy">${okText}</button><button class="btn ghost" id="cn">Cancel</button></div>`);
      $('#cy', m.el).onclick = () => { m.close(); res(true); }; $('#cn', m.el).onclick = () => { m.close(); res(false); };
    });
  }
  function busy(btn, on, text) {
    if (!btn) return; if (on) { btn.dataset.t = btn.textContent; btn.disabled = true; btn.textContent = text || 'Please wait…'; } else { btn.disabled = false; btn.textContent = btn.dataset.t || btn.textContent; }
  }
  const waLink = msg => {
    const n = String(biz('business_whatsapp')).replace(/\D/g, '');
    return /^\d{10,15}$/.test(n) ? 'https://wa.me/' + n + '?text=' + encodeURIComponent(msg) : null;
  };
  const validMobile = m => /^(\+?91)?[6-9]\d{9}$/.test(String(m).replace(/[\s-]/g, ''));
  const validEmail = e => /^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(e);
  const sortImgs = p => (p.product_images || []).slice().sort((a, b) => a.sort_order - b.sort_order);
  const slugify = s => String(s).toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '').slice(0, 70);

  /* ---------------- router ---------------- */
  const routes = [];
  function route(pattern, handler) { routes.push([new RegExp('^' + pattern.replace(/:(\w+)/g, '(?<$1>[^/]+)') + '/?$'), handler]); }
  const app = () => $('#app');
  function render(html) { app().innerHTML = html instanceof Raw ? html.s : esc(html); }
  function go(path) { if (location.hash === '#' + path) router(); else location.hash = '#' + path; }
  async function router() {
    const id = ++S.nav;
    window.dispatchEvent(new Event('nw-close'));   // pop-ups never stay open on a new page
    const full = location.hash.slice(1) || '/'; const [path, qs] = full.split('?'); const query = Object.fromEntries(new URLSearchParams(qs || ''));
    $('#nav').classList.remove('open'); $('#menu-btn').setAttribute('aria-expanded', 'false');
    $$('.nav a').forEach(a => a.classList.toggle('on', a.getAttribute('href') === '#' + path));
    for (const [re, fn] of routes) {
      const m = path.match(re); if (!m) continue;
      render(h`<p class="wrap loading" role="status" style="padding:60px 20px">Loading…</p>`);
      try { await fn({ ...(m.groups || {}) }, query, () => id === S.nav); }
      catch (e) { if (id === S.nav) render(h`<section class="section"><div class="wrap"><h2>Something went wrong</h2><p class="err">${e.message}</p><button class="btn" onclick="NW.refresh()">Try again</button></div></section>`); }
      if (id === S.nav) { window.scrollTo(0, 0); app().focus({ preventScroll: true }); }
      return;
    }
    render(notFound());
  }
  const notFound = () => h`<section class="section"><div class="wrap center"><h2>Page not found</h2><p>That page does not exist.</p><a class="btn" href="#/">Return home</a></div></section>`;

  /* ---------------- cart ---------------- */
  const cart = {
    load() { S.cart = store.get('nw_cart', []).filter(i => i && i.variant_id && i.qty > 0); cart.badge(); },
    save() { store.set('nw_cart', S.cart); cart.badge(); },
    badge() { $('#cart-count').textContent = S.cart.reduce((n, i) => n + i.qty, 0); },
    add(item) {
      const ex = S.cart.find(i => i.variant_id === item.variant_id);
      if (ex) ex.qty = Math.min(50, ex.qty + item.qty); else S.cart.push(item); cart.save();
    },
    set(variant, qty) { const i = S.cart.find(x => x.variant_id === variant); if (!i) return; i.qty = Math.max(1, Math.min(50, qty)); cart.save(); },
    remove(variant) { S.cart = S.cart.filter(i => i.variant_id !== variant); cart.save(); },
    clear() { S.cart = []; cart.save(); },
    subtotal: () => S.cart.reduce((n, i) => n + i.price * i.qty, 0)
  };

  /* ---------------- shared pieces ---------------- */
  function dbMissing() {
    return h`<section class="section"><div class="wrap center"><h2>Coming online soon</h2><p class="muted">The shop is being connected to its database. Please write to <a href="mailto:${biz('business_email', 'noolizhaiworks@gmail.com')}">${biz('business_email', 'noolizhaiworks@gmail.com')}</a>.</p></div></section>`;
  }
  const empty = (msg) => h`<div class="empty"><p>${msg}</p><p class="small muted">Write to <a href="mailto:${biz('business_email', 'noolizhaiworks@gmail.com')}">${biz('business_email', 'noolizhaiworks@gmail.com')}</a> to ask what is available.</p></div>`;
  function priceHtml(p) { return p.discount_price != null ? h`<span class="price"><s>${money(p.price)}</s>${money(p.discount_price)}</span>` : h`<span class="price">${money(p.price)}</span>`; }
  function markLogo() { return biz('handloom_mark_url'); }
  function isHandloomMark(p) { return p.weaving_type === 'handloom' && p.handloom_verified === true; }
  function productCard(p) {
    const img = sortImgs(p)[0];
    return h`<a class="pcard" href="#/product/${p.slug}"><div class="ph">${img ? h`<img src="${img.url}" alt="${img.alt || p.name}" loading="lazy" width="600" height="800">` : h`<div class="nophoto">Photograph coming soon</div>`}
      ${isHandloomMark(p) ? h`<span class="badge">${markLogo() ? h`<img src="${markLogo()}" alt="Handloom Mark">` : ''}Authentic Handloom Product</span>` : ''}</div>
      <h3>${p.name}</h3>${priceHtml(p)}</a>`;
  }
  const productGrid = (list, msg) => list && list.length ? h`<div class="products">${list.map(productCard)}</div>` : empty(msg || 'No pieces are listed here yet.');
  function catTile(c) { return h`<a class="tile" href="#/collections/${c.slug}" style="background:${tileTone(c.slug)}">${c.image_url ? h`<img src="${c.image_url}" alt="" loading="lazy">` : ''}<h3>${c.name}</h3><p>${c.description || ''}</p></a>`; }
  function tileTone(slug) { let n = 0; for (const ch of slug) n = (n * 31 + ch.charCodeAt(0)) % 360; return ['#5c1424', '#7a2e3a', '#8a6a3d', '#4d5b43', '#3f2230', '#6b3a24', '#35403f', '#27344f'][n % 8]; }

  /* ---------------- colour picker (full spectrum + named palette) ---------------- */
  function colourPicker(host, { colours = [], value = { name: '', hex: '#7a1f33' }, onChange = () => {}, id = 'cp' } = {}) {
    let hex = value.hex || '#7a1f33', group = 'all', shade = 'all', term = '';
    const groups = ['all', ...new Set(colours.map(c => c.group_name).filter(Boolean))];
    const nameOf = x => { const c = colours.find(c => c.hex.toLowerCase() === x.toLowerCase()); return c ? c.name : ''; };
    host.innerHTML = '';
    const box = document.createElement('div'); box.className = 'cp'; host.appendChild(box);
    box.innerHTML = `<div class="cp-top">
      <div><label for="${id}-pick">Pick any colour</label><input type="color" id="${id}-pick" value="${esc(hex)}"></div>
      <div><label for="${id}-hex">Colour code</label><input id="${id}-hex" value="${esc(hex)}" maxlength="7" style="width:110px" inputmode="text" autocomplete="off"></div>
      <div class="cp-chosen" aria-live="polite"><i></i><div><strong class="cn"></strong><div class="small muted ch"></div></div></div></div>
      <div class="cp-filters" role="group" aria-label="Colour families">${groups.map(g => `<button type="button" class="chip${g === 'all' ? ' on' : ''}" data-g="${esc(g)}">${esc(g === 'all' ? 'All' : label(g))}</button>`).join('')}</div>
      <div class="cp-filters" role="group" aria-label="Shade"><button type="button" class="chip on" data-s="all">Any shade</button><button type="button" class="chip" data-s="light">Light</button><button type="button" class="chip" data-s="medium">Medium</button><button type="button" class="chip" data-s="dark">Dark</button>
        <input type="search" placeholder="Search colour name" aria-label="Search colour name" style="width:190px;margin-left:auto"></div>
      <div class="swatches" role="group" aria-label="Named colours"></div>`;
    const grid = $('.swatches', box), pick = $(`#${id}-pick`, box), hexIn = $(`#${id}-hex`, box);
    function chosen() {
      const n = nameOf(hex) || value.name_override || '';
      $('.cp-chosen i', box).style.background = hex; $('.cn', box).textContent = n || 'Custom colour'; $('.ch', box).textContent = hex.toUpperCase();
      $$('.sw', grid).forEach(b => b.setAttribute('aria-pressed', String(b.dataset.hex.toLowerCase() === hex.toLowerCase())));
      onChange({ name: n || 'Custom colour ' + hex.toUpperCase(), hex });
    }
    function paint() {
      const list = colours.filter(c => (group === 'all' || c.group_name === group) && (shade === 'all' || c.shade_level === shade) && (!term || c.name.toLowerCase().includes(term)));
      grid.innerHTML = list.length ? list.map(c => `<button type="button" class="sw" data-hex="${esc(c.hex)}" aria-pressed="false" title="${esc(c.name)}"><i style="background:${esc(c.hex)}"></i><span>${esc(c.name)}</span></button>`).join('') : '<p class="muted small">No named colours match. Use the colour picker above to choose any shade.</p>';
      chosen();
    }
    box.addEventListener('click', e => {
      const sw = e.target.closest('.sw'); if (sw) { hex = sw.dataset.hex; pick.value = hex; hexIn.value = hex; chosen(); return; }
      const g = e.target.closest('[data-g]'); if (g) { group = g.dataset.g; $$('[data-g]', box).forEach(x => x.classList.toggle('on', x === g)); paint(); }
      const s = e.target.closest('[data-s]'); if (s) { shade = s.dataset.s; $$('[data-s]', box).forEach(x => x.classList.toggle('on', x === s)); paint(); }
    });
    pick.addEventListener('input', () => { hex = pick.value; hexIn.value = hex; chosen(); });
    hexIn.addEventListener('input', () => { let v = hexIn.value.trim(); if (!v.startsWith('#')) v = '#' + v; if (/^#[0-9a-f]{6}$/i.test(v)) { hex = v; pick.value = v; chosen(); } });
    $('input[type=search]', box).addEventListener('input', e => { term = e.target.value.trim().toLowerCase(); paint(); });
    paint();
    return { get: () => ({ name: nameOf(hex) || 'Custom colour ' + hex.toUpperCase(), hex }) };
  }

  /* ---------------- reference image chooser ---------------- */
  function fileBox(id, text) {
    return h`<div class="field"><label for="${id}">${text || 'Reference picture (optional, up to 3 pictures, 5 MB each)'}</label><input type="file" id="${id}" accept="image/jpeg,image/png,image/webp" multiple></div>`;
  }
  async function uploadFiles(input) {
    const files = [...(input?.files || [])].slice(0, 3), paths = [];
    for (const f of files) paths.push(await DB.uploadReference(f));
    return paths;
  }

  /* ---------------- header, footer, account state ---------------- */
  function drawChrome() {
    const e = biz('business_email', 'noolizhaiworks@gmail.com'), ph = biz('business_phone', '+91 76049 57571'), tel = ph.replace(/[^\d+]/g, '');
    const wa = waLink('Hello ' + biz('business_name', 'NOOLIZHAI WORKS') + ', I would like to ask about your textiles.');
    $('#site-footer').innerHTML = h`<div class="wrap"><div class="fgrid">
      <div><img src="images/logo.webp" alt="" width="90" height="90" style="border-radius:50%;margin-bottom:10px"><h4>${biz('business_name', 'NOOLIZHAI WORKS')}</h4><p class="small">${biz('tagline', 'An Exclusive Handloom Saree Store')}</p></div>
      <div><h4>Shop</h4><ul>${S.cats.slice(0, 6).map(c => h`<li><a href="#/collections/${c.slug}">${c.name}</a></li>`)}<li><a href="#/collections">All collections</a></li></ul></div>
      <div><h4>Explore</h4><ul><li><a href="#/customise">Customise Your Saree</a></li><li><a href="#/natural-dye">Natural dye</a></li><li><a href="#/our-story">Our story</a></li><li><a href="#/account">My account</a></li><li><a href="#/contact">Contact</a></li></ul></div>
      <div><h4>Contact</h4><ul><li><a href="mailto:${e}">${e}</a></li><li><a href="tel:${tel}">${ph}</a></li>${wa ? h`<li><a href="${wa}" target="_blank" rel="noopener">WhatsApp us</a></li>` : ''}</ul></div></div>
      <div class="copy">© ${new Date().getFullYear()} ${biz('business_name', 'NOOLIZHAI WORKS')}. All rights reserved. <a href="#/admin/login">Staff login</a></div></div>`.s;
    const a = $('#acct-link'); a.textContent = S.user ? (S.profile?.full_name?.split(' ')[0] || 'Account') : 'Sign in';
    let adm = $('#admin-link');
    if (S.roles.length) { if (!adm) { adm = document.createElement('a'); adm.id = 'admin-link'; adm.className = 'textlink'; adm.href = '#/admin/dashboard'; adm.textContent = 'Admin'; a.before(adm); } }
    else if (adm) adm.remove();
  }
  async function loadUser(session) {
    S.session = session; S.user = session ? session.user : null; S.profile = null; S.roles = [];
    if (S.user) { try { [S.profile, S.roles] = await Promise.all([DB.profile(S.user.id), DB.myRoles()]); } catch (e) { /* keep going */ } }
    drawChrome();
  }
  function requireLogin(next) {
    render(h`<section class="section"><div class="wrap center" style="max-width:520px"><h2>Please sign in</h2><p>You need an account to continue. Browsing never needs one.</p><a class="btn" href="#/account?next=${encodeURIComponent(next)}">Sign in or create an account</a></div></section>`);
  }

  /* ================= PAGES ================= */
  route('/', async () => {
    if (!DB.configured) return render(homeShell([], dbMissingInline()));
    const [prods, testi] = await Promise.all([DB.products({ limit: 40 }), DB.testimonials().catch(() => [])]);
    render(homeShell(prods, null, testi));
  });
  const dbMissingInline = () => h`<div class="empty"><p>Products will appear here soon.</p></div>`;
  function homeShell(prods, placeholder, testi = []) {
    const featured = prods.filter(p => p.featured).slice(0, 8), fresh = prods.slice(0, 8), hand = prods.filter(isHandloomMark).slice(0, 4);
    const video = biz('hero_video_url');
    const e = biz('business_email', 'noolizhaiworks@gmail.com'), ph = biz('business_phone', '+91 76049 57571');
    return h`
    <section class="hero" aria-label="Welcome">
      ${video ? h`<video class="bg" autoplay muted loop playsinline poster="images/hero.webp" aria-hidden="true"><source src="${video}"></video>` : h`<img class="bg" src="images/hero.webp" alt="A burgundy and gold handloom saree on a wooden loom">`}
      <div class="inner"><p class="eyebrow" style="color:var(--gold-2)">Noolizhai Works</p><h1>Threads of Tradition. Woven for Generations.</h1>
        <p>Discover the beauty of authentic Indian textiles, where heritage craftsmanship meets timeless elegance.</p>
        <div class="row"><a class="btn gold" href="#/collections">Explore collections</a><a class="btn ghost" style="color:#fff;border-color:#fff" href="#/customise">Customise Your Saree</a></div></div>
    </section>
    <section class="section"><div class="wrap"><p class="eyebrow">Collections</p><h2>Explore our collections</h2>
      ${S.cats.length ? h`<div class="tiles">${S.cats.slice(0, 6).map(catTile)}</div><p style="margin-top:22px"><a class="btn ghost" href="#/collections">All collections</a></p>` : empty('Collections will appear here soon.')}</div></section>
    <section class="section paper"><div class="wrap"><p class="eyebrow">Featured</p><h2>Featured products</h2>${placeholder || productGrid(featured.length ? featured : fresh, 'Our first pieces are being prepared.')}</div></section>
    <section class="section dark"><div class="wrap split"><div><p class="eyebrow">Craftsmanship</p><h2>Handwoven, made with care</h2><p>${biz('craftsmanship_text')}</p><a class="btn gold" href="#/our-story">Our story</a></div>
      <div><h3>Authentic Handloom Products</h3><p>Eligible handloom pieces carry the official Handloom Mark, shown only after we have verified them.</p></div></div></section>
    <section class="section"><div class="wrap split"><div><p class="eyebrow">Made for you</p><h2>Customise Your Saree</h2><p>Choose your material, colour, design, zari and weaving style. Watch your saree unfold in a 3D preview. We review your request and send a quotation. No payment is required until you approve the quotation.</p><a class="btn" href="#/customise">Start customising</a></div>
      <div class="panel"><h3>New: 3D preview</h3><p class="small">An illustrative preview of your colour, border and zari. The price updates as you choose.</p></div></div></section>
    <section class="section leaf"><div class="wrap split"><div><p class="eyebrow" style="color:var(--gold-2)">Natural dye</p><h2>Colour from natural sources</h2><p>Natural dye shades vary depending on the dye materials, fibre and dyeing process, and not every colour can be achieved. Tell us what you have in mind and we will tell you honestly what is possible.</p><a class="btn gold" href="#/natural-dye">Explore natural dye</a></div><div></div></div></section>
    ${hand.length ? h`<section class="section"><div class="wrap"><p class="eyebrow">Verified</p><h2>Featured handloom products</h2>${productGrid(hand)}</div></section>` : ''}
    ${testi.length ? h`<section class="section paper"><div class="wrap"><h2>What customers say</h2><div class="tiles">${testi.map(t => h`<blockquote style="margin:0" class="panel"><p>“${t.body}”</p><footer class="small muted">${t.author}${t.location ? ', ' + t.location : ''}</footer></blockquote>`)}</div></div></section>` : ''}
    <section class="section"><div class="wrap split"><div><h2>Stay in touch</h2><p>Receive new arrivals and stories from the loom directly in your inbox. No spam.</p>
      <form id="news" class="row" style="flex-wrap:nowrap"><label class="hide" for="nm">Email</label><input id="nm" type="email" required placeholder="Your email" autocomplete="email"><button class="btn">Subscribe</button></form><p class="form-msg small" id="news-msg"></p></div>
      <div><h2>Contact</h2><p><a href="mailto:${e}">${e}</a><br><a href="tel:${ph.replace(/[^\d+]/g, '')}">${ph}</a></p><a class="btn ghost" href="#/contact">Contact us</a></div></div></section>`;
  }
  document.addEventListener('submit', async e => {
    if (e.target.id !== 'news') return; e.preventDefault();
    const btn = $('button', e.target), msg = $('#news-msg');
    try { busy(btn, true); await DB.subscribe($('#nm').value); msg.textContent = 'Thank you. You are subscribed.'; msg.className = 'form-msg small ok'; e.target.reset(); }
    catch (er) { msg.textContent = /duplicate|exists/i.test(er.message) ? 'You are already subscribed.' : er.message; msg.className = 'form-msg small err'; }
    finally { busy(btn, false); }
  });

  route('/collections', async () => {
    setMeta('Collections', 'Browse sarees, handloom shirts and natural-dyed clothing.');
    render(h`<section class="section"><div class="wrap"><h1 style="font-size:clamp(2.4rem,6vw,4rem)">Collections</h1>${S.cats.length ? h`<div class="tiles">${S.cats.map(catTile)}</div>` : (DB.configured ? empty('No collections yet.') : dbMissingInline())}</div></section>`);
  });

  route('/collections/:slug', async ({ slug }, q, live) => {
    const c = S.cats.find(x => x.slug === slug); if (!c) return render(notFound());
    setMeta(c.name, c.description);
    const prods = await DB.products({ categoryId: c.id, limit: 200 }); if (!live()) return;
    const mats = [...new Set(prods.map(p => p.materials?.name).filter(Boolean))];
    const draw = () => {
      const m = $('#f-mat').value, s = $('#f-sort').value, t = $('#f-q').value.trim().toLowerCase();
      let l = prods.filter(p => (!m || p.materials?.name === m) && (!t || p.name.toLowerCase().includes(t)));
      if (s === 'low') l.sort((a, b) => (a.discount_price ?? a.price) - (b.discount_price ?? b.price)); if (s === 'high') l.sort((a, b) => (b.discount_price ?? b.price) - (a.discount_price ?? a.price));
      $('#plist').innerHTML = productGrid(l, 'Nothing matches those filters.').s;
    };
    render(h`<section class="section"><div class="wrap"><p class="eyebrow"><a href="#/collections">Collections</a></p><h1 style="font-size:clamp(2.4rem,6vw,4rem)">${c.name}</h1><p class="muted">${c.description || ''}</p>
      <div class="toolbar"><input id="f-q" type="search" placeholder="Search this collection" aria-label="Search"><select id="f-mat" aria-label="Material"><option value="">All materials</option>${mats.map(m => h`<option>${m}</option>`)}</select>
      <select id="f-sort" aria-label="Sort"><option value="">Newest</option><option value="low">Price: low to high</option><option value="high">Price: high to low</option></select></div><div id="plist"></div></div></section>`);
    ['f-q', 'f-mat', 'f-sort'].forEach(i => $('#' + i).addEventListener('input', draw)); draw();
  });

  route('/product/:slug', async ({ slug }, q, live) => {
    const p = await DB.product(slug); if (!live()) return; if (!p) return render(notFound());
    const [avail, prov] = await Promise.all([DB.availability(p.id), DB.provenance(p.id)]); if (!live()) return;
    const av = Object.fromEntries(avail.map(a => [a.variant_id, a.available]));
    const variants = (p.product_variants || []).filter(v => v.is_active).sort((a, b) => (b.is_default ? 1 : 0) - (a.is_default ? 1 : 0));
    const imgs = sortImgs(p); const hm = isHandloomMark(p);
    setMeta(p.name, (p.description || '').slice(0, 155));
    const price = p.discount_price ?? p.price;
    const ld = { '@context': 'https://schema.org', '@type': 'Product', name: p.name, sku: p.sku, description: p.description || '', image: imgs.map(i => i.url), offers: { '@type': 'Offer', priceCurrency: 'INR', price: String(price), availability: variants.some(v => av[v.id] > 0) ? 'https://schema.org/InStock' : 'https://schema.org/OutOfStock' } };
    const anyStock = variants.some(v => (av[v.id] || 0) > 0);
    render(h`<section class="section tight"><div class="wrap split">
      <div class="gallery"><div class="main">${imgs[0] ? h`<img id="mainimg" src="${imgs[0].url}" alt="${imgs[0].alt || p.name}">` : h`<div class="nophoto">Photograph coming soon</div>`}</div>
        <div class="thumbs">${imgs.map((i, n) => h`<button type="button" class="${n ? '' : 'on'}" data-src="${i.url}" aria-label="Photo ${n + 1}"><img src="${i.url}" alt=""></button>`)}</div></div>
      <div><p class="eyebrow"><a href="#/collections/${p.product_categories?.slug || ''}">${p.product_categories?.name || 'Collection'}</a></p><h1 style="font-size:clamp(2.2rem,5vw,3.4rem)">${p.name}</h1>
        <p style="font-size:1.4rem">${priceHtml(p)}</p>
        ${hm ? h`<div class="mark-box">${markLogo() ? h`<img src="${markLogo()}" alt="Official Handloom Mark">` : ''}<div><h3>Authentic Handloom Product</h3><p class="small" style="margin:0">Verified by Noolizhai Works as eligible for the Handloom Mark.</p></div></div>` : ''}
        <p>${p.description || ''}</p>
        <form id="addform">
          ${variants.length > 1 ? h`<fieldset style="border:0;padding:0;margin:0 0 14px"><legend class="small">Choose size / option</legend><div class="sizes">${variants.map((v, n) => h`<label><input type="radio" name="variant" value="${v.id}" ${av[v.id] > 0 && n === variants.findIndex(x => av[x.id] > 0) ? 'checked' : ''} ${av[v.id] > 0 ? '' : 'disabled'}><span>${v.size || v.sku}</span></label>`)}</div></fieldset>` : ''}
          <p id="stock" class="small ${anyStock ? 'ok' : 'err'}">${anyStock ? 'In stock' : 'Currently out of stock. Write to us to ask about this piece.'}</p>
          ${anyStock ? h`<div class="row"><div class="qty"><button type="button" id="qm" aria-label="Fewer">−</button><input id="qty" type="number" value="1" min="1" max="50" aria-label="Quantity"><button type="button" id="qp" aria-label="More">+</button></div><button class="btn" id="addbtn">Add to cart</button></div>` : ''}
        </form>
        <div class="row" style="margin-top:14px">${waLink(`Hello, I would like to ask about ${p.name} (${p.sku}).`) ? h`<a class="btn ghost sm" target="_blank" rel="noopener" href="${waLink(`Hello, I would like to ask about ${p.name} (${p.sku}).`)}">Ask on WhatsApp</a>` : ''}<a class="btn ghost sm" href="mailto:${biz('business_email')}?subject=${encodeURIComponent('Enquiry: ' + p.name + ' (' + p.sku + ')')}">Email us</a>${p.natural_dye ? h`<button class="btn ghost sm" id="dyeask" type="button">Ask about natural dye colours</button>` : ''}</div>
        <dl class="specs"><dt>SKU</dt><dd>${p.sku}</dd>${p.materials?.name ? h`<dt>Material</dt><dd>${p.materials.name}</dd>` : ''}${p.colour_name ? h`<dt>Colour</dt><dd>${p.colour_hex ? h`<span style="display:inline-block;width:14px;height:14px;border-radius:50%;background:${p.colour_hex};border:1px solid #0004;vertical-align:-2px"></span> ` : ''}${p.colour_name}${p.shade ? ' (' + p.shade + ')' : ''}</dd>` : ''}
          <dt>Weaving</dt><dd>${p.weaving_type === 'not_applicable' ? 'Not applicable' : label(p.weaving_type)}</dd>${p.natural_dye ? h`<dt>Natural dye</dt><dd>Yes</dd>` : ''}</dl>
        ${p.natural_dye ? h`<div class="panel small"><strong>About natural dye.</strong> ${p.natural_dye_info || ''} Shades can vary between batches.</div>` : ''}
        ${p.specifications ? h`<h4 style="margin-top:22px">Specifications</h4><p style="white-space:pre-line">${p.specifications}</p>` : ''}
        ${p.care_instructions ? h`<h4>Care instructions</h4><p style="white-space:pre-line">${p.care_instructions}</p>` : ''}
        ${p.shipping_info ? h`<h4>Shipping</h4><p style="white-space:pre-line">${p.shipping_info}</p>` : ''}
        ${prov ? h`<div class="story"><h3>THE STORY BEHIND YOUR SAREE</h3>${prov.story ? h`<p>${prov.story}</p>` : ''}<dl>${[['Material source', prov.material_source], ['Supplier', prov.supplier], ['Sourcing location', prov.sourcing_location], ['Dyeing location', prov.dyeing_location], ['Weaving location', prov.weaving_location], ['Artisan or weaving unit', prov.artisan_or_unit], ['Production dates', prov.production_dates], ['Quality check', prov.quality_check], ['Finishing', prov.finishing]].filter(r => r[1]).map(r => h`<dt>${r[0]}</dt><dd>${r[1]}</dd>`)}</dl></div>` : ''}
        ${hm ? h`<details class="panel small"><summary><strong>What is the Handloom Mark?</strong></summary><p style="margin-top:10px">The Handloom Mark is an official mark of the Government of India (Ministry of Textiles) that identifies genuine handloom products. We show it only on products we have verified as eligible. It is not a choice a buyer makes.</p></details>` : ''}
      </div></div></section><script type="application/ld+json">${raw(JSON.stringify(ld).replace(/</g, '\\u003c'))}</script>`);
    $$('.thumbs button').forEach(b => b.onclick = () => { $('#mainimg').src = b.dataset.src; $$('.thumbs button').forEach(x => x.classList.toggle('on', x === b)); });
    const qty = $('#qty');
    if (qty) { $('#qm').onclick = () => qty.value = Math.max(1, +qty.value - 1); $('#qp').onclick = () => qty.value = Math.min(50, +qty.value + 1); }
    $('#addform').onsubmit = ev => {
      ev.preventDefault();
      const vid = variants.length > 1 ? ($('input[name=variant]:checked')?.value) : variants[0]?.id; if (!vid) return toast('Please choose a size or option.', 'bad');
      const n = Math.max(1, Math.min(50, parseInt(qty.value) || 1)), a = av[vid] || 0, v = variants.find(x => x.id === vid);
      const inCart = S.cart.find(i => i.variant_id === vid)?.qty || 0;
      if (n + inCart > a) return toast(`Only ${a} available${inCart ? ` (you already have ${inCart} in your cart)` : ''}.`, 'bad');
      cart.add({ variant_id: vid, product_id: p.id, slug: p.slug, name: p.name, size: v.size, sku: v.sku, price: v.price_override ?? price, image: imgs[0]?.url || '', qty: n });
      toast('Added to your cart.', 'good');
    };
    const dye = $('#dyeask'); if (dye) dye.onclick = () => dyeModal({ product_id: p.id, source: 'product', message: `About ${p.name} (${p.sku})` });
  });

  /* ---- cart ---- */
  route('/cart', async () => {
    setMeta('Your cart');
    const draw = () => render(h`<section class="section"><div class="wrap"><h1 style="font-size:3rem">Your cart</h1>${!S.cart.length ? h`<div class="empty"><p>Your cart is empty.</p><a class="btn" href="#/collections">Browse collections</a></div>` : h`
      <div>${S.cart.map(i => h`<div class="cartline"><img src="${i.image}" alt="" onerror="this.style.visibility='hidden'"><div><a href="#/product/${i.slug}"><strong>${i.name}</strong></a><div class="small muted">${i.sku}${i.size && i.size !== 'Standard' ? ' · ' + i.size : ''}</div><div>${money(i.price)}</div></div>
        <div style="text-align:right"><div class="qty"><button data-d="-1" data-v="${i.variant_id}" aria-label="Fewer">−</button><input value="${i.qty}" readonly aria-label="Quantity"><button data-d="1" data-v="${i.variant_id}" aria-label="More">+</button></div><div><button class="btn ghost sm" style="margin-top:8px" data-rm="${i.variant_id}">Remove</button></div></div></div>`)}</div>
      <div class="totals"><div><span>Subtotal (estimate)</span><span>${money(cart.subtotal())}</span></div><p class="small muted">Final prices, stock, discounts and shipping are confirmed securely when you place the order.</p><a class="btn" href="#/checkout" style="width:100%;text-align:center">Checkout</a></div>`}</div></section>`);
    draw();
    app().onclick = e => { const b = e.target.closest('[data-d],[data-rm]'); if (!b) return; if (b.dataset.rm) cart.remove(b.dataset.rm); else { const it = S.cart.find(i => i.variant_id === b.dataset.v); cart.set(b.dataset.v, it.qty + +b.dataset.d); } draw(); };
  });

  /* ---- checkout ---- */
  route('/checkout', async (p, q, live) => {
    setMeta('Checkout');
    if (!S.cart.length) return render(h`<section class="section"><div class="wrap center"><h2>Your cart is empty</h2><a class="btn" href="#/collections">Browse collections</a></div></section>`);
    if (!S.user) return requireLogin('/checkout');
    const addrs = await DB.addresses().catch(() => []); if (!live()) return;
    let key = store.get('nw_idem', null); if (!key) { key = crypto.randomUUID(); store.set('nw_idem', key); }
    const a0 = addrs[0] || {};
    render(h`<section class="section"><div class="wrap split"><form id="co" novalidate><h1 style="font-size:2.6rem">Checkout</h1>
      ${addrs.length ? h`<div class="field"><label for="saved">Saved address</label><select id="saved"><option value="">Enter a new address</option>${addrs.map(a => h`<option value="${a.id}" ${a.id === a0.id ? 'selected' : ''}>${a.label || 'Address'}: ${a.line1}, ${a.city}</option>`)}</select></div>` : ''}
      <div class="grid2"><div class="field"><label for="a-name">Full name</label><input id="a-name" autocomplete="name" value="${a0.full_name || S.profile?.full_name || ''}"></div><div class="field"><label for="a-mobile">Mobile number</label><input id="a-mobile" autocomplete="tel" inputmode="tel" value="${a0.mobile || S.profile?.mobile || ''}"></div></div>
      <div class="field"><label for="a-l1">Address line 1</label><input id="a-l1" autocomplete="address-line1" value="${a0.line1 || ''}"></div><div class="field"><label for="a-l2">Address line 2 (optional)</label><input id="a-l2" autocomplete="address-line2" value="${a0.line2 || ''}"></div>
      <div class="grid3"><div class="field"><label for="a-city">City</label><input id="a-city" autocomplete="address-level2" value="${a0.city || ''}"></div><div class="field"><label for="a-state">State</label><input id="a-state" autocomplete="address-level1" value="${a0.state || ''}"></div><div class="field"><label for="a-pin">PIN code</label><input id="a-pin" inputmode="numeric" maxlength="6" autocomplete="postal-code" value="${a0.pincode || ''}"></div></div>
      <div class="field"><label for="a-country">Country</label><input id="a-country" value="${a0.country || 'India'}" autocomplete="country-name"></div>
      <label class="check"><input type="checkbox" id="a-save" ${addrs.length ? '' : 'checked'}> Save this address to my account</label>
      <div class="field" style="margin-top:16px"><label for="coupon">Discount code (optional)</label><input id="coupon" style="text-transform:uppercase"></div>
      <p class="err form-msg" id="co-err" role="alert"></p><button class="btn" id="place">Place order</button>
      <p class="small muted" style="margin-top:12px">Placing an order reserves your items. <strong>Payment is not taken on this website yet.</strong> We will contact you with payment details, and your order is marked paid only after we receive payment.</p></form>
      <aside class="panel"><h3>Order summary</h3>${S.cart.map(i => h`<div class="row" style="justify-content:space-between;flex-wrap:nowrap"><span>${i.name} × ${i.qty}</span><span>${money(i.price * i.qty)}</span></div>`)}<hr class="rule" style="margin:12px 0"><div class="row" style="justify-content:space-between"><strong>Estimated subtotal</strong><strong>${money(cart.subtotal())}</strong></div><p class="small muted">Shipping and discounts are added when the order is placed.</p></aside></div></section>`);
    const byId = Object.fromEntries(addrs.map(a => [a.id, a]));
    const sv = $('#saved'); if (sv) sv.onchange = () => { const a = byId[sv.value] || {}; for (const [id, k] of [['a-name', 'full_name'], ['a-mobile', 'mobile'], ['a-l1', 'line1'], ['a-l2', 'line2'], ['a-city', 'city'], ['a-state', 'state'], ['a-pin', 'pincode'], ['a-country', 'country']]) $('#' + id).value = a[k] || (k === 'country' ? 'India' : ''); };
    $('#co').onsubmit = async ev => {
      ev.preventDefault(); const err = $('#co-err'), btn = $('#place'); err.textContent = '';
      const A = { full_name: $('#a-name').value.trim(), mobile: $('#a-mobile').value.trim(), line1: $('#a-l1').value.trim(), line2: $('#a-l2').value.trim(), city: $('#a-city').value.trim(), state: $('#a-state').value.trim(), pincode: $('#a-pin').value.trim(), country: $('#a-country').value.trim() || 'India' };
      if (!A.full_name || !A.line1 || !A.city || !A.state) return err.textContent = 'Please complete your name and address.';
      if (A.country.toLowerCase() === 'india') { A.country = 'India'; if (!validMobile(A.mobile)) return err.textContent = 'Enter a valid 10-digit Indian mobile number.'; if (!/^[1-9]\d{5}$/.test(A.pincode)) return err.textContent = 'Enter a valid 6-digit PIN code.'; }
      try {
        busy(btn, true, 'Placing order…');
        const id = await DB.placeOrder(key, S.cart.map(i => ({ variant_id: i.variant_id, qty: i.qty })), A, $('#coupon').value);
        if ($('#a-save').checked && !$('#saved')?.value) { try { await DB.saveAddress({ ...A, user_id: S.user.id, label: 'Home', is_default: !addrs.length }); } catch (e) { /* not critical */ } }
        cart.clear(); store.set('nw_idem', null); go('/orders/' + id + '?new=1');
      } catch (e) { err.textContent = e.message; busy(btn, false); }
    };
  });

  /* ---- orders and tracking ---- */
  const STAGES = [['order_received', 'Order Received'], ['order_confirmed', 'Order Confirmed'], ['material_sourced', 'Material Sourced'], ['material_dyed', 'Material Dyed'], ['material_prepared', 'Material Prepared'], ['weaving_started', 'Weaving Started'], ['weaving_in_progress', 'Weaving in Progress'], ['weaving_completed', 'Weaving Completed'], ['quality_check', 'Quality Check'], ['finishing', 'Finishing'], ['ready_for_dispatch', 'Ready for Dispatch'], ['shipped', 'Shipped'], ['delivered', 'Delivered']];
  const READY = ['order_received', 'order_confirmed', 'quality_check', 'ready_for_dispatch', 'shipped', 'delivered'];
  const stageName = k => (STAGES.find(s => s[0] === k) || [k, label(k)])[1];
  const statusTone = s => s === 'cancelled' ? 'bad' : s === 'delivered' ? 'good' : 'warn';
  function timeline(order, history) {
    const idx = k => STAGES.findIndex(s => s[0] === k), cur = idx(order.status);
    let keys = order.order_type === 'custom' ? STAGES.map(s => s[0]) : READY.slice();
    if (order.status !== 'cancelled' && !keys.includes(order.status)) keys.push(order.status);
    keys.sort((a, b) => idx(a) - idx(b));
    const when = k => history.filter(x => x.status === k).pop()?.created_at;
    return h`<ol class="timeline">${keys.map(k => { const done = order.status !== 'cancelled' && (idx(k) < cur || (k === order.status && k === 'delivered')); const now = k === order.status && !done; return h`<li class="${done ? 'done' : now ? 'now' : ''}"><span class="dot"></span><strong>${stageName(k)}</strong>${when(k) ? h`<div class="small muted">${fmtDate(when(k))}</div>` : ''}</li>`; })}</ol>`;
  }
  route('/orders', async () => {
    setMeta('My orders'); if (!S.user) return requireLogin('/orders');
    const list = await DB.myOrders();
    render(h`<section class="section"><div class="wrap"><h1 style="font-size:3rem">My orders</h1>${list.length ? h`<div class="tablewrap"><table class="table"><thead><tr><th>Order</th><th>Date</th><th>Status</th><th>Payment</th><th>Total</th></tr></thead><tbody>${list.map(o => h`<tr><td><a href="#/orders/${o.id}"><strong>${o.order_no}</strong></a></td><td>${fmtDate(o.created_at)}</td><td><span class="status ${statusTone(o.status)}">${stageName(o.status)}</span></td><td>${label(o.payment_status)}</td><td>${money(o.total)}</td></tr>`)}</tbody></table></div>` : h`<div class="empty"><p>You have no orders yet.</p><a class="btn" href="#/collections">Browse collections</a></div>`}</div></section>`);
  });
  route('/orders/:id', async ({ id }, q, live) => {
    if (!S.user) return requireLogin('/orders/' + id);
    const d = await DB.orderDetail(id); if (!live()) return; if (!d) return render(notFound());
    const { order: o, items, history, shipping } = d; setMeta('Order ' + o.order_no);
    const canCancel = o.status === 'order_received' && o.payment_status !== 'paid';
    render(h`<section class="section"><div class="wrap">
      ${q.new ? h`<div class="panel" style="border-color:var(--ok);margin-bottom:24px"><h3>Thank you. We have received your order.</h3><p>Your items are reserved. <strong>Payment is still pending.</strong> We will contact you on ${o.customer_mobile} or ${o.customer_email} to arrange it. We mark an order as paid only after we receive the payment.</p></div>` : ''}
      <p class="eyebrow"><a href="#/orders">My orders</a></p><h1 style="font-size:2.6rem">Order ${o.order_no}</h1>
      <p><span class="status ${statusTone(o.status)}">${stageName(o.status)}</span> <span class="status">Payment: ${label(o.payment_status)}</span> <span class="small muted">Placed ${fmtDate(o.created_at)}</span></p>
      <div class="split"><div><h3>Progress</h3>${o.status === 'cancelled' ? h`<p class="err">This order was cancelled.</p>` : ''}${timeline(o, history)}
        ${history.filter(x => x.message || x.photo_url).length ? h`<h3>Updates from us</h3>${history.filter(x => x.message || x.photo_url).reverse().map(x => h`<div class="panel" style="margin-bottom:10px"><div class="small muted">${fmtDate(x.created_at)} · ${stageName(x.status)}</div>${x.message ? h`<p style="margin:6px 0 0">${x.message}</p>` : ''}${x.photo_url ? h`<img src="${x.photo_url}" alt="Progress photograph" style="max-width:260px;margin-top:8px">` : ''}</div>`)}` : ''}</div>
      <div><h3>Items</h3><div class="tablewrap"><table class="table"><tbody>${items.map(i => h`<tr><td>${i.name}<div class="small muted">${i.sku || ''}${i.size && i.size !== 'Standard' ? ' · ' + i.size : ''}</div></td><td>× ${i.qty}</td><td style="text-align:right">${money(i.line_total)}</td></tr>`)}</tbody></table></div>
        <div class="totals"><div><span>Subtotal</span><span>${money(o.subtotal)}</span></div>${o.discount_total > 0 ? h`<div><span>Discount</span><span>−${money(o.discount_total)}</span></div>` : ''}<div><span>Shipping</span><span>${money(o.shipping_total)}</span></div><div class="grand"><span>Total</span><span>${money(o.total)}</span></div></div>
        ${o.ship_line1 ? h`<h3>Delivery address</h3><p>${o.customer_name}<br>${o.ship_line1}${o.ship_line2 ? ', ' + o.ship_line2 : ''}<br>${o.ship_city}, ${o.ship_state} ${o.ship_pincode}<br>${o.ship_country}</p>` : ''}
        ${shipping && (shipping.courier || shipping.tracking_no) ? h`<h3>Shipping</h3><p>${shipping.courier || ''} ${shipping.tracking_no ? h`· Tracking: <strong>${shipping.tracking_no}</strong>` : ''}${shipping.tracking_url ? h` · <a href="${shipping.tracking_url}" target="_blank" rel="noopener">Track parcel</a>` : ''}${shipping.est_delivery ? h`<br>Estimated delivery: ${shipping.est_delivery}` : ''}</p>` : ''}
        <div class="row">${canCancel ? h`<button class="btn danger sm" id="cancel">Cancel order</button>` : ''}${waLink(`Hello, I have a question about order ${o.order_no}.`) ? h`<a class="btn ghost sm" target="_blank" rel="noopener" href="${waLink(`Hello, I have a question about order ${o.order_no}.`)}">Message us on WhatsApp</a>` : ''}</div></div></div></div></section>`);
    const c = $('#cancel'); if (c) c.onclick = async () => { if (!await confirmBox('Cancel this order? Your reserved items will be released.', 'Yes, cancel order')) return; try { await DB.cancelOrder(o.id); toast('Order cancelled.', 'good'); router(); } catch (e) { toast(e.message, 'bad'); } };
  });
  route('/enquiries', async () => {
    setMeta('My enquiries'); if (!S.user) return requireLogin('/enquiries');
    const e = await DB.myEnquiries();
    render(h`<section class="section"><div class="wrap"><h1 style="font-size:3rem">My enquiries</h1><p class="muted">Custom and natural dye enquiries are not orders. When we send a quotation it appears here.</p>
      <h3>Custom saree enquiries</h3>${e.custom.length ? h`<div class="tablewrap"><table class="table"><thead><tr><th>ID</th><th>Date</th><th>Qty</th><th>Estimate</th><th>Status</th><th>Quotation</th></tr></thead><tbody>${e.custom.map(x => h`<tr><td>${x.enquiry_code}</td><td>${fmtDate(x.created_at)}</td><td>${x.quantity}</td><td>${x.estimated_total ? money(x.estimated_total) : '—'}</td><td><span class="status">${label(x.status)}</span></td><td>${x.quotation_amount ? money(x.quotation_amount) : '—'}${x.quotation_note ? h`<div class="small muted">${x.quotation_note}</div>` : ''}</td></tr>`)}</tbody></table></div>` : h`<p class="muted">None yet.</p>`}
      <h3 style="margin-top:30px">Natural dye enquiries</h3>${e.dye.length ? h`<div class="tablewrap"><table class="table"><thead><tr><th>ID</th><th>Date</th><th>Status</th><th>Quotation</th></tr></thead><tbody>${e.dye.map(x => h`<tr><td>${x.enquiry_code}</td><td>${fmtDate(x.created_at)}</td><td><span class="status">${label(x.status)}</span></td><td>${x.quotation_amount ? money(x.quotation_amount) : '—'}${x.quotation_note ? h`<div class="small muted">${x.quotation_note}</div>` : ''}</td></tr>`)}</tbody></table></div>` : h`<p class="muted">None yet.</p>`}</div></section>`);
  });

  /* ---- account ---- */
  route('/account', async (p, q) => {
    setMeta('Account');
    if (!DB.configured) return render(dbMissing());
    if (!S.user) return authPage(q.next);
    const addrs = await DB.addresses().catch(() => []);
    render(h`<section class="section"><div class="wrap"><h1 style="font-size:3rem">My account</h1>
      <div class="row" style="margin-bottom:24px"><a class="btn ghost sm" href="#/orders">My orders</a><a class="btn ghost sm" href="#/enquiries">My enquiries</a>${S.roles.length ? h`<a class="btn sm" href="#/admin/dashboard">Open admin</a>` : ''}<button class="btn ghost sm" id="out">Sign out</button></div>
      <div class="split"><form id="pf"><h3>Profile</h3><div class="field"><label>Email</label><input value="${S.user.email}" disabled></div><div class="field"><label for="pn">Full name</label><input id="pn" value="${S.profile?.full_name || ''}" autocomplete="name"></div><div class="field"><label for="pm">Mobile number</label><input id="pm" value="${S.profile?.mobile || ''}" autocomplete="tel" inputmode="tel"></div><p class="form-msg" id="pf-msg" role="status"></p><button class="btn">Save profile</button></form>
      <div><h3>Saved addresses</h3>${addrs.length ? addrs.map(a => h`<div class="panel" style="margin-bottom:10px"><strong>${a.label || 'Address'}</strong><br>${a.full_name}, ${a.mobile}<br>${a.line1}${a.line2 ? ', ' + a.line2 : ''}, ${a.city}, ${a.state} ${a.pincode}, ${a.country}<br><button class="btn ghost sm" data-del="${a.id}" style="margin-top:8px">Delete</button></div>`) : h`<p class="muted">No saved addresses yet. You can save one at checkout.</p>`}
      <details style="margin-top:14px"><summary><strong>Change password</strong></summary><form id="pw" style="margin-top:10px"><div class="field"><label for="np">New password (8 or more characters)</label><input id="np" type="password" autocomplete="new-password" minlength="8"></div><p class="form-msg" id="pw-msg" role="status"></p><button class="btn sm">Update password</button></form></details></div></div></div></section>`);
    $('#out').onclick = async () => { await DB.signOut(); toast('Signed out.'); go('/'); };
    $('#pf').onsubmit = async ev => { ev.preventDefault(); const m = $('#pf-msg'), mob = $('#pm').value.trim(); if (mob && !validMobile(mob)) { m.textContent = 'Enter a valid 10-digit mobile number.'; m.className = 'form-msg err'; return; } try { await DB.updateProfile(S.user.id, { full_name: $('#pn').value.trim(), mobile: mob }); S.profile = await DB.profile(S.user.id); drawChrome(); m.textContent = 'Saved.'; m.className = 'form-msg ok'; } catch (e) { m.textContent = e.message; m.className = 'form-msg err'; } };
    $$('[data-del]').forEach(b => b.onclick = async () => { if (await confirmBox('Delete this address?', 'Delete')) { try { await DB.deleteAddress(b.dataset.del); router(); } catch (e) { toast(e.message, 'bad'); } } });
    $('#pw').onsubmit = async ev => { ev.preventDefault(); const m = $('#pw-msg'), v = $('#np').value; if (v.length < 8) { m.textContent = 'Use at least 8 characters.'; m.className = 'form-msg err'; return; } try { await DB.setPassword(v); m.textContent = 'Password updated.'; m.className = 'form-msg ok'; ev.target.reset(); } catch (e) { m.textContent = e.message; m.className = 'form-msg err'; } };
  });
  function authPage(next) {
    render(h`<section class="section"><div class="wrap" style="max-width:520px"><h1 style="font-size:3rem">Account</h1>
      <div class="row" role="tablist" style="margin-bottom:20px"><button class="chip on" data-tab="in">Sign in</button><button class="chip" data-tab="up">Create account</button><button class="chip" data-tab="fp">Forgot password</button></div>
      <form id="f-in" data-pane="in"><div class="field"><label for="i-e">Email</label><input id="i-e" type="email" autocomplete="email" required></div><div class="field"><label for="i-p">Password</label><input id="i-p" type="password" autocomplete="current-password" required></div><p class="err form-msg" role="alert"></p><button class="btn">Sign in</button></form>
      <form id="f-up" data-pane="up" class="hide"><div class="field"><label for="u-n">Full name</label><input id="u-n" autocomplete="name" required></div><div class="field"><label for="u-e">Email</label><input id="u-e" type="email" autocomplete="email" required></div><div class="field"><label for="u-m">Mobile number</label><input id="u-m" inputmode="tel" autocomplete="tel" required></div><div class="field"><label for="u-p">Password (8 or more characters)</label><input id="u-p" type="password" autocomplete="new-password" minlength="8" required></div><div class="field"><label for="u-c">Confirm password</label><input id="u-c" type="password" autocomplete="new-password" required></div><p class="err form-msg" role="alert"></p><button class="btn">Create account</button></form>
      <form id="f-fp" data-pane="fp" class="hide"><p>Enter your email and we will send a link to choose a new password.</p><div class="field"><label for="f-e">Email</label><input id="f-e" type="email" autocomplete="email" required></div><p class="form-msg" role="status"></p><button class="btn">Send reset link</button></form></div></section>`);
    $$('[data-tab]').forEach(b => b.onclick = () => { $$('[data-tab]').forEach(x => x.classList.toggle('on', x === b)); $$('[data-pane]').forEach(f => f.classList.toggle('hide', f.dataset.pane !== b.dataset.tab)); });
    const fail = (f, m, ok) => { const el = $('.form-msg', f); el.textContent = m; el.className = 'form-msg ' + (ok ? 'ok' : 'err'); };
    $('#f-in').onsubmit = async ev => { ev.preventDefault(); const f = ev.target, b = $('button', f); try { busy(b, true, 'Signing in…'); await DB.signIn({ email: $('#i-e').value.trim(), password: $('#i-p').value }); await wait(150); go(next ? decodeURIComponent(next) : '/account'); } catch (e) { fail(f, e.message); } finally { busy(b, false); } };
    $('#f-up').onsubmit = async ev => {
      ev.preventDefault(); const f = ev.target, b = $('button', f), pw = $('#u-p').value;
      if (!$('#u-n').value.trim()) return fail(f, 'Please enter your full name.'); if (!validEmail($('#u-e').value.trim())) return fail(f, 'Enter a valid email.'); if (!validMobile($('#u-m').value)) return fail(f, 'Enter a valid 10-digit mobile number.');
      if (pw.length < 8) return fail(f, 'Password must be at least 8 characters.'); if (pw !== $('#u-c').value) return fail(f, 'The two passwords do not match.');
      try { busy(b, true, 'Creating…'); const r = await DB.signUp({ email: $('#u-e').value.trim(), password: pw, full_name: $('#u-n').value.trim(), mobile: $('#u-m').value.trim() });
        if (r.session) { await wait(200); go(next ? decodeURIComponent(next) : '/account'); } else fail(f, 'Account created. Please check your email and click the confirmation link, then sign in.', true); }
      catch (e) { fail(f, e.message); } finally { busy(b, false); }
    };
    $('#f-fp').onsubmit = async ev => { ev.preventDefault(); const f = ev.target, b = $('button', f); try { busy(b, true); await DB.resetRequest($('#f-e').value.trim()); fail(f, 'If an account exists for that email, a reset link is on its way.', true); } catch (e) { fail(f, e.message); } finally { busy(b, false); } };
  }
  route('/reset', async () => {
    setMeta('Choose a new password');
    render(h`<section class="section"><div class="wrap" style="max-width:480px"><h1 style="font-size:2.6rem">Choose a new password</h1>${S.user ? h`<form id="rp"><div class="field"><label for="r1">New password (8 or more characters)</label><input id="r1" type="password" minlength="8" autocomplete="new-password"></div><div class="field"><label for="r2">Confirm password</label><input id="r2" type="password" autocomplete="new-password"></div><p class="form-msg" role="alert"></p><button class="btn">Save password</button></form>` : h`<p>This reset link has expired or was opened in a different browser. <a href="#/account">Request a new link</a>.</p>`}</div></section>`);
    const f = $('#rp'); if (f) f.onsubmit = async ev => { ev.preventDefault(); const m = $('.form-msg', f); if ($('#r1').value.length < 8) { m.textContent = 'Use at least 8 characters.'; m.className = 'form-msg err'; return; } if ($('#r1').value !== $('#r2').value) { m.textContent = 'The passwords do not match.'; m.className = 'form-msg err'; return; } try { await DB.setPassword($('#r1').value); toast('Password updated.', 'good'); go('/account'); } catch (e) { m.textContent = e.message; m.className = 'form-msg err'; } };
  });

  /* ---- natural dye ---- */
  function dyeModal(pre = {}) {
    const m = modal(h`<h3>Natural dye enquiry</h3><p class="small muted">Natural dye shades depend on the dye materials, the fibre and the process, so we cannot promise every colour. Tell us what you want and we will reply honestly.</p>
      <form id="dyef"><div class="grid2"><div class="field"><label for="d-n">Name</label><input id="d-n" value="${S.profile?.full_name || ''}" required></div><div class="field"><label for="d-m">Mobile</label><input id="d-m" value="${S.profile?.mobile || ''}" required></div></div>
      <div class="field"><label for="d-e">Email</label><input id="d-e" type="email" value="${S.user?.email || ''}" required></div>
      <div class="grid2"><div class="field"><label for="d-c">Preferred colour</label><input id="d-c" placeholder="For example, indigo blue"></div><div class="field"><label for="d-s">Custom shade request</label><input id="d-s" placeholder="Describe the shade"></div></div>
      <div class="field"><label for="d-msg">Message</label><textarea id="d-msg">${pre.message || ''}</textarea></div>${fileBox('d-f')}
      <p class="err form-msg" role="alert"></p><div class="row"><button class="btn">Send enquiry</button></div></form>`);
    $('#dyef', m.el).onsubmit = async ev => {
      ev.preventDefault(); const f = ev.target, er = $('.form-msg', f), b = $('button', f);
      if (!$('#d-n').value.trim() || !validEmail($('#d-e').value.trim()) || !validMobile($('#d-m').value)) return er.textContent = 'Please enter your name, a valid email and a valid 10-digit mobile number.';
      try { busy(b, true, 'Sending…'); const paths = await uploadFiles($('#d-f'));
        const code = await DB.submitDye({ name: $('#d-n').value.trim(), email: $('#d-e').value.trim(), mobile: $('#d-m').value.trim(), source: pre.source || 'contact', product_id: pre.product_id, preferred_colour: $('#d-c').value, custom_shade: $('#d-s').value, message: $('#d-msg').value, reference_paths: paths });
        const wa = waLink(`Hello, I sent natural dye enquiry ${code}. Preferred colour: ${$('#d-c').value || '-'}. ${$('#d-msg').value}`);
        m.el.innerHTML = h`<h3>Enquiry saved</h3><p>Your enquiry number is <strong>${code}</strong>. We will reply by email or phone. This is an enquiry, not an order.</p>${wa ? h`<a class="btn ghost" target="_blank" rel="noopener" href="${wa}">Also message us on WhatsApp</a><p class="small muted">Opening WhatsApp does not send anything until you press send there.</p>` : ''}`.s;
      } catch (e) { er.textContent = e.message; busy(b, false); }
    };
  }
  route('/natural-dye', async (p, q, live) => {
    setMeta('Natural dye', 'Natural-dyed shirts, jeans, sarees and made-to-order natural dye colours.');
    const cats = S.cats.filter(c => /natural/.test(c.slug)); let prods = [];
    if (DB.configured) { prods = (await DB.products({ limit: 120 })).filter(p => p.natural_dye); if (!live()) return; }
    render(h`<section class="section"><div class="wrap"><p class="eyebrow">Natural dye collection</p><h1 style="font-size:clamp(2.4rem,6vw,4.4rem)">Colour from natural sources</h1>
      <div class="split"><div><p>Natural dyeing draws colour from sources such as plants and minerals. The cloth is prepared, dyed and dried by hand, and the result is a colour with depth that shifts gently from batch to batch.</p><p><strong>Please note:</strong> natural-dye results and shades vary. Which shade is possible depends on the dye materials, the fibre and the dyeing process, so we cannot promise that every colour can be made with natural dyes.</p></div>
      <div class="panel"><h3>Contact us for natural dye customisation</h3><p class="small">Choose a colour, ask for a custom shade or share a reference picture. We save your enquiry and reply with what is possible and a quotation.</p><div class="row"><button class="btn" id="dyebtn">Send a natural dye enquiry</button>${waLink('Hello, I would like to ask about natural dye customisation.') ? h`<a class="btn ghost" target="_blank" rel="noopener" href="${waLink('Hello, I would like to ask about natural dye customisation.')}">WhatsApp</a>` : ''}</div></div></div>
      ${cats.length ? h`<h2 style="margin-top:50px">Natural-dyed collections</h2><div class="tiles">${cats.map(catTile)}</div>` : ''}
      <h2 style="margin-top:50px">Natural-dyed products</h2>${productGrid(prods, 'No natural-dyed products are listed yet.')}</div></section>`);
    $('#dyebtn').onclick = () => DB.configured ? dyeModal({}) : toast('The database is not connected yet.', 'bad');
  });

  /* ---- story, contact ---- */
  route('/our-story', async () => {
    setMeta('Our story');
    render(h`<section class="section"><div class="wrap" style="max-width:760px"><p class="eyebrow">Our story</p><h1 style="font-size:clamp(2.4rem,6vw,4rem)">Noolizhai Works</h1><p style="font-size:1.15rem">${biz('story_text')}</p><h2>Craftsmanship</h2><p>${biz('craftsmanship_text')}</p>
      <h2>The Handloom Mark</h2><p>The Handloom Mark is an official mark of the Government of India that identifies genuine handloom products. We display it only on products that we have verified as eligible.</p><h2>Our Leadership</h2><div class="tiles" style="margin:18px 0 30px"><div class="panel"><h3>Karthik Balaji A V</h3><p class="small muted">Founder and Director</p></div><div class="panel"><h3>Latha V</h3><p class="small muted">Managing Director and CEO</p></div><div class="panel"><h3>Venkateswaran A</h3><p class="small muted">Chairperson</p></div></div><a class="btn" href="#/collections">Explore collections</a></div></section>`);
  });
  route('/contact', async () => {
    setMeta('Contact');
    const e = biz('business_email', 'noolizhaiworks@gmail.com'), ph = biz('business_phone', '+91 76049 57571'), wa = waLink('Hello ' + biz('business_name', 'NOOLIZHAI WORKS') + ', I would like to ask about your textiles.');
    render(h`<section class="section"><div class="wrap" style="max-width:760px"><p class="eyebrow">Contact</p><h1 style="font-size:clamp(2.4rem,6vw,4rem)">We would love to hear from you</h1>
      <p>For products, custom sarees, bulk orders and natural dye requests, reach us directly.</p>
      <dl class="specs"><dt>Email</dt><dd><a href="mailto:${e}">${e}</a></dd><dt>Mobile</dt><dd><a href="tel:${ph.replace(/[^\d+]/g, '')}">${ph}</a></dd><dt>WhatsApp</dt><dd>${ph}</dd></dl>
      <div class="row"><a class="btn" href="mailto:${e}">Email us</a><a class="btn ghost" href="tel:${ph.replace(/[^\d+]/g, '')}">Call us</a>${wa ? h`<a class="btn ghost" target="_blank" rel="noopener" href="${wa}">WhatsApp us</a>` : ''}</div><p class="small muted" style="margin-top:14px">Opening WhatsApp or email does not send anything until you press send.</p></div></section>`);
  });

  /* ================= CUSTOMISE YOUR SAREE ================= */
  route('/customise', async (p, q, live) => {
    setMeta('Customise Your Saree', 'Choose material, colour, design and zari, preview in 3D and send an enquiry.');
    if (!DB.configured) return render(dbMissing());
    const [mats, colours, designs, zaris, opts] = await Promise.all(['materials', 'colours', 'designs', 'zari_options', 'customisation_options'].map(t => DB.lookup(t))); if (!live()) return;
    const st = { step: 0, material: '', colour: { name: 'Maroon', hex: '#800000' }, customColour: '', design: designs[0]?.name || 'Traditional', zari: zaris[0]?.name || 'Normal', dye: false, dyeColour: '', dyeShade: '', options: [], imprintText: '', weaving: 'handloom', qty: 1, name: S.profile?.full_name || '', email: S.user?.email || '', mobile: S.profile?.mobile || '', notes: '' };
    const STEPS = ['Material', 'Colour', 'Design', 'Zari', 'Natural dye', 'Imprinting', 'Quantity', 'Summary'];
    const zariHex = () => (zaris.find(z => z.name === st.zari)?.hex) || '#d4af37';
    render(h`<section class="section tight"><div class="wrap"><p class="eyebrow">Made for you</p><h1 style="font-size:clamp(2.4rem,6vw,4rem)">Customise Your Saree</h1><p class="muted">This is an enquiry, not a paid order. We review it, send a quotation and only then confirm an order with you.</p>
      <div class="split" style="margin-top:20px"><div><ol class="steps" id="steps">${STEPS.map((s, i) => h`<li>${i + 1}. ${s}</li>`)}</ol><div id="stepbox"></div></div>
      <div style="position:sticky;top:84px"><h3>3D preview</h3><div class="viz" id="viz" role="img" aria-label="3D preview of your saree"><p class="small muted" style="padding:20px">Loading 3D preview…</p></div><div class="viz-controls" id="vizc"></div><div class="pricebox" id="pricebox" aria-live="polite"></div></div></div></div></section>`);
    let viz = null; const colourRef = {};
    const preview = () => viz && viz.update({ body: st.colour.hex, border: NWViz.darken(st.colour.hex, .4), zari: zariHex(), design: st.design });
    NWViz.mount($('#viz'), { body: st.colour.hex, border: NWViz.darken(st.colour.hex, .4), zari: zariHex(), design: st.design }).then(v => { viz = v; NWViz.controls($('#vizc'), v); });
    const radio = (name, items, cur, desc) => h`<div class="opts" role="radiogroup">${items.map(i => h`<label class="opt"><input type="radio" name="${name}" value="${i.name}" ${i.name === cur ? 'checked' : ''}><span>${i.hex ? h`<i style="display:inline-block;width:14px;height:14px;border-radius:50%;background:${i.hex};border:1px solid #0004;margin-right:6px;vertical-align:-2px"></i>` : ''}<strong>${i.name}</strong>${priceTag(i.price)}${desc && i[desc] ? h`<small>${i[desc]}</small>` : ''}</span></label>`)}</div>`;
    const err = () => $('#sb-err');
    function draw() {
      $$('#steps li').forEach((li, i) => { li.className = i === st.step ? 'on' : i < st.step ? 'done' : ''; });
      const box = $('#stepbox'); let body;
      switch (st.step) {
        case 0: body = h`<h2>Material</h2>${radio('material', mats, st.material)}<div class="field" style="margin-top:14px"><label for="mat-o">Other material (optional)</label><input id="mat-o" placeholder="Tell us if you want something else" value="${mats.some(m => m.name === st.material) ? '' : st.material}"></div>`; break;
        case 1: body = h`<h2>Colour</h2><div id="cpbox"></div><div class="field" style="margin-top:14px"><label for="cc">Custom colour request (optional)</label><input id="cc" placeholder="Describe the colour you want, or share a picture below" value="${st.customColour}"></div>${fileBox('ref-colour', 'Reference picture for colour (optional)')}`; break;
        case 2: body = h`<h2>Design</h2>${radio('design', [...designs, { name: 'Custom reference', description: 'Use my own reference picture' }], st.design, 'description')}${st.design === 'Custom reference' ? fileBox('ref-design', 'Upload your design reference') : ''}`; break;
        case 3: body = h`<h2>Zari</h2>${radio('zari', zaris, st.zari)}`; break;
        case 4: body = h`<h2>Natural dye</h2><div class="opts"><label class="opt"><input type="radio" name="dye" value="no" ${st.dye ? '' : 'checked'}><span><strong>No</strong><small>Standard dyes</small></span></label><label class="opt"><input type="radio" name="dye" value="yes" ${st.dye ? 'checked' : ''}><span><strong>Yes, natural dye</strong><small>Contact us for details</small></span></label></div>
          ${st.dye ? h`<div class="panel" style="margin-top:16px"><h3>Contact us for natural dye customisation</h3><p class="small">Natural dye shades depend on the dye materials, the fibre and the process, and results can vary between batches. We cannot promise every shade. We will tell you what is possible.</p>
            <div class="grid2"><div class="field"><label for="dc">Preferred colour</label><input id="dc" value="${st.dyeColour || st.colour.name}"></div><div class="field"><label for="ds">Custom shade request</label><input id="ds" value="${st.dyeShade}"></div></div>${fileBox('ref-dye', 'Reference picture (optional)')}
            ${waLink(waText()) ? h`<a class="btn ghost sm" id="dwa" target="_blank" rel="noopener" href="${waLink(waText())}">WhatsApp about natural dye</a><p class="small muted">Opening WhatsApp sends nothing until you press send. Your enquiry is saved when you submit on the last step.</p>` : ''}</div>` : ''}`; break;
        case 5: body = h`<h2>Imprinting and extras</h2>${opts.length ? h`<div class="opts">${opts.map(o => h`<label class="opt"><input type="checkbox" name="opt" value="${o.name}" ${st.options.includes(o.name) ? 'checked' : ''}><span><strong>${o.name}</strong>${priceTag(o.price)}<small>${o.description || ''}</small></span></label>`)}</div>` : h`<p class="muted">No extra options are set up yet. Describe what you need below.</p>`}<div class="field" style="margin-top:14px"><label for="imp">Imprint text or details (optional)</label><textarea id="imp">${st.imprintText}</textarea></div>`; break;
        case 6: body = h`<h2>Quantity</h2><div class="field" style="max-width:220px"><label for="q">Number of sarees</label><input id="q" type="number" min="1" value="${st.qty}"></div>`; break;
        default: body = h`<h2>Review and send</h2>${summary()}<div class="grid2" style="margin-top:18px"><div class="field"><label for="c-n">Your name</label><input id="c-n" value="${st.name}" autocomplete="name"></div><div class="field"><label for="c-m">Mobile</label><input id="c-m" value="${st.mobile}" autocomplete="tel"></div></div><div class="field"><label for="c-e">Email</label><input id="c-e" type="email" value="${st.email}" autocomplete="email"></div><div class="field"><label for="c-notes">Anything else we should know?</label><textarea id="c-notes">${st.notes}</textarea></div>`;
      }
      box.innerHTML = h`${body}<p class="err form-msg" id="sb-err" role="alert"></p><div class="row" style="margin-top:20px">${st.step ? h`<button class="btn ghost" id="back" type="button">Back</button>` : ''}${st.step < 7 ? h`<button class="btn" id="next" type="button">Next</button>` : h`<button class="btn" id="send" type="button">Send enquiry</button>`}</div>`.s;
      if (st.step === 1) colourRef.cp = colourPicker($('#cpbox'), { colours, value: st.colour, onChange: c => { st.colour = c; preview(); } });
      if (st.step === 4) { $$('[name=dye]').forEach(r => r.onchange = () => { st.dye = r.value === 'yes'; draw(); }); const dwa = () => { st.dyeColour = $('#dc')?.value || ''; st.dyeShade = $('#ds')?.value || ''; const a = $('#dwa'); if (a) a.href = waLink(waText()); }; ['dc', 'ds'].forEach(i => $('#' + i)?.addEventListener('input', dwa)); }
      if (st.step === 2) $$('[name=design]').forEach(r => r.onchange = () => { st.design = r.value; preview(); draw(); });
      if (st.step === 3) $$('[name=zari]').forEach(r => r.onchange = () => { st.zari = r.value; preview(); });
      $('#back') && ($('#back').onclick = () => { collect(); st.step--; draw(); });
      $('#next') && ($('#next').onclick = () => { collect(); const m = check(); if (m) return err().textContent = m; st.step++; draw(); });
      $('#send') && ($('#send').onclick = submit);
      drawPrice();
    }
    /* ---- live price estimate (rates are set by the business in Admin, Pricing) ---- */
    const rate = (list, name) => Number(list.find(x => x.name === name)?.price) || 0;
    function estimate() {
      const base = Number(biz('custom_base_price')) || 0, dyeX = Number(biz('natural_dye_extra_price')) || 0;
      const configured = base > 0 || dyeX > 0 || [mats, designs, zaris, opts].some(l => l.some(x => Number(x.price) > 0));
      const lines = [], notes = []; let unit = 0;
      const add = (label, v) => { unit += v; lines.push([label, v]); };
      if (base > 0) add('Base saree', base);
      if (st.material) { if (mats.some(m => m.name === st.material)) add(st.material, rate(mats, st.material)); else notes.push('Other material: priced in your quotation'); }
      if (st.design === 'Custom reference') notes.push('Custom design reference: priced in your quotation'); else if (st.design) add(st.design + ' design', rate(designs, st.design));
      if (st.zari) add(st.zari + ' zari', rate(zaris, st.zari));
      if (st.dye) add('Natural dye', dyeX);
      st.options.forEach(n => add(n, rate(opts, n)));
      return { configured, lines, notes, unit, qty: Math.max(1, st.qty || 1), total: unit * Math.max(1, st.qty || 1) };
    }
    function drawPrice() {
      const box = $('#pricebox'); if (!box) return; const e = estimate();
      if (!e.configured) { box.innerHTML = h`<h3>Price</h3><p class="small muted">Your price will be shared in your quotation after we review your request.</p>`.s; return; }
      box.innerHTML = h`<h3>Your estimate</h3><ul class="pricelines">${e.lines.map(l => h`<li><span>${l[0]}</span><span>${l[1] > 0 ? money(l[1]) : 'Included'}</span></li>`)}</ul>
        <div class="priceline total"><span>Price per saree</span><strong>${money(e.unit)}</strong></div>
        ${e.qty > 1 ? h`<div class="priceline"><span>${e.qty} sarees</span><strong>${money(e.total)}</strong></div>` : ''}
        ${e.notes.map(n => h`<p class="small muted" style="margin:6px 0 0">${n}</p>`)}
        <p class="small muted" style="margin:10px 0 0">This is an estimate. Your final quotation is confirmed by us after we review your request. Nothing is charged now.</p>`.s;
    }
    const onPick = () => { try { collect(); } catch (x) { /* ignore */ } drawPrice(); };
    $('#stepbox').addEventListener('change', onPick); $('#stepbox').addEventListener('input', onPick);
    function waText() { return `Hello, I would like natural dye customisation for a saree. Material: ${st.material || '-'}. Colour: ${st.dyeColour || st.colour.name}. Custom shade: ${st.dyeShade || '-'}. Quantity: ${st.qty}.`; }
    function collect() {
      const v = n => $(`[name=${n}]:checked`)?.value;
      if (st.step === 0) st.material = $('#mat-o')?.value.trim() || v('material') || '';
      if (st.step === 1) { st.customColour = $('#cc').value.trim(); st.files1 = $('#ref-colour')?.files; }
      if (st.step === 2) { st.design = v('design') || st.design; st.files2 = $('#ref-design')?.files; }
      if (st.step === 3) st.zari = v('zari') || st.zari;
      if (st.step === 4) { st.dye = v('dye') === 'yes'; st.dyeColour = $('#dc')?.value.trim() || ''; st.dyeShade = $('#ds')?.value.trim() || ''; st.files3 = $('#ref-dye')?.files; }
      if (st.step === 5) { st.options = $$('[name=opt]:checked').map(x => x.value); st.imprintText = $('#imp').value.trim(); }
      if (st.step === 6) st.qty = parseInt($('#q').value) || 0;
      if (st.step === 7) { st.name = $('#c-n').value.trim(); st.mobile = $('#c-m').value.trim(); st.email = $('#c-e').value.trim(); st.notes = $('#c-notes').value.trim(); }
    }
    function check() {
      if (st.step === 0 && !st.material) return 'Please choose a material.';
      if (st.step === 6 && st.qty < 1) return 'Enter how many sarees you want.';
      if (st.step === 7) { if (!st.name) return 'Please enter your name.'; if (!validEmail(st.email)) return 'Enter a valid email.'; if (!validMobile(st.mobile)) return 'Enter a valid 10-digit mobile number.'; }
      return '';
    }
    function summary() {
      const rows = [['Material', st.material], ['Colour', `${st.colour.name} (${st.colour.hex})`], ['Custom colour request', st.customColour], ['Design', st.design], ['Zari', st.zari], ['Natural dye', st.dye ? `Yes. Preferred colour: ${st.dyeColour || st.colour.name}${st.dyeShade ? '. Shade request: ' + st.dyeShade : ''}` : 'No'], ['Extras', [...st.options, st.imprintText].filter(Boolean).join('; ')], ['Quantity', st.qty]].filter(r => r[1] !== '' && r[1] != null);
      return h`<div class="summary"><dl>${rows.map(r => h`<dt>${r[0]}</dt><dd>${r[1]}</dd>`)}</dl>${(() => { const e = estimate(); return e.configured ? h`<dl style="margin-top:14px"><dt>Estimated price per saree</dt><dd><strong>${money(e.unit)}</strong></dd>${e.qty > 1 ? h`<dt>Estimated total (${e.qty} sarees)</dt><dd><strong>${money(e.total)}</strong></dd>` : ''}</dl><p class="small muted" style="margin:6px 0 0">This is an estimate. Your final quotation is confirmed by us after we review your request.</p>` : ''; })()}<p class="small muted" style="margin:12px 0 0">The 3D picture is illustrative, not an exact picture of the finished saree.</p></div>`;
    }
    async function submit() {
      collect(); const m = check(); if (m) return err().textContent = m;
      for (const s of [0, 6]) { const save = st.step; st.step = s; const mm = check(); st.step = save; if (mm) return err().textContent = mm; }
      const b = $('#send'); try {
        busy(b, true, 'Sending…');
        const paths = []; for (const f of [st.files1, st.files2, st.files3]) { if (f && f.length) paths.push(...await uploadFiles({ files: f })); }
        const code = await DB.submitCustom({ name: st.name, email: st.email, mobile: st.mobile, material: st.material, colour_name: st.colour.name, colour_hex: st.colour.hex, custom_colour_request: st.customColour, design: st.design, zari: st.zari, natural_dye: st.dye, imprinting: [...st.options, st.imprintText].filter(Boolean).join('; '), weaving: 'handloom', options: st.options, quantity: st.qty, notes: st.notes, reference_paths: paths.slice(0, 5) });
        let dyeCode = '';
        if (st.dye) dyeCode = await DB.submitDye({ name: st.name, email: st.email, mobile: st.mobile, source: 'custom_saree', preferred_colour: st.dyeColour || st.colour.name, custom_shade: st.dyeShade, message: `Linked to custom saree enquiry ${code}`, reference_paths: paths.slice(0, 5) });
        const wa = waLink(`Hello, I submitted custom saree enquiry ${code}. ${summaryText()}`);
        $('#stepbox').innerHTML = h`<div class="panel" style="border-color:var(--ok)"><h2>Enquiry saved</h2><p>Your enquiry number is <strong>${code}</strong>${dyeCode ? h` and your natural dye enquiry number is <strong>${dyeCode}</strong>` : ''}.</p><p>This is an <strong>enquiry, not an order</strong>. We will review it, send you a quotation, and confirm an order only after you accept.</p>${wa ? h`<a class="btn ghost" target="_blank" rel="noopener" href="${wa}">Message us about it on WhatsApp</a><p class="small muted">Opening WhatsApp sends nothing until you press send there.</p>` : ''}<p><a href="#/enquiries">View my enquiries</a> (needs sign in)</p></div>`.s;
      } catch (e) { err().textContent = e.message; busy(b, false); }
    }
    const summaryText = () => `Material ${st.material}, colour ${st.colour.name}, design ${st.design}, zari ${st.zari}, natural dye ${st.dye ? 'yes' : 'no'}, quantity ${st.qty}.`;
    draw();
  });

  /* ---------------- start up ---------------- */
  async function refresh() { await router(); }
  async function start() {
    $('#menu-btn').onclick = () => { const o = $('#nav').classList.toggle('open'); $('#menu-btn').setAttribute('aria-expanded', String(o)); };
    cart.load();
    if (!DB.configured) $('#notice').textContent = window.supabase ? 'Setup needed: add your Supabase URL and key in supabase.js. Until then this site cannot show products or accept sign-ins.' : 'The website could not load its database library. Check your internet connection and reload.';
    if (DB.configured) {
      try { S.settings = await DB.settings(); } catch (e) { $('#notice').textContent = 'Could not load the shop: ' + e.message + ' (Have you run supabase-schema.sql?)'; }
      try { S.cats = await DB.categories(); } catch (e) { /* shown by notice */ }
      await loadUser(await DB.session());
      DB.client.auth.onAuthStateChange((ev, session) => {
        setTimeout(async () => { if (ev === 'PASSWORD_RECOVERY') { await loadUser(session); go('/reset'); } else if (ev === 'SIGNED_IN' || ev === 'SIGNED_OUT' || ev === 'TOKEN_REFRESHED' || ev === 'USER_UPDATED') { if (!S.user !== !session || (session && S.user?.id !== session.user.id)) await loadUser(session); } }, 0);
      });
    } else drawChrome();
    window.addEventListener('hashchange', router);
    router();
  }

  return { start, refresh, S, h, raw, esc, $, $$, money, fmtDate, label, toast, modal, confirmBox, busy, route, render, go, router, DBX: null, biz, slugify, store, colourPicker, setMeta, requireLogin, stageName, STAGES, waLink, notFound, wait };
})();
window.NW = NW;
