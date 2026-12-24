import { useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import { api } from '../api.js';
import { Async, Badge, Button, Card, Empty, Field, KeyValues, Modal, Note, PageHeader, Table, Timeline, useAction, useAsync } from '../components/ui.jsx';
import { date, dateTime, number } from '../format.js';
import { NoteModal } from './OrderDetail.jsx';

const FLOW = ['Planned', 'Waiting for Materials', 'Ready for Production', 'In Production', 'Quality Testing', 'Approved', 'Packing', 'Completed', 'Transferred'];

export default function BatchDetail() {
  const { id } = useParams();
  const state = useAsync(() => api.get(`/production/batches/${id}`), [id]);
  const meta = useAsync(() => api.get('/production/meta'), []);
  return <Async state={state}>{(b) => <Body b={b} meta={meta.data} setBatch={state.setData} reload={state.reload} />}</Async>;
}

function Body({ b, meta, setBatch, reload }) {
  const [run, busy] = useAction();
  const [modal, setModal] = useState(null);
  const act = async (path, body, msg) => {
    const out = await run(() => api.post(`/production/batches/${b.id}/${path}`, body), msg);
    if (out) { if (out.batch) setBatch(out.batch); else setBatch(out); setModal(null); }
  };
  const openMR = b.materialRequests.find((m) => m.status !== 'Received');
  const product = b.product_kind === 'resin' ? b.resin_name : `${b.item_code} ${b.shade} · ${b.brand} ${b.range_title}`;
  const idx = FLOW.indexOf(b.status);

  return (
    <>
      <PageHeader crumbs={[{ label: 'Batch cards', to: '/batches' }, { label: b.id }]} title={`${b.id} · ${product}`}
        subtitle={`${b.plant === 'A' ? 'Plant A · Resin' : 'Plant B · Paint'} · ${number(b.target_qty)} ${b.unit} · operator ${b.operator_name}`}
        actions={<>
          {['Planned', 'Waiting for Materials', 'Ready for Production'].includes(b.status) && <Button loading={busy} onClick={() => act('check-materials', {}, 'Availability checked')}>Check materials</Button>}
          {b.shortages.length > 0 && !openMR && <Button variant="primary" loading={busy} onClick={() => act('request-materials', {}, 'Material request sent to Purchase')}>Request materials from Purchase</Button>}
          {b.status === 'Ready for Production' && <Button variant="primary" loading={busy} onClick={() => act('start', {}, 'Production started')}>Start production</Button>}
          {['In Production', 'Rework'].includes(b.status) && <Button onClick={() => setModal('consumption')}>Record consumption</Button>}
          {b.status === 'In Production' && <Button variant="primary" onClick={() => setModal('complete')}>Complete manufacturing</Button>}
          {b.status === 'Quality Testing' && <Button variant="primary" onClick={() => setModal('qc')}>Record quality test</Button>}
          {b.status === 'Rework' && <Button variant="primary" onClick={() => setModal('rework')}>Rework done · re-test</Button>}
          {['Approved', 'Packing'].includes(b.status) && <Button variant="primary" onClick={() => setModal('pack')}>Record packing</Button>}
          {b.status === 'Packing' && <Button loading={busy} onClick={() => act('complete-packing', {}, 'Packing complete')}>Complete packing</Button>}
          {['Packing', 'Completed'].includes(b.status) && <Button variant="primary" onClick={() => setModal('transfer')}>{b.plant === 'A' ? 'Transfer to Plant B' : 'Send to warehouse'}</Button>}
        </>} />

      <div className="stack">
        <Card>
          <div className="status-flow">
            {FLOW.map((s, i) => <span key={s} className="row gap-sm"><span className={`step${i < idx ? ' done' : ''}${s === b.status ? ' current' : ''}`}>{s}</span>{i < FLOW.length - 1 && <span className="arrow">›</span>}</span>)}
            {['Rework', 'Rejected'].includes(b.status) && <Badge>{b.status}</Badge>}
          </div>
        </Card>
        {b.shortages.length > 0 && !['Quality Testing', 'Approved', 'Packing', 'Completed', 'Transferred', 'Rejected'].includes(b.status) && (
          <Note tone="warn">Materials short at Plant {b.plant}: {b.shortages.map((s) => `${s.name} ${number(s.short)} ${s.unit}`).join(', ')}.
            {openMR && <> Request <Link to="/purchase-requirements">{openMR.id}</Link> is {openMR.status}.</>}</Note>
        )}

        <div className="grid grid-side">
          <div className="stack">
            <Card title="Batch card" actions={<Badge>{b.status}</Badge>}>
              <KeyValues items={[
                ['Shade / product', product], ['Batch qty', `${number(b.target_qty)} ${b.unit}`], ['Production date', date(b.production_date)],
                ['Operator name', b.operator_name], ['Start', date(b.start_date)], ['Expected completion', date(b.expected_date)],
                ['Actual output', b.actual_output == null ? null : `${number(b.actual_output)} ${b.unit}`],
                ['Yield', b.actual_output == null ? null : `${((b.actual_output / b.target_qty) * 100).toFixed(1)}%`],
                ['Requirement', b.requirement_id], ['Remarks', b.remarks], ['Created by', b.created_by_name],
              ]} />
            </Card>
            {['Charging', 'Let-down'].map((stage) => (
              <Card key={stage} title={stage === 'Charging' ? 'Charging' : 'Let-down'} pad={false}>
                <Table rows={b.materials.filter((m) => m.stage === stage)} empty="No materials" columns={[
                  { key: 'section', label: 'Section' }, { key: 'name', label: 'Material' },
                  { label: 'Planned', align: 'right', render: (m) => `${number(m.planned_qty)} ${m.unit}` },
                  { label: 'Actual', align: 'right', render: (m) => (m.actual_qty == null ? '—' : `${number(m.actual_qty)} ${m.unit}`) },
                  { label: `In stock at Plant ${b.plant}`, align: 'right', render: (m) => number(m.in_stock) },
                ]} />
              </Card>
            ))}
            <Card title="Quality checks" pad={false}>
              {b.qcRounds.length === 0 ? <Empty>No quality tests yet</Empty> : (
                <div className="table-wrap">
                  <table className="table">
                    <thead><tr><th>Parameter</th>{b.qcRounds.map((q) => <th key={q.id}>Round {q.round}</th>)}</tr></thead>
                    <tbody>
                      {b.qcParameters.map((p) => <tr key={p}><td>{p}</td>{b.qcRounds.map((q) => <td key={q.id}>{q.results[p] ?? '—'}</td>)}</tr>)}
                      <tr><td><strong>Decision</strong></td>{b.qcRounds.map((q) => <td key={q.id}><Badge>{q.decision}</Badge>{q.note && <div className="small muted">{q.note}</div>}<div className="small muted">{q.tested_by_name} · {dateTime(q.tested_at)}</div></td>)}</tr>
                    </tbody>
                  </table>
                </div>
              )}
            </Card>
          </div>

          <div className="stack">
            <Card title="Timings">
              <KeyValues items={(meta?.timings || []).map((t) => [t, b.timings[t] || null])} />
            </Card>
            <Card title="Packing">
              {b.packs.length === 0 ? <Empty>Not packed yet</Empty> : b.packs.map((p) => (
                <div key={p.pack_size} className="row"><span className="grow">{p.pack_size}</span><strong>{p.count}</strong><span className="muted small" style={{ marginLeft: 8 }}>{p.transferred} sent</span></div>
              ))}
            </Card>
            <Card title="Transfers">
              {b.transfers.length === 0 ? <Empty>No transfers</Empty> : b.transfers.map((t) => (
                <div key={t.id} className="row gap"><Link to="/transfers" className="grow">{t.id}</Link><span>{number(t.qty)} {t.unit}</span><Badge>{t.status}</Badge></div>
              ))}
            </Card>
            <Card title="Activity" actions={<Button size="sm" onClick={() => setModal('note')}>Add note</Button>}><Timeline items={b.events} /></Card>
          </div>
        </div>
      </div>

      {modal === 'note' && <NoteModal title="Add a note" label="Note" busy={busy} onClose={() => setModal(null)} onSave={(note) => act('note', { note }, 'Note added')} />}
      {modal === 'rework' && <NoteModal title="Rework done" label="What was done?" busy={busy} onClose={() => setModal(null)} onSave={(note) => act('rework', { note }, 'Sent for re-test')} />}
      {modal === 'consumption' && <ConsumptionModal b={b} busy={busy} onClose={() => setModal(null)} onSave={(lines) => act('consumption', { lines }, 'Consumption recorded')} />}
      {modal === 'complete' && <CompleteModal b={b} timings={meta?.timings || []} busy={busy} onClose={() => setModal(null)} onSave={(body) => act('complete', body, 'Sent for quality testing')} />}
      {modal === 'qc' && <QcModal b={b} decisions={meta?.qcDecisions || []} busy={busy} onClose={() => setModal(null)} onSave={(body) => act('qc', body, 'Quality result saved')} />}
      {modal === 'pack' && <PackModal b={b} busy={busy} onClose={() => setModal(null)} onSave={(body) => act('pack', body, 'Packing recorded')} />}
      {modal === 'transfer' && <TransferModal b={b} onClose={() => setModal(null)} onDone={() => { setModal(null); reload(); }} />}
    </>
  );
}

function ConsumptionModal({ b, onSave, onClose, busy }) {
  const [vals, setVals] = useState(Object.fromEntries(b.materials.map((m) => [m.id, m.actual_qty ?? m.planned_qty])));
  return (
    <Modal title="Actual material consumption" wide onClose={onClose}
      footer={<><Button onClick={onClose}>Cancel</Button><Button variant="primary" loading={busy} onClick={() => onSave(Object.entries(vals).map(([id, v]) => ({ batchMaterialId: Number(id), actualQty: Number(v) })))}>Save</Button></>}>
      <p className="muted" style={{ marginBottom: 10 }}>Plant {b.plant} raw material stock is reduced by what is recorded here.</p>
      <table className="table line-editor">
        <thead><tr><th>Stage</th><th>Material</th><th className="right">Planned</th><th className="right">Actual</th></tr></thead>
        <tbody>{b.materials.map((m) => (
          <tr key={m.id}><td>{m.stage} · {m.section}</td><td>{m.name}</td><td className="right num">{number(m.planned_qty)} {m.unit}</td>
            <td className="right"><input className="input qty" type="number" min="0" step="0.001" value={vals[m.id]} onChange={(e) => setVals({ ...vals, [m.id]: e.target.value })} /></td></tr>
        ))}</tbody>
      </table>
    </Modal>
  );
}

function CompleteModal({ b, timings, onSave, onClose, busy }) {
  const [output, setOutput] = useState(String(b.target_qty));
  const [t, setT] = useState(b.timings || {});
  return (
    <Modal title="Complete manufacturing" wide onClose={onClose}
      footer={<><Button onClick={onClose}>Cancel</Button><Button variant="primary" loading={busy} disabled={!(Number(output) > 0)} onClick={() => onSave({ actualOutput: Number(output), timings: t })}>Send for quality testing</Button></>}>
      <div className="form-grid">
        <Field label={`Actual output (${b.unit})`} span={2}><input className="input" type="number" min="0" value={output} onChange={(e) => setOutput(e.target.value)} /></Field>
        {timings.map((k) => <Field key={k} label={k}><input className="input" value={t[k] || ''} onChange={(e) => setT({ ...t, [k]: e.target.value })} /></Field>)}
      </div>
    </Modal>
  );
}

function QcModal({ b, decisions, onSave, onClose, busy }) {
  const [results, setResults] = useState({});
  const [decision, setDecision] = useState('Approved');
  const [note, setNote] = useState('');
  return (
    <Modal title={`Quality test · round ${b.qcRounds.length + 1}`} wide onClose={onClose}
      footer={<><Button onClick={onClose}>Cancel</Button><Button variant="primary" loading={busy} onClick={() => onSave({ results, decision, note: note || undefined })}>Save result</Button></>}>
      <div className="form-grid">
        {b.qcParameters.map((p) => <Field key={p} label={p}><input className="input" value={results[p] || ''} onChange={(e) => setResults({ ...results, [p]: e.target.value })} /></Field>)}
        <Field label="Decision"><select className="input" value={decision} onChange={(e) => setDecision(e.target.value)}>{decisions.map((d) => <option key={d}>{d}</option>)}</select></Field>
        <Field label="Note" hint={decision === 'Approved' ? 'Optional' : 'Required: what failed'}><input className="input" value={note} onChange={(e) => setNote(e.target.value)} /></Field>
      </div>
      <p className="muted small" style={{ marginTop: 12 }}>Parameters from the batch card. Only QA-approved product moves to packing; failing batches are held, reworked and retested. Pass limits for each parameter are not in the documents.</p>
    </Modal>
  );
}

function PackModal({ b, onSave, onClose, busy }) {
  const options = b.product_kind === 'paint' ? b.packOptions : [];
  const [rows, setRows] = useState(options.length ? options.map((s) => ({ packSize: s, count: '' })) : [{ packSize: '', count: '' }]);
  const [complete, setComplete] = useState(true);
  const set = (i, patch) => setRows(rows.map((r, j) => (j === i ? { ...r, ...patch } : r)));
  return (
    <Modal title="Pack and label" onClose={onClose}
      footer={<><Button onClick={onClose}>Cancel</Button><Button variant="primary" loading={busy} onClick={() => onSave({ packs: rows.filter((r) => Number(r.count) > 0), complete })}>Save</Button></>}>
      <div className="stack">
        {rows.map((r, i) => (
          <div key={i} className="row gap">
            {options.length ? <span className="grow">{r.packSize}</span> : <input className="input grow" placeholder="Pack, e.g. 200 kg drum" value={r.packSize} onChange={(e) => set(i, { packSize: e.target.value })} />}
            <input className="input qty" type="number" min="0" placeholder="Count" value={r.count} onChange={(e) => set(i, { count: e.target.value })} />
          </div>
        ))}
        {!options.length && <Button size="sm" onClick={() => setRows([...rows, { packSize: '', count: '' }])}>Add pack size</Button>}
        <label className="row gap-sm"><input type="checkbox" checked={complete} onChange={(e) => setComplete(e.target.checked)} /> Packing is complete for this batch</label>
        {b.actual_output != null && <p className="muted small">Batch output: {number(b.actual_output)} {b.unit}. Already packed: {b.packs.map((p) => `${p.count} × ${p.pack_size}`).join(', ') || 'nothing'}.</p>}
      </div>
    </Modal>
  );
}

function TransferModal({ b, onClose, onDone }) {
  const left = b.packs.map((p) => ({ packSize: p.pack_size, max: p.count - b.transfers.flatMap((t) => t.packs).filter((x) => x.packSize === p.pack_size).reduce((a, x) => a + x.count, 0) }));
  const sentQty = b.transfers.reduce((a, t) => a + t.qty, 0);
  const [counts, setCounts] = useState(Object.fromEntries(left.map((l) => [l.packSize, String(Math.max(l.max, 0))])));
  const [qty, setQty] = useState(String(Math.max((b.actual_output || 0) - sentQty, 0)));
  const [run, busy] = useAction();
  const save = async () => {
    const body = b.plant === 'B'
      ? { batchId: b.id, packs: Object.entries(counts).map(([packSize, c]) => ({ packSize, count: Number(c) })).filter((p) => p.count > 0) }
      : { batchId: b.id, qty: Number(qty) };
    if (await run(() => api.post('/transfers', body), 'Transfer created')) onDone();
  };
  return (
    <Modal title={b.plant === 'A' ? 'Inter-plant resin transfer (Plant A → Plant B)' : 'Finished goods to warehouse'} onClose={onClose}
      footer={<><Button onClick={onClose}>Cancel</Button><Button variant="primary" loading={busy} onClick={save}>Create transfer</Button></>}>
      <div className="stack">
        {b.plant === 'B' ? left.map((l) => (
          <div key={l.packSize} className="row gap"><span className="grow">{l.packSize} <span className="muted small">({l.max} left)</span></span>
            <input className="input qty" type="number" min="0" max={l.max} value={counts[l.packSize]} onChange={(e) => setCounts({ ...counts, [l.packSize]: e.target.value })} /></div>
        )) : <Field label="Quantity (kg)" hint={`${number((b.actual_output || 0) - sentQty)} kg left to send`}><input className="input" type="number" min="0" value={qty} onChange={(e) => setQty(e.target.value)} /></Field>}
        <p className="muted small">Next, record the vehicle and gate pass / e-way bill on the Transfers screen when it leaves.</p>
      </div>
    </Modal>
  );
}
