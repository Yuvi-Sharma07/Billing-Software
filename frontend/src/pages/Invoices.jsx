import { useState, useEffect, useCallback } from 'react';
import { Link } from 'react-router-dom';
import { api, showError, formatDay, formatMoney, plural, PAYMENT_STATUS } from '../lib/api';
import { button, input, mono, row, rowAction, rowActionDanger, table, td, tdActions, th } from '../lib/styles';
import { EmptyRow, Field, Loading, Modal, PageHeader, Status } from '../components/ui';

const round2 = (n) => Math.round((n + Number.EPSILON) * 100) / 100;

const FILTERS = [
  { id: 'all', label: 'All', test: () => true },
  { id: 'open', label: 'Unpaid', test: (inv) => inv.status !== 'paid' },
  { id: 'paid', label: 'Paid', test: (inv) => inv.status === 'paid' }
];

export default function Invoices() {
  const [invoices, setInvoices] = useState(null);
  const [clients, setClients] = useState([]);
  const [defaultTaxRate, setDefaultTaxRate] = useState('18');
  const [show, setShow] = useState('all');
  const [editing, setEditing] = useState(null); // null = closed, 'new' or an invoice id
  const [formData, setFormData] = useState({ clientId: '', pickupIds: [], taxRate: '18' });
  // Pickups loaded for a given client/invoice; `key` says which one.
  const [pickupState, setPickupState] = useState({ key: '', pickups: [] });
  const [amounts, setAmounts] = useState({});

  const fetchData = useCallback(() => {
    return Promise.all([api.get('/invoices'), api.get('/clients'), api.get('/settings')])
      .then(([invRes, cliRes, setRes]) => {
        setInvoices(invRes.data);
        setClients(cliRes.data);
        setDefaultTaxRate(String(setRes.data?.taxRate ?? 18));
      })
      .catch((err) => { setInvoices((prev) => prev ?? []); showError(err, 'Could not load invoices.'); });
  }, []);

  useEffect(() => {
    fetchData();
  }, [fetchData]);

  const editingId = typeof editing === 'number' ? editing : null;
  const pickupKey = editing !== null && formData.clientId ? `${formData.clientId}:${editingId ?? ''}` : '';
  const pickupsLoaded = pickupState.key === pickupKey;
  const available = pickupKey && pickupsLoaded ? pickupState.pickups : [];

  useEffect(() => {
    if (!pickupKey) return;
    let cancelled = false;
    const url = editingId
      ? `/pickups/unbilled/${formData.clientId}?invoiceId=${editingId}`
      : `/pickups/unbilled/${formData.clientId}`;
    api.get(url).then((res) => {
      if (cancelled) return;
      const initial = {};
      res.data.forEach((p) => { initial[p.id] = String(p.amount); });
      setAmounts(initial);
      setPickupState({ key: pickupKey, pickups: res.data });
    }).catch((err) => {
      if (!cancelled) showError(err, 'Could not load pick-ups for this client.');
    });
    return () => { cancelled = true; };
  }, [pickupKey, formData.clientId, editingId]);

  const amountFor = (id) => parseFloat(amounts[id]) || 0;
  const selected = available.filter((p) => formData.pickupIds.includes(String(p.id)));
  const subtotal = round2(selected.reduce((sum, p) => sum + amountFor(p.id), 0));
  const tax = round2(subtotal * ((parseFloat(formData.taxRate) || 0) / 100));
  const grandTotal = round2(subtotal + tax);

  const clearPickups = () => {
    setPickupState({ key: '', pickups: [] });
    setAmounts({});
  };

  const closeModal = () => {
    setEditing(null);
    clearPickups();
    setFormData({ clientId: '', pickupIds: [], taxRate: defaultTaxRate });
  };

  const openNew = () => {
    clearPickups();
    setFormData({ clientId: '', pickupIds: [], taxRate: defaultTaxRate });
    setEditing('new');
  };

  const openEdit = async (inv) => {
    try {
      const { data } = await api.get(`/invoices/${inv.id}`);
      clearPickups();
      setFormData({
        clientId: String(data.clientId),
        pickupIds: data.items.map((i) => String(i.pickupId)),
        taxRate: String(round2(data.taxRate ?? 0))
      });
      setEditing(data.id);
    } catch (err) {
      showError(err, 'Could not open the invoice.');
    }
  };

  const togglePickup = (id, on) => {
    const key = String(id);
    setFormData({
      ...formData,
      pickupIds: on ? [...formData.pickupIds, key] : formData.pickupIds.filter((x) => x !== key)
    });
  };

  const allSelected = available.length > 0 && selected.length === available.length;
  const toggleAll = () => {
    setFormData({ ...formData, pickupIds: allSelected ? [] : available.map((p) => String(p.id)) });
  };

  const handleSave = (e) => {
    e.preventDefault();
    if (formData.pickupIds.length === 0) return alert('Select at least one pick-up.');
    const payload = {
      clientId: formData.clientId,
      taxRate: formData.taxRate,
      items: formData.pickupIds.map((id) => ({ pickupId: id, amount: amountFor(id) }))
    };
    const request = editingId ? api.put(`/invoices/${editingId}`, payload) : api.post('/invoices', payload);
    request.then(() => {
      closeModal();
      fetchData();
    }).catch((err) => showError(err, 'Could not save the invoice.'));
  };

  const handleDelete = (inv) => {
    const note = inv.received > 0 ? ' Payments recorded against it are kept as general payments.' : '';
    if (confirm(`Delete ${inv.invoiceNumber}? Its pick-ups become unbilled again.${note}`)) {
      api.delete(`/invoices/${inv.id}`)
        .then(() => fetchData())
        .catch((err) => showError(err, 'Could not delete the invoice.'));
    }
  };

  if (!invoices) return <Loading />;

  const filter = FILTERS.find((f) => f.id === show);
  const shown = invoices.filter(filter.test);
  const unpaidTotal = invoices.reduce((sum, inv) => sum + (inv.status === 'paid' ? 0 : inv.balance), 0);

  return (
    <div className="flex flex-col gap-8 *:min-w-0">
      <PageHeader title="Invoices">
        <button type="button" onClick={openNew} className={button.primary}>New invoice</button>
      </PageHeader>

      <section aria-labelledby="list">
        <h2 id="list" className="sr-only">Invoice list</h2>
        <div className="flex flex-wrap items-center justify-between gap-3 border-b border-ink pb-3">
          <div role="group" aria-label="Show" className="flex gap-1">
            {FILTERS.map((f) => {
              const on = f.id === show;
              return (
                <button
                  key={f.id}
                  type="button"
                  aria-pressed={on}
                  onClick={() => setShow(f.id)}
                  className={`h-11 rounded-md border px-4 text-[13px] ${on ? 'border-ink bg-ink text-white' : 'border-field text-ink hover:border-ink'}`}
                >
                  {f.label} <span className={on ? 'text-white/70' : 'text-muted'}>{invoices.filter(f.test).length}</span>
                </button>
              );
            })}
          </div>
          <p className="text-[13px] text-muted">
            Due on unpaid invoices <span className={`font-medium tabular-nums ${unpaidTotal > 0 ? 'text-owe' : 'text-ink'}`}>{formatMoney(unpaidTotal)}</span>
          </p>
        </div>

        <div className="relative overflow-x-auto">
          <table className={`${table} min-w-[760px]`}>
            <thead>
              <tr>
                <th className={th}>Invoice</th>
                <th className={th}>Client</th>
                <th className={`${th} text-right`}>Pick-ups</th>
                <th className={`${th} text-right`}>Total</th>
                <th className={`${th} text-right`}>Received</th>
                <th className={th}>Status</th>
                <th className={th}><span className="sr-only">Actions</span></th>
              </tr>
            </thead>
            <tbody>
              {shown.length === 0 ? (
                <EmptyRow colSpan={7}>{invoices.length ? 'No invoices here.' : 'No invoices yet. Bill your pick-ups with New invoice.'}</EmptyRow>
              ) : shown.map((inv) => (
                <tr key={inv.id} className={row}>
                  <td className={td}>
                    <Link to={`/invoices/${inv.id}`} className={`${mono} hover:underline`}>{inv.invoiceNumber}</Link>
                    <p className="text-xs text-muted">{formatDay(inv.date)}</p>
                  </td>
                  <td className={td}>{inv.client?.name}</td>
                  <td className={`${td} text-right text-muted`}>{inv.pickupCount}</td>
                  <td className={`${td} text-right whitespace-nowrap`}>{formatMoney(inv.grandTotal)}</td>
                  <td className={`${td} text-right whitespace-nowrap text-muted`}>{inv.received > 0 ? formatMoney(inv.received) : '—'}</td>
                  <td className={td}><Status {...PAYMENT_STATUS[inv.status]} /></td>
                  <td className={tdActions}>
                    <button type="button" onClick={() => openEdit(inv)} className={rowAction}>Edit</button>
                    <button type="button" onClick={() => handleDelete(inv)} className={rowActionDanger}>Delete</button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </section>

      {editing !== null && (
        <Modal title={editingId ? 'Edit invoice' : 'New invoice'} onClose={closeModal} wide>
          <form onSubmit={handleSave} className="flex flex-col gap-6">
            <Field label="Client">
              <select required className={input} value={formData.clientId} onChange={(e) => setFormData({ ...formData, clientId: e.target.value, pickupIds: [] })}>
                <option value="">Choose a client</option>
                {clients.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
              </select>
            </Field>

            {formData.clientId && (
              <div role="group" aria-labelledby="bill-pickups" className="flex flex-col gap-2">
                <div className="flex items-center justify-between gap-3">
                  <p id="bill-pickups" className="text-[13px] text-muted">Pick-ups to bill</p>
                  {available.length > 1 && (
                    <button type="button" onClick={toggleAll} className="-my-3 h-11 text-[13px] text-muted hover:text-ink">
                      {allSelected ? 'Clear all' : 'Select all'}
                    </button>
                  )}
                </div>
                <div className="max-h-72 overflow-y-auto border-y border-line">
                  {!pickupsLoaded ? (
                    <p className="py-6 text-center text-muted">Loading pick-ups…</p>
                  ) : available.length === 0 ? (
                    <p className="py-6 text-center text-muted">This client has no unbilled pick-ups.</p>
                  ) : available.map((p) => (
                    <div key={p.id} className="flex items-center gap-3 border-b border-line-soft last:border-b-0">
                      <label className="flex min-h-12 min-w-0 flex-1 items-center gap-3">
                        <input
                          type="checkbox"
                          className="size-4 shrink-0 accent-ink"
                          checked={formData.pickupIds.includes(String(p.id))}
                          onChange={(e) => togglePickup(p.id, e.target.checked)}
                        />
                        <span className={`${mono} shrink-0`}>{p.cNoteNumber}</span>
                        <span className="truncate text-muted">{formatDay(p.date, { utc: true })} · {p.destinationCity}</span>
                      </label>
                      <label className="flex shrink-0 items-center gap-1 text-muted">
                        <span className="sr-only">Amount for {p.cNoteNumber}</span>₹
                        <input
                          type="number"
                          step="0.01"
                          min="0"
                          className="h-10 w-28 rounded-md border border-field bg-white px-2 text-right text-sm text-ink focus:border-ink focus:outline-none focus:ring-1 focus:ring-ink"
                          value={amounts[p.id] ?? String(p.amount)}
                          onChange={(e) => setAmounts((prev) => ({ ...prev, [p.id]: e.target.value }))}
                        />
                      </label>
                    </div>
                  ))}
                </div>
              </div>
            )}

            <div className="flex flex-wrap items-end justify-between gap-6">
              <Field label="Tax rate (%)" className="w-32">
                <input type="number" step="0.01" min="0" required className={input} value={formData.taxRate} onChange={(e) => setFormData({ ...formData, taxRate: e.target.value })} />
              </Field>
              <dl className="flex min-w-60 flex-col gap-1 tabular-nums">
                <div className="flex justify-between gap-6"><dt className="text-muted">Subtotal · {plural(selected.length, 'pick-up')}</dt><dd>{formatMoney(subtotal)}</dd></div>
                <div className="flex justify-between gap-6"><dt className="text-muted">Tax</dt><dd>{formatMoney(tax)}</dd></div>
                <div className="mt-2 flex items-baseline justify-between gap-6 border-t border-ink pt-2">
                  <dt className="font-medium">Total</dt>
                  <dd className="text-lg font-medium">{formatMoney(grandTotal)}</dd>
                </div>
              </dl>
            </div>

            <div className="flex justify-end gap-3">
              <button type="button" onClick={closeModal} className={button.quiet}>Cancel</button>
              <button type="submit" disabled={!formData.clientId || selected.length === 0} className={button.primary}>
                {editingId ? 'Save changes' : 'Create invoice'}
              </button>
            </div>
          </form>
        </Modal>
      )}
    </div>
  );
}
