# CFMoto Inventory (LWH / ArcBest) - customer app v3

PIN-protected inventory PWA for CFMoto units at Logistics Warehouse, 8501 State Hwy 45 (WHSE30), bill-to ArcBest.
Same template as the Nissan app (`LWH_Nissan_Inventory`). Since 3.5.0 it uses the LWH Logistics look (red `#C41230` band,
black block and rules, like the customer portal), not the ArcBest blue/teal, so people can tell it apart from the ArcBest
dock appointment app. CFMoto users only ever see CFMoto data. On screens wider than 1100px the pages use the full width
and tables scroll inside the screen; phones keep the same layout.

## Tabs
| Tab | What it does |
|---|---|
| Dashboard | Find-anything search, units on hand, latest day in / out, on hand by origin (shipped from), last 14 days, top items |
| Inventory | Smart search, Serial Number / Arrived / Color / Bill-To Ref always shown, click a row for every field, its history and its tag |
| Items | Every item number with model, category and **Ships To** (from CFMoto's master list), units, qty, bays. Filter by Ships To, tap the Everywhere / California only totals, or include listed items with none on hand |
| Transactions | Loads and units in / out, by shipper / consignee, up to 92 days |
| Open Orders | ArcBest's open-orders sheet netted against inventory: On hand, Allocated, **Available** by item, and every order line with Open / Loading / Shipped. LWH users upload the sheet |
| Signed BOLs | Driver-signed BOL scans, inbound and outbound, found by 801 #, customer order #, CFM #, serial, dealer or date |
| History | The life of a unit, including shipped ones: arrived + inbound Bill-To Ref + shipped from, shipped + outbound Bill-To Ref + consignee / dealer. Paste Serial Numbers, Control #s, a Bill-To Ref or a receipt |
| Cycle Counts | Same as the Nissan / Trane / Franklin apps |
| 4x6 Tags | One 4x6 label per unit, Serial Number as the large barcode |
| Users | Admins only |

## CFMoto fields (birdseye `WSE_INV_Transactions`)
| App label | WMS field |
|---|---|
| Serial Number | Comments (`customer_id`), the large tag barcode |
| Arrived | SystemCreatedOn (`date_received`). LotNum holds the color for CFMoto, so the arrival date comes from here |
| Color | LotNum (`lot_number`) |
| Item / Description / Qty | ItemNm / ItemDesc / Qty (units are 1; accessory kits can be more) |
| Bill-To Ref | `FreightBillHeader.BillToRefNum` of the unit's receipt (current_inventory.sql 2.4) |
| Shipped From | `FreightBillHeader.ShipperName` of the receipt (Vendor is always CFMOTO, so origin comes from the load) |
| Bay / Warehouse / Control # / INV Receipt | as in every LWH app |

All labels, the always-shown columns and the tag layout are in Supabase `cust_app_customers.v3` for `CFMOTO`. Change them
there once we see real CFMoto tags; no redeploy needed.

## Item master (CFMoto master list)
Supabase `cust_item_master` (customer `CFMOTO`) holds CFMoto's "Master List - Fort Smith": item #, model group (used as
Category), Ships To (Everywhere / California), model name, crate L x W x H (in) and weight (lb). Items on hand that are
not on the list show **Not on item list** (usually a mistyped item # at receiving). In inventory rows the `chassis`
field carries Ships To for customers with an item master (Nissan keeps its chassis). Source: `supabase/sql/04_item_master.sql`.
To load a new list, replace the CFMOTO rows in `cust_item_master`.

## Open orders (allocation)
The WMS has no allocation, so ArcBest's **Orders Submitted Rolling - FS** sheet (Arcbest Ref, Load ID, OrderNo, Customer,
address, ABFComments, Product Short Code, Qty) is uploaded on the Open Orders tab (LWH and admin users).
- **Replace** (default): the file is the full rolling list; lines not in it are dropped. **Add**: a file with only new orders.
- **Allocated** = ordered qty not yet shipped. Outbound units whose Bill-To Ref is the Arcbest Ref (`801329925`, `801329925-1` ...)
  or the Load ID come off their ref + item as they are scanned out (fast-synced `transaction_history`, plus `cust_unit_events`).
  Once the outbound load for the ref is **Completed** in `load_details`, the whole order is closed.
- **Delivery numbers**: the Arcbest Ref (801...) is the delivery number. The Available by item view lists, per item, every open
  delivery it is allocated to (delivery #, open qty and the pickup appointment booked for that 801 ref in the dock appointment
  app). Tap one to see that load's lines. If ArcBest ever adds a separate Delivery # column, any header containing "delivery" is
  kept as `delivery_no` and shown alongside. The Dec 9 2026 layout also adds Unit Desc (kept, shown when an item is not on the
  item list) and Shipping Zip. Source: `supabase/sql/06_open_orders_deliveries.sql`.
