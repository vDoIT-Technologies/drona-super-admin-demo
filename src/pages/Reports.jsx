import { useState } from 'react';
import { api, downloadCsv, qs } from '../api.js';
import { Async, Bars, Button, Card, Field, PageHeader, Tabs, Table, useAsync } from '../components/ui.jsx';
import { crore, money, number, pct, nameCase } from '../format.js';

export default function Reports() {
  const [tab, setTab] = useState('business');
  return (
    <>
      <PageHeader title="Reports" subtitle="Sales analysis FY 23-26 (from the dealer sales workbook), orders placed through the ERP, purchase spend and production." />
      <Tabs value={tab} onChange={setTab} tabs={[
        { value: 'business', label: 'Business summary' }, { value: 'team', label: 'Team sales figures' }, { value: 'dealers', label: 'Dealer-wise sales' },
        { value: 'orders', label: 'Orders' }, { value: 'spend', label: 'Purchase spend' }, { value: 'production', label: 'Production' },
      ]} />
      {tab === 'business' && <Business />}
      {tab === 'team' && <Team />}
      {tab === 'dealers' && <DealerSales />}
      {tab === 'orders' && <OrdersReport />}
      {tab === 'spend' && <Spend />}
      {tab === 'production' && <Production />}
    </>
  );
}

const fyKey = (fy) => `fy_${fy.replace('-', '_')}`;
const Export = ({ path, file }) => <div className="toolbar"><span className="grow" /><Button onClick={() => downloadCsv(path, file)}>Export CSV</Button></div>;

function Business() {
  const state = useAsync(() => api.get('/reports/sales-analysis/business-summary'), []);
  return (
    <>
      <Export path="/reports/sales-analysis/business-summary" file="business-summary.csv" />
      <Card pad={false}>
        <Async state={state}>{(d) => (
          <Table sortable rows={d.rows} rowKey={(r) => r.state} columns={[
            { key: 'state', label: 'State', render: (r) => nameCase(r.state) || '—' }, { key: 'dealers', label: 'No. of dealers', align: 'right' },
            ...d.fys.flatMap((fy) => [
              { label: `Active FY${fy}`, sort: `active_${fy.replace('-', '_')}`, align: 'right', render: (r) => r[`active_${fy.replace('-', '_')}`] },
              { label: `FY ${fy}`, sort: fyKey(fy), align: 'right', render: (r) => money(r[fyKey(fy)]) },
            ]),
            { label: 'TOTAL SALES', sort: 'total', align: 'right', render: (r) => <strong>{money(r.total)}</strong> },
            { label: 'Contr%', sort: 'contr', align: 'right', render: (r) => pct(r.contr) },
          ]} footer={<tr><td colSpan={2 + d.fys.length * 2}><strong>Grand total</strong></td><td className="right num"><strong>{money(d.grandTotal)}</strong></td><td className="right">100%</td></tr>} />
        )}</Async>
      </Card>
    </>
  );
}

function Team() {
  const state = useAsync(() => api.get('/reports/sales-analysis/team'), []);
  return (
    <>
      <Export path="/reports/sales-analysis/team" file="team-sales-figures.csv" />
      <Async state={state}>{(d) => (
        <div className="stack">
          <Card title="Total sales by salesperson"><Bars rows={d.rows.slice(0, 12)} value={(r) => r.total} label={(r) => nameCase(r.group_name)} format={crore} /></Card>
          <Card pad={false}>
            <Table sortable rows={d.rows} rowKey={(r) => r.group_name} columns={[
              { key: 'group_name', label: 'Salesperson', render: (r) => nameCase(r.group_name) || '—' }, { key: 'dealers', label: 'Dealers', align: 'right' },
              ...d.fys.map((fy) => ({ label: `FY ${fy}`, sort: fyKey(fy), align: 'right', render: (r) => money(r[fyKey(fy)]) })),
              { label: 'TOTAL SALES', sort: 'total', align: 'right', render: (r) => <strong>{money(r.total)}</strong> },
              { label: 'Contr%', sort: 'contr', align: 'right', render: (r) => pct(r.contr) },
            ]} />
          </Card>
        </div>
      )}</Async>
    </>
  );
}

function DealerSales() {
  const [limit, setLimit] = useState(50);
  const state = useAsync(() => api.get(`/reports/sales-analysis/dealers${qs({ limit })}`), [limit]);
  return (
    <>
      <div className="toolbar">
        <Field label="Show top"><select className="input inline" value={limit} onChange={(e) => setLimit(Number(e.target.value))}>{[50, 100, 250, 1000].map((n) => <option key={n}>{n}</option>)}</select></Field>
        <span className="grow" />
        <Button onClick={() => downloadCsv('/reports/sales-analysis/dealers', 'sales-analysis-dealers.csv')}>Export CSV (all dealers)</Button>
      </div>
      <Card pad={false}>
        <Async state={state}>{(d) => (
          <Table list numbered={false} rows={d.rows} columns={[
            { key: 'rank', label: 'No.', align: 'right' }, { key: 'cat', label: 'CAT' }, { key: 'account_name', label: 'Account Name' },
            { key: 'city', label: 'City' }, { key: 'state', label: 'State', render: (r) => nameCase(r.state) || '—' }, { key: 'group_name', label: 'Salesperson', render: (r) => nameCase(r.group_name) || '—' },
            ...d.fys.map((fy) => ({ label: `Nett Sale Amt ${fy}`, sort: fyKey(fy), align: 'right', render: (r) => (r[fyKey(fy)] == null ? '—' : money(r[fyKey(fy)])) })),
            { label: 'TOTAL SALES', sort: 'total', align: 'right', render: (r) => <strong>{money(r.total)}</strong> },
            { label: 'Contr%', sort: 'contr', align: 'right', render: (r) => pct(r.contr) },
          ]} />
        )}</Async>
      </Card>
    </>
  );
}

