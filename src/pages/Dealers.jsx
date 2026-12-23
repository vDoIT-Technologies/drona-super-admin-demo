import { useState } from 'react';
import { useNavigate, useSearchParams } from 'react-router-dom';
import { api, downloadCsv, qs } from '../api.js';
import { Async, Badge, Button, Card, Field, Modal, PageHeader, SearchInput, Tabs, Table, useAction, useAsync } from '../components/ui.jsx';
import { crore, nameCase } from '../format.js';

export default function Dealers() {
  const nav = useNavigate();
  const [params, setParams] = useSearchParams();
  const f = { q: params.get('q') || '', status: params.get('status') || '', state: params.get('state') || '', group: params.get('group') || '', needsFix: params.get('needsFix') || '', page: Number(params.get('page') || 1), pageSize: params.get('pageSize') || '', sort: params.get('sort') || '', dir: params.get('dir') || '' };
  const set = (patch) => setParams(Object.fromEntries(Object.entries({ ...f, ...patch }).filter(([, v]) => v)));
  const meta = useAsync(() => api.get('/dealers/meta'), []);
  const state = useAsync(() => api.get(`/dealers${qs({ ...f, pageSize: f.pageSize || 10 })}`), [f.q, f.status, f.state, f.group, f.needsFix, f.page, f.pageSize, f.sort, f.dir]);
  const [creating, setCreating] = useState(false);

  return (
    <>
      <PageHeader title="Dealers"
        subtitle="Dealer onboarding (Sales App: create → review → activate Dealer App access) and dealer history from the FY 23-26 sales analysis."
        actions={<>
          <Button onClick={() => downloadCsv(`/dealers${qs({ ...f, page: undefined, pageSize: undefined })}`, 'dealers.csv')}>Export CSV</Button>
          <Button variant="primary" onClick={() => setCreating(true)}>Create dealer</Button>
        </>} />
      <Tabs value={f.status} onChange={(v) => set({ status: v, page: 1 })}
        tabs={[{ value: '', label: 'All' }, ...(meta.data?.statuses || []).map((s) => ({ value: s, label: s, count: state.data?.counts?.[s] ?? 0 }))]} />
      <div className="toolbar">
        <SearchInput value={f.q} onChange={(v) => set({ q: v, page: 1 })} placeholder="Search dealer, city or phone" />
        <select className="input inline" value={f.state} onChange={(e) => set({ state: e.target.value, page: 1 })}>
          <option value="">All states</option>{meta.data?.states.map((s) => <option key={s} value={s}>{nameCase(s)}</option>)}
        </select>
        <select className="input inline" value={f.group} onChange={(e) => set({ group: e.target.value, page: 1 })}>
          <option value="">All salespeople</option>{meta.data?.groupNames.map((s) => <option key={s} value={s}>{nameCase(s)}</option>)}
        </select>
        <label className="row gap-sm"><input type="checkbox" checked={f.needsFix === '1'} onChange={(e) => set({ needsFix: e.target.checked ? '1' : '', page: 1 })} /> State needs correction</label>
      </div>
      <Card pad={false}>
        <Async state={state}>{(d) => (
          <>
            <Table list server={{ page: d.page, pageSize: d.pageSize, total: d.total, sort: f.sort, dir: f.dir, onChange: set }} rows={d.rows} onRowClick={(r) => nav(`/dealers/${r.id}`)} empty="No dealers match"
              columns={[
                { key: 'account_name', label: 'Account Name', render: (r) => <><strong>{r.account_name}</strong>{r.cat && <span className="chip" style={{ marginLeft: 6 }}>{r.cat}</span>}</> },
                { label: 'State', sort: 'state', render: (r) => (r.stateNeedsCorrection ? <span className="warn-text" title="The sales sheet has a salesperson name or nothing in the State column">{nameCase(r.state) || 'Missing'} ⚠</span> : nameCase(r.state)) },
                { key: 'group_name', label: 'Salesperson', render: (r) => nameCase(r.group_name) || '—' },
                { label: 'Status', sort: 'status', render: (r) => <Badge>{r.status}</Badge> },
                { label: 'FY 23-24', sort: 'fy_23_24', render: (r) => crore(r.fy_23_24), align: 'right' },
                { label: 'FY 24-25', sort: 'fy_24_25', render: (r) => crore(r.fy_24_25), align: 'right' },
                { label: 'FY 25-26', sort: 'fy_25_26', render: (r) => crore(r.fy_25_26), align: 'right' },
                { label: 'Total sales', sort: 'total_sales', render: (r) => crore(r.total_sales), align: 'right' },
                { label: 'ERP orders', key: 'order_count', align: 'right' },
              ]} />
          </>
        )}</Async>
      </Card>
      {creating && <DealerForm meta={meta.data} onClose={() => setCreating(false)} onSaved={(d) => nav(`/dealers/${d.id}`)} />}
    </>
  );
}

