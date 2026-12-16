/* =====================================================================
   NOOLIZHAI WORKS  |  supabase.js
   Connects the website to Supabase and holds every database call.

   >>> STEP: paste your two PUBLIC values below (Supabase > Project Settings > API). <<<
   - Project URL            : looks like  https://abcdxyz.supabase.co
   - Publishable (anon) key : the key named "anon" or "publishable".
   NEVER paste the "service_role" or "secret" key here. This file is public.
   ===================================================================== */
const NW_CONFIG = {
  SUPABASE_URL: 'https://gfironqrwumlbmikoaug.supabase.co',
  SUPABASE_PUBLISHABLE_KEY: 'sb_publishable_sESVM1MqBKInShpi4hIoAA_r-l6Yvjv'
};

const NW_CONFIGURED =
  /^https:\/\/[a-z0-9-]+\.supabase\.co\/?$/.test(NW_CONFIG.SUPABASE_URL) &&
  NW_CONFIG.SUPABASE_PUBLISHABLE_KEY.length > 30 &&
  !/^PASTE/.test(NW_CONFIG.SUPABASE_PUBLISHABLE_KEY);

const sb = (NW_CONFIGURED && window.supabase)
  ? window.supabase.createClient(NW_CONFIG.SUPABASE_URL.replace(/\/$/, ''), NW_CONFIG.SUPABASE_PUBLISHABLE_KEY, {
      // PKCE keeps login links out of the URL hash, which this site uses for page navigation.
      auth: { flowType: 'pkce', persistSession: true, autoRefreshToken: true, detectSessionInUrl: true }
    })
  : null;

function friendlyError(e) {
  const m = (e && e.message) || String(e);
  if (/failed to fetch|networkerror|load failed/i.test(m)) return 'Could not reach the database. Check your internet connection and try again.';
  if (/Invalid login credentials/i.test(m)) return 'Email or password is not correct.';
  if (/Email not confirmed/i.test(m)) return 'Please confirm your email first. Check your inbox for our message.';
  if (/User already registered/i.test(m)) return 'An account with this email already exists. Try signing in.';
  if (/row-level security/i.test(m)) return 'You do not have permission to do that.';
  if (/duplicate key.*sku/i.test(m)) return 'That SKU is already used. SKUs must be unique.';
  if (/duplicate key/i.test(m)) return 'That value already exists. It must be unique.';
  return m;
}
async function q(promise) {
  let r;
  try { r = await promise; } catch (e) { throw new Error(friendlyError(e)); }
  if (r.error) throw new Error(friendlyError(r.error));
  return r.data;
}
function needDb() { if (!sb) throw new Error('The website is not connected to its database yet.'); return sb; }

