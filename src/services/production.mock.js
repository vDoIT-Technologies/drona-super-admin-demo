// Stand-in for the production API: sample data from the Production App prototype, kept in this browser.
// Same function names, arguments and results as the live version in production.js.
import { addDays, today } from '../components/production-utils.js';

const KEY = 'drona.production.sample.v1';
const RUN_FLOW = ['Scheduled', 'In Progress', 'Packed', 'Dispatched to Warehouse', 'Reached Warehouse'];

const META = {
  plant: 'Plant B',
  categories: [
    { code: 'ENM', name: 'Synthetic Enamel' }, { code: 'IND', name: 'Stoving Industrial Finish' }, { code: 'NC', name: 'N.C. Automotive Finish' },
    { code: 'PU', name: 'PU Coating' }, { code: 'FD', name: 'Fast Drying Finish' }, { code: 'SOL', name: 'Solvent / Thinner' },
  ],
  operators: ['Ratiram', 'Santosh', 'Abhishek (Plant Head)', 'Amit Yadav', 'Mohit Sharma', 'Rakesh Saini'],
  runStatuses: RUN_FLOW,
  containers: [
    { id: '50ml', label: '50 ml', litres: 0.05 }, { id: '100ml', label: '100 ml', litres: 0.1 }, { id: '200ml', label: '200 ml', litres: 0.2 }, { id: '500ml', label: '500 ml', litres: 0.5 },
    { id: '1L', label: '1 L', litres: 1 }, { id: '2L', label: '2 L', litres: 2 }, { id: '4L', label: '4 L', litres: 4 }, { id: '5L', label: '5 L', litres: 5 }, { id: '10L', label: '10 L', litres: 10 }, { id: '20L', label: '20 L', litres: 20 },
  ],
  sources: [
    { name: 'Plant A', label: 'Plant A', share: 60, supplies: 'Resins (718, MF, SOYA)' },
    { name: 'Direct Supplier', label: 'Suppliers', share: 40, supplies: 'Solvents, pigments, add.' },
  ],
};

