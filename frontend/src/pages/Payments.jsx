import { useState, useEffect, useCallback, useRef } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { api, showError, todayISO, formatDay, formatMoney } from '../lib/api';
import { button, input, mono, row, rowActionDanger, table, td, tdActions, th } from '../lib/styles';
import { EmptyRow, Field, Loading, Modal, PageHeader, SectionHeader } from '../components/ui';

const MODES = ['Cash', 'Cheque', 'Online/UPI', 'Bank Transfer'];

const emptyForm = () => ({ clientId: '', invoiceId: '', amount: '', mode: 'Cash', date: todayISO() });

export default function Payments() {
  const [payments, setPayments] = useState(null);
  const [clients, setClients] = useState([]);
  const [invoices, setInvoices] = useState([]);
  const [open, setOpen] = useState(false);
  const [formData, setFormData] = useState(emptyForm);
  const [searchParams, setSearchParams] = useSearchParams();
  // "Record payment" on an invoice opens this page with ?invoice=<id>
  const pendingInvoice = useRef(searchParams.get('invoice'));

  const fetchData = useCallback(() => {
    return Promise.all([api.get('/payments'), api.get('/clients'), api.get('/invoices')])
      .then(([pRes, cRes, iRes]) => {
        setPayments(pRes.data);
        setClients(cRes.data);
        setInvoices(iRes.data);

        const inv = pendingInvoice.current && iRes.data.find((i) => String(i.id) === pendingInvoice.current);
        pendingInvoice.current = null;
        if (inv) {
          setFormData({ ...emptyForm(), clientId: String(inv.clientId), invoiceId: String(inv.id), amount: String(inv.balance || '') });
          setOpen(true);
          setSearchParams({}, { replace: true });
        }
      })
      .catch((err) => { setPayments((prev) => prev ?? []); showError(err, 'Could not load payments.'); });
  }, [setSearchParams]);

  useEffect(() => {
    fetchData();
  }, [fetchData]);

  const close = () => {
    setOpen(false);
    setFormData(emptyForm());
  };

  const handleSubmit = (e) => {
    e.preventDefault();
    api.post('/payments', formData).then(() => {
      close();
      fetchData();
    }).catch((err) => showError(err, 'Could not save the payment.'));
  };

  const handleDelete = (p) => {
    if (confirm(`Delete the ${formatMoney(p.amount)} payment from ${p.client?.name || 'this client'}?`)) {
      api.delete(`/payments/${p.id}`)
        .then(() => fetchData())
        .catch((err) => showError(err, 'Could not delete the payment.'));
    }
  };

  if (!payments) return <Loading />;

  const clientInvoices = invoices.filter((i) => String(i.clientId) === formData.clientId);
  const chosenInvoice = invoices.find((i) => String(i.id) === formData.invoiceId);
  const total = payments.reduce((sum, p) => sum + p.amount, 0);

  return (
    <div className="flex flex-col gap-10 *:min-w-0">
      <PageHeader title="Payments">
        <button type="button" onClick={() => { setFormData(emptyForm()); setOpen(true); }} className={button.primary}>Record payment</button>
      </PageHeader>

      <section aria-labelledby="list">
        <SectionHeader id="list" title="Received" count={payments.length} rule>
          <p className="text-[13px] text-muted">Total <span className="font-medium text-ink tabular-nums">{formatMoney(total)}</span></p>
        </SectionHeader>
        <div className="relative overflow-x-auto">
          <table className={`${table} min-w-[640px]`}>
            <thead>
              <tr>
                <th className={th}>Date</th>
                <th className={th}>Client</th>
                <th className={th}>Against</th>
                <th className={th}>Mode</th>
                <th className={`${th} text-right`}>Amount</th>
                <th className={th}><span className="sr-only">Actions</span></th>
              </tr>
            </thead>
            <tbody>
              {payments.length === 0 ? (
                <EmptyRow colSpan={6}>No payments yet.</EmptyRow>
              ) : payments.map((p) => (
                <tr key={p.id} className={row}>
                  <td className={`${td} whitespace-nowrap text-muted`}>{formatDay(p.date, { utc: true })}</td>
                  <td className={td}>{p.client?.name}</td>
                  <td className={td}>
                    {p.invoice
                      ? <Link to={`/invoices/${p.invoice.id}`} className={`${mono} text-muted hover:text-ink hover:underline`}>{p.invoice.invoiceNumber}</Link>
                      : <span className="text-muted">On account</span>}
                  </td>
                  <td className={`${td} text-muted`}>{p.mode}</td>
                  <td className={`${td} text-right whitespace-nowrap`}>{formatMoney(p.amount)}</td>
                  <td className={tdActions}>
                    <button type="button" onClick={() => handleDelete(p)} className={rowActionDanger}>Delete</button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </section>

      {open && (
        <Modal title="Record payment" onClose={close}>
          <form onSubmit={handleSubmit} className="flex flex-col gap-5">
            <Field label="Client">
              <select required className={input} value={formData.clientId} onChange={(e) => setFormData({ ...formData, clientId: e.target.value, invoiceId: '' })}>
                <option value="">Choose a client</option>
                {clients.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
              </select>
            </Field>

            <Field label="Against invoice" hint={chosenInvoice ? `${formatMoney(chosenInvoice.balance)} still due on this invoice` : 'Leave as “On account” for an advance or a general payment.'}>
              <select
                className={input}
                value={formData.invoiceId}
                disabled={!formData.clientId}
                onChange={(e) => {
                  const inv = invoices.find((i) => String(i.id) === e.target.value);
                  setFormData({ ...formData, invoiceId: e.target.value, amount: inv ? String(inv.balance || '') : formData.amount });
                }}
              >
                <option value="">On account</option>
                {clientInvoices.map((i) => (
                  <option key={i.id} value={i.id}>
                    {i.invoiceNumber} · {i.status === 'paid' ? 'paid' : `${formatMoney(i.balance)} due`}
                  </option>
                ))}
              </select>
            </Field>

            <div className="grid grid-cols-2 gap-4">
              <Field label="Amount (₹)">
                <input type="number" step="0.01" min="0.01" required className={input} value={formData.amount} onChange={(e) => setFormData({ ...formData, amount: e.target.value })} />
              </Field>
              <Field label="Date">
                <input type="date" required className={input} value={formData.date} onChange={(e) => setFormData({ ...formData, date: e.target.value })} />
              </Field>
            </div>

            <Field label="Mode">
              <select className={input} value={formData.mode} onChange={(e) => setFormData({ ...formData, mode: e.target.value })}>
                {MODES.map((m) => <option key={m}>{m}</option>)}
              </select>
            </Field>

            <div className="mt-2 flex justify-end gap-3">
              <button type="button" onClick={close} className={button.quiet}>Cancel</button>
              <button type="submit" className={button.primary}>Save payment</button>
            </div>
          </form>
        </Modal>
      )}
    </div>
  );
}