- **Available** = on hand - allocated. Negative means short. Product Short Code = CFMoto item # (California items have their own codes).
- Source: `supabase/sql/05_open_orders.sql` (`cust_open_orders`, `cust_order_uploads`, `cust3_orders`, `cust3_orders_upload`),
  edge function actions `orders` and `orders_upload`, front end `orders.js`. Turned on with `features.open_orders`.

## Signed BOLs
The dock scans to `S:\\billing\\~~Warehouse Scan Folders\\~~~ 8501 HWY45\\<date>`, one PDF per load, named with the Bill-To Ref.
`powershell/SignedBols/Sync-SignedBols.ps1` (APP02, every 5 minutes) reads that folder, never changes it, and copies each file
that matches a CFMoto load to the private Supabase bucket `cust-bols`. Names that match nothing are not copied; they go to the
needs-a-load list, where an LWH user picks the load. A file name is copied once; to replace a scan use **Add / replace** in the app.
- **Dock photos come first**: when all Supabase storage reaches `cust_bol_settings.max_total_gb` (70 of 100 GB) BOL copies stop.
- Backend: `supabase/functions/customer-bols` + `supabase/sql/09_signed_bols.sql`. Separate from `customer-app-v3` on purpose.
- Who sees it: `cust_bol_settings.enabled` (everyone) or `.preview` (user names). `.hide_review` hides the missing / needs-a-load lists.
- ARC / LRD names may leave off the trailer number; CFM and 801 names must match exactly.

## Unit history
`C:\LWHCompanion\UnitHistory\Sync-UnitHistory.ps1` copies CFMoto inbound and outbound events from
`vWeb_WHSE_Transactions` (with each event's Bill-To Ref and the load's shipper / consignee / carrier) into Supabase
`cust_unit_events`, which keeps them forever. Double-click:
- `Run-UnitHistory.cmd`: last 7 days (safe any time)
- `Backfill-UnitHistory.cmd`: everything
- `Schedule-UnitHistory-Hourly.cmd`: once, to run it every hour

## How it fits together
| Piece | Where |
|---|---|
| PWA (this repo) | GitHub Pages (or `cfmoto.logisticswarehouse.net`, already allowed by the backend) |
| `customer-app-v3` edge function | Supabase LWH Companion. Source: `supabase/functions/customer-app-v3` |
| `cust3_*` SQL, `cust_unit_events` | Supabase. Source: `supabase/sql/` |
| Inventory | hourly `RunInventoryPipeline.ps1` (`current_inventory.sql` 2.4) |
| History | `powershell/Sync-UnitHistory.ps1` (copy in `C:\LWHCompanion\UnitHistory`) |

## Roles
Customer (inventory, history, tags, count results), LWH (also runs cycle counts), Admin (also the Users tab).
PINs are exactly 6 digits and unique within the app; there is always at least one admin.

## Ask, Models, Calendar, Bay map, Tools, Training (5.0)
| Piece | Where |
|---|---|
| Ask | `brain.js` reads a question by matching words (models, colors, dates, dealers, states, serials, 801 / CFM / order numbers) and answers from the data. No AI, nothing leaves our server. `hub.js` draws it. Questions show in Users > Recent activity |
| Models | Units shipped per shipping day (a day when at least one load left) by model and color, any dates. Drawings are ours (`units.js`); CFMOTO's photos go in `config.js` > `modelPhotos` |
| Counting | The saved history keeps loads the WMS undid and re-shipped. `brain.js` counts each unit once: its last shipment, its first arrival |
| Calendar | Units in and out by day, plus loads booked in the dock appointment app |
| Bay map | Hwy 45 from the WMS bays. Zero Street from the layout LWH / admins type in (aisles, bays, units per bay, warehouse code), saved for everyone |
| Tools | Carswell's Warehouse Tools plus a Load Builder on CFMOTO's crate sizes (630 in. usable on a 53 ft van) |
| Training | Watch the securement video, sign, and the app fills CFMOTO's own PDF (`assets/forms/vtta-form.pdf`, Form VTTA 20261104). `training.html#k=...` is the no-PIN page for the dock and temps |

Backend: edge function `cfmoto-hub` (`verify_jwt` off) + `supabase/sql/10_hub.sql`. Both only add; `customer-app-v3` is untouched.

