# SoraStitch Etsy Grabber

A Chrome extension that reads the open Etsy listing and lets you copy or download its full-size images (`il_fullxfull`), video, title, description, price, shop, rating, category and related searches.

Etsy blocks server requests to listing pages, so paste the copied **image links** (not the listing link) into SoraStitch's link fields (Bundles, AI templates, inspiration).

## Install

1. Open `chrome://extensions` and turn on **Developer mode**.
2. Click **Load unpacked** and choose this `extensions/etsy-grabber` folder.
3. Pin the extension, open an Etsy listing and click its icon.

Also works in Edge, Brave and other Chromium browsers. On shop or search pages it lists every listing image on the page.

## Export to Excel

On a shop, search or category page, click **Export**. A tab opens with the page count; pick a range of pages (or **All**) and start. It reads the listings of each page in turn (title, full-size image link and listing link) and fills the table as it goes. Tick **Also open each listing** to add each one's description, every image link, category and tags (slower). When it ends, or when you click **Stop**, `etsy-<shop>.xlsx` is saved to your Downloads folder; **Download Excel** saves it again.

## Batch download

On a search, shop or category page the popup shows **Batch download**. Listing cards are numbered in page order; pick a range (e.g. 1 to 12, or 11 to 12) and start. A background tab then, for each listing in turn:

1. opens the listing in your Etsy tab,
2. reads its title, description, link, price, shop and every full-size image,
3. downloads one zip (`listing.txt` + `images/01.jpg…`) named by its number on the page plus any sales badges (`1-bestseller-popular-now.zip`, `2.zip`, `3-in-20-carts.zip`…; the badges are also listed in `listing.txt`) to your Downloads folder,
4. goes back to the list and moves on, with a short pause between listings.

Keep the Etsy tab open while it runs; the progress tab has a **Stop** button and the toolbar icon shows the count. If Chrome asks where to save each file, turn off "Ask where to save each file" in Chrome's download settings. After updating the extension, reload it in `chrome://extensions` and accept the new Etsy site access.

## Best seller finder

On a search, category or shop page, click **Find best sellers**. A tab opens that first reads how many pages of results there are and asks which to scan (e.g. pages 1 to 20, or **All pages**), with an estimate of the listing count and time. Tick the badges you want (Bestseller, Star Seller, Popular now, Etsy's Pick, In carts, Bought recently, Rare find, Only a few left) and start.

It reads every listing on those pages, opens each one in a background tab (three at a time) and reads it once Etsy has drawn the page, so badges on the photo and view counts are caught, and fills a sheet with: badges, price, original price and discount, rating, item reviews, shop reviews, bought / in carts, views in the last 24 hours, favorites, shop, shop sales, listed date, digital or physical, free shipping, photo count, category, tags, ad, page and link. The summary shows how many listings have each badge and their share of the scan. Click a column to sort; **Copy for Google Sheets** pastes straight into a sheet, or download a CSV. Very large scans ask for confirmation, since Etsy may start blocking requests.
