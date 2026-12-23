import { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { api } from '../api.js';
import { Async, Badge, Button, Card, Field, KeyValues, Modal, PageHeader, Tabs, Table, useAction, useAsync } from '../components/ui.jsx';
import { dateTime, money } from '../format.js';

export default function Catalogue() {
  const nav = useNavigate();
  const [tab, setTab] = useState('ranges');
  const meta = useAsync(() => api.get('/catalogue/price-list'), []);
  const ranges = useAsync(() => api.get('/catalogue/ranges'), []);
  const history = useAsync(() => (tab === 'history' ? api.get('/catalogue/price-history') : Promise.resolve([])), [tab]);
  const [modal, setModal] = useState(null);
  const catName = (id) => meta.data?.categories.find((c) => c.id === id)?.name || id;

  return (
    <>
      <PageHeader title="Dealers Price List"
        subtitle="What dealers see in the Dealer App: product ranges, shade groups and pack prices. Only the Super Admin changes prices."
        actions={<><Button onClick={() => setModal('import')}>Upload price changes (CSV)</Button><Button onClick={() => setModal('details')}>Edit list details</Button></>} />
      <Async state={meta}>{(m) => (
        <div className="stack">
          <Card>
            <KeyValues items={[
              ['Price list', m.list], ['With effect from', m.wef], ['Company', m.company],
              ['Product ranges', m.counts.ranges], ['Items (shade groups)', m.counts.items], ['Pack prices', m.counts.packPrices],
            ]} />
            <ol className="small muted" style={{ margin: '14px 0 0', paddingLeft: 18 }}>{(m.terms || []).map((t) => <li key={t}>{t}</li>)}</ol>
          </Card>
          <Tabs value={tab} onChange={setTab} tabs={[{ value: 'ranges', label: 'Product ranges' }, { value: 'history', label: 'Price change history' }]} />
          {tab === 'ranges' && (
            <Card pad={false}>
              <Async state={ranges}>{(rows) => (
                <Table list rows={rows} onRowClick={(r) => nav(`/catalogue/${r.id}`)} columns={[
                  { key: 'brand', label: 'Brand', render: (r) => <strong>{r.brand}</strong> },
                  { key: 'title', label: 'Range' },
                  { label: 'Category', sort: (r) => catName(r.category), render: (r) => catName(r.category) },
                  { key: 'item_count', label: 'Items', align: 'right' },
                  { key: 'price_count', label: 'Pack prices', align: 'right' },
                  { label: 'Dealer App', sort: 'active', render: (r) => (r.active ? <Badge tone="green">Shown</Badge> : <Badge tone="grey">Hidden</Badge>) },
                ]} />
              )}</Async>
            </Card>
          )}
          {tab === 'history' && (
            <Card pad={false}>
              <Async state={history}>{(rows) => (
                <Table list rows={rows} empty="No price changes yet" columns={[
                  { label: 'When', sort: 'changed_at', render: (r) => dateTime(r.changed_at) }, { key: 'item_code', label: 'Item' },
                  { key: 'size', label: 'Pack' }, { label: 'Old', sort: 'old_price', render: (r) => money(r.old_price, true), align: 'right' },
                  { label: 'New', sort: 'new_price', render: (r) => money(r.new_price, true), align: 'right' }, { key: 'changed_by_name', label: 'By' },
                ]} />
              )}</Async>
            </Card>
          )}
        </div>
      )}</Async>
      {modal === 'details' && meta.data && <DetailsModal meta={meta.data} onClose={() => setModal(null)} onSaved={() => { setModal(null); meta.reload(); }} />}
      {modal === 'import' && <ImportModal onClose={() => setModal(null)} onDone={() => { setModal(null); ranges.reload(); meta.reload(); }} />}
    </>
  );
}

function DetailsModal({ meta, onClose, onSaved }) {
  const [list, setList] = useState(meta.list || '');
  const [wef, setWef] = useState(meta.wef || '');
  const [terms, setTerms] = useState((meta.terms || []).join('\n'));
  const [run, busy] = useAction();
  const save = async () => {
    if (await run(() => api.put('/catalogue/price-list', { list, wef, terms: terms.split('\n').map((t) => t.trim()).filter(Boolean) }), 'Saved')) onSaved();
  };
  return (
    <Modal title="Price list details" onClose={onClose} footer={<><Button onClick={onClose}>Cancel</Button><Button variant="primary" loading={busy} onClick={save}>Save</Button></>}>
      <div className="form-grid">
        <Field label="Price list no."><input className="input" value={list} onChange={(e) => setList(e.target.value)} /></Field>
        <Field label="With effect from"><input className="input" value={wef} onChange={(e) => setWef(e.target.value)} /></Field>
        <Field label="Terms (one per line)" span={2}><textarea className="input" rows={6} value={terms} onChange={(e) => setTerms(e.target.value)} /></Field>
      </div>
    </Modal>
  );
}

function ImportModal({ onClose, onDone }) {
  const [csv, setCsv] = useState('');
  const [run, busy] = useAction();
  const readFile = (file) => file && file.text().then(setCsv);
  const save = async () => {
    const out = await run(() => api.post('/catalogue/prices/import', { csv }));
    if (out) { alert(`${out.changed} of ${out.rows} prices changed.`); onDone(); }
  };
  return (
    <Modal title="Upload price changes" onClose={onClose} wide footer={<><Button onClick={onClose}>Cancel</Button><Button variant="primary" loading={busy} disabled={!csv.trim()} onClick={save}>Update prices</Button></>}>
      <div className="stack">
        <p>Upload a CSV file with the columns <code>code,size,price</code>. Codes and pack sizes must match the price list exactly (e.g. <code>01A,20 L / 20 Kg,7350</code>). If any row has a problem, nothing is saved.</p>
        <input type="file" accept=".csv,text/csv" onChange={(e) => readFile(e.target.files[0])} />
        <textarea className="input" rows={10} value={csv} onChange={(e) => setCsv(e.target.value)} placeholder={'code,size,price\n01A,20 L / 20 Kg,7350'} />
      </div>
    </Modal>
  );
}