function seed() {
  const now = today();
  return {
  materials:[
   {id:'RM-718',name:'S-718 Short/Long Alkyd Resin (718)',group:'Resin',source:'Plant A',stock:2450,min:1200,uom:'kg',loc:'R-01'},
   {id:'RM-MP11',name:'MP11 Resin',group:'Resin',source:'Plant A',stock:680,min:400,uom:'kg',loc:'R-02'},
   {id:'RM-SOYA',name:'Short SOYA Resin',group:'Resin',source:'Plant A',stock:1240,min:600,uom:'kg',loc:'R-03'},
   {id:'RM-MF',name:'MF Micro (DRONA MF Resin)',group:'Resin',source:'Plant A',stock:340,min:450,uom:'kg',loc:'R-04'},
   {id:'RM-MTO',name:'M.T.O (Mineral Turpentine Oil)',group:'Solvent',source:'Direct Supplier',stock:1580,min:800,uom:'Ltr',loc:'S-01'},
   {id:'RM-XYL',name:'Xylene (XYL)',group:'Solvent',source:'Direct Supplier',stock:920,min:500,uom:'Kg',loc:'S-02'},
   {id:'RM-NBA',name:'NBA (n-Butanol)',group:'Solvent',source:'Direct Supplier',stock:410,min:250,uom:'Kg',loc:'S-03'},
   {id:'RM-QAA',name:'QAA / DAA Solvent',group:'Solvent',source:'Direct Supplier',stock:190,min:150,uom:'Kg',loc:'S-04'},
   {id:'RM-810',name:'810 Solvent',group:'Solvent',source:'Direct Supplier',stock:220,min:120,uom:'Kg',loc:'S-05'},
   {id:'RM-BENT',name:'Bentone (BENTEC P2 SOLID)',group:'Additive',source:'Direct Supplier',stock:18,min:35,uom:'Kg',loc:'A-01'},
   {id:'RM-LEAD',name:'Lead Drier',group:'Additive',source:'Direct Supplier',stock:95,min:50,uom:'Kg',loc:'A-02'},
   {id:'RM-COB',name:'Cobalt Drier (Cob)',group:'Additive',source:'Direct Supplier',stock:64,min:40,uom:'Kg',loc:'A-03'},
   {id:'RM-MAG',name:'Manganese Drier (Mag)',group:'Additive',source:'Direct Supplier',stock:58,min:40,uom:'Kg',loc:'A-04'},
   {id:'RM-RANK',name:'Rank Additive',group:'Additive',source:'Direct Supplier',stock:45,min:30,uom:'Kg',loc:'A-05'},
   {id:'RM-POIL',name:'P. Oil',group:'Additive',source:'Direct Supplier',stock:82,min:40,uom:'Kg',loc:'A-06'},
   {id:'RM-TT',name:'T.T. (Titanium / Tinter Base)',group:'Pigments',source:'Direct Supplier',stock:520,min:300,uom:'Kg',loc:'P-01'},
   {id:'RM-WBB',name:'WHITE - Beta Blue (Bag)',group:'Pigments',source:'Direct Supplier',stock:145,min:100,uom:'Kg',loc:'P-02'},
   {id:'RM-RED',name:'2963 Signal Red Pigment',group:'Pigments',source:'Direct Supplier',stock:62,min:100,uom:'Kg',loc:'P-03'},
  ],
  cards:[
   {
    id:'B-ENM-0001',cat:'ENM',shade:'Real PHIROZA',batchQty:2200,unit:'Ltr',
    prodDate:'2026-10-31',operator:'Ratiram',remarks:'OK',status:'Final',
    swatch:'#1e90b8',approvedAt:'2026-10-31',approvedBy:'Abhishek',
    charging:[
     {group:'Resin',sku:'RM-718',material:'718 (188 Kg + 188 Kg)',qty:376,uom:'Kg'},
     {group:'Solvent',sku:'RM-MTO',material:'M.T.O (120 Ltr + 180 Ltr)',qty:300,uom:'Ltr'},
     {group:'Solvent',sku:'RM-810',material:'810',qty:10,uom:'Kg'},
     {group:'Additive',sku:'RM-BENT',material:'Bentone',qty:20,uom:'Kg'},
     {group:'Additive',sku:'RM-TT',material:'T.T.',qty:103,uom:'Kg'},
     {group:'Pigments',sku:'RM-WBB',material:'WHITE - Beta Blue (Bag)',qty:57,uom:'Kg'},
    ],
    letDown:[
     {group:'Resin',sku:'RM-718',material:'718',qty:832,uom:'Kg'},
     {group:'Resin',sku:'RM-MP11',material:'MP11',qty:188,uom:'Kg'},
     {group:'Solvent',sku:'RM-MTO',material:'M.T.O',qty:70,uom:'Kg'},
     {group:'Additive',sku:'RM-LEAD',material:'Lead',qty:24,uom:'Kg'},
     {group:'Additive',sku:'RM-COB',material:'Cob',qty:15,uom:'Kg'},
     {group:'Additive',sku:'RM-MAG',material:'Mag',qty:15,uom:'Kg'},
     {group:'Additive',sku:'RM-RANK',material:'Rank',qty:10,uom:'Kg'},
     {group:'Additive',sku:'RM-POIL',material:'P. Oil',qty:23,uom:'Kg'},
     {group:'Additive',sku:'',material:'Mix (xxx)',qty:0,uom:''},
     {group:'Tinters',sku:'RM-TT',material:'T.T.',qty:12,uom:'Kg'},
    ],
    total:2260,
    params:{hg:'',density:'0.94',solid:'52%',dry:'35 min / Over Night',coverage:'',gloss:'90',dft:'30',adhesion:'',visc:'300',yield:''},
    timings:{attStart:'3:00 PM 26/10/26',attStop:'',attHrs:'',dynoStart:'12:30 AM 29/10/26',dynoStop:'12:30 PM 30/10/26 (2nd: 1:00 PM 30/10 → 2:00 AM 31/10/26)',dynoHrs:'',totalHrs:'',prevBatch:''},
    revisions:[
     {at:'31 Oct 2026',by:'Ratiram',note:'Digitized directly from physical RPI Pro Batch Card (marked OK).'},
     {at:'31 Oct 2026',by:'Abhishek',note:'Approved & locked as FINAL reference card B-ENM-0001.'}
    ]
   },
   {
    id:'B-IND-0001',cat:'IND',shade:'Real Stoving Top Clear',batchQty:800,unit:'Ltr',
    prodDate:'2026-10-31',operator:'Santosh',remarks:'Stoving clear formula',status:'Final',
    swatch:'#dbe8f4',approvedAt:'2026-10-31',approvedBy:'Abhishek',
    charging:[],
    letDown:[
     {group:'Resin',sku:'RM-SOYA',material:'Short SOYA',qty:430,uom:'Kg'},
     {group:'Resin',sku:'RM-MF',material:'MF Micro',qty:217,uom:'Kg'},
     {group:'Solvent',sku:'RM-NBA',material:'NBA',qty:57,uom:'Kg'},
     {group:'Solvent',sku:'RM-QAA',material:'QAA',qty:41,uom:'Kg'},
     {group:'Additive',sku:'RM-XYL',material:'Xylene',qty:54,uom:'Kg'},
    ],
    total:799,
    params:{hg:'',density:'1.01',solid:'50%',dry:'Stove 120°C for 30 min',coverage:'',gloss:'—',dft:'—',adhesion:'',visc:'40',yield:''},
    timings:{attStart:'',attStop:'',attHrs:'',dynoStart:'',dynoStop:'',dynoHrs:'',totalHrs:'',prevBatch:''},
    revisions:[
     {at:'31 Oct 2026',by:'Santosh',note:'Digitized directly from physical RPI Pro Batch Card (Let-Down only, no Charging).'},
     {at:'31 Oct 2026',by:'Abhishek',note:'Approved & locked as FINAL reference card B-IND-0001.'}
    ]
   },
   {
    id:'B-ENM-0002',cat:'ENM',shade:'NICE Signal Red',batchQty:1000,unit:'Ltr',
    prodDate:'2026-11-18',operator:'Amit Yadav',remarks:'OK',status:'Final',
    swatch:'#c8231e',approvedAt:'2026-11-19',approvedBy:'Abhishek',
    charging:[
     {group:'Resin',sku:'RM-718',material:'718',qty:240,uom:'Kg'},
     {group:'Solvent',sku:'RM-MTO',material:'M.T.O',qty:120,uom:'Ltr'},
     {group:'Additive',sku:'RM-BENT',material:'Bentone',qty:14,uom:'Kg'},
     {group:'Pigments',sku:'RM-RED',material:'2963 Signal Red',qty:75,uom:'Kg'},
    ],
    letDown:[
     {group:'Resin',sku:'RM-718',material:'718',qty:300,uom:'Kg'},
     {group:'Solvent',sku:'RM-XYL',material:'Xylene',qty:175,uom:'Kg'},
     {group:'Solvent',sku:'RM-MTO',material:'M.T.O',qty:60,uom:'Kg'},
     {group:'Additive',sku:'RM-LEAD',material:'Lead',qty:8,uom:'Kg'},
     {group:'Additive',sku:'RM-COB',material:'Cob',qty:4,uom:'Kg'},
     {group:'Tinters',sku:'RM-RED',material:'Red Tinter',qty:4,uom:'Kg'},
    ],
    total:1000,
    params:{hg:'7.5',density:'1.08',solid:'54%',dry:'24 min / Over Night',coverage:'12',gloss:'90',dft:'28',adhesion:'Pass',visc:'72',yield:'980'},
    timings:{attStart:'10:00 AM 17/11/26',attStop:'4:00 PM 17/11/26',attHrs:'6',dynoStart:'9:00 AM 18/11/26',dynoStop:'3:00 PM 18/11/26',dynoHrs:'6',totalHrs:'12',prevBatch:''},
    revisions:[{at:'19 Nov 2026',by:'Abhishek',note:'Approved & locked as FINAL.'}]
   },
   {
    id:'B-ENM-0003',cat:'ENM',shade:'Real Ivory White (Lab Trial)',batchQty:4,unit:'Ltr',
    prodDate:now,operator:'Abhishek (Plant Head)',remarks:'Testing lower Bentone qty for smoother brushing',status:'In Progress',
    swatch:'#f4ecd8',approvedAt:null,approvedBy:null,
    charging:[
     {group:'Resin',sku:'RM-718',material:'718',qty:0.9,uom:'Kg'},
     {group:'Solvent',sku:'RM-MTO',material:'M.T.O',qty:0.5,uom:'Ltr'},
     {group:'Additive',sku:'RM-BENT',material:'Bentone',qty:0.06,uom:'Kg'},
     {group:'Pigments',sku:'RM-TT',material:'T.T.',qty:0.95,uom:'Kg'},
    ],
    letDown:[
     {group:'Resin',sku:'RM-718',material:'718',qty:1.0,uom:'Kg'},
     {group:'Solvent',sku:'RM-XYL',material:'Xylene',qty:0.45,uom:'Kg'},
     {group:'Additive',sku:'RM-COB',material:'Cob',qty:0.04,uom:'Kg'},
     {group:'Tinters',sku:'',material:'Yellow Oxide Tint',qty:0.02,uom:'Kg'},
    ],
    total:3.92,
    params:{hg:'7.5',density:'1.18',solid:'53%',dry:'25 min',coverage:'',gloss:'93',dft:'30',adhesion:'',visc:'76',yield:''},
    timings:{attStart:'',attStop:'',attHrs:'',dynoStart:'',dynoStop:'',dynoHrs:'',totalHrs:'',prevBatch:'B-ENM-0001'},
    revisions:[
     {at:'20 Dec 2026 · 11:00',by:'Abhishek (Plant Head)',note:'Lab trial v1 created — Bentone = 0.08 Kg (equivalent to 20 Kg per 1000 L).'},
     {at:'21 Dec 2026 · 16:30',by:'Abhishek (Plant Head)',note:'Trial v2: changed Bentone from 0.08 → 0.06 Kg (20 → 18 Kg eq.). Still editable until final approval.'}
    ]
   },
   {
    id:'B-IND-0002',cat:'IND',shade:'Real Stoving Grey Primer (Lab Trial)',batchQty:10,unit:'Ltr',
    prodDate:now,operator:'Santosh',remarks:'Testing baking adhesion at 120°C',status:'In Progress',
    swatch:'#7d8590',approvedAt:null,approvedBy:null,
    charging:[
     {group:'Resin',sku:'RM-SOYA',material:'Short SOYA',qty:2.1,uom:'Kg'},
     {group:'Pigments',sku:'RM-TT',material:'T.T.',qty:1.5,uom:'Kg'},
    ],
    letDown:[
     {group:'Resin',sku:'RM-MF',material:'MF Micro',qty:1.2,uom:'Kg'},
     {group:'Solvent',sku:'RM-NBA',material:'NBA',qty:0.7,uom:'Kg'},
     {group:'Solvent',sku:'RM-XYL',material:'Xylene',qty:1.8,uom:'Kg'},
    ],
    total:7.3,
    params:{hg:'7.0',density:'1.22',solid:'51%',dry:'Stove 120°C for 30 min',coverage:'',gloss:'',dft:'35',adhesion:'Testing',visc:'45',yield:''},
    timings:{attStart:'',attStop:'',attHrs:'',dynoStart:'',dynoStop:'',dynoHrs:'',totalHrs:'',prevBatch:'B-IND-0001'},
    revisions:[{at:'22 Dec 2026 · 10:15',by:'Santosh',note:'Initial 10 L stoving primer trial drafted.'}]
   },
  ],
  runs:[
   {id:'PR-001',cardId:'B-ENM-0001',shade:'Real PHIROZA',qty:2200,date:addDays(now, -2),operator:'Ratiram',status:'Dispatched to Warehouse',packs:{'1L':600,'4L':250,'20L':30},vehicle:'RJ14 GD 4521',note:'Loaded for Main Warehouse'},
   {id:'PR-002',cardId:'B-IND-0001',shade:'Real Stoving Top Clear',qty:800,date:addDays(now, -1),operator:'Santosh',status:'Dispatched to Warehouse',packs:{'1L':200,'4L':100,'20L':10},vehicle:'RJ14 GE 6034',note:'Sent to Warehouse'},
   {id:'PR-003',cardId:'B-ENM-0002',shade:'NICE Signal Red',qty:1000,date:now,operator:'Amit Yadav',status:'Packed',packs:{'200ml':500,'500ml':400,'1L':300,'4L':100},vehicle:'',note:''},
   {id:'PR-004',cardId:'B-ENM-0001',shade:'Real PHIROZA',qty:1100,date:now,operator:'Ratiram',status:'In Progress',packs:{},vehicle:'',note:''},
   {id:'PR-005',cardId:'B-IND-0001',shade:'Real Stoving Top Clear',qty:800,date:addDays(now, 1),operator:'Santosh',status:'Scheduled',packs:{},vehicle:'',note:''},
   {id:'PR-006',cardId:'B-ENM-0002',shade:'NICE Signal Red',qty:500,date:addDays(now, 2),operator:'Mohit Sharma',status:'Scheduled',packs:{},vehicle:'',note:''},
  ],
  inward:[
   {id:'INW-312',source:'Plant A',ref:'PA-DISP-089',supplier:'Plant A · Resin Manufacturing',date:now,vehicle:'HR55 AK 2231',status:'Arrived at Gate',lines:[{rmId:'RM-718',qty:800},{rmId:'RM-MF',qty:250}]},
   {id:'INW-313',source:'Direct Supplier',ref:'PO-2612-118',supplier:'Shree Pigments Pvt Ltd',date:now,vehicle:'RJ14 GB 7712',status:'Arrived at Gate',lines:[{rmId:'RM-TT',qty:300},{rmId:'RM-RED',qty:100}]},
   {id:'INW-309',source:'Plant A',ref:'PA-DISP-084',supplier:'Plant A · Resin Manufacturing',date:addDays(now, -3),vehicle:'HR55 AK 2231',status:'Received',receivedAt:addDays(now, -3),lines:[{rmId:'RM-SOYA',qty:600}]},
  ],
  requests:[
   {id:'MR-104',source:'Direct Supplier',date:now,status:'Requested',note:'Needed for enamel batches',lines:[{rmId:'RM-BENT',qty:40},{rmId:'RM-RED',qty:100}]},
   {id:'MR-102',source:'Plant A',date:addDays(now, -1),status:'PO Raised',note:'For stoving clear run',lines:[{rmId:'RM-MF',qty:300}]},
  ],
  seq:{ENM:3,IND:2,NC:0,PU:0,FD:0,SOL:0,PR:6}
 };
}

