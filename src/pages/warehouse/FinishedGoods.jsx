import { useState } from 'react';
import { Panel, Pills, SearchBox, Status, Swatch } from '../../components/production.jsx';
import { stockStatus } from '../../components/production-utils.js';
import { Async, Button, Modal, PageHeader, Table, useAction, useAsync } from '../../components/ui.jsx';
import { number } from '../../format.js';
import * as warehouse from '../../services/warehouse.js';
import { SUBTITLE } from './shared.js';

const status = (g) => stockStatus({ stock: g.avail, min: g.min });

export default function FinishedGoods() {
  const [q, setQ] = useState('');
  const [cat, setCat] = useState('All');
  const [counting, setCounting] = useState(null);
  const state = useAsync(warehouse.listGoods, []);
  const words = q.trim().toLowerCase();
  return (
    <div className="pd">
      <PageHeader title="Finished Goods" subtitle={SUBTITLE} />
      <Panel flush>
        <div className="pd-tools">
          <SearchBox value={q} onChange={setQ} placeholder="Search product, SKU, pack or batch card" />
          <Pills label="Category" value={cat} onChange={setCat} options={['All', ...warehouse.CATEGORIES].map((c) => [c])} />
        </div>
        <Async state={state}>{(goods) => (
          <Table empty="No finished goods match"
            rows={goods.filter((g) => (cat === 'All' || g.cat === cat) && `${g.name} ${g.id} ${g.batch} ${g.pack}`.toLowerCase().includes(words))}
            columns={[
              { label: 'Finished Product', sort: 'name', render: (g) => <><span className="pd-shade"><Swatch color={g.swatch} />{g.name}</span><div className="muted small mono">{g.id} · Rack {g.loc}</div></> },
              { label: 'Pack', render: (g) => <b className="nowrap">{g.pack}</b> },
              { label: 'Batch Card', sort: 'batch', render: (g) => <span className="mono small navy nowrap">{g.batch}</span> },
              { label: 'Available', sort: 'avail', align: 'right', render: (g) => <b className="navy">{number(g.avail)}</b> },
              { label: 'Reserved', sort: 'reserved', align: 'right', render: (g) => number(g.reserved) },
              { label: 'Status', sort: status, render: (g) => <Status>{status(g)}</Status> },
              { label: 'Count', align: 'right', render: (g) => <Button size="sm" onClick={() => setCounting(g)}>Fix Count</Button> },
            ]} />
        )}</Async>
      </Panel>
      {counting && <CountFix good={counting} onClose={() => setCounting(null)} onDone={() => { setCounting(null); state.reload(); }} />}
    </div>
  );
}

function CountFix({ good: g, onClose, onDone }) {
  const [qty, setQty] = useState(g.avail);
  const [run, busy] = useAction();
  const save = async () => { if (await run(() => warehouse.fixCount(g.id, qty), `${g.id} floor count updated`)) onDone(); };
  return (
    <Modal className="pd" title="Quick Physical Count Fix" subtitle={`${g.name} · ${g.pack} (Rack ${g.loc})`} onClose={onClose}
      footer={<><Button onClick={onClose}>Cancel</Button><Button variant="primary" disabled={busy || qty === '' || Number(qty) < 0} onClick={save}>Update Stock</Button></>}>
      <p className="pd-box">System free: <b>{number(g.avail)}</b> · Reserved: <b>{number(g.reserved)}</b></p>
      <label className="pd-field"><span>Actual counted containers on shelf</span><input type="number" min="0" step="1" value={qty} onChange={(e) => setQty(e.target.value)} /></label>
    </Modal>
  );
}