export function DealerForm({ dealer, meta, onClose, onSaved }) {
  const [f, setF] = useState({
    accountName: dealer?.account_name || '', contactPerson: dealer?.contact_person || '', phone: dealer?.phone || '', email: dealer?.email || '',
    address: dealer?.address || '', city: dealer?.city || '', state: dealer?.state || '', groupName: nameCase(dealer?.group_name) || '',
    cat: dealer?.cat || '', gstin: dealer?.gstin || '', creditLimit: dealer?.credit_limit ?? '',
  });
  const [run, busy] = useAction();
  const set = (k) => (e) => setF({ ...f, [k]: e.target.value });
  const save = async () => {
    // Keep the spelling already on record, so "Amit Kumar" does not start a second group beside "AMIT KUMAR".
    const typed = f.groupName.trim();
    const known = [dealer?.group_name, ...(meta?.groupNames || [])].find((g) => g && g.toLowerCase() === typed.toLowerCase());
    const body = { ...f, groupName: known || typed };
    const out = await run(() => (dealer ? api.patch(`/dealers/${dealer.id}`, body) : api.post('/dealers', body)), dealer ? 'Dealer updated' : 'Dealer created');
    if (out) onSaved(out);
  };
  return (
    <Modal title={dealer ? 'Edit dealer' : 'Create dealer'} onClose={onClose} wide
      footer={<><Button onClick={onClose}>Cancel</Button><Button variant="primary" loading={busy} disabled={!f.accountName.trim()} onClick={save}>Save</Button></>}>
      <div className="form-grid">
        <Field label="Account name" span={2}><input className="input" value={f.accountName} onChange={set('accountName')} autoFocus /></Field>
        <Field label="Contact person"><input className="input" value={f.contactPerson} onChange={set('contactPerson')} /></Field>
        <Field label="Phone"><input className="input" value={f.phone} onChange={set('phone')} /></Field>
        <Field label="Email"><input className="input" type="email" value={f.email} onChange={set('email')} /></Field>
        <Field label="City"><input className="input" value={f.city} onChange={set('city')} /></Field>
        <Field label="Address" span={2}><textarea className="input" value={f.address} onChange={set('address')} /></Field>
        <Field label="State">
          <input className="input" list="dealer-states" value={f.state} onChange={set('state')} />
          <datalist id="dealer-states">{meta?.states.map((s) => <option key={s} value={s} />)}</datalist>
        </Field>
        <Field label="Salesperson">
          <input className="input" list="dealer-groups" value={f.groupName} onChange={set('groupName')} />
          <datalist id="dealer-groups">{meta?.groupNames.map((s) => <option key={s} value={nameCase(s)} />)}</datalist>
        </Field>
        <Field label="GSTIN"><input className="input" maxLength={15} value={f.gstin} onChange={set('gstin')} /></Field>
        <Field label="CAT" hint="As in the sales analysis sheet (e.g. IND, TOL)"><input className="input" value={f.cat} onChange={set('cat')} /></Field>
        <Field label="Dealer credit limit (₹)" hint={`The Dealer App prototype uses ₹${(meta?.defaultCreditLimit || 0).toLocaleString('en-IN')}`}>
          <input className="input" type="number" min="0" value={f.creditLimit} onChange={set('creditLimit')} />
        </Field>
      </div>
      <p className="muted small" style={{ marginTop: 12 }}>The exact onboarding fields are still to be confirmed with the client.</p>
    </Modal>
  );
}
