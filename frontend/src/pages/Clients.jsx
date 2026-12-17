import { useState, useEffect, useCallback } from 'react';
import { api, showError } from '../lib/api';
import { button, input, mono, row, rowAction, rowActionDanger, table, td, tdActions, textarea, th } from '../lib/styles';
import { EmptyRow, Field, Loading, Modal, PageHeader, SectionHeader } from '../components/ui';

const EMPTY_FORM = { name: '', address: '', phone: '', email: '' };

export default function Clients() {
  const [clients, setClients] = useState(null);
  const [search, setSearch] = useState('');
  const [editing, setEditing] = useState(null); // null = closed, 'new' or a client id
  const [formData, setFormData] = useState(EMPTY_FORM);

  const fetchClients = useCallback(() => {
    return api.get('/clients')
      .then((res) => setClients(res.data))
      .catch((err) => { setClients([]); showError(err, 'Could not load clients.'); });
  }, []);

  useEffect(() => {
    fetchClients();
  }, [fetchClients]);

  const closeModal = () => {
    setEditing(null);
    setFormData(EMPTY_FORM);
  };

  const openAdd = () => {
    setFormData(EMPTY_FORM);
    setEditing('new');
  };

  const openEdit = (client) => {
    setFormData({
      name: client.name,
      address: client.address ?? '',
      phone: client.phone ?? '',
      email: client.email ?? ''
    });
    setEditing(client.id);
  };

  const handleSubmit = (e) => {
    e.preventDefault();
    const request = editing === 'new'
      ? api.post('/clients', formData)
      : api.put(`/clients/${editing}`, formData);
    request.then(() => {
      closeModal();
      fetchClients();
    }).catch((err) => showError(err, 'Could not save the client.'));
  };

  const deleteClient = (client) => {
    if (confirm(`Delete ${client.name}? Their rates, pick-ups, invoices and payments will also be deleted.`)) {
      api.delete(`/clients/${client.id}`)
        .then(() => fetchClients())
        .catch((err) => showError(err, 'Could not delete the client.'));
    }
  };

  if (!clients) return <Loading />;

  const query = search.trim().toLowerCase();
  const filtered = clients.filter((c) =>
    [c.name, c.clientCode, c.phone, c.email].some((v) => (v || '').toLowerCase().includes(query))
  );

  return (
    <div className="flex flex-col gap-10 *:min-w-0">
      <PageHeader title="Clients">
        <button type="button" onClick={openAdd} className={button.primary}>Add client</button>
      </PageHeader>

      <section aria-labelledby="list">
        <SectionHeader id="list" title="All clients" count={clients.length} rule>
          <label className="w-full sm:w-60">
            <span className="sr-only">Search clients</span>
            <input type="search" placeholder="Search name, code or phone" className={input} value={search} onChange={(e) => setSearch(e.target.value)} />
          </label>
        </SectionHeader>
        <div className="relative overflow-x-auto">
          <table className={`${table} min-w-[640px]`}>
            <thead>
              <tr>
                <th className={th}>Code</th>
                <th className={th}>Name</th>
                <th className={th}>Address</th>
                <th className={th}>Contact</th>
                <th className={th}><span className="sr-only">Actions</span></th>
              </tr>
            </thead>
            <tbody>
              {filtered.length === 0 ? (
                <EmptyRow colSpan={5}>{clients.length ? 'No clients match your search.' : 'No clients yet.'}</EmptyRow>
              ) : filtered.map((client) => (
                <tr key={client.id} className={row}>
                  <td className={`${td} ${mono} whitespace-nowrap`}>{client.clientCode}</td>
                  <td className={`${td} font-medium`}>{client.name}</td>
                  <td className={`${td} max-w-xs text-muted`}>{client.address || '—'}</td>
                  <td className={td}>
                    <p>{client.phone || '—'}</p>
                    {client.email && <p className="text-xs text-muted">{client.email}</p>}
                  </td>
                  <td className={tdActions}>
                    <button type="button" onClick={() => openEdit(client)} className={rowAction}>Edit</button>
                    <button type="button" onClick={() => deleteClient(client)} className={rowActionDanger}>Delete</button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </section>

      {editing !== null && (
        <Modal title={editing === 'new' ? 'Add client' : 'Edit client'} onClose={closeModal}>
          <form onSubmit={handleSubmit} className="flex flex-col gap-5">
            <Field label="Company or name">
              <input required autoFocus type="text" className={input} value={formData.name} onChange={(e) => setFormData({ ...formData, name: e.target.value })} />
            </Field>
            <Field label="Address">
              <textarea rows="2" className={textarea} value={formData.address} onChange={(e) => setFormData({ ...formData, address: e.target.value })} />
            </Field>
            <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
              <Field label="Phone">
                <input type="tel" className={input} value={formData.phone} onChange={(e) => setFormData({ ...formData, phone: e.target.value })} />
              </Field>
              <Field label="Email">
                <input type="email" className={input} value={formData.email} onChange={(e) => setFormData({ ...formData, email: e.target.value })} />
              </Field>
            </div>
            <div className="mt-2 flex justify-end gap-3">
              <button type="button" onClick={closeModal} className={button.quiet}>Cancel</button>
              <button type="submit" className={button.primary}>Save client</button>
            </div>
          </form>
        </Modal>
      )}
    </div>
  );
}