const DB = {
  configured: NW_CONFIGURED && !!sb,
  client: sb,

  /* ---------- public catalogue ---------- */
  async settings() {
    const rows = await q(needDb().from('business_settings').select('key,value'));
    return Object.fromEntries(rows.map(r => [r.key, r.value]));
  },
  categories: () => q(needDb().from('product_categories').select('*').eq('is_active', true).order('sort_order')),
  lookup: (table) => q(needDb().from(table).select('*').eq('is_active', true).order('sort_order')),
  async products({ categoryId, featured, search, limit = 60, newest } = {}) {
    let b = needDb().from('products').select('*, product_images(url,alt,sort_order), materials(name)').eq('status', 'published');
    if (categoryId) b = b.eq('category_id', categoryId);
    if (featured) b = b.eq('featured', true);
    if (search) b = b.ilike('name', '%' + search.replace(/[%,]/g, '') + '%');
    b = newest === false ? b.order('name') : b.order('created_at', { ascending: false });
    return q(b.limit(limit));
  },
  async product(slug) {
    const rows = await q(needDb().from('products')
      .select('*, product_images(id,url,alt,sort_order), product_variants(id,sku,size,price_override,is_active,is_default), materials(name), product_categories(name,slug)')
      .eq('slug', slug).eq('status', 'published').limit(1));
    return rows[0] || null;
  },
  availability: (productId) => q(needDb().from('variant_availability').select('variant_id,available').eq('product_id', productId)),
  async provenance(productId) {
    const rows = await q(needDb().from('provenance_records').select('*').eq('product_id', productId).eq('verified', true).limit(1));
    return rows[0] || null;
  },
  testimonials: () => q(needDb().from('testimonials').select('author,location,body').eq('is_published', true).order('created_at', { ascending: false }).limit(6)),
  subscribe: (email) => q(needDb().from('newsletter_subscribers').insert({ email: email.trim().toLowerCase() })),

  /* ---------- accounts ---------- */
  redirectUrl: () => location.origin + location.pathname,
  async signUp({ email, password, full_name, mobile }) {
    return q(needDb().auth.signUp({ email, password, options: { data: { full_name, mobile }, emailRedirectTo: DB.redirectUrl() } }));
  },
  signIn: ({ email, password }) => q(needDb().auth.signInWithPassword({ email, password })),
  signOut: () => q(needDb().auth.signOut()),
  resetRequest: (email) => q(needDb().auth.resetPasswordForEmail(email, { redirectTo: DB.redirectUrl() })),
  setPassword: (password) => q(needDb().auth.updateUser({ password })),
  async session() { if (!sb) return null; const { data } = await sb.auth.getSession(); return data.session; },
  async myRoles() { const r = await q(needDb().rpc('my_roles')); return r || []; },
  async profile(id) { const r = await q(needDb().from('profiles').select('*').eq('id', id).limit(1)); return r[0] || null; },
  updateProfile: (id, v) => q(needDb().from('profiles').update(v).eq('id', id)),
  addresses: () => q(needDb().from('addresses').select('*').order('is_default', { ascending: false }).order('created_at', { ascending: false })),
  saveAddress: (a) => q(needDb().from('addresses').insert(a)),
  deleteAddress: (id) => q(needDb().from('addresses').delete().eq('id', id)),

  /* ---------- orders ---------- */
  placeOrder: (key, items, address, coupon) => q(needDb().rpc('place_order', { p_idempotency: key, p_items: items, p_address: address, p_coupon: coupon || null })),
  myOrders: () => q(needDb().from('orders').select('id,order_no,status,payment_status,total,created_at,order_type').order('created_at', { ascending: false })),
  async orderDetail(id) {
    const [o, items, hist, ship] = await Promise.all([
      q(needDb().from('orders').select('*').eq('id', id).limit(1)),
      q(needDb().from('order_items').select('*').eq('order_id', id)),
      q(needDb().from('order_status_history').select('status,message,photo_url,created_at').eq('order_id', id).eq('is_public', true).order('created_at')),
      q(needDb().from('shipping_records').select('*').eq('order_id', id).order('created_at', { ascending: false }).limit(1))
    ]);
    return o[0] ? { order: o[0], items, history: hist, shipping: ship[0] || null } : null;
  },
  cancelOrder: (id) => q(needDb().rpc('customer_cancel_order', { p_order: id })),
  myEnquiries: async () => ({
    custom: await q(needDb().from('custom_saree_enquiries').select('enquiry_code,status,quantity,weaving,quotation_amount,quotation_note,created_at').order('created_at', { ascending: false })),
    dye: await q(needDb().from('natural_dye_enquiries').select('enquiry_code,status,quotation_amount,quotation_note,created_at').order('created_at', { ascending: false }))
  }),

  /* ---------- enquiries and uploads ---------- */
  submitCustom: (p) => q(needDb().rpc('submit_custom_enquiry', { p })),
  submitDye: (p) => q(needDb().rpc('submit_natural_dye_enquiry', { p })),
  async uploadReference(file) {
    const ext = ({ 'image/jpeg': 'jpg', 'image/png': 'png', 'image/webp': 'webp' })[file.type];
    if (!ext) throw new Error('Please choose a JPG, PNG or WebP picture.');
    if (file.size > 5 * 1024 * 1024) throw new Error('Pictures must be 5 MB or smaller.');
    const path = 'enquiries/' + crypto.randomUUID() + '.' + ext;
    await q(needDb().storage.from('reference-uploads').upload(path, file, { contentType: file.type, upsert: false }));
    return path;
  },

  /* ---------- admin (every call is also protected by database rules) ---------- */
  rpc: (name, args) => q(needDb().rpc(name, args)),
  async list(table, { select = '*', order, ascending = true, filters = [], limit = 500 } = {}) {
    let b = needDb().from(table).select(select);
    for (const [col, op, val] of filters) b = b[op](col, val);
    if (order) b = b.order(order, { ascending });
    return q(b.limit(limit));
  },
  async count(table, filters = []) {
    let b = needDb().from(table).select('*', { count: 'exact', head: true });
    for (const [col, op, val] of filters) b = b[op](col, val);
    const r = await b; if (r.error) throw new Error(friendlyError(r.error)); return r.count || 0;
  },
  async insert(table, row) { const r = await q(needDb().from(table).insert(row).select()); return r[0]; },
  async update(table, id, row, key = 'id') { const r = await q(needDb().from(table).update(row).eq(key, id).select()); if (!r.length) throw new Error('Nothing was changed. You may not have permission.'); return r[0]; },
  remove: (table, id, key = 'id') => q(needDb().from(table).delete().eq(key, id)),
  upsert: (table, rows, onConflict) => q(needDb().from(table).upsert(rows, { onConflict })),
  async uploadPublic(bucket, path, file) {
    await q(needDb().storage.from(bucket).upload(path, file, { contentType: file.type, upsert: true }));
    return needDb().storage.from(bucket).getPublicUrl(path).data.publicUrl;
  },
  async removeFile(bucket, path) { return q(needDb().storage.from(bucket).remove([path])); },
  async signedUrl(bucket, path) { const r = await q(needDb().storage.from(bucket).createSignedUrl(path, 600)); return r.signedUrl; }
};
window.DB = DB;
