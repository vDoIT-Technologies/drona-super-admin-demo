// Every term here is taken from the Drona ERP documents:
//  - "Drona_Industries_Centralized_ERP.pdf" (the ERP architecture deck)
//  - "Drona_Industries_Editable_Process_Flow.pdf"
//  - The Dealer, Purchase and Production App prototypes (HTML)
//  - The paper batch cards photographed on 15 Dec
// Where the documents leave a rule open, it is listed in OPEN_DECISIONS and the
// system does not invent the rule.

export const APPS = {
  ERP: 'Centralized ERP',
  PURCHASE: 'Purchase App',
  DEALER: 'Dealer App',
  PRODUCTION: 'Production App',
  INVENTORY: 'Inventory App',
  SALES: 'Sales App',
};

// Roles and the app each role uses (ERP deck, "Scope: Application ownership and access";
// Production App prototype for the four production-floor roles). Purchase Manager, Sales Executive and Inventory Manager
// are the job titles on the profile pages of the Purchase, Sales and Inventory prototypes.
export const ROLES = {
  SUPER_ADMIN: { label: 'Super Admin', app: APPS.ERP },
  PURCHASE: { label: 'Purchase Manager', app: APPS.PURCHASE },
  SALES: { label: 'Sales Executive', app: APPS.SALES },
  PLANT_MANAGER: { label: 'Plant Manager', app: APPS.PRODUCTION },
  PRODUCTION_MANAGER: { label: 'Production Manager', app: APPS.PRODUCTION },
  OPERATOR: { label: 'Production Operator', app: APPS.PRODUCTION },
  QUALITY_CONTROL: { label: 'Quality Control', app: APPS.PRODUCTION },
  INVENTORY: { label: 'Inventory Manager', app: APPS.INVENTORY },
};

// Plants (ERP deck + Production App prototype).
export const PLANTS = {
  A: { id: 'A', name: 'Plant A · Resin', short: 'Plant A', makes: 'Resin manufacturing', unit: 'kg' },
  B: { id: 'B', name: 'Plant B · Paint', short: 'Plant B', makes: 'Paint manufacturing', unit: 'L' },
};
export const WAREHOUSE = 'Finished Goods Warehouse';

// Pack sizes stated in the ERP deck ("Choose pack and qty").
export const DEALER_PACK_SIZES = ['50ml', '100ml', '200ml', '500ml', '1L', '2L', '4L', '20L'];
// Packaging boxes the warehouse orders (ERP deck, Inventory App: warehouse operations).
export const PACKAGING_BOX_SIZES = ['200ml', '500ml', '1L', '2L', '4L', '20L'];

// Dealer onboarding (ERP deck, Sales App: Create dealer → Review account → Activate access).
export const DEALER_STATUS = ['Created', 'Reviewed', 'Active', 'Access Disabled'];

// Order lifecycle (ERP deck: Dealer App → Sales App → Inventory App → Distribution).
export const ORDER_STATUS = [
  'Placed',            // Submit order — order recorded in ERP
  'On Hold',           // Sales approval: hold
  'Changes Requested', // Sales approval: request changes
  'Rejected',          // Sales approval: reject
  'Approved',          // Sales approval: approve → forward order to Inventory App
  'Reserved',          // Inventory App: reserve stock
  'Packed',            // Inventory App: pick, pack and label
  'Dispatched',        // Dispatch: post stock and order update
  'In Transit',        // Track in transit: record shipment progress
  'Delivered',         // Deliver to destination + record proof
  'Closed',            // Close order: update ERP, Sales App and Dealer App
];

// What the Sales App calls each part of that lifecycle (Sales App prototype).
export const SALES_STATUS = {
  'Pending Approval': ['Placed', 'On Hold', 'Changes Requested'], Approved: ['Approved'], Processing: ['Reserved', 'Packed'],
  Dispatched: ['Dispatched', 'In Transit'], Delivered: ['Delivered', 'Closed'], Rejected: ['Rejected'],
};

