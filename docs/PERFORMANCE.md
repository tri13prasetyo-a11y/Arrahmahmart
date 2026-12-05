# Performance and storefront experience

## Implemented in the stability branch

- Tailwind and Supabase client scripts are deferred so HTML parsing is not blocked.
- XLSX is loaded only when an admin imports/exports product or report spreadsheets.
- Chart.js is loaded only when the admin dashboard is opened.
- Admin feature modules (orders, products, promotions, customer reports/settings) are loaded sequentially only after the admin route is opened.
- Customer product search is debounced by 140 ms.
- Product cards are rendered in pages of 24; the customer can load the next page without creating a large DOM at once.
- Product images use asynchronous decoding and lazy loading below the first visible row.
- The catalogue cache is versioned and no longer stores base64 image payloads, HPP, admin PINs, delete authorization codes or other private settings.
- Concurrent catalogue refreshes share one in-flight request to avoid duplicate Supabase reads.
- A visible connection notice is shown when catalogue data cannot be refreshed; the last cached catalogue remains available.

## Performance principles for future features

1. Do not load admin-only libraries on the customer storefront.
2. Keep images in Supabase Storage or an image CDN; avoid large base64 values in database rows or localStorage.
3. Paginate long lists and debounce search inputs.
4. Prefer selecting only the columns needed by each screen.
5. Reuse one shared Supabase client and one cloud-sync pipeline.
6. Avoid duplicate polling timers and repeated event listeners.
7. Keep cached data public-safe and versioned.
8. Measure with a real mobile browser and Lighthouse before claiming a performance score.

## Not yet measured

The preview was checked for successful HTML and static asset responses, but no real-browser Lighthouse score, Core Web Vitals or device-level interaction timing has been measured in this development session. Do not publish a numeric performance claim until that test is run.