function load() {
  try { return JSON.parse(localStorage.getItem(KEY)) || seed(); } catch { return seed(); }
}
// Every call reads and returns fresh copies, as a server would.
const read = async (pick) => pick(load());
async function change(fn) {
  const db = load();
  const out = fn(db);
  localStorage.setItem(KEY, JSON.stringify(db));
  return structuredClone(out);
}
const find = (rows, id, what) => {
  const row = rows.find((r) => r.id === id);
  if (!row) throw new Error(`${what} ${id} not found`);
  return row;
};
const stamp = () => new Date().toLocaleString('en-IN', { day: '2-digit', month: 'short', year: 'numeric', hour: '2-digit', minute: '2-digit', hourCycle: 'h23' });
const cardId = (cat, n) => `B-${cat}-${String(n).padStart(4, '0')}`;
const withNames = (db, doc) => ({ ...doc, lines: doc.lines.map((l) => { const m = db.materials.find((x) => x.id === l.rmId); return { ...l, name: m?.name || l.rmId, uom: m?.uom || '' }; }) });

const lock = (card, by) => Object.assign(card, { status: 'Final', approvedAt: today(), approvedBy: by });
function cleanCard(d) {
  if (!d.shade?.trim()) throw new Error('Enter the shade name');
  if (!(Number(d.batchQty) > 0)) throw new Error('Enter the batch quantity');
  const rows = (list) => list.filter((r) => r.material.trim()).map((r) => {
    const qty = Number(r.qty) || 0;
    if (qty < 0) throw new Error(`Quantity of ${r.material} cannot be negative`);
    return { ...r, qty };
  });
  const charging = rows(d.charging); const letDown = rows(d.letDown);
  if (!charging.length && !letDown.length) throw new Error('Add at least one material');
  const total = Math.round([...charging, ...letDown].reduce((a, r) => a + r.qty, 0) * 100) / 100;
  const { cat, unit, prodDate, operator, remarks, swatch, params, timings } = d;
  return { cat, unit, prodDate, operator, remarks, swatch, params, timings, shade: d.shade.trim(), batchQty: Number(d.batchQty), charging, letDown, total };
}
function cleanPacks(packs) {
  return Object.fromEntries(Object.entries(packs || {}).map(([k, v]) => [k, Math.max(0, Math.floor(Number(v)) || 0)]).filter(([, v]) => v));
}