// Dealer App prototype payment options.
export const PAYMENT_MODES = ['UPI', 'Dealer credit', 'Bank transfer', 'Cash on delivery'];
// Dealer App prototype: GST shown in the cart.
export const GST_RATE = 0.18;
// Dealer App prototype: dealer credit limit used in the prototype.
export const DEFAULT_DEALER_CREDIT_LIMIT = 300000;

// Delivery destination (ERP deck, Logistics).
export const DELIVERY_DESTINATIONS = ['Dealer', 'Intermediate location'];

// Production requirement (Production App prototype).
export const REQUIREMENT_STATUS = ['New', 'Under Review', 'Batch Created', 'Fulfilled'];
export const REQUIREMENT_SOURCES = ['Inventory App · replenishment order', 'Inventory App · low stock alert', 'Dealer App · dealer orders', 'ERP · sales forecast', 'ERP · Plant B resin demand'];

// Batch card status (Production App prototype).
export const BATCH_STATUS = [
  'Planned', 'Waiting for Materials', 'Ready for Production', 'In Production', 'Quality Testing',
  'Approved', 'Rejected', 'Rework', 'Packing', 'Completed', 'Transferred',
];

// Batch card fields (paper "rpi PRO" batch cards photographed in the plant).
export const BATCH_CARD_SECTIONS = {
  charging: ['Resin', 'Solvent', 'Additive', 'Pigments'],
  letDown: ['Resin', 'Solvent', 'Additive', 'Tinters'],
};
export const BATCH_TIMINGS = ['ATT start date/time', 'ATT stop date/time', 'ATT run time (hrs)', 'Dyno start date/time', 'Dyno stop date/time', 'Dyno run time (hrs)', 'Total hours', 'Previous batch'];

// Quality parameters printed on the paper batch card (paint).
export const QC_PARAMETERS_PAINT = [
  'HG', 'Density', 'Solid %', 'Surface dry & thorough dry', 'Coverage (SQM)', 'Gloss (@60D)',
  'DFT', 'Adhesion', 'Viscosity @ 30', 'Yield (in Ltrs)',
];
// Resin quality parameters (Production App prototype).
export const QC_PARAMETERS_RESIN = ['Viscosity', 'Non-volatile content', 'Acid value', 'Colour'];
export const QC_DECISIONS = ['Approved', 'Rework', 'Rejected'];

// Transfers (ERP deck "Transfer resin between plants"; Production App prototype).
export const TRANSFER_TYPES = {
  A2B: 'Inter-plant resin transfer (Plant A → Plant B)',
  B2W: `Finished goods to warehouse (Plant B → ${WAREHOUSE})`,
};
export const TRANSFER_STATUS = ['Requested', 'In Transit', 'Completed'];

// Material request from Production to Purchase (Production App prototype).
export const MATERIAL_REQUEST_STATUS = ['Sent to Purchase', 'Approved by Purchase', 'PO Raised', 'Received'];

// Purchase order (ERP deck, Procurement: create PO → approval → send to supplier → receive and verify).
// Part Received and Closed Short are from the Purchase App prototype.
export const PO_STATUS = ['Created', 'Approved', 'Sent to Supplier', 'Part Received', 'Received', 'Closed Short', 'Cancelled'];

// Where a purchase order is delivered (Purchase App prototype).
export const DELIVER_TO = { B: 'Plant B (Paint)', A: 'Plant A (Resin)', W: 'Warehouse (Boxes)' };
// Packing boxes in the rate list, and the warehouse box size each one adds to. The warehouse does not count the other two sizes.
export const BOX_SIZES_BY_MATERIAL = {
  '50/100 ml Packing Box / Sleeve': null, '200 ml Packing Box / Sleeve': '200ml', '500 ml Packing Box / Sleeve': '500ml', '1 L Packing Box / Sleeve': '1L',
  '2 L Packing Box / Sleeve': '2L', '4 L/5 L Packing Box / Sleeve': '4L', '10 L Packing Box / Sleeve': null, '20 L Packing Box / Sleeve': '20L',
};

