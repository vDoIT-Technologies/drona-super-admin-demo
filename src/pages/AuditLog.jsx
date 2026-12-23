import { useState } from 'react';
import { api, downloadCsv, qs } from '../api.js';
import { Async, Button, Card, PageHeader, SearchInput, Table, useAsync } from '../components/ui.jsx';
import { dateTime } from '../format.js';

export default function AuditLog() {
  const [f, setF] = useState({ q: '', entity: '', app: '', from: '', to: '' });
  const [view, setView] = useState({ page: 1, pageSize: 10, sort: '', dir: '' });
  const change = (patch) => setView((v) => ({ ...v, ...patch }));
  const meta = useAsync(() => api.get('/system/meta'), []);
  const params = { ...f, ...view };
  const state = useAsync(() => api.get(`/system/audit${qs(params)}`), [JSON.stringify(params)]);
  const set = (k) => (v) => { setF({ ...f, [k]: v }); change({ page: 1 }); };

  return (
    <>
      <PageHeader title="Audit log" subtitle="Every change made through the ERP: who did what, when, and in which app."
        actions={<Button onClick={() => downloadCsv(`/system/audit${qs(f)}`, 'audit-log.csv')}>Export CSV</Button>} />
      <div className="toolbar">
        <SearchInput value={f.q} onChange={set('q')} placeholder="Search action, record ID, details" />
        <select className="input inline" value={f.app} onChange={(e) => set('app')(e.target.value)}><option value="">All apps</option>{Object.values(meta.data?.apps || {}).map((a) => <option key={a}>{a}</option>)}</select>
        <select className="input inline" value={f.entity} onChange={(e) => set('entity')(e.target.value)}><option value="">All records</option>{(state.data?.entities || []).map((x) => <option key={x}>{x}</option>)}</select>
        <input className="input inline" type="date" value={f.from} onChange={(e) => set('from')(e.target.value)} title="From" />
        <input className="input inline" type="date" value={f.to} onChange={(e) => set('to')(e.target.value)} title="To" />
      </div>
      <Card pad={false}>
        <Async state={state}>{(d) => (
          <>
            <Table list server={{ ...view, total: d.total, onChange: change }} rows={d.rows} empty="No entries" columns={[
              { label: 'When', sort: 'created_at', render: (a) => dateTime(a.created_at) }, { label: 'User', sort: 'user_name', render: (a) => a.user_name || 'System' },
              { label: 'App', sort: 'app', render: (a) => a.app || '—' }, { key: 'action', label: 'Action' },
              { label: 'Record', sort: 'entity', render: (a) => (a.entity ? `${a.entity}${a.entity_id ? ` · ${a.entity_id}` : ''}` : '—') },
              { label: 'Details', render: (a) => <code className="small" style={{ whiteSpace: 'pre-wrap', wordBreak: 'break-word' }}>{a.details}</code> },
            ]} />
          </>
        )}</Async>
      </Card>
    </>
  );
}