export const meta = () => read((db) => ({ ...META, nextCardIds: Object.fromEntries(META.categories.map((c) => [c.code, cardId(c.code, (db.seq[c.code] || 0) + 1)])) }));

export const listCards = () => read((db) => db.cards);
export const getCard = (id) => read((db) => find(db.cards, id, 'Batch card'));
export const createCard = (draft, { final, by }) => change((db) => {
  const values = cleanCard(draft);
  db.seq[values.cat] = (db.seq[values.cat] || 0) + 1;
  const card = { ...values, id: cardId(values.cat, db.seq[values.cat]), status: 'In Progress', approvedAt: null, approvedBy: null, revisions: [{ at: stamp(), by, note: final ? 'Created and marked Final.' : 'Created as an editable In Progress card.' }] };
  if (final) lock(card, by);
  db.cards.unshift(card);
  return card;
});
export const updateCard = (id, draft, { final, by }) => change((db) => {
  const card = find(db.cards, id, 'Batch card');
  if (card.status === 'Final') throw new Error(`${id} is Final and cannot be changed`);
  Object.assign(card, cleanCard({ ...draft, cat: card.cat }));
  card.revisions.push({ at: stamp(), by, note: final ? 'Updated and marked Final (locked).' : 'Updated trial quantities.' });
  if (final) lock(card, by);
  return card;
});
export const approveCard = (id, { by }) => change((db) => {
  const card = find(db.cards, id, 'Batch card');
  if (card.status === 'Final') throw new Error(`${id} is already Final`);
  card.revisions.push({ at: stamp(), by, note: 'Approved and locked as the Final reference card.' });
  return lock(card, by);
});

