import { api } from '../api.js';
import { Async, Card, PageHeader, useAsync } from '../components/ui.jsx';

export default function ShadeCard() {
  const state = useAsync(() => api.get('/catalogue/shade-card'), []);
  return (
    <Async state={state}>{(s) => (
      <>
        <PageHeader title={s.title || 'Shade card'} subtitle={s.note} />
        <Card>
          <div className="shade-grid">{s.shades.map((x) => <div key={x} className="shade">{x}</div>)}</div>
          <p className="muted small" style={{ marginTop: 14 }}>Shade names from the REAL Enamel Shade Card. Colour swatches are not shown because the card says shades are for indication only.</p>
        </Card>
      </>
    )}</Async>
  );
}