function OrdersReport() {
  const state = useAsync(() => api.get('/reports/orders'), []);
  return (
    <Async state={state}>{(d) => (
      <div className="stack">
        <div className="grid grid-2">
          <Card title="Order value by month (excl. GST)">{d.byMonth.length ? <Bars rows={d.byMonth} value={(r) => r.value} label={(r) => r.month} format={money} /> : <p className="muted">No orders yet</p>}</Card>
          <Card title="By salesperson">{d.byGroup.length ? <Bars rows={d.byGroup} value={(r) => r.value} label={(r) => nameCase(r.group_name)} format={money} /> : <p className="muted">No orders yet</p>}</Card>
        </div>
        <Card title="By status" pad={false}>
          <Table sortable rows={d.byStatus} rowKey={(r) => r.status} columns={[{ key: 'status', label: 'Status' }, { key: 'orders', label: 'Orders', align: 'right' }, { label: 'Value (incl. GST)', sort: 'value', align: 'right', render: (r) => money(r.value) }]} />
        </Card>
        <Card title="Top products" pad={false}>
          <Table sortable rows={d.topProducts} rowKey={(r) => `${r.item_code}|${r.pack_size}`} columns={[
            { label: 'Item', sort: 'item_code', render: (r) => <><strong>{r.item_code}</strong> {r.brand}</> }, { key: 'pack_size', label: 'Pack size' },
            { key: 'packs', label: 'Packs', align: 'right' }, { label: 'Value', sort: 'value', align: 'right', render: (r) => money(r.value) },
          ]} />
        </Card>
      </div>
    )}</Async>
  );
}

function Spend() {
  const [month, setMonth] = useState(new Date().toISOString().slice(0, 7));
  const state = useAsync(() => api.get(`/purchase/spend${qs({ month })}`), [month]);
  const meta = useAsync(() => api.get('/purchase/meta'), []);
  const groupName = (id) => meta.data?.groups.find((g) => g.id === id)?.name || id;
  return (
    <>
      <div className="toolbar"><Field label="Month"><input className="input inline" type="month" value={month} onChange={(e) => setMonth(e.target.value)} /></Field></div>
      <Async state={state}>{(d) => (
        <div className="stack">
          <Card><strong>Purchases in {d.month}: {money(d.total)}</strong> <span className="muted small">(recorded purchases and received POs, incl. GST)</span></Card>
          <div className="grid grid-2">
            <Card title="By group">{d.byCategory.length ? <Bars rows={d.byCategory} value={(r) => r.amount} label={(r) => groupName(r.key)} format={money} /> : <p className="muted">No purchases this month</p>}</Card>
            <Card title="By supplier">{d.bySupplier.length ? <Bars rows={d.bySupplier} value={(r) => r.amount} label={(r) => nameCase(r.key)} format={money} /> : <p className="muted">No purchases this month</p>}</Card>
          </div>
          <Card title="By material" pad={false}>
            <Table sortable rows={d.byMaterial} rowKey={(r) => r.key} columns={[{ key: 'key', label: 'Material' }, { label: 'Qty', sort: 'qty', align: 'right', render: (r) => number(r.qty) }, { label: 'Amount', sort: 'amount', align: 'right', render: (r) => money(r.amount) }]} />
          </Card>
        </div>
      )}</Async>
    </>
  );
}

function Production() {
  const state = useAsync(() => api.get('/reports/production'), []);
  return (
    <Async state={state}>{(d) => (
      <div className="stack">
        <Card title="By plant" pad={false}>
          <Table sortable rows={d.byPlant} rowKey={(r) => r.plant} columns={[
            { label: 'Plant', sort: 'plant', render: (r) => `Plant ${r.plant}` }, { key: 'batches', label: 'Batches', align: 'right' }, { key: 'completed', label: 'Completed', align: 'right' },
            { label: 'Planned qty', sort: 'target', align: 'right', render: (r) => `${number(r.target)} ${r.plant === 'A' ? 'kg' : 'L'}` },
            { label: 'Output', sort: 'output', align: 'right', render: (r) => `${number(r.output)} ${r.plant === 'A' ? 'kg' : 'L'}` },
          ]} />
        </Card>
        <Card title="Quality rounds" pad={false}>
          <Table sortable rows={d.qc} rowKey={(r) => `${r.plant}${r.decision}`} columns={[{ label: 'Plant', sort: 'plant', render: (r) => `Plant ${r.plant}` }, { key: 'decision', label: 'Decision' }, { key: 'rounds', label: 'Rounds', align: 'right' }]} />
        </Card>
        <Card title="Yield (actual output vs batch qty)" pad={false}>
          <Table sortable rows={d.yield} columns={[
            { key: 'id', label: 'Batch' }, { label: 'Batch qty', sort: 'target_qty', align: 'right', render: (r) => `${number(r.target_qty)} ${r.unit}` },
            { label: 'Output', sort: 'actual_output', align: 'right', render: (r) => `${number(r.actual_output)} ${r.unit}` }, { label: 'Yield', sort: 'yield_pct', align: 'right', render: (r) => `${r.yield_pct}%` },
          ]} />
        </Card>
      </div>
    )}</Async>
  );
}
