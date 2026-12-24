import { useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { api, downloadCsv, qs } from '../api.js';
import { Async, Button, Card, Field, Modal, Note, PageHeader, SearchInput, Tabs, Table, ToConfirm, useAction, useAsync } from '../components/ui.jsx';
import { dateTime, number } from '../format.js';
import { Picker } from './NewOrder.jsx';

export default function Inventory() {
  const [params, setParams] = useSearchParams();
  const tab = params.get('tab') || 'fg';
  return (
    <>
      <PageHeader title="Stock" subtitle="Inventory App: finished goods in the Finished Goods Warehouse (from Plant B only — no resin or raw materials), packaging boxes, and raw materials at each plant." />
      <Tabs value={tab} onChange={(v) => setParams({ tab: v })} tabs={[
        { value: 'fg', label: 'Finished goods' }, { value: 'boxes', label: 'Packaging boxes' }, { value: 'raw', label: 'Raw materials at plants' }, { value: 'moves', label: 'Stock movements' },
      ]} />
      {tab === 'fg' && <FinishedGoods />}
      {tab === 'boxes' && <Boxes />}
      {tab === 'raw' && <RawStock />}
      {tab === 'moves' && <Movements />}
    </>
  );
}

function FinishedGoods() {
  const [q, setQ] = useState('');
  const [low, setLow] = useState(false);
  const state = useAsync(() => api.get(`/inventory/stock${qs({ q, belowThreshold: low ? '1' : '' })}`), [q, low]);
  const [modal, setModal] = useState(null);
  const done = () => { setModal(null); state.reload(); };
  return (
    <>
      <div className="toolbar">
        <SearchInput value={q} onChange={setQ} placeholder="Search item code, shade, brand" />
        <label className="row gap-sm"><input type="checkbox" checked={low} onChange={(e) => setLow(e.target.checked)} /> At or below reorder level</label>
        <span className="grow" />
        <Button onClick={() => downloadCsv('/inventory/stock', 'finished-goods-stock.csv')}>Export CSV</Button>
        <Button onClick={() => setModal({ kind: 'threshold' })}>Set reorder level</Button>
        <Button variant="primary" onClick={() => setModal({ kind: 'adjust' })}>Adjust stock</Button>
      </div>
      <Card pad={false}>
        <Async state={state}>{(d) => (
          <Table list rows={d.rows} rowKey={(r) => `${r.item_code}|${r.shade}|${r.pack_size}`} empty="No finished goods in the warehouse yet"
            columns={[
              { label: 'SKU', sort: 'item_code', render: (r) => <><strong>{r.item_code}</strong> · {r.brand} {r.range_title}<div className="muted small">{r.shade || 'No shade'}</div></> },
              { key: 'pack_size', label: 'Pack size' },
              { label: 'Batches', render: (r) => r.lots.map((l) => <div key={l.id} className="small">{l.batch_id ? <Link to={`/batches/${l.batch_id}`}>{l.batch_id}</Link> : 'Adjustment'} · {l.qty}{l.reserved ? ` (${l.reserved} reserved)` : ''}</div>) },
              { key: 'qty', label: 'In stock', align: 'right' },
              { key: 'reserved', label: 'Reserved', align: 'right' },
              { label: 'Available', sort: 'available', align: 'right', render: (r) => <strong className={r.belowThreshold ? 'red-text' : ''}>{r.available}</strong> },
              { label: 'Reorder level', sort: 'reorder_level', align: 'right', render: (r) => r.reorder_level ?? '—' },
              { label: '', render: (r) => (r.openRequirement
                ? <Link to="/requirements" className="small">{r.openRequirement.id} · {r.openRequirement.status}</Link>
                : <Button size="sm" onClick={() => setModal({ kind: 'replenish', row: r })}>Request from Plant B</Button>) },
            ]} />
        )}</Async>
      </Card>
      <p className="muted small" style={{ marginTop: 10 }}>Reorder levels, order quantities, adjustments and reservation timing are configurable. <ToConfirm>Values to confirm with client</ToConfirm></p>
      {modal?.kind === 'adjust' && <SkuModal title="Adjust finished goods" withDelta onClose={() => setModal(null)} onSave={(b) => api.post('/inventory/adjust', b)} onDone={done} />}
      {modal?.kind === 'threshold' && <SkuModal title="Set reorder level" withLevel onClose={() => setModal(null)} onSave={(b) => api.put('/inventory/thresholds', b)} onDone={done} />}
      {modal?.kind === 'replenish' && <ReplenishModal row={modal.row} onClose={() => setModal(null)} onDone={done} />}
    </>
  );
}

// Choose item + shade + pack size, then a quantity change or a reorder level.
function SkuModal({ title, withDelta, withLevel, onSave, onDone, onClose }) {
  const [item, setItem] = useState(null);
  const [shade, setShade] = useState('');
  const [packSize, setPackSize] = useState('');
  const [delta, setDelta] = useState('');
  const [reason, setReason] = useState('');
  const [level, setLevel] = useState('');
  const [run, busy] = useAction();
  const save = async () => {
    const body = { itemCode: item.code, shade, packSize, ...(withDelta ? { delta: Number(delta), reason } : {}), ...(withLevel ? { reorderLevel: Number(level) } : {}) };
    if (await run(() => onSave(body), 'Saved')) onDone();
  };
  const ok = item && packSize && (withDelta ? Number(delta) && reason.trim() : level !== '');
  return (
    <Modal title={title} onClose={onClose} footer={<><Button onClick={onClose}>Cancel</Button><Button variant="primary" loading={busy} disabled={!ok} onClick={save}>Save</Button></>}>
      <div className="stack">
        {item ? <div className="row gap"><strong className="grow">{item.code} · {item.brand} {item.range_title}</strong><Button size="sm" onClick={() => setItem(null)}>Change</Button></div>
          : <Field label="Product"><Picker placeholder="Search item code or brand" load={(q) => api.get(`/catalogue/items${qs({ q })}`)} render={(i) => <><strong>{i.code}</strong> · {i.brand} {i.range_title}</>} onPick={(i) => { setItem(i); setShade(i.shades[0] || ''); setPackSize(i.packs[0]?.size || ''); }} /></Field>}
        {item && <>
          <Field label="Shade"><input className="input" list="sku-shades" value={shade} onChange={(e) => setShade(e.target.value)} /><datalist id="sku-shades">{item.shades.map((s) => <option key={s} value={s} />)}</datalist></Field>
          <Field label="Pack size"><select className="input" value={packSize} onChange={(e) => setPackSize(e.target.value)}>{item.packs.map((p) => <option key={p.size}>{p.size}</option>)}</select></Field>
        </>}
        {withDelta && <>
          <Field label="Packs to add (+) or remove (−)"><input className="input" type="number" value={delta} onChange={(e) => setDelta(e.target.value)} /></Field>
          <Field label="Reason" hint="e.g. opening stock, count correction, damaged"><input className="input" value={reason} onChange={(e) => setReason(e.target.value)} /></Field>
        </>}
        {withLevel && <Field label="Reorder level (packs)" hint="An alert shows when available stock reaches this level"><input className="input" type="number" min="0" value={level} onChange={(e) => setLevel(e.target.value)} /></Field>}
      </div>
    </Modal>
  );
}

function ReplenishModal({ row, onClose, onDone }) {
  const [qty, setQty] = useState('');
  const [dueDate, setDueDate] = useState('');
  const [run, busy] = useAction();
  const save = async () => {
    if (await run(() => api.post('/inventory/replenish', { itemCode: row.item_code, shade: row.shade, packSize: row.pack_size, qty: Number(qty), dueDate: dueDate || undefined }), 'Request sent to Plant B')) onDone();
  };
  return (
    <Modal title="Request finished goods from Plant B" onClose={onClose} footer={<><Button onClick={onClose}>Cancel</Button><Button variant="primary" loading={busy} disabled={!(Number(qty) > 0)} onClick={save}>Send request</Button></>}>
      <div className="stack">
        <p><strong>{row.item_code} {row.shade}</strong> · {row.pack_size} — {row.available} available</p>
        <Field label="Packs needed"><input className="input" type="number" min="1" value={qty} onChange={(e) => setQty(e.target.value)} autoFocus /></Field>
        <Field label="Needed by (optional)"><input className="input" type="date" value={dueDate} onChange={(e) => setDueDate(e.target.value)} /></Field>
      </div>
    </Modal>
  );
}

function Boxes() {
  const state = useAsync(() => api.get('/inventory/boxes'), []);
  const [edit, setEdit] = useState(null);
  return (
    <>
      <Note>The warehouse orders packaging boxes for 200ml, 500ml, 1L, 2L, 4L and 20L containers.</Note>
      <Card pad={false} className="" >
        <Async state={state}>{(rows) => (
          <Table sortable rows={rows} rowKey={(r) => r.size} columns={[
            { key: 'size', label: 'Box for' },
            { label: 'In stock', sort: 'qty', align: 'right', render: (r) => <strong className={r.low ? 'red-text' : ''}>{number(r.qty)}</strong> },
            { label: 'Reorder level', sort: 'reorder_level', align: 'right', render: (r) => r.reorder_level ?? '—' },
            { label: '', render: (r) => <div className="row gap-sm"><Button size="sm" onClick={() => setEdit({ kind: 'adjust', row: r })}>Receive / use</Button><Button size="sm" variant="ghost" onClick={() => setEdit({ kind: 'level', row: r })}>Reorder level</Button></div> },
          ]} />
        )}</Async>
      </Card>
      {edit && <BoxModal {...edit} onClose={() => setEdit(null)} onDone={() => { setEdit(null); state.reload(); }} />}
    </>
  );
}

function BoxModal({ kind, row, onClose, onDone }) {
  const [value, setValue] = useState(kind === 'level' ? String(row.reorder_level ?? '') : '');
  const [reason, setReason] = useState('');
  const [run, busy] = useAction();
  const save = async () => {
    const fn = kind === 'level'
      ? () => api.put(`/inventory/boxes/${encodeURIComponent(row.size)}`, { reorderLevel: value })
      : () => api.post(`/inventory/boxes/${encodeURIComponent(row.size)}/adjust`, { delta: Number(value), reason });
    if (await run(fn, 'Saved')) onDone();
  };
  return (
    <Modal title={`${row.size} boxes`} onClose={onClose} footer={<><Button onClick={onClose}>Cancel</Button><Button variant="primary" loading={busy} onClick={save} disabled={kind === 'adjust' && (!Number(value) || !reason.trim())}>Save</Button></>}>
      <div className="stack">
        {kind === 'level'
          ? <Field label="Reorder level" hint="Leave empty for no alert"><input className="input" type="number" min="0" value={value} onChange={(e) => setValue(e.target.value)} /></Field>
          : <>
            <Field label="Boxes received (+) or used (−)"><input className="input" type="number" value={value} onChange={(e) => setValue(e.target.value)} autoFocus /></Field>
            <Field label="Reason"><input className="input" value={reason} onChange={(e) => setReason(e.target.value)} /></Field>
          </>}
      </div>
    </Modal>
  );
}

function RawStock() {
  const [plant, setPlant] = useState('');
  const [q, setQ] = useState('');
  const state = useAsync(() => api.get(`/inventory/raw${qs({ plant, q })}`), [plant, q]);
  const [modal, setModal] = useState(null);
  return (
    <>
      <div className="toolbar">
        <select className="input inline" value={plant} onChange={(e) => setPlant(e.target.value)}><option value="">Both plants</option><option value="A">Plant A · Resin</option><option value="B">Plant B · Paint</option></select>
        <SearchInput value={q} onChange={setQ} placeholder="Search material" />
        <span className="grow" />
        <Button variant="primary" onClick={() => setModal({})}>Adjust raw material stock</Button>
      </div>
      <Card pad={false}>
        <Async state={state}>{(rows) => (
          <Table list rows={rows} rowKey={(r) => `${r.plant}-${r.material_id}`} empty="No raw material stock recorded yet" columns={[
            { label: 'Plant', sort: 'plant', render: (r) => `Plant ${r.plant}` }, { key: 'name', label: 'Material' }, { key: 'category', label: 'Group' },
            { label: 'In stock', sort: 'qty', align: 'right', render: (r) => <strong className={r.low ? 'red-text' : ''}>{number(r.qty)} {r.unit}</strong> },
            { label: 'Reorder level', sort: 'reorder_level', align: 'right', render: (r) => (r.reorder_level == null ? '—' : `${number(r.reorder_level)} ${r.unit}`) },
            { label: '', render: (r) => <Button size="sm" variant="ghost" onClick={() => setModal({ row: r })}>Edit</Button> },
          ]} />
        )}</Async>
      </Card>
      {modal && <RawModal row={modal.row} onClose={() => setModal(null)} onDone={() => { setModal(null); state.reload(); }} />}
    </>
  );
}

function RawModal({ row, onClose, onDone }) {
  const [plant, setPlant] = useState(row?.plant || 'B');
  const [material, setMaterial] = useState(row ? { id: row.material_id, name: row.name, unit: row.unit } : null);
  const [delta, setDelta] = useState('');
  const [reason, setReason] = useState('');
  const [level, setLevel] = useState(row?.reorder_level ?? '');
  const [run, busy] = useAction();
  const save = async () => {
    const ok = await run(async () => {
      if (Number(delta)) await api.post('/inventory/raw/adjust', { plant, materialId: material.id, delta: Number(delta), reason });
      if (String(level) !== String(row?.reorder_level ?? '')) await api.put('/inventory/raw/threshold', { plant, materialId: material.id, reorderLevel: level });
    }, 'Saved');
    if (ok) onDone();
  };
  return (
    <Modal title="Raw material stock" onClose={onClose} footer={<><Button onClick={onClose}>Cancel</Button><Button variant="primary" loading={busy} disabled={!material || (Number(delta) && !reason.trim())} onClick={save}>Save</Button></>}>
      <div className="stack">
        <Field label="Plant"><select className="input" value={plant} disabled={!!row} onChange={(e) => setPlant(e.target.value)}><option value="A">Plant A · Resin</option><option value="B">Plant B · Paint</option></select></Field>
        {material ? <p><strong>{material.name}</strong></p>
          : <Field label="Material"><Picker placeholder="Search the rate list" load={(q) => api.get(`/purchase/materials${qs({ q, plant: 1 })}`).then((d) => d.rows.slice(0, 30))} render={(m) => <>{m.name} <span className="muted small">{m.category}</span></>} onPick={setMaterial} /></Field>}
        <Field label={`Add (+) or remove (−)${material ? ` in ${material.unit}` : ''}`}><input className="input" type="number" value={delta} onChange={(e) => setDelta(e.target.value)} /></Field>
        <Field label="Reason" hint="Needed when changing the quantity"><input className="input" value={reason} onChange={(e) => setReason(e.target.value)} /></Field>
        <Field label="Reorder level" hint="Leave empty for no alert"><input className="input" type="number" min="0" value={level} onChange={(e) => setLevel(e.target.value)} /></Field>
      </div>
    </Modal>
  );
}

function Movements() {
  const state = useAsync(() => api.get('/inventory/movements'), []);
  return (
    <Card pad={false}>
      <Async state={state}>{(rows) => (
        <Table list rows={rows} empty="No stock movements yet" columns={[
          { label: 'When', sort: 'created_at', render: (r) => dateTime(r.created_at) }, { key: 'kind', label: 'Movement' }, { key: 'item', label: 'Item' },
          { key: 'location', label: 'Location' }, { label: 'Qty', sort: 'qty', align: 'right', render: (r) => <span className={r.qty < 0 ? 'red-text' : 'green-text'}>{r.qty > 0 ? '+' : ''}{number(r.qty)} {r.unit}</span> },
          { key: 'ref', label: 'Reference' }, { key: 'note', label: 'Note' }, { key: 'user_name', label: 'By' },
        ]} />
      )}</Async>
    </Card>
  );
}

