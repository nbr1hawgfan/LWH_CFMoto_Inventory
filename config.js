/* The only file that changes per customer app.
   Labels, the 4x6 tag layout and which tabs show live in Supabase (cust_app_customers.v3 for CFMOTO). See README. */
window.APP_CONFIG = {
  customer: "CFMOTO",                        // WMS sub-customer code (must exist in cust_app_customers)
  title: "CFMoto Inventory",                 // header + browser tab
  shortTitle: "CFMoto Inventory",            // home-screen icon label
  account: "ArcBest",                        // bill-to shown under the title
  fileBase: "CFMoto",                        // Excel / PDF file names start with this
  api: "https://tjivcqxnkftujceumdtx.supabase.co/functions/v1/customer-app-v3",
  weather: { lat: 35.3859, lon: -94.3985, place: "Fort Smith" },
  hints: {
    find: "Serial Number, Bill-To Ref, item, color, Control #, bay...",
    tips: 'Paste a list of Serial Numbers or Bill-To Refs to look them all up at once. Try <code>color:black</code>, <code>ref:LD92</code>, <code>origin:</code> or <code>bay:A0*</code>.',
    filters: '<strong>Field filters:</strong> <code>sn:</code> (Serial Number) <code>ref:</code> (Bill-To Ref) <code>color:</code> <code>item:</code> <code>desc:</code> <code>origin:</code> (shipped from) <code>bay:</code> <code>ctrl:</code> (Control #) <code>rcv:</code> (INV receipt)'
  }
};
