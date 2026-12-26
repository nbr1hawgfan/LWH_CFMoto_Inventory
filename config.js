/* The only file that changes per customer app.
   Labels, the 4x6 tag layout and which tabs show live in Supabase (cust_app_customers.v3 for CFMOTO). See README. */
window.APP_CONFIG = {
  customer: "CFMOTO",                        // WMS sub-customer code (must exist in cust_app_customers)
  title: "CFMOTO Inventory",                 // header + browser tab
  shortTitle: "CFMOTO Inventory",            // home-screen icon label
  account: "ArcBest",                        // bill-to shown under the title
  fileBase: "CFMoto",                        // Excel / PDF file names start with this
  api: "https://tjivcqxnkftujceumdtx.supabase.co/functions/v1/customer-app-v3",
  bolApi: "https://tjivcqxnkftujceumdtx.supabase.co/functions/v1/customer-bols",   // signed BOLs (own backend)
  hubApi: "https://tjivcqxnkftujceumdtx.supabase.co/functions/v1/cfmoto-hub",   // Ask, Models, Calendar, Bay map, Training
  // CFMOTO's approved unit photos, once they send them: "Z10-4|ZEPHYR BLUE": "photos/z104-zephyr.jpg". Until then the app shows our own drawings.
  modelPhotos: {},
  showNeeds: true,                           // home page "What dealers are waiting on" (false hides it)
  weather: { lat: 35.3859, lon: -94.3985, place: "Fort Smith" },
  // Dashboard names for the model groups on CFMoto's item list. A group not listed here shows as it is on the list.
  typeNames: {
    "U10 XL Highland": "U10 Highland XL Pro (4 door)",
    "U10 Highland (2 door)": "U10 Highland Pro (2 door)",
    "Z10 (2 Door)": "Z10 (2 door)",
    "Z10 (4 door)": "Z10-4 (4 door)"
  },
  // Colors at the end of CFMoto's model names, so the staging list can show color on its own. Colors on hand are added automatically.
  colors: ["Nebula Black", "Twilight Blue", "Forest Green", "TT Kanati", "Zephyr Blue"],
  // 4x6 tag: item number, serial number and color each get a full-width barcode; no bay (CFMoto asked, Dec 2026).
  // What is set here wins over the tag layout in Supabase.
  tag: { top: "item_number", top_label: "Item Number", bottom: "unique2",
         fields: ["item_description", "date_received", "bill_to_ref"], manual: true },
  hints: {
    find: "Ask about a unit, model, order, dealer or date",
    filters: '<strong>Field filters:</strong> <code>sn:</code> (Serial Number) <code>ref:</code> (Bill-To Ref) <code>color:</code> <code>item:</code> <code>desc:</code> <code>origin:</code> (shipped from) <code>bay:</code> <code>ctrl:</code> (Control #) <code>rcv:</code> (INV receipt)'
  }
};
