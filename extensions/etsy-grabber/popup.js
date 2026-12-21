// SoraStitch Etsy Grabber: reads the open Etsy listing in the page itself (Etsy blocks server requests) and offers
// its full-size image links, video, title, description, price, shop and related searches to copy or download. Listing
// cards on the page (search results, shop pages, "you may also like") come with their sales badges, such as Bestseller,
// Popular now and "In 20+ carts", so the best sellers are easy to spot.
// Batch mode goes through a range of those listing cards (by their number on the page) one by one: it opens each
// listing in the Etsy tab, reads its images, title and description, downloads them as one zip, goes back and moves on.
// Page text is only ever shown with textContent, never as HTML.

// Etsy's sales badges as [regex source, label]; "$1" in a label takes the first captured number. Passed into the
// injected functions, which cannot see popup variables.
const BADGE_RULES = [
  ["\\bbest\\s?seller\\b", "Bestseller"],
  ["\\bpopular now\\b", "Popular now"],
  ["\\betsy['’]?s pick\\b", "Etsy's Pick"],
  ["\\bstar seller\\b", "Star Seller"],
  ["\\brare find\\b", "Rare find"],
  ["\\bin (\\d[\\d,]*\\+?) (?:people['’]?s )?carts?\\b", "In $1 carts"],
  ["\\b(\\d[\\d,.]*k?\\+?) (?:people )?bought (?:this|in the past)", "$1 bought recently"],
  ["\\bonly (\\d+) left\\b", "Only $1 left"],
  ["\\bad (?:by|from) (?:etsy|an etsy) seller\\b", "Ad"],
];