## Dealer map (5.2)
`dealers.js` draws it. `geo/us-map.json` is the state outlines (us-atlas, public Census data, ISC license), `geo/places.json` is city and ZIP locations (zipcodes, BSD license), so no map service, key or cost. A pin sits on the delivery city on the order; if the city isn't in the list, on the ZIP. Loads from before the orders list use `config.js` > `dealerCities`.

## Carrier map (5.3)
`carriers.js`, on the Carriers tab. ArcBest and LWH sign-ins only (admin and lwh roles); the CFMOTO customer sign-in doesn't see the tab or the Ask answers about carriers. A single load's history still names its carrier for everyone, as before.
- Carrier names come from the WMS shipping record. `brain.js` > `carrierNames` counts different spellings together ("Yopo" and "Yopo Expedite", "MP Carrier" and "MP Carriers", one letter off on a long name). `BROKERS` there lists names that are brokers, not trucks (MoLo, Arrive): the load counts, but not as a carrier.
- A unit re-scanned with no carrier takes the carrier on the rest of its load.
- Lanes counts loads per state and the loads on open orders still to go there. A load with stops in two states counts in both.
- Not recorded anywhere yet: where a carrier is based, or its MC / DOT number.

## Locations (5.4)
`locations.js`, under More. Shows only for the sign-ins named in `config.js` > `locationsFor`.
- The line is straight-line miles; road miles are estimated at 20% longer (`ROAD`).
- A load counts as inside only when every stop is inside.

## Phone version (`m/`)
`https://cfmoto.logisticswarehouse.net/m/` is the same app laid out for phones: Units (model and color picker), Orders, Ask, Loads, Dealers, and under More
the tag scanner, load builder, load securement training, bays and signed BOLs. Nothing in the full version links to it yet; share the address to use it.
- Its own files are only `m/index.html`, `m/mobile.css`, `m/mobile.js`, `m/manifest.json`, `m/sw.js`. Everything else is shared from this folder: `config.js`, `brain.js` (counts and Ask),
  `units.js` (drawings), `voice.js`, `training-core.js`, the scanner and the US map. A change to one of those changes both versions, so check both.
- `id` in `m/manifest.json` must stay `/m/`. Browsers read it from the top of the site, so `./` there means the full version and the two install as one app.
- Same PINs, sessions and backend, plus one small Edge Function of its own, `cfmoto-mobile` (verify_jwt off, checks the session itself).
- Stay signed in: with the box ticked at sign-in, the app calls `cfmoto-mobile` once a day and the session runs 30 days from the last use. Without it, 10 hours as before.
  To cut off a lost phone, change that person's PIN **from a different login**; changing your own PIN does not end your other sessions.
- No signal: `m/sw.js` keeps the app files and `mobile.js` keeps the last data in IndexedDB (`cfmoto-m`). Shown with the time of the numbers, for up to 7 days; erased at sign-out.
- Share: builds an editable message, and can attach the signed BOL and up to 10 dock photos. Bays, control numbers and LWH's name are left out of the message.
- Models and colors come from the item list and the inventory, so new ones show up by themselves. Load builder picks up any model with a crate length on the item list.
- For every release, raise the `?v=` numbers in `m/index.html` and `V` in `m/sw.js` to the same number. Phones with no signal keep using the old files until then.
- It downloads every unit and the full history when it opens, like the full version (about 360 KB on Dec 26 2026). Plan a lighter feed before inventory reaches the thousands.
- Cycle counts, 4x6 tags, uploads, exports and users stay in the full version.