// Dealer rewards (ERP deck: services or gifts, never cash).
export const REWARD_TYPES = ['gift', 'voucher', 'trip', 'service'];
// Sales App prototype: "1 point for every ₹100 of a delivered order, before GST" (marked Proposed there, see OPEN_DECISIONS).
export const RUPEES_PER_REWARD_POINT = 100;
export const REWARD_CLAIM_STATUS = ['Requested', 'Approved', 'Rejected', 'Delivered'];

// Every item the documents mark "To confirm" / "Confirm with client" / "remains open".
export const OPEN_DECISIONS = [
  { area: 'Procurement', source: 'ERP deck · slide 05', question: 'Who approves POs? How are orders sent, partial deliveries and supplier payments handled?' },
  { area: 'Production (Plant A)', source: 'ERP deck · slide 06', question: 'Plant A resin role remains an assumption; confirm formula version, material issue timing and actual approval permissions.' },
  { area: 'Procurement', source: 'Purchase requirements', question: 'How much should a low-stock alert ask for? Until confirmed it asks for twice the reorder level.' },
  { area: 'Inter-plant transfer', source: 'ERP deck · slide 07', question: 'Confirm resin transfer between plants and who issues, transports and acknowledges each transfer.' },
  { area: 'Production (Plant B)', source: 'ERP deck · slide 08', question: 'Confirm batch fields and approval authority.' },
  { area: 'Inventory', source: 'ERP deck · slide 09', question: 'Reorder levels, order quantities, adjustments and reservation timing remain configurable.' },
  { area: 'Dealer App', source: 'ERP deck · slide 10', question: 'Dealer pricing, minimum quantity, payment terms, cancellation and returns.' },
  { area: 'Sales App', source: 'ERP deck · slide 11', question: 'Confirm specific sales staff permissions, onboarding fields, order editing and payment checks.' },
  { area: 'Warehouse', source: 'ERP deck · slide 12', question: 'Partial fulfillment policy remains open.' },
  { area: 'Distribution', source: 'ERP deck · slide 13', question: 'Internal or third-party transport, tracking method, proof of delivery, split shipments and returns.' },
  { area: 'Rewards', source: 'ERP deck · slide 14', question: 'Confirm eligibility, calculation, expiry, claim process and returns reversal.' },
  { area: 'Rewards', source: 'Sales App prototype', question: 'Confirm the proposed points rule: 1 point for every ₹100 of a delivered order, before GST.' },
  { area: 'Rewards', source: 'Dealer App and Sales App prototypes', question: 'Confirm the levels. The Dealer App has Bronze, Gold (₹2,00,000) and Platinum (₹7,50,000) with gifts for each; the Sales App has Bronze, Silver (2,000 points) and Gold (5,000 points) without gifts. The panel uses the Dealer App levels.' },
  { area: 'Rewards', source: 'Dealer App prototype', question: 'Its file also holds coin rules (1, 1.5 or 2 coins per ₹100 and big-order bonuses) that the app does not use. Confirm they are dropped: the ERP deck says rewards are gifts or services, never cash.' },
  { area: 'Sales App', source: 'Sales App prototype', question: 'Confirm that the Sales Office may create orders for dealers and change the price-list price, who may add and edit dealers, and the payment terms offered.' },
  { area: 'Central ERP', source: 'ERP deck · slide 15', question: 'Role-based action permissions, audit logs and accounting integration; exact approval roles remain to be finalized.' },
  { area: 'Order fulfilment', source: 'ERP deck · slide 16', question: 'Partial dispatch versus holding the order depends on the agreed fulfillment policy.' },
  { area: 'Technical architecture', source: 'ERP deck · slide 17', question: 'Production App is mobile; other app platforms and accounting integration remain to be finalized.' },
  { area: 'Sales App', source: 'ERP deck · slide 03', question: 'Specific Sales App approval permissions are to be confirmed.' },
  { area: 'Warehouse stock', source: 'Process flow PDF · transcription note', question: 'The meaning of the “10% stock” and “90% stock / large stock” notes should be validated with the business team.' },
  { area: 'Dealer data', source: 'DRONA Sales Analysis FY 23-26', question: 'Some dealers have a salesperson name in the State column; the correct state is needed.' },
];
