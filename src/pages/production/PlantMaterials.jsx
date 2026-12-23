import { useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import { Lines, Panel, Pills, ProductionDialogs, SourceTag, Status } from '../../components/production.jsx';
import { shortDay, stockStatus } from '../../components/production-utils.js';
import { Async, Button, Empty, PageHeader, Table, useAction, useAsync } from '../../components/ui.jsx';
import { number } from '../../format.js';
import { production } from '../../services/production.js';

export default function PlantMaterials() {
  const [params, setParams] = useSearchParams();
  const tab = params.get('tab') || 'stock';
  const [dialog, setDialog] = useState(null);
  const meta = useAsync(() => production.meta(), []);
  const stock = useAsync(() => production.listMaterials(), []);
  const inward = useAsync(() => production.listInward(), []);
  const requests = useAsync(() => production.listRequests(), []);
  const [run, busy] = useAction();
  const reload = () => { stock.reload(); inward.reload(); requests.reload(); };
  const receive = async (id) => { if (await run(() => production.receiveInward(id), `${id} received, stock updated`)) reload(); };
  const share = (name) => { const s = meta.data?.sources.find((x) => x.name === name); return s ? `${s.label.replace(/s$/, '')} (${s.share}%)` : name; };
  return (
    <div className="pd">
      <PageHeader title="Raw Materials" subtitle="Drona Industries · Plant B (Paint & Lab)" />
      <Pills label="View" value={tab} onChange={(t) => setParams(t === 'stock' ? {} : { tab: t })}
        options={[['stock', null, 'Raw Material Stock'], ['inward', (inward.data || []).filter((x) => x.status === 'Arrived at Gate').length, 'Stock Inward'], ['requests', null, 'Material Requests']]} />
      {tab === 'stock' && (
        <Panel flush><Async state={stock}>{(rows) => (
          <Table rows={rows} columns={[
            { label: 'Raw Material', sort: 'name', render: (m) => <><b>{m.name}</b><div className="muted small mono">{m.id} · Bin {m.loc}</div></> },
            { label: 'Group', key: 'group' },
            { label: 'Source', sort: 'source', render: (m) => <SourceTag source={m.source}>{share(m.source)}</SourceTag> },
            { label: 'In Stock', sort: 'stock', align: 'right', render: (m) => <b className="nowrap">{number(m.stock)} {m.uom}</b> },
            { label: 'Status', sort: stockStatus, render: (m) => <Status>{stockStatus(m)}</Status> },
            { label: 'Count', align: 'right', render: (m) => <Button size="sm" onClick={() => setDialog({ kind: 'count', id: m.id, material: m })}>Fix Count</Button> },
          ]} />
        )}</Async></Panel>
      )}
      {tab === 'inward' && (
        <Async state={inward}>{(rows) => (rows.length ? <div className="pd-cards">{rows.map((x) => (
          <Panel key={x.id}>
            <div className="pd-between top"><div><b>{x.id}</b> <SourceTag source={x.source} /><p>{x.supplier}</p><p className="muted small">Ref: {x.ref} · Vehicle: {x.vehicle}</p></div><Status>{x.status}</Status></div>
            <Lines lines={x.lines} />
            {x.status === 'Arrived at Gate' && <Button variant="primary" disabled={busy} onClick={() => receive(x.id)}>Confirm Received (Add to Stock)</Button>}
            {x.status === 'Received' && <p className="green-text small"><b>✓ Received {shortDay(x.receivedAt)}</b></p>}
          </Panel>
        ))}</div> : <Empty>No deliveries</Empty>)}</Async>
      )}
      {tab === 'requests' && (
        <Async state={requests}>{(rows) => (rows.length ? <div className="pd-cards">{rows.map((r) => (
          <Panel key={r.id}>
            <div className="pd-between top"><div><b>{r.id}</b> <span className="muted small">To: {r.source}</span><p className="muted small">{shortDay(r.date)} · {r.note}</p></div><Status>{r.status}</Status></div>
            <Lines lines={r.lines} />
          </Panel>
        ))}</div> : <Empty>No material requests</Empty>)}</Async>
      )}
      <ProductionDialogs dialog={dialog} setDialog={setDialog} onChanged={reload} />
    </div>
  );
}
