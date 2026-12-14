# NOOLIZHAI WORKS website

A plain HTML, CSS and JavaScript shop for GitHub Pages, with Supabase as the database.
No Node.js, no npm, no build step. You only edit and upload files in your web browser.

## What is in this folder

| File | What it does |
|---|---|
| `index.html` | The page shell. |
| `style.css` | All the design (burgundy, ivory, gold). |
| `supabase.js` | **You paste your two public Supabase values here.** Also holds all database calls. |
| `script.js` | Shop pages, accounts, cart, checkout, "Customise your saree". |
| `visualiser.js` | The 3D saree preview. |
| `admin.js` | The admin area. |
| `supabase-schema.sql` | Creates every table, security rule and safe stock/order function. |
| `images/logo.webp`, `images/hero.webp` | Your logo and homepage picture. |

Website addresses use `#`, for example `.../#/collections` and the admin sign-in `.../#/admin/login`. This keeps every page working on GitHub Pages.

---

## Part 1. Put the files on GitHub (about 15 minutes)

1. Open **github.com** and sign in. Click the **+** at the top right, then **New repository**.
2. Repository name: `noolizhai-works`. Choose **Public** (GitHub Pages on a free account needs this). Tick **Add a README file**. Click **Create repository**.
3. For each text file (`index.html`, `style.css`, `supabase.js`, `script.js`, `visualiser.js`, `admin.js`, `supabase-schema.sql`, `.gitignore`):
   1. Click **Add file**, then **Create new file**.
   2. Type the exact file name in the name box.
   3. Open the file from this chat, select everything, copy it, and paste it into the big box.
   4. Click **Commit changes**, then **Commit changes** again.
4. For `README.md`, click it, click the pencil icon, replace its content and commit.
5. Pictures: click **Add file**, then **Upload files**. Create the folder by typing `images/` before the names, or drag the two files in after opening the `images` path. The final paths must be `images/logo.webp` and `images/hero.webp`. Click **Commit changes**.

Check: your repository root must show `index.html` directly, not inside another folder.

## Part 2. Switch on GitHub Pages

1. In the repository click **Settings**, then **Pages** in the left menu.
2. Under **Build and deployment**, **Source**: choose **Deploy from a branch**.
3. **Branch**: `main`, folder `/ (root)`. Click **Save**.
4. Wait one to two minutes and refresh. A green box shows your address:
   `https://YOUR-USERNAME.github.io/noolizhai-works/`. Write it down. You need it in Part 3.

The site will load but say "Setup needed" until Part 3 is finished. That is correct.

## Part 3. Create the Supabase database

1. Open **supabase.com**, sign in, open your project (or click **New project**: name `noolizhai-works`, generate and save a database password somewhere private, never paste it into any chat or file).
2. Click **SQL Editor** (left menu), then **New query**.
3. Open `supabase-schema.sql`, copy all of it, paste it, click **Run**. You should see "Success. No rows returned". If you see an error, copy the message and ask for help. Do not run the file twice. If you must start over, ask how to reset.
4. Click **Authentication**, then **URL Configuration**:
   - **Site URL**: your GitHub Pages address from Part 2.
   - **Redirect URLs**: click **Add URL** and add the same address. Save.
5. Click **Authentication**, then **Sign In / Providers**, open **Email**. For testing you may turn **Confirm email** off. Turn it back on before real customers sign up. Supabase's built-in email sender allows only a few emails per hour, so confirmation and reset emails can be slow or blocked when many people use it. Before launch, set up your own email sender under **Authentication, SMTP settings** (your business Gmail with an app password, or an email service).

## Part 4. Connect the website to Supabase

1. In Supabase click **Project Settings** (gear), then **API** (or **Data API / API Keys**).
2. Copy the **Project URL** and the **anon / publishable key**. These two are public by design.
3. **Never copy the `service_role` or `secret` key anywhere in this project.**
4. On GitHub open `supabase.js`, click the pencil icon, and replace the two `PASTE_...` texts inside the quotes. Click **Commit changes**.
5. Wait a minute, open your site address and refresh with Ctrl+F5. The yellow "Setup needed" bar should be gone.

## Part 5. Create your admin account