// Runs inside the Etsy tab. Must be self-contained: it is serialised and injected. Reads the open page, or with `html`
// another page's HTML fetched from `pageUrl` (the best seller finder reads further search pages this way).
function grabListing(rules, html, pageUrl) {
  const doc = html ? new DOMParser().parseFromString(html, "text/html") : document;
  const base = pageUrl || location.href, path = new URL(base).pathname;
  const abs = u => { try { return new URL(u, base).href; } catch { return ""; } };
  // Etsy image URLs end in il_<size>.<id>_<hash>.jpg; il_fullxfull is the original upload.
  const full = u => u.replace(/\/il_[^/.]+\./, "/il_fullxfull.");
  const key = u => (u.match(/\/il_[^/.]+\.([^/?#]+)/) || [])[1] || u;
  const images = new Map();
  const add = raw => {
    if (!raw) return;
    const u = abs(String(raw).trim().split(/\s+/)[0]);
    if (!/^https:\/\/i\.etsystatic\.com\//.test(u) || !/\/il_/.test(u)) return;
    if (!images.has(key(u))) images.set(key(u), full(u));
  };
  const text = el => (el ? el.textContent.replace(/\s+/g, " ").trim() : "");
  let product = null;
  for (const script of doc.querySelectorAll('script[type="application/ld+json"]')) {
    try {
      const data = JSON.parse(script.textContent);
      for (const d of [].concat(data, data && data["@graph"] || [])) if (d && /Product/.test(String(d["@type"]))) product = d;
    } catch { /* not every block is valid JSON */ }
  }
  // The listing carousel first, in listing order, then the structured data.
  const carousel = doc.querySelectorAll('[data-carousel-pane] img, [data-carousel-paginated-list] img, .listing-page-image-carousel-component img, img[data-src-zoom-image], [data-component="listing-page-image-carousel"] img');
  carousel.forEach(img => { add(img.getAttribute("data-src-zoom-image")); add(img.getAttribute("data-src")); add(img.currentSrc || img.src); (img.getAttribute("srcset") || "").split(",").forEach(add); });
  if (product) [].concat(product.image || []).forEach(i => add(typeof i === "string" ? i : i && (i.contentURL || i.contentUrl || i.url)));
  const onListing = /\/listing\/\d+/.test(path);
  const listingId = (path.match(/\/listing\/(\d+)/) || [])[1] || "";
  const badgesIn = t => rules.flatMap(([source, label]) => { const m = String(t || "").match(new RegExp(source, "i")); return m ? [label.replace("$1", m[1] || "")] : []; });
  // Every listing card on the page (search, shop, category and "you may also like"), with its badges.
  const cards = new Map();
  doc.querySelectorAll('a[href*="/listing/"]').forEach(a => {
    const id = (abs(a.getAttribute("href")).match(/\/listing\/(\d+)/) || [])[1];
    if (!id || id === listingId || cards.has(id)) return;
    const card = a.closest('[data-listing-id], [data-palette-listing-id], li, .v2-listing-card') || a.parentElement || a;
    const img = card.querySelector('img[src*="etsystatic"], img[data-src*="etsystatic"], img[srcset*="etsystatic"]');
    const src = img && (img.getAttribute("data-src") || img.currentSrc || img.src || "");
    if (!src || !/\/il_/.test(src)) return;
    const pieces = [];
    for (const walker = doc.createTreeWalker(card, NodeFilter.SHOW_TEXT); walker.nextNode();) pieces.push(walker.currentNode.nodeValue);
    const body = pieces.join(" ").replace(/\s+/g, " ");
    const rating = card.querySelector('[aria-label*="out of 5" i]');
    const currency = card.querySelector(".currency-symbol"), value = card.querySelector(".currency-value");
    cards.set(id, {
      url: full(abs(src.trim().split(/\s+/)[0])),
      link: abs(a.getAttribute("href")).split("?")[0],
      title: (a.getAttribute("title") || text(card.querySelector("h2, h3")) || (img && img.alt) || "").slice(0, 200),
      badges: badgesIn(body),
      price: value ? `${currency ? currency.textContent.trim().replace(/[a-z]$/i, "$& ") : ""}${value.textContent.trim()}` : ((body.match(/[$£€¥₹]\s?\d[\d.,]*/) || [])[0] || ""),
      rating: rating ? ((rating.getAttribute("aria-label").match(/[\d.]+/) || [])[0] || "") : "",
      reviews: (body.match(/\(([\d.,]+k?)\)/i) || [])[1] || "",
    });
  });
  // Shop, search and other pages without a carousel: the listing cards' images.
  if (!images.size && !cards.size) doc.querySelectorAll("img").forEach(img => { add(img.getAttribute("data-src")); add(img.currentSrc || img.src); });
  // This listing's own badges and shop sales, from the buy box (falling back to the area around the title).
  let box = doc.querySelector('[data-buy-box-region], #listing-page-cart, [data-component*="buy-box" i]');
  if (!box) { box = doc.querySelector("h1"); for (let i = 0; box && i < 4; i++) box = box.parentElement; }
  // Etsy puts the Bestseller badge on the main photo, so the photo area is read too: the carousel and its wrappers, up
  // to (not including) a wrapper that also holds other listings, whose badges aren't this listing's.
  let media = doc.querySelector('[data-carousel-pane], [data-carousel-paginated-list], .listing-page-image-carousel-component, [data-component="listing-page-image-carousel"], img[data-src-zoom-image]');
  for (let i = 0; media && media.parentElement && i < 6; i++) {
    const up = media.parentElement;
    if ([...up.querySelectorAll('a[href*="/listing/"]')].some(a => !a.getAttribute("href").includes(`/listing/${listingId}`))) break;
    media = up;
  }
  // On the live page, short badge labels in the top of the page (photo and buy box) count too, outside links to other
  // listings.
  const placed = [];
  if (onListing && !html) {
    const title = doc.querySelector("h1"), limit = (title ? title.getBoundingClientRect().top + scrollY : 0) + 1200;
    for (const e of doc.body.querySelectorAll("*")) {
      if (e.children.length > 3 || /^(script|style|noscript|svg|path)$/i.test(e.nodeName)) continue;
      const t = e.textContent.replace(/\s+/g, " ").trim(), r = t && t.length <= 40 ? e.getBoundingClientRect() : null;
      if (!r || !r.width || !r.height || r.top + scrollY > limit) continue;
      const link = e.closest('a[href*="/listing/"]');
      if (!link || link.getAttribute("href").includes(`/listing/${listingId}`)) placed.push(t);
    }
  }
  const boxPieces = [...placed];
  if (onListing) for (const root of [box, media]) if (root) for (const walker = doc.createTreeWalker(root, NodeFilter.SHOW_TEXT); walker.nextNode();) boxPieces.push(walker.currentNode.nodeValue);
  const boxText = boxPieces.join(" ").replace(/\s+/g, " ");
  const videos = [...new Set([...doc.querySelectorAll("video[src], video source[src]")].map(v => abs(v.getAttribute("src"))).filter(u => /etsystatic\.com/.test(u)))];
  const offers = product && [].concat(product.offers || [])[0];
  const price = offers ? `${offers.price || offers.lowPrice || ""}${offers.highPrice && offers.highPrice !== offers.lowPrice ? `–${offers.highPrice}` : ""} ${offers.priceCurrency || ""}`.trim() : text(doc.querySelector('[data-buy-box-region="price"] p, [data-selector="price-only"]'));
  const description = (product && product.description) || (doc.querySelector("[data-product-details-description-text-content]") || {}).innerText || "";
  const related = [...new Set([...doc.querySelectorAll('a[href*="/market/"], a[href*="/search?q="]')].map(text).filter(t => t && t.length <= 60))].slice(0, 40);
  const categories = [...new Set([...doc.querySelectorAll('nav[aria-label*="readcrumb" i] a, [data-breadcrumbs] a')].map(text).filter(Boolean))];
  const rating = product && product.aggregateRating;
  return {
    url: base.split("?")[0],
    onListing,
    id: listingId,
    badges: [...new Set(badgesIn(boxText))],
    shopSales: (boxText.match(/([\d.,]+k?) sales\b/i) || [])[1] || "",
    title: (product && product.name) || text(doc.querySelector("h1")) || doc.title.replace(/\s*[-|]\s*Etsy.*$/i, ""),
    shop: (product && product.brand && (product.brand.name || product.brand)) || text(doc.querySelector('a[href*="/shop/"] p, [data-shop-name]')),
    price,
    rating: rating ? `${rating.ratingValue} ★ (${rating.reviewCount || rating.ratingCount} reviews)` : "",
    description: String(description).trim(),
    categories,
    related,
    images: [...images.values()].map(url => ({ url })),
    // Results pages: the current one and the highest page number in links back to this same search or shop.
    currentPage: Number(new URL(base).searchParams.get("page")) || 1,
    totalPages: Math.max(Number(new URL(base).searchParams.get("page")) || 1, ...[...doc.querySelectorAll('a[href*="page="]')].map(a => {
      try { const u = new URL(a.getAttribute("href"), base); return u.pathname === path ? Number(u.searchParams.get("page")) || 0 : 0; } catch { return 0; }
    }).filter(n => n < 10000)),
    // `pos` is the card's place on the page, the number the batch range refers to.
    cards: [...cards.values()].map((card, i) => ({ ...card, pos: i + 1 })),
    videos,
  };
}

// Fetches one listing page from inside the Etsy tab and reads everything the finder's sheet shows: badges and shop
// sales from the buy box, price, rating and reviews from the structured data (falling back to the page), plus tags,
// category, listed date, favorites, sale, digital and shipping details.
// With no `url` it reads the listing open in the tab it runs in, fully rendered: the finder opens each listing in a
// background tab, since some details (the Bestseller badge on the photo, views) are drawn by Etsy's scripts and are
// missing from the raw HTML.
async function checkListing(url, rules) {
  let doc = document;
  if (url) {
    const response = await fetch(url, { credentials: "include" });
    if (!response.ok) throw new Error(String(response.status));
    doc = new DOMParser().parseFromString(await response.text(), "text/html");
  } else url = location.href;
  // Text pieces joined with spaces, since textContent glues neighbouring elements together ("$5Bestseller").
  const textOf = root => { const parts = []; if (root) for (const walker = doc.createTreeWalker(root, NodeFilter.SHOW_TEXT); walker.nextNode();) if (!/^(script|style|noscript)$/i.test(walker.currentNode.parentNode.nodeName)) parts.push(walker.currentNode.nodeValue); return parts.join(" ").replace(/\s+/g, " ").trim(); };
  const clean = el => (el ? el.textContent.replace(/\s+/g, " ").trim() : "");
  let box = doc.querySelector('[data-buy-box-region], #listing-page-cart, [data-component*="buy-box" i]');
  if (!box) { box = doc.querySelector("h1"); for (let i = 0; box && i < 4; i++) box = box.parentElement; }
  // Etsy puts the Bestseller badge on the main photo, so the photo area is read too: the carousel and its wrappers, up
  // to (not including) a wrapper that also holds other listings, whose badges aren't this listing's.
  const listingId = (url.match(/\/listing\/(\d+)/) || [])[1] || "";
  let media = doc.querySelector('[data-carousel-pane], [data-carousel-paginated-list], .listing-page-image-carousel-component, [data-component="listing-page-image-carousel"], img[data-src-zoom-image]');
  for (let i = 0; media && media.parentElement && i < 6; i++) {
    const up = media.parentElement;
    if ([...up.querySelectorAll('a[href*="/listing/"]')].some(a => !a.getAttribute("href").includes(`/listing/${listingId}`))) break;
    media = up;
  }
  const text = `${textOf(box)} ${media && !(box && box.contains(media)) ? textOf(media) : ""}`.trim(), page = textOf(doc.body);
  const badges = rules.flatMap(([source, label]) => { const m = text.match(new RegExp(source, "i")); return m ? [label.replace("$1", m[1] || "")] : []; });
  // On the rendered page, badges are also found by where they sit: short badge labels in the top of the page (the
  // photo and buy box, within about 1,200px of the title), outside any link to another listing.
  if (doc === document) {
    const title = doc.querySelector("h1"), limit = (title ? title.getBoundingClientRect().top + scrollY : 0) + 1200;
    for (const e of doc.body.querySelectorAll("*")) {
      if (e.children.length > 3 || /^(script|style|noscript|svg|path)$/i.test(e.nodeName)) continue;
      const t = e.textContent.replace(/\s+/g, " ").trim();
      if (!t || t.length > 40) continue;
      const r = e.getBoundingClientRect();
      if (!r.width || !r.height || r.top + scrollY > limit) continue;
      const link = e.closest('a[href*="/listing/"]');
      if (link && !link.getAttribute("href").includes(`/listing/${listingId}`)) continue;
      for (const [source, label] of rules) { const m = t.match(new RegExp(source, "i")); if (m) badges.push(label.replace("$1", m[1] || "")); }
    }
  }
  // "Over 20 people have this in their carts" is the long form of the "In 20+ carts" badge.
  const carts = page.match(/over (\d[\d,]*) (?:people )?have this in their carts/i);
  if (carts && !badges.some(b => /carts/i.test(b))) badges.push(`In ${carts[1]}+ carts`);
  let product = null, crumbs = [];
  for (const script of doc.querySelectorAll('script[type="application/ld+json"]')) {
    try {
      const data = JSON.parse(script.textContent);
      for (const d of [].concat(data, (data && data["@graph"]) || [])) {
        if (d && /Product/.test(String(d["@type"]))) product = d;
        if (d && d["@type"] === "BreadcrumbList") crumbs = [].concat(d.itemListElement || []).map(i => (i.item && i.item.name) || i.name).filter(Boolean);
      }
    } catch { /* skip */ }
  }
  const offers = product && [].concat(product.offers || [])[0], rating = product && product.aggregateRating;
  const priceBox = textOf(doc.querySelector('[data-buy-box-region="price"], [data-selector="price-only"]')) || text;
  const money = /(?:[$£€¥₹]|[A-Z]{2,3}\$?)\s?\d[\d.,]*/;
  const salePrice = (priceBox.match(new RegExp(`(?:Sale Price|Price)[^\\d$£€¥₹A-Z]*(${money.source})`, "i")) || [])[1] || "";
  const original = (priceBox.match(new RegExp(`Original Price[^\\d$£€¥₹A-Z]*(${money.source})`, "i")) || [])[1] || "";
  const discount = (priceBox.match(/(\d+)% off/i) || text.match(/(\d+)% off/i) || [])[1] || "";
  const ldPrice = offers ? `${offers.lowPrice && offers.highPrice && offers.lowPrice !== offers.highPrice ? `${offers.lowPrice}–${offers.highPrice}` : offers.price || offers.lowPrice || ""} ${offers.priceCurrency || ""}`.trim() : "";
  // The listing's tags show as links to Etsy's /market/ pages ("Explore related searches"); breadcrumbs and menus are
  // left out.
  const tags = [...new Set([...doc.querySelectorAll('a[href*="/market/"]')].filter(a => !a.closest("header, nav, footer")).map(clean).filter(t => t && t.length <= 40))].slice(0, 20);
  const images = [].concat((product && product.image) || []).length;
  return {
    title: (product && product.name) || clean(doc.querySelector("h1")),
    badges: [...new Set(badges)],
    price: salePrice || ldPrice || (priceBox.match(money) || [])[0] || "",
    originalPrice: original,
    discount: discount ? `${discount}%` : "",
    rating: rating ? String(rating.ratingValue || "") : "",
    // Etsy's structured rating is the shop's, so the item's own count comes from "Reviews for this item (N)".
    reviews: (page.match(/reviews for this item\s*\(?\s*([\d,]+)|\bthis item\s*\(([\d,]+)\)/i) || []).slice(1).find(Boolean) || "",
    shopReviews: (page.match(/reviews for this shop\s*\(?\s*([\d,]+)|\bthis shop\s*\(([\d,]+)\)/i) || []).slice(1).find(Boolean) || (rating ? String(rating.reviewCount || rating.ratingCount || "") : ""),
    shop: product && product.brand ? String(product.brand.name || product.brand) : clean(doc.querySelector('[data-shop-name], a[href*="/shop/"] p')),
    shopSales: (text.match(/([\d.,]+k?) sales\b/i) || page.match(/([\d.,]+k?) sales\b/i) || [])[1] || "",
    favorites: (page.match(/([\d,]+\+?) favorites?\b/i) || [])[1] || "",
    listedOn: (page.match(/Listed on ([A-Z][a-z]+ \d{1,2}, \d{4})/) || [])[1] || "",
    digital: /instant download|digital download|digital file/i.test(text || page) ? "Digital" : "Physical",
    freeShipping: /free (?:shipping|delivery)/i.test(text) ? "Yes" : "",
    views: (text.match(/(\d[\d,]*\+?) views? in the (?:last|past) 24 hours/i) || page.match(/(\d[\d,]*\+?) views? in the (?:last|past) 24 hours/i) || [])[1] || "",
    images: images ? String(images) : "",
    category: crumbs.filter(c => !/^(home|etsy)$/i.test(c)).join(" › ") || [...doc.querySelectorAll('nav[aria-label*="readcrumb" i] a')].map(clean).filter(Boolean).join(" › "),
    tags,
  };
}
// Fetches another Etsy page (a further page of search results) with the user's Etsy session.
async function fetchHtml(url) {
  const response = await fetch(url, { credentials: "include" });
  if (!response.ok) throw new Error(`Etsy answered ${response.status}`);
  return response.text();
}

const app = document.getElementById("app"), status = document.getElementById("status");
let data = null, tabId = null, etsyTab = null;
const el = (tag, props = {}, ...children) => { const e = Object.assign(document.createElement(tag), props); e.append(...children); return e; };
const flash = message => { status.textContent = message; setTimeout(() => { if (status.textContent === message) status.textContent = ""; }, 1800); };
const copy = (value, label) => navigator.clipboard.writeText(value).then(() => flash(`${label} copied`), () => flash("Copy failed"));
// Saves a blob as a normal page download named by the link's `download` attribute. chrome.downloads.download loses
// its `filename` (the file gets a random UUID name) when another extension, such as a download manager, names
// downloads; a link's own name survives that. Links can't pick a folder, so files land in Downloads.
function saveBlob(blob, filename) {
  const url = URL.createObjectURL(blob), a = el("a", { href: url, download: filename });
  document.body.append(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 120000);
}
const safe = s => String(s || "etsy-listing").toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "").slice(0, 60) || "etsy-listing";

function section(title, value, copyLabel, body) {
  const d = el("details", {}, el("summary", { textContent: title }));
  d.append(el("div", { className: "row" }, el("span", { className: "muted", textContent: copyLabel }), el("button", { className: "link", textContent: "Copy", onclick: () => copy(value, title) })), body);
  return d;
}

const badgeClass = b => (/best/i.test(b) ? "best" : /popular/i.test(b) ? "popular" : /carts|bought|left/i.test(b) ? "demand" : /star|pick|rare/i.test(b) ? "star" : "plain");
const rank = item => (item.badges || []).reduce((n, b) => n + ({ best: 4, popular: 3, demand: 2, star: 1 }[badgeClass(b)] || 0), 0);
const MAX_CHECK = 48;
const FILTERS = [["all", "All"], ["ranked", "Best sellers first"], ["any", "With a badge"], ["best", "Bestseller"], ["popular", "Popular now"], ["demand", "In carts / bought"]];

// One selectable image grid with its own copy and download buttons. Items are { url } or listing cards with
// { url, link, title, badges, price, rating, reviews }.
function gallery(title, items, folder, collapsed = false) {
  const cards = items.some(i => i.link);
  let selected = new Set(items.map(i => i.url)), filter = cards ? "ranked" : "all", checking = false;
  const shown = () => {
    let list = items;
    if (filter === "any") list = list.filter(i => i.badges.length);
    else if (["best", "popular", "demand"].includes(filter)) list = list.filter(i => i.badges.some(b => badgeClass(b) === filter));
    if (filter === "ranked") list = [...list].sort((a, b) => rank(b) - rank(a));
    return list;
  };
  const chosen = () => shown().filter(i => selected.has(i.url));
  const count = el("span", { className: "muted" });
  const selectAll = el("button", { className: "link", textContent: "Select all", onclick: () => { shown().forEach(i => selected.add(i.url)); paint(); } });
  const deselectAll = el("button", { className: "link", textContent: "Deselect all", onclick: () => { selected = new Set(); paint(); } });
  const grid = el("div", { className: cards ? "grid cards" : "grid" });
  const copyBtn = el("button", { className: "primary", onclick: () => copy(chosen().map(i => i.url).join("\n"), `${chosen().length} image links`) });
  const downloadBtn = el("button", { onclick: download });
  const linksBtn = el("button", { onclick: () => copy(chosen().map(i => i.link).join("\n"), `${chosen().length} listing links`) });
  const filterSelect = el("select", { className: "filter", onchange: e => { filter = e.target.value; paint(); } }, ...FILTERS.map(([v, l]) => el("option", { value: v, textContent: l, selected: v === filter })));
  function paint() {
    const list = shown();
    grid.replaceChildren(...list.map((item, i) => {
      const on = selected.has(item.url);
      const thumb = el("button", { className: `thumb${on ? " on" : ""}`, title: [item.title, item.price, item.link || item.url].filter(Boolean).join("\n"), onclick: () => { if (on) selected.delete(item.url); else selected.add(item.url); paint(); } },
        el("img", { src: item.url.replace("/il_fullxfull.", "/il_340x270."), alt: item.title || `Image ${i + 1}`, loading: "lazy", onerror: e => { e.target.onerror = null; e.target.src = item.url; } }),
        el("span", { className: "num", textContent: String(item.pos || i + 1) }),
        el("span", { className: "badges" }, ...(item.badges || []).filter(b => b !== "Ad").map(b => el("em", { className: `badge-${badgeClass(b)}`, textContent: b }))));
      if (!cards) return thumb;
      const stats = [item.price, item.rating && `★ ${item.rating}`, item.reviews && `(${item.reviews})`, item.badges.includes("Ad") && "Ad"].filter(Boolean).join(" ");
      return el("div", { className: "card" }, thumb, el("a", { href: item.link, target: "_blank", rel: "noreferrer", className: "card-title", textContent: item.title || "Listing" }), stats ? el("span", { className: "muted card-stats", textContent: stats }) : "");
    }));
    const n = chosen().length;
    count.textContent = `${n} of ${list.length} selected`;
    const best = items.filter(i => i.badges && i.badges.some(b => badgeClass(b) === "best")).length, popular = items.filter(i => i.badges && i.badges.some(b => badgeClass(b) === "popular")).length, demand = items.filter(i => i.badges && i.badges.some(b => badgeClass(b) === "demand")).length;
    summary.hidden = !(best || popular || demand);
    summary.textContent = `${best} Bestseller · ${popular} Popular now · ${demand} in carts / bought${items.some(i => i.checked) ? ` · ${items.filter(i => i.checked).length} checked` : ""}`;
    copyBtn.textContent = `Copy ${n} image link${n === 1 ? "" : "s"}`;
    downloadBtn.textContent = `Download ${n}`;
    linksBtn.textContent = `Copy ${n} listing link${n === 1 ? "" : "s"}`;
    copyBtn.disabled = downloadBtn.disabled = linksBtn.disabled = !n;
    selectAll.disabled = list.every(i => selected.has(i.url));
    deselectAll.disabled = !n;
  }
  async function download() {
    const list = chosen();
    for (const [i, item] of list.entries()) {
      const ext = (item.url.match(/\.(jpe?g|png|webp|gif)(?:$|\?)/i) || [, "jpg"])[1];
      const name = item.link ? `${String(i + 1).padStart(2, "0")}-${safe(item.title).slice(0, 40)}` : String(i + 1).padStart(2, "0");
      await chrome.downloads.download({ url: item.url, filename: `etsy/${folder}/${name}.${ext}`, conflictAction: "uniquify" });
    }
    flash(`${list.length} downloads started`);
  }
  // Shop pages show no badges, so each listing's own page is read in the background, two at a time, with a pause
  // between requests so it stays gentle on Etsy.
  async function checkBadges() {
    const todo = shown().filter(i => !i.checked).slice(0, MAX_CHECK);
    if (!todo.length || checking) return;
    checking = true; checkBtn.disabled = true;
    let done = 0;
    const next = async () => {
      for (let item = todo.shift(); item; item = todo.shift()) {
        try {
          const [{ result }] = await chrome.scripting.executeScript({ target: { tabId }, func: checkListing, args: [item.link, BADGE_RULES] });
          item.badges = [...new Set([...item.badges.filter(b => b === "Ad"), ...result.badges])];
          if (result.rating) item.rating = result.rating;
          if (result.reviews) item.reviews = result.reviews;
          item.checked = true;
        } catch { item.checked = true; item.failed = true; }
        checkBtn.textContent = `Checking ${++done}…`;
        paint();
        await new Promise(resolve => setTimeout(resolve, 400));
      }
    };
    await Promise.all([next(), next()]);
    checking = false;
    const failed = items.filter(i => i.failed).length;
    checkBtn.disabled = !shown().some(i => !i.checked);
    checkBtn.textContent = checkBtn.disabled ? "All checked" : "Check more";
    flash(failed ? `${failed} could not be checked` : "Badges checked");
  }
  const summary = el("p", { className: "muted" });
  const checkBtn = el("button", { className: "check", textContent: `Check sales badges (up to ${MAX_CHECK})`, title: "Opens each listing's page in the background and reads its Bestseller, Popular now and cart badges", onclick: checkBadges });
  paint();
  const head = el("div", { className: "row" }, el("h2", { textContent: `${title} · ${items.length}` }), cards ? filterSelect : "");
  const tools = el("div", { className: "row" }, count, el("span", { className: "select-buttons" }, selectAll, deselectAll));
  const actions = el("div", { className: "actions" }, copyBtn, downloadBtn, ...(cards ? [linksBtn] : []));
  const parts = [summary, cards && tabId ? checkBtn : "", tools, grid, actions].filter(Boolean);
  if (!collapsed) return [head, ...parts];
  const box = el("details", {}, el("summary", { textContent: `${title} · ${items.length}` }));
  box.append(el("div", { className: "row" }, el("span"), filterSelect), ...parts);
  return [box];
}

// The tools of a shop, search or category page, one row each. Export and the finder run in their own tab, where they
// keep going when the popup closes.
function toolsBox() {
  const open = (query, active = true) => chrome.tabs.create({ url: chrome.runtime.getURL(`popup.html?tab=${etsyTab.id}&${query}`), index: etsyTab.index + 1, active });
  const tool = (title, note, ...controls) => el("div", { className: "tool" }, el("div", {}, el("h2", { textContent: title }), el("p", { className: "muted", textContent: note })), el("div", { className: "tool-controls" }, ...controls));
  // Batch: a range of the page's listing cards (numbered in page order), one zip each.
  const n = data.cards.length;
  const from = el("input", { type: "number", min: 1, max: n, value: 1, ariaLabel: "From listing" }), to = el("input", { type: "number", min: 1, max: n, value: Math.min(12, n), ariaLabel: "To listing" });
  const start = el("button", { textContent: "Download" });
  const range = () => [Number(from.value), Number(to.value)];
  const valid = ([a, b]) => Number.isInteger(a) && Number.isInteger(b) && a >= 1 && b <= n && a <= b;
  from.oninput = to.oninput = () => { start.disabled = !valid(range()); };
  start.onclick = async () => { const [a, b] = range(); await open(`from=${a}&to=${b}`, false); flash("Batch started in a new tab"); };
  return el("section", { className: "tools" },
    tool("Export to Excel", "Every listing on every page: title, price, images and links, in one sheet.", el("button", { className: "primary", textContent: "Export", onclick: () => open("export=1") })),
    tool("Find best sellers", "Reads each listing's badges and stats into a sortable sheet.", el("button", { textContent: "Find", onclick: () => open("finder=1") })),
    tool("Download zips", `Images and text of listings by number (1–${n}), one zip each.`, from, "–", to, start));
}

function render() {
  app.replaceChildren();
  if (!data.images.length && !data.cards.length && !data.title) { app.append(el("p", { className: "muted", textContent: "No Etsy listing found on this page. Open a listing (etsy.com/listing/…) and try again." })); return; }
  // Shop, search and category pages: the tools, then the listings on this page.
  if (!data.onListing && data.cards.length) {
    app.append(el("h1", { textContent: data.title || "Etsy page" }), el("p", { className: "muted", textContent: `${data.cards.length} listings on this page${data.totalPages > 1 ? ` · page ${data.currentPage} of ${data.totalPages}` : ""}` }), toolsBox(),
      ...gallery("Listings on this page", data.cards, `listings-${safe(location.hostname)}`));
    return;
  }
  app.append(el("h1", { textContent: data.title || "Etsy page" }));
  const meta = el("div", { className: "meta" });
  for (const part of [data.shop && `Shop: ${data.shop}`, data.price && `Price: ${data.price}`, data.rating, data.id && `#${data.id}`]) if (part) meta.append(el("span", { textContent: part }));
  app.append(meta);

  if (data.badges.length || data.shopSales) app.append(el("div", { className: "chips" }, ...data.badges.map(b => el("span", { className: `chip badge-${badgeClass(b)}`, textContent: b })), ...(data.shopSales ? [el("span", { className: "chip", textContent: `Shop: ${data.shopSales} sales` })] : [])));
  if (data.images.length) app.append(...gallery(data.onListing ? "Listing images" : "Images", data.images, `${safe(data.title).slice(0, 40)}${data.id ? `-${data.id}` : ""}`));

  if (data.videos.length) app.append(section(`Video · ${data.videos.length}`, data.videos.join("\n"), "Video file links", el("pre", { textContent: data.videos.join("\n") })));
  if (data.title) app.append(section("Title", data.title, `${data.title.length} characters`, el("p", { textContent: data.title })));
  if (data.description) app.append(section("Description", data.description, `${data.description.length} characters`, el("p", { textContent: data.description })));
  if (data.related.length) app.append(section(`Related searches · ${data.related.length}`, data.related.join(", "), "Keyword ideas Etsy links from this listing", el("div", { className: "chips" }, ...data.related.map(t => el("span", { className: "chip", textContent: t })))));
  if (data.categories.length) app.append(section("Category", data.categories.join(" › "), "Etsy category path", el("p", { textContent: data.categories.join(" › ") })));
  app.append(el("div", { className: "actions" },
    el("button", { textContent: "Copy everything (JSON)", onclick: () => copy(JSON.stringify(data, null, 2), "Listing JSON") }),
    el("button", { textContent: "Copy listing link", onclick: () => copy(data.url, "Listing link") })));
  if (data.cards.length) app.append(...gallery("Other listings on this page", data.cards, `listings-${safe(location.hostname)}`, true));
}

const wait = ms => new Promise(resolve => setTimeout(resolve, ms));
// Runs `go` (a navigation of the tab) and resolves once the tab has started loading and finished again.
function navigate(id, go, timeout = 45000) {
  return new Promise((resolve, reject) => {
    let started = false;
    const finish = (fn, value) => { clearTimeout(timer); chrome.tabs.onUpdated.removeListener(listener); fn(value); };
    const listener = (tab, info) => {
      if (tab !== id) return;
      if (info.status === "loading") started = true;
      if (info.status === "complete" && started) finish(resolve);
    };
    const timer = setTimeout(() => finish(reject, new Error("The page took too long to load")), timeout);
    chrome.tabs.onUpdated.addListener(listener);
    Promise.resolve().then(go).catch(e => finish(reject, e));
  });
}
function listingText(d, link, badges) {
  const lines = [`Title: ${d.title}`, `URL: ${d.url || link}`, `Badges: ${badges.join(", ") || "none"}`];
  for (const [label, value] of [["Shop", d.shop], ["Price", d.price], ["Rating", d.rating], ["Shop sales", d.shopSales], ["Category", d.categories.join(" › ")]]) if (value) lines.push(`${label}: ${value}`);
  lines.push("", "Description:", d.description || "(none)", "", `Images (${d.images.length}):`, ...d.images.map(i => i.url));
  if (d.videos.length) lines.push("", `Videos (${d.videos.length}):`, ...d.videos);
  if (d.related.length) lines.push("", `Related searches: ${d.related.join(", ")}`);
  return lines.join("\n") + "\n";
}
const readTab = async id => (await chrome.scripting.executeScript({ target: { tabId: id }, func: grabListing, args: [BADGE_RULES] }))[0].result;
// Reads another Etsy page (a further page of results, or a listing) fetched from inside the Etsy tab with the user's
// Etsy session.
async function readPage(id, href) {
  const [{ result: html }] = await chrome.scripting.executeScript({ target: { tabId: id }, func: fetchHtml, args: [href] });
  return (await chrome.scripting.executeScript({ target: { tabId: id }, func: grabListing, args: [BADGE_RULES, html, href] }))[0].result;
}

// Batch mode (popup.html?tab=…&from=…&to=…): goes through listing cards from…to of the Etsy tab's page.
async function runBatch(id, from, to) {
  document.body.classList.add("full");
  let stopped = false;
  const progress = el("p", { className: "muted" }), list = el("ol", { className: "batch-list", start: from });
  const stop = el("button", { textContent: "Stop", onclick: () => { stopped = true; stop.disabled = true; progress.textContent = "Stopping after this listing…"; } });
  app.replaceChildren(el("div", { className: "row" }, el("h1", { textContent: `Batch download · listings ${from}–${to}` }), stop), progress, list);
  const page = await readTab(id), listUrl = (await chrome.tabs.get(id)).url;
  const targets = page.cards.filter(c => c.pos >= from && c.pos <= to);
  if (!targets.length) { progress.textContent = "Those listings are no longer on the page. Open the search or shop page and start again."; stop.remove(); return; }
  document.title = `Etsy Grabber — batch ${from}–${to}`;
  const rows = targets.map(card => { const state = el("span", { className: "muted", textContent: "Waiting" }); list.append(el("li", {}, el("a", { href: card.link, target: "_blank", rel: "noreferrer", textContent: card.title || card.link }), " ", state)); return state; });
  let saved = 0, failed = 0;
  for (const [i, card] of targets.entries()) {
    if (stopped) { rows.slice(i).forEach(r => { r.textContent = "Skipped"; }); break; }
    const state = rows[i], set = text => { state.textContent = text; progress.textContent = `${i + 1} of ${targets.length}: ${text}`; };
    chrome.action.setBadgeText({ text: `${i + 1}/${targets.length}` }).catch(() => {});
    try {
      set("Opening the listing…");
      await navigate(id, () => chrome.tabs.update(id, { url: card.link }));
      await wait(1500);
      let d = await readTab(id);
      // Images can load late; one more look before giving up.
      if (!d.images.length) { await wait(2500); d = await readTab(id); }
      if (!d.onListing || !d.title) throw new Error("Etsy didn't show the listing (a sign-in or check page?)");
      // Badges from the listing's own page and from its card on the list (search cards show some the page doesn't).
      const badges = [...new Set([...d.badges, ...card.badges])];
      const sales = badges.filter(b => b !== "Ad");
      const files = [{ name: "listing.txt", data: listingText(d, card.link, badges) }];
      for (const [n, image] of d.images.entries()) {
        set(`Downloading image ${n + 1} of ${d.images.length}…`);
        try {
          const response = await fetch(image.url);
          if (!response.ok) throw new Error(String(response.status));
          const ext = (image.url.match(/\.(jpe?g|png|webp|gif)(?:$|\?)/i) || [, "jpg"])[1];
          files.push({ name: `images/${String(n + 1).padStart(2, "0")}.${ext}`, data: new Uint8Array(await response.arrayBuffer()) });
        } catch { /* a missing image still leaves its link in listing.txt */ }
      }
      saveBlob(makeZip(files), `${[card.pos, ...sales.map(safe)].join("-")}.zip`);
      saved++;
      state.textContent = `Saved · ${files.length - 1} images${sales.length ? ` · ${sales.join(", ")}` : ""}`;
    } catch (e) {
      failed++;
      state.textContent = `Failed: ${e && e.message ? e.message : e}`;
    }
    // Back to the list, then a short pause so the visits stay gentle on Etsy.
    try {
      progress.textContent = `${i + 1} of ${targets.length}: going back…`;
      await navigate(id, () => chrome.tabs.goBack(id), 20000);
    } catch { /* checked below */ }
    if ((await chrome.tabs.get(id)).url !== listUrl) await navigate(id, () => chrome.tabs.update(id, { url: listUrl })).catch(() => {});
    if (i < targets.length - 1 && !stopped) await wait(1500 + Math.random() * 1500);
  }
  chrome.action.setBadgeText({ text: "" }).catch(() => {});
  stop.remove();
  progress.textContent = `Done: ${saved} saved${failed ? `, ${failed} failed` : ""}${stopped ? " · stopped early" : ""}. Zips are in your Downloads folder, named by listing number.`;
}

// Best seller finder (popup.html?tab=…&finder=1): reads every listing card on the Etsy tab's page (and optionally the
// next pages of results), opens each listing's page in the background for its badges and stats, and shows the ones
// with the chosen badges in a sortable sheet that copies straight into Google Sheets or downloads as CSV.
const FINDER_BADGES = [["best", "Bestseller", /best ?seller/i], ["star", "Star Seller", /star seller/i], ["popular", "Popular now", /popular now/i], ["pick", "Etsy's Pick", /etsy's pick/i], ["carts", "In carts", /carts/i], ["bought", "Bought recently", /bought/i], ["rare", "Rare find", /rare find/i], ["left", "Only a few left", /only \d+ left/i]];
// Background tabs reading listings at once: quicker, but each is a real page load on Etsy.
const READERS = 3;
const FINDER_COLUMNS = [
  ["no", "#", r => r.no, true],
  ["image", "Image", () => ""],
  ["title", "Title", r => r.title],
  ["badges", "Badges", r => r.badges.filter(b => b !== "Ad").join(", ")],
  ["price", "Price", r => r.price, false, r => parseFloat(String(r.price).replace(/[^\d.]/g, "")) || 0],
  ["rating", "Rating", r => r.rating, true],
  ["reviews", "Item reviews", r => r.reviews, true],
  ["shopReviews", "Shop reviews", r => r.shopReviews, true],
  ["demand", "Bought / in carts", r => r.badges.filter(b => /bought|carts|left/i.test(b)).join(", ")],
  ["views", "Views (24h)", r => r.views, true],
  ["favorites", "Favorites", r => r.favorites, true],
  ["originalPrice", "Original price", r => r.originalPrice, false, r => parseFloat(String(r.originalPrice).replace(/[^\d.]/g, "")) || 0],
  ["discount", "Discount", r => r.discount, true],
  ["shop", "Shop", r => r.shop],
  ["shopSales", "Shop sales", r => r.shopSales, true],
  ["listedOn", "Listed on", r => r.listedOn, false, r => Date.parse(r.listedOn) || 0],
  ["digital", "Type", r => r.digital],
  ["freeShipping", "Free shipping", r => r.freeShipping],
  ["images", "Photos", r => r.images, true],
  ["category", "Category", r => r.category],
  ["tags", "Tags", r => (r.tags || []).join(", ")],
  ["ad", "Ad", r => (r.badges.includes("Ad") ? "Ad" : "")],
  ["page", "Page", r => r.page, true],
  ["url", "URL", r => r.link],
];
const number = v => { const m = String(v || "").replace(/,/g, "").match(/([\d.]+)(k?)/i); return m ? parseFloat(m[1]) * (m[2] ? 1000 : 1) : 0; };

async function runFinder(id) {
  document.body.classList.add("full");
  const tab = await chrome.tabs.get(id);
  document.title = `Best seller finder — ${tab.title || "Etsy"}`;
  const chosen = new Set(["best", "star"]);
  let rows = [], running = false, stopped = false, readers = [], onlyMatches = true, sort = { key: "no", dir: 1 };
  // Closing this page mid-scan closes its reader tabs too.
  addEventListener("pagehide", () => readers.forEach(reader => chrome.tabs.remove(reader).catch(() => {})));
  const matches = r => r.checked && r.badges.some(b => FINDER_BADGES.some(([key, , re]) => chosen.has(key) && re.test(b)));

  const boxes = el("div", { className: "chips finder-badges" }, ...FINDER_BADGES.map(([key, label]) => {
    const input = el("input", { type: "checkbox", checked: chosen.has(key), onchange: e => { if (e.target.checked) chosen.add(key); else chosen.delete(key); paint(); } });
    return el("label", { className: "chip" }, input, ` ${label}`);
  }));
  // First the results' page count, so the user can choose which pages to scan.
  const first = (await chrome.scripting.executeScript({ target: { tabId: id }, func: grabListing, args: [BADGE_RULES] }))[0].result;
  const total = first.totalPages || 1, perPage = first.cards.length || 1;
  const fromPage = el("input", { type: "number", min: 1, max: total, value: first.currentPage }), toPage = el("input", { type: "number", min: 1, max: total, value: first.currentPage });
  const estimate = el("span", { className: "muted" });
  const range = () => [Number(fromPage.value), Number(toPage.value)];
  const validRange = ([a, b]) => Number.isInteger(a) && Number.isInteger(b) && a >= 1 && b <= total && a <= b;
  // About 0.6 listings a second: three background tabs, each a full page load plus a pause.
  const updateEstimate = () => {
    const [a, b] = range();
    start.disabled = running || !validRange([a, b]);
    if (!validRange([a, b])) { estimate.textContent = `Choose pages 1 to ${total}.`; return; }
    const listings = (b - a + 1) * perPage, minutes = Math.max(1, Math.round(listings / 0.6 / 60));
    estimate.textContent = `${b - a + 1} page${b > a ? "s" : ""} · about ${listings.toLocaleString()} listings · about ${minutes} min`;
  };
  fromPage.oninput = toPage.oninput = updateEstimate;
  const setRange = (a, b) => { fromPage.value = a; toPage.value = b; updateEstimate(); };
  const start = el("button", { className: "primary", textContent: "Start scan", onclick: () => void scan() });
  const stop = el("button", { textContent: "Stop", hidden: true, onclick: () => { stopped = true; stop.disabled = true; } });
  const progress = el("p", { className: "muted" }), summary = el("div", { className: "chips" });
  const only = el("label", {}, el("input", { type: "checkbox", checked: true, onchange: e => { onlyMatches = e.target.checked; paint(); } }), " Show only listings with the chosen badges");
  const table = el("table", { className: "sheet" }), head = el("thead"), body = el("tbody");
  table.append(head, body);
  const shown = () => {
    const column = FINDER_COLUMNS.find(c => c[0] === sort.key), value = column[4] || (column[3] ? r => number(column[2](r)) : r => String(column[2](r)).toLowerCase());
    return rows.filter(r => !onlyMatches || matches(r)).sort((a, b) => (value(a) > value(b) ? 1 : value(a) < value(b) ? -1 : 0) * sort.dir);
  };
  const sheetText = (sep, quote) => [FINDER_COLUMNS.filter(c => c[0] !== "image").map(c => c[1]), ...shown().map(r => FINDER_COLUMNS.filter(c => c[0] !== "image").map(c => String(c[2](r) ?? "")))].map(line => line.map(quote).join(sep)).join("\n");
  const tsv = () => sheetText("\t", v => v.replace(/[\t\n]+/g, " "));
  const csv = () => sheetText(",", v => `"${v.replace(/"/g, '""')}"`);
  const copyBtn = el("button", { className: "primary", textContent: "Copy for Google Sheets", onclick: () => copy(tsv(), `${shown().length} rows`) });
  const csvBtn = el("button", { textContent: "Download CSV", onclick: () => saveBlob(new Blob(["﻿" + csv()], { type: "text/csv" }), `etsy-best-sellers-${safe(tab.title).slice(0, 40)}.csv`) });
  const linksBtn = el("button", { textContent: "Copy listing links", onclick: () => copy(shown().map(r => r.link).join("\n"), `${shown().length} links`) });

  function paint() {
    head.replaceChildren(el("tr", {}, ...FINDER_COLUMNS.map(([key, label]) => el("th", {
      textContent: `${label}${sort.key === key ? (sort.dir > 0 ? " ▲" : " ▼") : ""}`,
      onclick: key === "image" ? null : () => { sort = { key, dir: sort.key === key ? -sort.dir : ["rating", "reviews", "shopSales", "price"].includes(key) ? -1 : 1 }; paint(); },
    }))));
    const list = shown();
    body.replaceChildren(...list.map(r => el("tr", { className: matches(r) ? "match" : "" }, ...FINDER_COLUMNS.map(([key, , get]) => {
      if (key === "image") return el("td", {}, el("img", { src: r.url.replace("/il_fullxfull.", "/il_170x135."), alt: "", loading: "lazy", onerror: e => { e.target.onerror = null; e.target.src = r.url; } }));
      if (key === "title") return el("td", { className: "title" }, el("a", { href: r.link, target: "_blank", rel: "noreferrer", textContent: r.title || "Listing" }));
      if (key === "badges") return el("td", {}, ...r.badges.filter(b => b !== "Ad").map(b => el("em", { className: `chip badge-${badgeClass(b)}`, textContent: b })), r.failed ? el("span", { className: "muted", textContent: "not checked" }) : !r.checked ? el("span", { className: "muted", textContent: "…" }) : "");
      if (key === "tags") return el("td", { className: "tags", title: (r.tags || []).join(", "), textContent: (r.tags || []).join(", ") });
      if (key === "url") return el("td", { className: "url" }, el("a", { href: r.link, target: "_blank", rel: "noreferrer", textContent: r.link.replace(/^https:\/\/(www\.)?/, "") }));
      return el("td", { textContent: String(get(r) ?? "") });
    }))));
    const checked = rows.filter(r => r.checked), pct = n => (checked.length ? ` (${Math.round((n / checked.length) * 100)}%)` : "");
    summary.replaceChildren(el("span", { className: "chip", textContent: `${checked.length} checked of ${rows.length}` }), el("span", { className: "chip", textContent: `${rows.filter(matches).length} match` }),
      ...FINDER_BADGES.map(([key, label, re]) => { const n = checked.filter(r => r.badges.some(b => re.test(b))).length; return n ? el("span", { className: `chip badge-${badgeClass(label)}`, textContent: `${label}: ${n}${pct(n)}` }) : ""; }).filter(Boolean));
    copyBtn.disabled = csvBtn.disabled = linksBtn.disabled = !list.length;
  }

  // Gathers the listing cards of the chosen pages, then checks each listing two at a time with a pause between, so the
  // scan stays gentle on Etsy. Rows fill in as they are checked.
  async function scan() {
    if (running) return;
    const [a, b] = range();
    if (!validRange([a, b])) return;
    if ((b - a + 1) * perPage > 600 && !confirm(`That is about ${((b - a + 1) * perPage).toLocaleString()} listings and could take a long time; Etsy may also start blocking requests. Scan anyway?`)) return;
    running = true; stopped = false; start.disabled = true; stop.hidden = false; stop.disabled = false; rows = [];
    const seen = new Set(), add = (cards, page) => {
      for (const card of cards) {
        const key = (card.link.match(/\/listing\/(\d+)/) || [])[1] || card.link;
        if (seen.has(key)) continue;
        seen.add(key);
        rows.push({ ...card, no: rows.length + 1, page, shop: "", shopSales: "", checked: false });
      }
    };
    try {
      const url = new URL((await chrome.tabs.get(id)).url), [a, b] = range();
      let empty = 0;
      for (let n = a; n <= b && !stopped; n++) {
        progress.textContent = `Reading results page ${n} of ${b}… · ${rows.length} listings so far`;
        let page;
        // The open page is read as it is; the others are fetched with the user's Etsy session.
        if (n === first.currentPage) page = first;
        else {
          url.searchParams.set("page", String(n));
          try { page = await readPage(id, url.href); } catch { page = { cards: [] }; }
          await wait(800 + Math.random() * 700);
        }
        // Two empty pages in a row: the results have ended (or Etsy stopped answering).
        if (!page.cards.length) { if (++empty >= 2) break; continue; }
        empty = 0;
        add(page.cards, n);
        paint();
      }
      if (!rows.length) { progress.textContent = "No listings found. Open an Etsy search, category or shop page and try again."; return; }
      // Each listing is opened in one of a few background tabs and read once Etsy has drawn it.
      const todo = [...rows];
      let done = 0;
      const worker = async () => {
        const reader = await chrome.tabs.create({ url: "about:blank", active: false, index: tab.index + 1 });
        readers.push(reader.id);
        for (let r = todo.shift(); r && !stopped; r = todo.shift()) {
          try {
            await navigate(reader.id, () => chrome.tabs.update(reader.id, { url: r.link }));
            await wait(1500);
            let [{ result }] = await chrome.scripting.executeScript({ target: { tabId: reader.id }, func: checkListing, args: [null, BADGE_RULES] });
            // Not drawn yet (or a check page): one more look.
            if (!result.title) { await wait(2500); [{ result }] = await chrome.scripting.executeScript({ target: { tabId: reader.id }, func: checkListing, args: [null, BADGE_RULES] }); }
            if (!result.title) throw new Error("Etsy didn't show the listing");
            r.badges = [...new Set([...r.badges, ...result.badges])];
            for (const [key, value] of Object.entries(result)) if (key !== "badges" && value && (!Array.isArray(value) || value.length)) r[key] = value;
          } catch { r.failed = true; }
          r.checked = true;
          progress.textContent = `Checked ${++done} of ${rows.length} listings · ${rows.filter(matches).length} match`;
          paint();
          await wait(400 + Math.random() * 600);
        }
      };
      await Promise.all(Array.from({ length: READERS }, worker));
      const failed = rows.filter(r => r.failed).length;
      progress.textContent = `${stopped ? "Stopped" : "Done"}: ${done} of ${rows.length} checked · ${rows.filter(matches).length} match${failed ? ` · ${failed} could not be read` : ""}.`;
    } catch (e) {
      progress.textContent = `Scan failed: ${e && e.message ? e.message : e}`;
    } finally {
      readers.splice(0).forEach(reader => chrome.tabs.remove(reader).catch(() => {}));
      running = false; stop.hidden = true; updateEstimate(); paint();
    }
  }

  app.replaceChildren(
    el("h1", { textContent: "Best seller finder" }),
    el("p", { className: "muted", textContent: `From: ${tab.title || tab.url}. Opens each listing in a background tab (${READERS} at a time) and reads its badges, stats, tags and details once the page has loaded.` }),
    el("section", { className: "batch" },
      el("strong", { textContent: total > 1 ? `These results have ${total} pages (about ${perPage} listings each). You're on page ${first.currentPage}.` : `These results have 1 page (${perPage} listings).` }),
      el("div", { className: "batch-range" }, el("label", {}, "Scan pages ", fromPage), el("label", {}, "to ", toPage),
        el("button", { textContent: "This page", onclick: () => setRange(first.currentPage, first.currentPage) }),
        ...(total > 1 ? [el("button", { textContent: `All ${total} pages`, onclick: () => setRange(1, total) })] : [])),
      estimate,
      el("strong", { textContent: "Find listings that are" }), boxes,
      el("div", { className: "batch-range" }, start, stop)),
    progress, summary,
    el("div", { className: "row" }, only, el("span", { className: "select-buttons" }, copyBtn, csvBtn, linksBtn)),
    el("div", { className: "sheet-wrap" }, table));
  updateEstimate();
  paint();
}

// Excel export (popup.html?tab=…&export=1): reads the listing cards of each chosen results page in turn (shop, search or
// category), optionally each listing's own page for its description, every image, category and tags, and downloads
// them all as one Excel sheet when it finishes or is stopped.
const EXPORT_COLUMNS = [["#", r => r.no], ["Title", r => r.title], ["Image", r => r.url], ["Listing URL", r => r.link]];
const DETAIL_COLUMNS = [["Description", r => r.description], ["Category", r => r.category], ["Tags", r => r.tags], ["Photos", r => r.photos], ["All images", r => r.images]];

async function runExport(id) {
  document.body.classList.add("full");
  const tab = await chrome.tabs.get(id), first = await readTab(id);
  document.title = `Export to Excel — ${tab.title || "Etsy"}`;
  const total = first.totalPages || 1, perPage = first.cards.length || 1;
  let rows = [], running = false, stopped = false;
  const fromPage = el("input", { type: "number", min: 1, max: total, value: 1, ariaLabel: "From page" }), toPage = el("input", { type: "number", min: 1, max: total, value: total, ariaLabel: "To page" });
  const details = el("input", { type: "checkbox" });
  const range = () => [Number(fromPage.value), Number(toPage.value)];
  const validRange = ([a, b]) => Number.isInteger(a) && Number.isInteger(b) && a >= 1 && b <= total && a <= b;
  const estimate = el("p", { className: "muted" }), progress = el("p", { className: "muted" });
  const update = () => {
    const [a, b] = range();
    start.disabled = running || !validRange([a, b]);
    estimate.textContent = validRange([a, b]) ? `${b - a + 1} of ${total} page${total > 1 ? "s" : ""} · about ${((b - a + 1) * perPage).toLocaleString()} listings` : `Choose pages 1 to ${total}.`;
  };
  fromPage.oninput = toPage.oninput = update;
  const filename = `etsy-${safe(tab.title).slice(0, 40)}.xlsx`;
  const save = () => {
    const columns = details.checked ? [...EXPORT_COLUMNS, ...DETAIL_COLUMNS] : EXPORT_COLUMNS;
    saveBlob(makeXlsx([columns.map(c => c[0]), ...rows.map(r => columns.map(([, get]) => get(r) ?? ""))]), filename);
  };
  const start = el("button", { className: "primary", textContent: "Start export", onclick: () => void exportAll() });
  const stop = el("button", { textContent: "Stop", hidden: true, onclick: () => { stopped = true; stop.disabled = true; progress.textContent = "Stopping…"; } });
  const again = el("button", { textContent: "Download Excel", hidden: true, onclick: save });
  const body = el("tbody");
  const addRow = r => body.append(el("tr", {},
    el("td", { textContent: String(r.no) }),
    el("td", {}, el("img", { src: r.url.replace("/il_fullxfull.", "/il_170x135."), alt: "", loading: "lazy" })),
    el("td", { className: "title" }, el("a", { href: r.link, target: "_blank", rel: "noreferrer", textContent: r.title || "Listing" })),
    el("td", { textContent: r.price }), el("td", { textContent: String(r.page) })));

  async function exportAll() {
    const [a, b] = range();
    if (running || !validRange([a, b])) return;
    running = true; stopped = false; rows = []; body.replaceChildren();
    start.disabled = fromPage.disabled = toPage.disabled = details.disabled = true; stop.hidden = false; stop.disabled = false; again.hidden = true;
    try {
      const url = new URL(tab.url), seen = new Set();
      let empty = 0;
      for (let n = a; n <= b && !stopped; n++) {
        progress.textContent = `Reading page ${n} of ${b} · ${rows.length} listings so far`;
        let page;
        if (n === first.currentPage) page = first;
        else {
          url.searchParams.set("page", String(n));
          try { page = await readPage(id, url.href); } catch { page = { cards: [] }; }
          await wait(800 + Math.random() * 700);
        }
        const fresh = page.cards.filter(c => { const key = (c.link.match(/\/listing\/(\d+)/) || [])[1] || c.link; return !seen.has(key) && seen.add(key); });
        // Two pages in a row with no new listings: the shop or results have ended (or Etsy stopped answering).
        if (!fresh.length) { if (++empty >= 2) break; continue; }
        empty = 0;
        for (const card of fresh) {
          const r = { ...card, no: rows.length + 1, page: n, id: (card.link.match(/\/listing\/(\d+)/) || [])[1] || "" };
          rows.push(r);
          addRow(r);
        }
      }
      if (details.checked) {
        for (const [i, r] of rows.entries()) {
          if (stopped) break;
          progress.textContent = `Reading listing ${i + 1} of ${rows.length}…`;
          try {
            const d = await readPage(id, r.link);
            Object.assign(r, { description: d.description, category: d.categories.join(" › "), tags: d.related.join(", "), photos: d.images.length, images: d.images.map(image => image.url).join("\n") });
          } catch { r.description = "(could not be read)"; }
          await wait(600 + Math.random() * 600);
        }
      }
      if (!rows.length) { progress.textContent = "No listings found. Open an Etsy shop, search or category page and try again."; return; }
      save();
      again.hidden = false;
      progress.textContent = `${stopped ? "Stopped" : "Done"}: ${rows.length} listings saved to ${filename} in your Downloads folder.`;
    } catch (e) {
      progress.textContent = `Export failed: ${e && e.message ? e.message : e}`;
      if (rows.length) again.hidden = false;
    } finally {
      running = false; stop.hidden = true; fromPage.disabled = toPage.disabled = details.disabled = false; update();
    }
  }

  app.replaceChildren(
    el("h1", { textContent: "Export to Excel" }),
    el("p", { className: "muted", textContent: tab.title || tab.url }),
    el("section", { className: "batch" },
      el("div", { className: "batch-range" }, el("label", {}, "Pages ", fromPage), el("label", {}, "to ", toPage),
        el("button", { textContent: "This page", onclick: () => { fromPage.value = toPage.value = first.currentPage; update(); } }),
        el("button", { textContent: `All ${total}`, onclick: () => { fromPage.value = 1; toPage.value = total; update(); } })),
      el("label", {}, details, " Also open each listing for its description, all images, category and tags (slower)"),
      estimate,
      el("div", { className: "batch-range" }, start, stop, again)),
    progress,
    el("div", { className: "sheet-wrap" }, el("table", { className: "sheet" }, el("thead", {}, el("tr", {}, ...["#", "Image", "Title", "Price", "Page"].map(t => el("th", { textContent: t })))), body)));
  update();
}

(async () => {
  try {
    // The popup reads the active tab; the full-page view (opened from the popup) is told which Etsy tab to read.
    const params = new URLSearchParams(location.search), wide = params.has("tab");
    if (params.has("export")) { await runExport(Number(params.get("tab"))); return; }
    if (params.has("finder")) { await runFinder(Number(params.get("tab"))); return; }
    if (params.has("from")) { await runBatch(Number(params.get("tab")), Number(params.get("from")), Number(params.get("to"))); return; }
    document.body.classList.toggle("full", wide);
    const tab = wide ? await chrome.tabs.get(Number(params.get("tab"))) : (await chrome.tabs.query({ active: true, currentWindow: true }))[0];
    if (wide) document.title = `Etsy Grabber — ${tab.title || "Etsy"}`;
    if (!tab || !/^https:\/\/([a-z]+\.)?etsy\.com\//.test(tab.url || "")) {
      app.replaceChildren(el("p", { className: "muted", textContent: "Open an Etsy listing page, then click the extension again." }));
      return;
    }
    const [result] = await chrome.scripting.executeScript({ target: { tabId: tab.id }, func: grabListing, args: [BADGE_RULES] });
    tabId = tab.id; etsyTab = tab;
    const expand = document.getElementById("expand");
    expand.hidden = wide;
    expand.onclick = () => chrome.tabs.create({ url: chrome.runtime.getURL(`popup.html?tab=${tab.id}`), index: tab.index + 1 });
    data = result.result;
    render();
  } catch (e) {
    app.replaceChildren(el("p", { className: "muted", textContent: `Could not read this page: ${e && e.message ? e.message : e}` }));
  }
})();
