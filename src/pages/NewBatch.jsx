import { useEffect, useState } from 'react';
import { useNavigate, useSearchParams } from 'react-router-dom';
import { api, qs } from '../api.js';
import { Async, Button, Card, Field, Note, PageHeader, useAction, useAsync } from '../components/ui.jsx';
import { number } from '../format.js';
import { Picker } from './NewOrder.jsx';

export default function NewBatch() {
  const [params] = useSearchParams();
  const meta = useAsync(() => api.get('/production/meta'), []);
  const reqId = params.get('requirement');
  const requirement = useAsync(() => (reqId ? api.get('/production/requirements').then((rows) => rows.find((r) => r.id === reqId) || null) : Promise.resolve(null)), [reqId]);
  return (
    <Async state={meta}>{(m) => (
      <Async state={requirement}>{(rq) => <Form meta={m} requirement={rq} />}</Async>
    )}</Async>
  );
}

function Form({ meta, requirement }) {
  const nav = useNavigate();
  const [plant, setPlant] = useState(requirement?.plant || 'B');
  const [item, setItem] = useState(null);
  const [shade, setShade] = useState(requirement?.shade || '');
  const [resin, setResin] = useState(requirement?.resin_material_id ? { id: requirement.resin_material_id, name: requirement.resin_name } : null);
  const [targetQty, setTargetQty] = useState(requirement && !requirement.pack_size ? String(requirement.qty) : '');
  const [operatorId, setOperatorId] = useState('');
  const [startDate, setStartDate] = useState('');
  const [expectedDate, setExpectedDate] = useState('');
  const [remarks, setRemarks] = useState('');
  const [lines, setLines] = useState([]);
  const [run, busy] = useAction();

  useEffect(() => {
    if (requirement?.item_code) api.get(`/catalogue/items/${encodeURIComponent(requirement.item_code)}`).then(setItem).catch(() => {});
  }, [requirement]);

  const operators = meta.staff.filter((s) => s.role === 'OPERATOR' && s.plants.includes(plant));
  const unit = meta.plants.find((p) => p.id === plant)?.unit;
  const addLine = (stage, material) => setLines([...lines, {
    key: Math.random(), stage, section: stage === 'Charging' ? meta.sections.charging[0] : meta.sections.letDown[0],
    materialId: material.id, name: material.name, unit: material.unit, plannedQty: '',
  }]);
  const setLine = (key, patch) => setLines(lines.map((l) => (l.key === key ? { ...l, ...patch } : l)));

  const save = async () => {
    const body = {
      plant, targetQty: Number(targetQty), operatorId: Number(operatorId), startDate: startDate || undefined, expectedDate: expectedDate || undefined,
      remarks: remarks || undefined, requirementId: requirement?.id,
      ...(plant === 'B' ? { itemCode: item?.code, shade } : { resinMaterialId: resin?.id }),
      materials: lines.map((l) => ({ stage: l.stage, section: l.section, materialId: l.materialId, plannedQty: Number(l.plannedQty) })),
    };
    const out = await run(() => api.post('/production/batches', body), 'Batch card created');
    if (out?.id) nav(`/batches/${out.id}`);
  };
  const ok = Number(targetQty) > 0 && operatorId && lines.length && lines.every((l) => Number(l.plannedQty) > 0) && (plant === 'A' ? resin : item);

  return (
    <>
      <PageHeader crumbs={[{ label: 'Batch cards', to: '/batches' }, { label: 'New' }]} title="Create batch card"
        subtitle="Product, batch quantity, operator, and the formula materials for charging and let-down. Availability is checked against plant stock as soon as it is saved." />
      {requirement && <Note>For requirement <strong>{requirement.id}</strong>: {requirement.item_code || requirement.resin_name} {requirement.shade} · {number(requirement.qty)} {requirement.unit}{requirement.pack_size ? ` of ${requirement.pack_size}` : ''}.</Note>}
      <div className="stack" style={{ marginTop: 12 }}>
        <Card title="Batch card">
          <div className="form-grid">
            <Field label="Plant"><select className="input" value={plant} disabled={!!requirement} onChange={(e) => { setPlant(e.target.value); setOperatorId(''); setLines([]); }}>{meta.plants.map((p) => <option key={p.id} value={p.id}>{p.name}</option>)}</select></Field>
            {plant === 'B' ? (
              item ? <Field label="Product"><div className="row gap"><strong className="grow">{item.code} · {item.brand} {item.range_title}</strong>{!requirement && <Button size="sm" onClick={() => setItem(null)}>Change</Button>}</div></Field>
                : <Field label="Product"><Picker placeholder="Search item code or brand" load={(q) => api.get(`/catalogue/items${qs({ q })}`)} render={(i) => <><strong>{i.code}</strong> · {i.brand} {i.range_title}</>} onPick={(i) => { setItem(i); setShade(i.shades[0] || ''); }} /></Field>
            ) : (
              resin ? <Field label="Resin"><div className="row gap"><strong className="grow">{resin.name}</strong>{!requirement && <Button size="sm" onClick={() => setResin(null)}>Change</Button>}</div></Field>
                : <Field label="Resin"><Picker placeholder="Search binders & resins" load={(q) => api.get(`/purchase/materials${qs({ q, category: 'binder' })}`).then((d) => d.rows)} render={(r) => r.name} onPick={setResin} /></Field>
            )}
            {plant === 'B' && <Field label="Shade"><input className="input" list="batch-shades" value={shade} onChange={(e) => setShade(e.target.value)} /><datalist id="batch-shades">{(item?.shades || []).map((s) => <option key={s} value={s} />)}</datalist></Field>}
            <Field label={`Batch qty (${unit})`}><input className="input" type="number" min="0" value={targetQty} onChange={(e) => setTargetQty(e.target.value)} /></Field>
            <Field label="Operator name" hint={operators.length ? undefined : `No Production Operator is assigned to Plant ${plant}. Add one under Users & access.`}>
              <select className="input" value={operatorId} onChange={(e) => setOperatorId(e.target.value)}><option value="">Choose…</option>{operators.map((o) => <option key={o.id} value={o.id}>{o.name}</option>)}</select>
            </Field>
            <Field label="Start date"><input className="input" type="date" value={startDate} onChange={(e) => setStartDate(e.target.value)} /></Field>
            <Field label="Expected completion"><input className="input" type="date" value={expectedDate} onChange={(e) => setExpectedDate(e.target.value)} /></Field>
            <Field label="Remarks" span={2}><input className="input" value={remarks} onChange={(e) => setRemarks(e.target.value)} /></Field>
          </div>
        </Card>

        {['Charging', 'Let-down'].map((stage) => {
          const sections = stage === 'Charging' ? meta.sections.charging : meta.sections.letDown;
          const rows = lines.filter((l) => l.stage === stage);
          return (
            <Card key={stage} title={stage} actions={<span className="muted small">{sections.join(' · ')}</span>}>
              <div className="stack">
                {rows.length > 0 && (
                  <table className="table line-editor">
                    <thead><tr><th>Section</th><th>Material</th><th className="right">Planned qty</th><th /></tr></thead>
                    <tbody>{rows.map((l) => (
                      <tr key={l.key}>
                        <td><select className="input" value={l.section} onChange={(e) => setLine(l.key, { section: e.target.value })}>{sections.map((s) => <option key={s}>{s}</option>)}</select></td>
                        <td>{l.name}</td>
                        <td className="right"><span className="row gap-sm"><input className="input qty" type="number" min="0" step="0.001" value={l.plannedQty} onChange={(e) => setLine(l.key, { plannedQty: e.target.value })} /> {l.unit}</span></td>
                        <td><Button size="sm" variant="ghost" onClick={() => setLines(lines.filter((x) => x.key !== l.key))}>Remove</Button></td>
                      </tr>
                    ))}</tbody>
                  </table>
                )}
                <Picker placeholder={`Add a ${stage.toLowerCase()} material from the rate list`} load={(q) => api.get(`/purchase/materials${qs({ q, plant: 1 })}`).then((d) => d.rows.slice(0, 30))}
                  render={(mm) => <>{mm.name} <span className="muted small">{mm.category} · Plant {plant}: {number(plant === 'A' ? mm.stock_a : mm.stock_b)} {mm.unit}</span></>} onPick={(mm) => addLine(stage, mm)} />
              </div>
            </Card>
          );
        })}
        <div className="row gap" style={{ justifyContent: 'flex-end' }}>
          <Button onClick={() => nav(-1)}>Cancel</Button>
          <Button variant="primary" loading={busy} disabled={!ok} onClick={save}>Create batch card</Button>
        </div>
      </div>
    </>
  );
}