## Version
5.4.0 (2026-12-30): Locations page: deliveries by distance from Fort Smith.
(2026-12-27, database only): Dock photos now match on the whole Bill-To Ref, and on load numbers typed in a booking's Team notes. SQL `12_dock_photo_match.sql`.
5.3.2 / Phone version 1.2.2 (2026-12-27): Speak works again after the first question: the app waits for the microphone to close before talking or listening again, retries once if it does not start, and ends a question after 2 seconds of quiet. Phone version has Clear answers, which also resets the microphone.
5.3.1 (2026-12-27): Small unit drawings by model and color on Home, Orders, Ask, Calendar, Bay map, unit details and Carriers (`units.js` > `mini`, `forItem`, `mix`). Long lists, printouts and Excel files stay plain.
5.3.0 (2026-12-27): Carriers tab: who hauls each load out, carriers that come back, lanes by state with loads still to come, Play the loads. Ask knows "which carriers go to Ohio" and "how many loads did Yopo haul".
Phone version 1.2.1 (2026-12-27): Ask answers the carrier questions for ArcBest and LWH sign-ins.
Phone version 1.2.0 (2026-12-27): warehouse picker for units, loads, bays and Ask. Shows by itself once a second building has units, history or bookings. SQL `11_hub_warehouses.sql`.
Phone version 1.1.1 (2026-12-27): names for the new dock photo types.
Phone version 1.1.0 (2026-12-27): stay signed in, share, and open with no signal. Loads opens on the latest week with activity.
Phone version 1.0.1 (2026-12-27): installs as its own app, separate from the full version. Anyone who installed 1.0.0 needs to remove it and install again.
Phone version 1.0.0 (2026-12-26): first release of `m/`.
5.2.0 (2026-12-26): Dealer map with pins, unit line-ups by model and color, and Play the rollout. "Play Logistics" (how phones hear it) works as "Hey Logistics". Ask knows "what models are we out of". The Home map now counts units the same way as Ask and the dealer map, so the totals agree.
5.1.0 (2026-12-26): "Hey Logistics" (`voice.js`): speak a question and the app answers out loud, with a little small talk. Uses the browser's own speech, so it costs nothing. Talk back and Hands-free switches on the Ask page; Hands-free is off by default and not offered on iPhone or iPad.
5.0.1 (2026-12-26): Ask keeps only the newest answer open, folds earlier ones to a line, and has Clear answers and Remove. Spoken model names ("you 10", "z ten dash four") are understood.
5.0.0 (2026-12-26): Ask, shipment velocity by model, calendar, bay map, Warehouse Tools, load securement training and sign-off, barcode scan to look up a unit.
4.0.1 (2026-12-25): Transactions could look empty when the browser filled a saved sign-in name into the search box. Search
boxes now refuse autofill, the PIN has its own sign-in form, and Transactions has a Clear search button.

4.0.0: CFMOTO redesign. `cfmoto.css` (look) and `cfmoto.js` (menu, home page: state map, lineup, next pickups, what dealers are
waiting on) load on top of the shared app; no database or server change. Colours are from CFMOTO's Visual Identity Guideline.
Their logo is not included: add the approved file at the `brandMark` note in `index.html`. The map and pickups read the open-orders
list, so they are as current as the last upload. `showNeeds: false` in `config.js` hides the waiting-on section. Rollback: revert this one commit.
3.12.0 (2026-12-25): **Signed BOLs** tab, BOL buttons on Transactions > Loads, unit detail and History.
3.11.0 (2026-12-24): 4x6 tag has barcodes for item number (above the serial), serial number and color, and no bay (`config.js` > `tag`). **Type in a tag** prints tags for units not in inventory yet or with unreadable labels; it checks the item list, color and the serial's check digit.
3.10.0 (2026-12-24): Customer Order # (ArcBest's 400-series Order #) on Transactions, its search and its Excel export, kept permanently in `cust_order_numbers` so a Replace upload can't blank past shipments (`supabase/sql/08_order_numbers_on_transactions.sql`). Dashboard: totals and search share one strip, on hand by item, type and color sits right under it with Excel and CSV export. Darker text, heavier table type and a soft gray page for bright rooms and projectors. Open Orders > **Staging by day**: units to stage per pickup day by item, model and color, with loads, shortages, print and Excel. The day comes from the 801 ref's outbound booking in the dock appointment app.
3.9.0 (2026-12-22): ArcBest's Status column is saved (`order_status`) and Allocated is split into Pending / On Hold; ArcBest Status column on Orders and in the Excel export. A file without a Status column keeps the last known status. Source: `supabase/sql/07_open_orders_status.sql`.
3.8.0 (2026-12-22): before an open-orders upload is saved, a red box lists the unshipped orders Replace would remove; Add is then preselected and Replace asks again. Same as the dock app.
3.7.1 (2026-12-22): the open-orders upload takes both ArcBest layouts (Arcbest Ref / Load ID, or 801 Numbers / LD Number) and fixes swapped Email / Phone. Same rules in the dock app's upload; change both together.
3.7.0 (2026-12-19): model type column on the dashboard's on-hand-by-item-and-color table, types grouped together, and the filter finds types. Names in `config.js` > `typeNames`.
3.6.0 (2026-12-15): header shows the last sync time and how long ago, re-checked every 2 minutes; LWH users see a warning at 10+ minutes.
3.5.1 (2026-12-15): dock photos on outbound loads too (Transactions > Loads).
3.5.0 (2026-12-09): delivery numbers + pickup appointments on allocations, ArcBest's new sheet layout, LWH Logistics look, wide-screen layout.
3.4.1 (2026-12-05): Open Orders tab, with totals. Bump `CACHE` in `sw.js` on every release.