export const listRuns = () => read((db) => db.runs);
export const getRun = (id) => read((db) => find(db.runs, id, 'Production run'));
export const createRun = ({ cardId: ref, qty, date, operator }) => change((db) => {
  const card = find(db.cards, ref, 'Batch card');
  if (card.status !== 'Final') throw new Error('Only a Final batch card can be produced');
  if (!(Number(qty) > 0)) throw new Error('Enter the quantity');
  if (!date) throw new Error('Choose the planned date');
  db.seq.PR += 1;
  const run = { id: `PR-${String(db.seq.PR).padStart(3, '0')}`, cardId: card.id, shade: card.shade, qty: Number(qty), date, operator, status: 'Scheduled', packs: {}, vehicle: '', note: '' };
  db.runs.unshift(run);
  return run;
});
export const saveRunPacks = (id, packs) => change((db) => {
  const run = find(db.runs, id, 'Production run');
  if (!['In Progress', 'Packed'].includes(run.status)) throw new Error(`Containers cannot be changed: ${id} is ${run.status}`);
  run.packs = cleanPacks(packs);
  return run;
});
export const setRunStatus = (id, status) => change((db) => {
  const run = find(db.runs, id, 'Production run');
  if (RUN_FLOW.indexOf(status) !== RUN_FLOW.indexOf(run.status) + 1) throw new Error(`${id} cannot go from ${run.status} to ${status}`);
  if (status === 'Packed' && !Object.keys(run.packs).length) throw new Error('Enter the containers filled first');
  run.status = status;
  return run;
});

export const listMaterials = () => read((db) => db.materials);
export const fixCount = (id, qty) => change((db) => {
  if (qty === '' || !(Number(qty) >= 0)) throw new Error('Enter the counted quantity');
  return Object.assign(find(db.materials, id, 'Material'), { stock: Number(qty) });
});
export const listInward = () => read((db) => db.inward.map((x) => withNames(db, x)));
export const receiveInward = (id) => change((db) => {
  const doc = find(db.inward, id, 'Inward');
  if (doc.status !== 'Arrived at Gate') throw new Error(`${id} is already ${doc.status}`);
  Object.assign(doc, { status: 'Received', receivedAt: today() });
  for (const l of doc.lines) find(db.materials, l.rmId, 'Material').stock += l.qty;
  return doc;
});
export const listRequests = () => read((db) => db.requests.map((x) => withNames(db, x)));

export const resetSample = async () => localStorage.removeItem(KEY);
