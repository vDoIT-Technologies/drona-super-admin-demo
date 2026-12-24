import { useState } from 'react';
import { Link } from 'react-router-dom';
import { ChevronLeft, ChevronRight, Download, Info, Truck } from 'lucide-react';
import { api, downloadCsv, qs } from '../api.js';
import { date, money, number } from '../format.js';
import { Rows, Stats, monthName, shiftMonth, sum, today } from './purchase.jsx';
import { Async, Modal, useAction, useAsync } from './ui.jsx';

// The Profile page of the Purchase App, for a purchase user. The purchase register is shared, so its totals are the company's.
export default function PurchaseProfile({ u, onClose, onEdit }) {
  const thisMonth = today().slice(0, 7);
  const [month, setMonth] = useState(thisMonth);
  const [run, busy] = useAction();
  const state = useAsync(async () => {
    const [now, months, suppliers, list, company] = await Promise.all([api.get(`/purchase/purchases${qs({ month: thisMonth })}`), api.get('/purchase/purchases/months'), api.get('/purchase/suppliers'), api.get('/purchase/materials'), api.get('/system/meta').catch(() => null)]);
    return { now, months, suppliers, list, company: company?.company };
  }, [thisMonth]);
  const save = (path, file) => run(() => downloadCsv(path, file), 'File downloaded');
  const orders = (n) => `${number(n)} ${n === 1 ? 'order' : 'orders'}`;
  return (
    <Modal className="pw" title="Profile" subtitle={u.roleLabel} onClose={onClose}>
      <div className="pw-mat pw-person"><span className="av" aria-hidden="true">{u.name.trim().split(/\s+/).slice(0, 2).map((w) => w[0]).join('').toUpperCase()}</span><span className="t"><b>{u.name}</b><small>{u.roleLabel}{u.active ? '' : ' · Disabled'}</small></span></div>
      <Async state={state}>{(d) => {
        const all = d.months.reduce((a, x) => a + x.entries, 0);
        const inMonth = d.months.find((x) => x.month === month)?.entries || 0;
        return (
          <>
            <Stats items={[['This month', money(sum(d.now, 'total'))], ['Orders', number(all)], ['Suppliers', d.suppliers.length]]} />
            <h3 className="pw-sec">Details<button type="button" className="pw-link" onClick={onEdit}>Edit</button></h3>
            <Rows items={[['Employee ID', u.empId || '—'], ['Mobile', u.phone || '—'], ['Email', u.email], ['Location', u.location || '—'], ['Company', d.company || 'Drona Industries Pvt. Ltd']]} />
            <Link className="pw-li" to="/suppliers"><Truck size={20} aria-hidden="true" /><span className="t"><b>Suppliers</b><small>{d.suppliers.length} suppliers · view or add</small></span><ChevronRight size={18} aria-hidden="true" /></Link>
            <h3 className="pw-sec">Data export</h3>
            <button type="button" className="pw-li" disabled={busy || !all} onClick={() => save('/purchase/purchases', 'drona-purchases-all.csv')}><Download size={20} aria-hidden="true" /><span className="t"><b>Download all purchases</b><small>{orders(all)} · Excel (CSV) file</small></span></button>
            <div className="pw-export">
              <button type="button" className="pw-li" disabled={busy || !inMonth} onClick={() => save(`/purchase/purchases${qs({ month })}`, `drona-purchases-${month}.csv`)}><Download size={20} aria-hidden="true" /><span className="t"><b>Download {monthName(month)}</b><small>{orders(inMonth)}</small></span></button>
              <button type="button" className="step" aria-label="Previous month" onClick={() => setMonth(shiftMonth(month, -1))}><ChevronLeft size={18} /></button>
              <button type="button" className="step" aria-label="Next month" disabled={month >= thisMonth} onClick={() => setMonth(shiftMonth(month, 1))}><ChevronRight size={18} /></button>
            </div>
            <h3 className="pw-sec">About</h3>
            <Link className="pw-li" to="/raw-materials"><Info size={20} aria-hidden="true" /><span className="t"><b>Raw material rate list</b><small>{d.list.rows.length} materials in {d.list.groups.length} groups · dated {date(d.list.asOf)}</small></span><ChevronRight size={18} aria-hidden="true" /></Link>
          </>
        );
      }}</Async>
    </Modal>
  );
}