1. On your website click **Sign in**, then **Create account**. Use the email you want for admin. Confirm the email if asked.
2. In Supabase open **SQL Editor**, **New query**, paste this (change the email), and **Run**:

```sql
insert into public.user_roles(user_id, role)
select id, 'super_admin' from auth.users where email = 'YOUR-ADMIN-EMAIL@example.com';
```

3. Go to `https://YOUR-USERNAME.github.io/noolizhai-works/#/admin/login` and sign in with that email and your password. (Your admin name is `noolizhai`, but sign-in uses the email.)
4. Use a long private password that only you know. Never use `12345`.
5. Later, in **Admin > Staff and Roles**, you can give other people Inventory Manager, Order Manager or Production Manager roles.

## Part 6. Add your first product

1. **Admin > Categories**: the 12 categories already exist. Add more here any time.
2. **Admin > Products > Add product**: fill the form, set Status to **Published**, click **Create product**. Then add photographs in the next window.
3. Open the website's Collections page: the product is there. No code needed.
4. **Admin > Business Settings**: check the email, phone, WhatsApp number (digits, like `917604957571`) and shipping charge. Upload the official Handloom Mark file here only if you are authorised to use it.

## Part 7. Test the live site (do all of these)

- [ ] Home page loads on your phone.
- [ ] Create a customer account with a different email, sign out, sign in.
- [ ] Forgot password email arrives and the link works.
- [ ] Add a product to the cart and place an order. It says payment is pending.
- [ ] Admin > Orders shows the order. Change its stage. The customer sees it in **My orders**.
- [ ] Admin > Inventory: stock shows as reserved, then reduces once when you mark the order Shipped.
- [ ] Customise your saree: choose Powerloom with 50 sarees and confirm it is refused; 100 is accepted. Check Admin > Custom Saree Enquiries.
- [ ] Natural dye enquiry appears in Admin > Natural Dye Enquiries.
- [ ] A customer account cannot open the admin area.
- [ ] A product that is not Handloom Mark verified does not show the heading "Authentic Handloom Product".

## Updating the website later

Edit a file on GitHub (pencil icon), commit, wait a minute, refresh. Products, prices, stock, categories, colours and settings are all changed in the Admin area, with no code.

**Backups:** on the free Supabase plan there are no automatic backups you can restore. Regularly use the **Export CSV** buttons in Admin (products, inventory, orders, customers, enquiries, production). Free projects are paused after about a week without activity; open the project in Supabase and click Restore if that happens.

---

## Honest status

**Built and tested** (using a stand-in database for the pages, and a real PostgreSQL test for the rules): catalogue, product pages, cart, checkout and order placement, stock reservation and one-time deduction, no overselling (20 simultaneous attempts on 4 items gave exactly 4 orders), customer-only access to own orders, no self-made admins, powerloom minimum of 100 enforced in the database, Handloom Mark only on verified handloom products, custom and natural dye enquiries, order tracking timeline, 3D saree preview, all admin screens opening without errors.

**Not yet tested against your real Supabase project or the live internet:** sign-up and reset emails, file uploads to Supabase Storage, and the real storage permissions. Follow the Part 7 checklist and report anything that fails.

**Not included, and why:**
- **Online payment.** No payment gateway is connected. Orders stay "Payment pending" until an admin marks them paid after real money arrives. A gateway (for example Razorpay) needs your business account and a server-side step; add it after this works.
- **Automatic email and WhatsApp messages** to customers about orders, quotes and dispatch. Supabase sends only sign-up and password emails. WhatsApp buttons open a chat with a prefilled message; nothing is sent until the customer presses send. Automatic messages need an email service or the official WhatsApp Business Platform.
- **Saved carts across devices.** The cart lives in the browser. The database tables are ready.
- **QR codes for provenance.** Planned for later.
- **3D saree** is an illustrative preview drawn from your colour, design and zari choices. It is labelled so and is not an exact picture of the finished product.
- **Testimonials** show only real ones you add and publish. None are invented.
- **Spam:** anyone can send an enquiry or reference picture. Limits (5 MB, 3 pictures, image types only) apply. Add a captcha later if spam appears.
- **Search engines:** pages use `#` addresses on GitHub Pages, so each product is not a separate page for Google. Moving to a custom domain and host later can improve this.
