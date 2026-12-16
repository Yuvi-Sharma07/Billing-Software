import { useState, useEffect } from 'react';
import { api, showError, SETTINGS_CHANGED } from '../lib/api';
import { button, input, textarea } from '../lib/styles';
import { Field, Loading, PageHeader, SectionHeader } from '../components/ui';

export default function Settings() {
  const [settings, setSettings] = useState(null);
  const [about, setAbout] = useState(null);
  const [saved, setSaved] = useState(false);

  useEffect(() => {
    api.get('/settings').then((res) => {
      setSettings({
        companyName: res.data?.companyName ?? '',
        address: res.data?.address ?? '',
        taxRate: String(res.data?.taxRate ?? 18)
      });
    }).catch((err) => showError(err, 'Could not load settings.'));
    api.get('/about').then((res) => setAbout(res.data)).catch(() => {});
  }, []);

  useEffect(() => {
    if (!saved) return;
    const timer = setTimeout(() => setSaved(false), 3000);
    return () => clearTimeout(timer);
  }, [saved]);

  const set = (field) => (e) => { setSettings({ ...settings, [field]: e.target.value }); setSaved(false); };

  const handleSubmit = (e) => {
    e.preventDefault();
    api.put('/settings', settings).then(() => {
      setSaved(true);
      window.dispatchEvent(new Event(SETTINGS_CHANGED));
    }).catch((err) => showError(err, 'Could not save settings.'));
  };

  if (!settings) return <Loading />;

  return (
    <div className="flex max-w-xl flex-col gap-12">
      <PageHeader title="Settings" />

      <form aria-labelledby="company" onSubmit={handleSubmit} className="flex flex-col gap-5">
        <SectionHeader id="company" title="Your company" rule />
        <Field label="Company name">
          <input type="text" required className={input} value={settings.companyName} onChange={set('companyName')} />
        </Field>
        <Field label="Address" hint="Printed at the top of every invoice.">
          <textarea rows="3" className={textarea} value={settings.address} onChange={set('address')} />
        </Field>
        <Field label="Default tax rate (%)" hint="Used for new invoices. You can change it on each invoice." className="max-w-48">
          <input type="number" step="0.01" min="0" required className={input} value={settings.taxRate} onChange={set('taxRate')} />
        </Field>
        <div className="flex items-center gap-4">
          <button type="submit" className={button.primary}>Save changes</button>
          <p role="status" className="text-[13px] text-paid">{saved ? 'Saved.' : ''}</p>
        </div>
      </form>

      {about && (
        <section aria-labelledby="data" className="flex flex-col gap-4">
          <SectionHeader id="data" title="Your data" rule />
          <p className="text-muted">Everything is saved in one file on this PC. Nothing is sent to the internet.</p>
          <dl className="flex flex-col gap-4">
            <div>
              <dt className="text-[13px] text-muted">Data file</dt>
              <dd className="mt-1 font-mono text-[13px] break-all">{about.dataFile}</dd>
            </div>
            <div>
              <dt className="text-[13px] text-muted">Daily backups (last {about.backupsKept} kept)</dt>
              <dd className="mt-1 font-mono text-[13px] break-all">{about.backupFolder}</dd>
            </div>
          </dl>
          <p className="text-muted">To move everything to another PC, close the app and copy the whole app folder, data included.</p>
        </section>
      )}
    </div>
  );
}
