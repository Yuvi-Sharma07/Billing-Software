import { useState, useEffect, useCallback, useRef } from 'react';
import { Link } from 'react-router-dom';
import { api, showError, todayISO, todayLong, formatDay, formatMoney, formatWeight, plural, INDIA_STATES } from '../lib/api';
import { button, input, mono, row, table, td, th } from '../lib/styles';
import { Checkbox, EmptyRow, Field, Loading, PageHeader, SectionHeader } from '../components/ui';

const DEFAULT_WEIGHT = '0.5';

const emptyForm = () => ({
  date: todayISO(),
  clientId: '',
  cNoteNumber: '',
  destinationState: '',
  destinationCity: '',
  pcs: '1',
  weight: DEFAULT_WEIGHT,
  amount: ''
});

const round2 = (n) => Math.round(n * 100) / 100;

// Prices a pick-up from the client's rate card. Returns the amount (or null
// when there is no rate) and a short note saying how it was worked out.
function priceFor(rates, clientId, state, weight) {
  if (!clientId || !state) return { amount: null, note: 'Choose the client and state to price it from the rate card.' };
  const stateRates = rates.filter((r) => r.clientId === Number(clientId) && r.state.toLowerCase() === state.toLowerCase());
  if (stateRates.length === 0) return { amount: null, note: `No rate for ${state} yet. Enter the amount.` };

  const flat = stateRates.find((r) => r.isFlatRate);
  if (flat) return { amount: flat.flatPrice ?? 0, note: `Flat rate · ${state}` };

  const w = Number(weight) || 0;
  const slab = stateRates.find((r) => w >= r.minWeight && w <= r.maxWeight);
  const use = slab || stateRates.reduce((a, b) => (b.maxWeight > a.maxWeight ? b : a));
  return {
    amount: round2(w * use.pricePerKg),
    note: `${formatWeight(w)} × ${formatMoney(use.pricePerKg)} · ${slab ? `${state} rate` : `nearest ${state} slab`}`
  };
}

