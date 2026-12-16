import { useState, useEffect, useCallback } from 'react';
import { api, showError, formatMoney, INDIA_STATES } from '../lib/api';
import { button, input, row, rowAction, rowActionDanger, table, td, tdActions, th } from '../lib/styles';
import { Checkbox, EmptyRow, Field, Loading, Modal, PageHeader, SectionHeader } from '../components/ui';

const EMPTY_FORM = { clientId: '', state: '', minWeight: '0', maxWeight: '0', pricePerKg: '0', isFlatRate: false, flatPrice: '0' };

const isIndianState = (name) => INDIA_STATES.some((s) => s.name === name);

export default function Rates() {
  const [rates, setRates] = useState(null);
  const [clients, setClients] = useState([]);
  const [filterClient, setFilterClient] = useState('');
  const [editing, setEditing] = useState(null); // null = closed, 'new' or a rate id
  const [outsideIndia, setOutsideIndia] = useState(false);
  const [formData, setFormData] = useState(EMPTY_FORM);

  const fetchRates = useCallback(() => {
    return api.get('/rates')
      .then((res) => setRates(res.data))
      .catch((err) => { setRates([]); showError(err, 'Could not load rates.'); });
  }, []);

  useEffect(() => {
    fetchRates();
    api.get('/clients')
      .then((res) => setClients(res.data))
      .catch((err) => showError(err, 'Could not load clients.'));
  }, [fetchRates]);

  const closeModal = () => {
    setEditing(null);
    setFormData(EMPTY_FORM);
    setOutsideIndia(false);
  };

  const openAdd = () => {
    setFormData({ ...EMPTY_FORM, clientId: filterClient });
    setOutsideIndia(false);
    setEditing('new');
  };

  const openEdit = (rate) => {
    setFormData({
      clientId: String(rate.clientId),
      state: rate.state,
      minWeight: String(rate.minWeight),
      maxWeight: String(rate.maxWeight),
      pricePerKg: String(rate.pricePerKg),
      isFlatRate: rate.isFlatRate,
      flatPrice: String(rate.flatPrice ?? 0)
    });
    setOutsideIndia(!isIndianState(rate.state));
    setEditing(rate.id);
  };

  const handleSubmit = (e) => {
    e.preventDefault();
    const request = editing === 'new'
      ? api.post('/rates', formData)
      : api.put(`/rates/${editing}`, formData);
    request.then(() => {
      closeModal();
      fetchRates();
    }).catch((err) => showError(err, 'Could not save the rate.'));
  };

  const deleteRate = (rate) => {
    if (confirm(`Delete the ${rate.state} rate for ${rate.client?.name || 'this client'}?`)) {
      api.delete(`/rates/${rate.id}`)
        .then(() => fetchRates())
        .catch((err) => showError(err, 'Could not delete the rate.'));
    }
  };

  if (!rates) return <Loading />;

  const shown = rates
    .filter((r) => !filterClient || r.clientId === Number(filterClient))
    .sort((a, b) =>
      (a.client?.name || '').localeCompare(b.client?.name || '') ||
      a.state.localeCompare(b.state) ||
      a.minWeight - b.minWeight
    );

  const set = (field) => (e) => setFormData({ ...formData, [field]: e.target.value });

  return (
    <div className="flex flex-col gap-10 *:min-w-0">
      <PageHeader title="Rates">
        <button type="button" onClick={openAdd} className={button.primary}>Add rate</button>
      </PageHeader>

      <section aria-labelledby="list">
        <SectionHeader id="list" title="Rate card" count={shown.length} rule>
          <label className="w-full sm:w-60">
            <span className="sr-only">Show rates for</span>
            <select className={input} value={filterClient} onChange={(e) => setFilterClient(e.target.value)}>
              <option value="">All clients</option>
              {clients.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
            </select>
          </label>
        </SectionHeader>
        <div className="relative overflow-x-auto">
          <table className={`${table} min-w-[640px]`}>
            <thead>
              <tr>
                <th className={th}>Client</th>
                <th className={th}>Destination</th>
                <th className={th}>Weight</th>
                <th className={`${th} text-right`}>Price</th>
                <th className={th}><span className="sr-only">Actions</span></th>
              </tr>
            </thead>
            <tbody>
              {shown.length === 0 ? (
                <EmptyRow colSpan={5}>{rates.length ? 'No rates for this client yet.' : 'No rates yet. Add one to price pick-ups automatically.'}</EmptyRow>
              ) : shown.map((rate) => (
                <tr key={rate.id} className={row}>
                  <td className={td}>{rate.client?.name || 'Unknown'}</td>
                  <td className={td}>{rate.state}</td>
                  <td className={`${td} text-muted`}>{rate.isFlatRate ? 'Any weight' : `${rate.minWeight} – ${rate.maxWeight} kg`}</td>
                  <td className={`${td} text-right whitespace-nowrap`}>
                    {rate.isFlatRate ? formatMoney(rate.flatPrice) : `${formatMoney(rate.pricePerKg)} / kg`}
                    {rate.isFlatRate && <span className="text-muted"> flat</span>}
                  </td>
                  <td className={tdActions}>
                    <button type="button" onClick={() => openEdit(rate)} className={rowAction}>Edit</button>
                    <button type="button" onClick={() => deleteRate(rate)} className={rowActionDanger}>Delete</button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </section>

      {editing !== null && (
        <Modal title={editing === 'new' ? 'Add rate' : 'Edit rate'} onClose={closeModal}>
          <form onSubmit={handleSubmit} className="flex flex-col gap-5">
            <Field label="Client">
              <select required className={input} value={formData.clientId} onChange={set('clientId')}>
                <option value="">Choose a client</option>
                {clients.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
              </select>
            </Field>

            <div className="flex flex-col gap-1">
              <Field label="State">
                {outsideIndia ? (
                  <input required type="text" placeholder="Region or country" className={input} value={formData.state} onChange={set('state')} />
                ) : (
                  <select required className={input} value={formData.state} onChange={set('state')}>
                    <option value="">Choose a state</option>
                    {INDIA_STATES.map((s) => <option key={s.isoCode} value={s.name}>{s.name}</option>)}
                  </select>
                )}
              </Field>
              <Checkbox
                label="Outside India"
                checked={outsideIndia}
                onChange={(on) => { setOutsideIndia(on); setFormData({ ...formData, state: '' }); }}
              />
            </div>

            <Checkbox
              label="Same price for any weight (flat rate)"
              checked={formData.isFlatRate}
              onChange={(on) => setFormData({ ...formData, isFlatRate: on })}
            />

            {formData.isFlatRate ? (
              <Field label="Flat price (₹)">
                <input type="number" step="0.01" min="0" required className={input} value={formData.flatPrice} onChange={set('flatPrice')} />
              </Field>
            ) : (
              <>
                <div className="grid grid-cols-2 gap-4">
                  <Field label="From (kg)">
                    <input type="number" step="0.01" min="0" required className={input} value={formData.minWeight} onChange={set('minWeight')} />
                  </Field>
                  <Field label="Up to (kg)">
                    <input type="number" step="0.01" min={formData.minWeight || 0} required className={input} value={formData.maxWeight} onChange={set('maxWeight')} />
                  </Field>
                </div>
                <Field label="Price per kg (₹)">
                  <input type="number" step="0.01" min="0" required className={input} value={formData.pricePerKg} onChange={set('pricePerKg')} />
                </Field>
              </>
            )}

            <div className="mt-2 flex justify-end gap-3">
              <button type="button" onClick={closeModal} className={button.quiet}>Cancel</button>
              <button type="submit" className={button.primary}>Save rate</button>
            </div>
          </form>
        </Modal>
      )}
    </div>
  );
}
