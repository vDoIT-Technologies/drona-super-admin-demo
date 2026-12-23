import { api } from '../api.js';
import { Async, Card, Note, PageHeader, Table, useAsync } from '../components/ui.jsx';

export default function ToConfirm() {
  const state = useAsync(() => api.get('/system/open-decisions'), []);
  return (
    <>
      <PageHeader title="To confirm with client"
        subtitle="Points the documents leave open. The panel does not invent these rules; screens that depend on them are marked “To confirm”." />
      <Note>Once the client confirms a point, the matching rule can be added to the backend and the marker removed from the screen.</Note>
      <div style={{ height: 12 }} />
      <Card pad={false}>
        <Async state={state}>{(rows) => (
          <Table rows={rows} rowKey={(r, i) => i} columns={[
            { label: '#', render: (_r, i) => i + 1 }, { key: 'area', label: 'Area' }, { key: 'question', label: 'Open question' }, { key: 'source', label: 'Source' },
          ]} />
        )}</Async>
      </Card>
    </>
  );
}