export default function Pickups() {
  const [pickups, setPickups] = useState(null);
  const [clients, setClients] = useState([]);
  const [rates, setRates] = useState([]);
  const [editingId, setEditingId] = useState(null);
  const [outsideIndia, setOutsideIndia] = useState(false);
  const [formData, setFormData] = useState(emptyForm);
  const [priceNote, setPriceNote] = useState('Choose the client and state to price it from the rate card.');
  const [search, setSearch] = useState('');
  const cNoteRef = useRef(null);

  const fetchData = useCallback(() => {
    return Promise.all([api.get('/pickups'), api.get('/clients'), api.get('/rates')])
      .then(([pRes, cRes, rRes]) => {
        setPickups(pRes.data);
        setClients(cRes.data);
        setRates(rRes.data);
      })
      .catch((err) => { setPickups((prev) => prev ?? []); showError(err, 'Could not load pick-ups.'); });
  }, []);

  useEffect(() => {
    fetchData();
  }, [fetchData]);

  const stateCode = INDIA_STATES.find((s) => s.name === formData.destinationState)?.isoCode;
  const cities = outsideIndia ? [] : (INDIA_STATES.find((s) => s.isoCode === stateCode)?.cities ?? []);
  const cityOptions = formData.destinationCity && !cities.includes(formData.destinationCity)
    ? [formData.destinationCity, ...cities]
    : cities;

  // Changes fields that affect the price, then re-prices from the rate card.
  const update = (changes) => {
    const next = { ...formData, ...changes };
    const price = priceFor(rates, next.clientId, next.destinationState, next.weight);
    next.amount = price.amount === null ? '' : price.amount.toFixed(2);
    setFormData(next);
    setPriceNote(price.note);
  };

  const resetForm = () => {
    setEditingId(null);
    setOutsideIndia(false);
    setFormData(emptyForm());
    setPriceNote('Choose the client and state to price it from the rate card.');
  };

  const handleSubmit = (e) => {
    e.preventDefault();
    const request = editingId
      ? api.put(`/pickups/${editingId}`, formData)
      : api.post('/pickups', formData);

    request.then(() => {
      if (editingId) {
        resetForm();
      } else {
        // Keep date, client and destination for quick entry of the next pick-up
        const price = priceFor(rates, formData.clientId, formData.destinationState, DEFAULT_WEIGHT);
        setFormData({
          ...formData,
          cNoteNumber: '',
          pcs: '1',
          weight: DEFAULT_WEIGHT,
          amount: price.amount === null ? '' : price.amount.toFixed(2)
        });
        setPriceNote(price.note);
        cNoteRef.current?.focus();
      }
      fetchData();
    }).catch((err) => showError(err, 'Could not save the pick-up. Please check the details.'));
  };

  const handleEdit = (p) => {
    setEditingId(p.id);
    setOutsideIndia(!INDIA_STATES.some((s) => s.name === p.destinationState));
    setFormData({
      date: p.date.split('T')[0],
      clientId: String(p.clientId),
      cNoteNumber: p.cNoteNumber,
      destinationState: p.destinationState,
      destinationCity: p.destinationCity,
      pcs: String(p.pcs),
      weight: String(p.weight),
      amount: String(p.amount)
    });
    setPriceNote('Saved amount. Change the client, state or weight to re-price it.');
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  const handleDelete = (p) => {
    const warning = p.invoiceItem
      ? `${p.cNoteNumber} is on invoice ${p.invoiceItem.invoiceNumber}. Deleting it removes it from that invoice and updates the invoice total. Delete it?`
      : `Delete pick-up ${p.cNoteNumber}?`;
    if (!confirm(warning)) return;
    api.delete(`/pickups/${p.id}`)
      .then(() => {
        if (editingId === p.id) resetForm();
        fetchData();
      })
      .catch((err) => showError(err, 'Could not delete the pick-up.'));
  };

  if (!pickups) return <Loading />;

  const query = search.trim().toLowerCase();
  const shown = pickups.filter((p) =>
    [p.cNoteNumber, p.client?.name, p.destinationCity, p.destinationState, p.invoiceItem?.invoiceNumber]
      .some((v) => (v || '').toLowerCase().includes(query))
  );

  return (
    <div className="flex flex-col gap-10 *:min-w-0">
      <PageHeader eyebrow={todayLong()} title="Pick-ups" />

      <div className="flex flex-wrap items-start gap-14">
        <form aria-labelledby="entry" onSubmit={handleSubmit} className="flex w-full max-w-[360px] flex-[1_1_300px] flex-col gap-5">
          <SectionHeader id="entry" title={editingId ? `Edit ${formData.cNoteNumber}` : 'New entry'} rule>
            {editingId && <button type="button" onClick={resetForm} className="-my-3 h-11 text-[13px] text-muted hover:text-ink">Cancel</button>}
          </SectionHeader>

          <div className="grid grid-cols-2 gap-4">
            <Field label="Date">
              <input type="date" required className={input} value={formData.date} onChange={(e) => setFormData({ ...formData, date: e.target.value })} />
            </Field>
            <Field label="C-Note no.">
              <input
                ref={cNoteRef}
                type="text"
                required
                autoComplete="off"
                className={`${input} font-mono uppercase`}
                value={formData.cNoteNumber}
                onChange={(e) => setFormData({ ...formData, cNoteNumber: e.target.value.toUpperCase() })}
              />
            </Field>
          </div>

          <Field label="Client">
            <select required className={input} value={formData.clientId} onChange={(e) => update({ clientId: e.target.value })}>
              <option value="">Choose a client</option>
              {clients.map((c) => <option key={c.id} value={c.id}>{c.name} · {c.clientCode}</option>)}
            </select>
          </Field>

          <div className="flex flex-col gap-1">
            <div className="grid grid-cols-2 gap-4">
              <Field label="State">
                {outsideIndia ? (
                  <input required type="text" className={input} value={formData.destinationState} onChange={(e) => update({ destinationState: e.target.value })} />
                ) : (
                  <select required className={input} value={formData.destinationState} onChange={(e) => update({ destinationState: e.target.value, destinationCity: '' })}>
                    <option value="">Choose</option>
                    {INDIA_STATES.map((s) => <option key={s.isoCode} value={s.name}>{s.name}</option>)}
                  </select>
                )}
              </Field>
              <Field label="City">
                {outsideIndia ? (
                  <input required type="text" className={input} value={formData.destinationCity} onChange={(e) => setFormData({ ...formData, destinationCity: e.target.value })} />
                ) : (
                  <select required className={input} value={formData.destinationCity} disabled={!stateCode} onChange={(e) => setFormData({ ...formData, destinationCity: e.target.value })}>
                    <option value="">Choose</option>
                    {cityOptions.map((name) => <option key={name} value={name}>{name}</option>)}
                  </select>
                )}
              </Field>
            </div>
            <Checkbox
              label="Outside India"
              checked={outsideIndia}
              onChange={(on) => { setOutsideIndia(on); update({ destinationState: '', destinationCity: '' }); }}
            />
          </div>

          <div className="grid grid-cols-2 gap-4">
            <Field label="Pieces">
              <input type="number" required min="1" step="1" className={input} value={formData.pcs} onChange={(e) => setFormData({ ...formData, pcs: e.target.value })} />
            </Field>
            <Field label="Weight (kg)">
              <input type="number" required min="0.01" step="0.01" className={input} value={formData.weight} onChange={(e) => update({ weight: e.target.value })} />
            </Field>
          </div>

          <div className="flex items-end justify-between gap-4 border-y border-line py-4">
            <div className="flex flex-col gap-0.5 text-[13px] text-muted">
              <label htmlFor="amount">Amount (₹)</label>
              <p id="amount-note" className="text-xs">{priceNote}</p>
            </div>
            <input
              id="amount"
              aria-describedby="amount-note"
              type="number"
              placeholder="0.00"
              required
              min="0"
              step="0.01"
              className="h-12 w-36 shrink-0 rounded-md border border-transparent bg-transparent px-2 text-right text-[28px] font-medium tracking-[-0.02em] text-ink placeholder:text-field hover:border-field focus:border-ink focus:bg-white focus:outline-none"
              value={formData.amount}
              onChange={(e) => { setFormData({ ...formData, amount: e.target.value }); setPriceNote('Entered by hand.'); }}
            />
          </div>

          <button type="submit" className={button.primary}>{editingId ? 'Save changes' : 'Save and add next'}</button>
          {editingId && (
            <button
              type="button"
              onClick={() => handleDelete(pickups.find((p) => p.id === editingId))}
              className="inline-flex h-11 items-center self-start rounded-md px-3 text-sm text-muted hover:bg-hover hover:text-owe"
            >
              Delete this pick-up
            </button>
          )}
        </form>

        <section aria-labelledby="list" className="min-w-0 flex-[2_1_480px]">
          <SectionHeader id="list" title="All pick-ups" count={pickups.length} rule>
            <label className="w-full sm:w-60">
              <span className="sr-only">Search pick-ups</span>
              <input type="search" placeholder="Search C-Note, client or city" className={input} value={search} onChange={(e) => setSearch(e.target.value)} />
            </label>
          </SectionHeader>
          <div className="relative overflow-x-auto">
            <table className={`${table} min-w-[480px]`}>
              <thead>
                <tr>
                  <th className={th}>C-Note</th>
                  <th className={th}>Client · to</th>
                  <th className={`${th} text-right`}>Weight</th>
                  <th className={`${th} text-right`}>Amount</th>
                  <th className={th}>Billing</th>
                </tr>
              </thead>
              <tbody>
                {shown.length === 0 ? (
                  <EmptyRow colSpan={5}>{pickups.length ? 'No pick-ups match your search.' : 'No pick-ups yet. Add the first one with the form.'}</EmptyRow>
                ) : shown.map((p) => (
                  <tr key={p.id} className={`${row} ${editingId === p.id ? 'bg-hover' : ''}`}>
                    <td className={td}>
                      <button
                        type="button"
                        onClick={() => handleEdit(p)}
                        aria-label={`Edit ${p.cNoteNumber}`}
                        className={`${mono} -mx-1 -my-3 inline-flex min-h-11 items-center rounded px-1 underline decoration-field underline-offset-4 hover:decoration-ink`}
                      >
                        {p.cNoteNumber}
                      </button>
                      <p className="text-xs text-muted">{formatDay(p.date, { utc: true })}</p>
                    </td>
                    <td className={td}>
                      <p>{p.client?.name}</p>
                      <p className="text-xs text-muted">{p.destinationCity}, {p.destinationState}</p>
                    </td>
                    <td className={`${td} text-right whitespace-nowrap text-muted`}>
                      <p>{formatWeight(p.weight)}</p>
                      <p className="text-xs">{plural(p.pcs, 'pc', 'pcs')}</p>
                    </td>
                    <td className={`${td} text-right whitespace-nowrap`}>{formatMoney(p.amount)}</td>
                    <td className={`${td} whitespace-nowrap text-[13px]`}>
                      {p.invoiceItem
                        ? <Link to={`/invoices/${p.invoiceItem.invoiceId}`} className={`${mono} text-muted hover:text-ink hover:underline`}>{p.invoiceItem.invoiceNumber}</Link>
                        : <span className="text-owe">Not billed</span>}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </section>
      </div>
    </div>
  );
}
