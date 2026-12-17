import { useState, useEffect } from 'react';
import { useParams, Link } from 'react-router-dom';
import { api, errorMessage, formatDay, formatLongDate, formatMoney, formatWeight, PAYMENT_STATUS } from '../lib/api';
import { button } from '../lib/styles';
import { Loading, Status } from '../components/ui';

export default function InvoiceDetail() {
  const { id } = useParams();
  const [invoice, setInvoice] = useState(null);
  const [settings, setSettings] = useState(null);
  const [error, setError] = useState(null);

  useEffect(() => {
    let cancelled = false;
    Promise.all([api.get(`/invoices/${id}`), api.get('/settings')])
      .then(([invRes, setRes]) => {
        if (cancelled) return;
        setError(null);
        setInvoice(invRes.data);
        setSettings(setRes.data);
      })
      .catch((err) => {
        if (!cancelled) setError(errorMessage(err, 'Could not load this invoice.'));
      });
    return () => { cancelled = true; };
  }, [id]);

  if (error) {
    return (
      <div className="flex flex-col items-center gap-4 py-16 text-center">
        <p className="text-owe">{error}</p>
        <Link to="/invoices" className="text-[13px] text-muted underline hover:text-ink">Back to invoices</Link>
      </div>
    );
  }
  if (!invoice || !settings || String(invoice.id) !== id) return <Loading />;

  const taxRate = Math.round(invoice.taxRate * 100) / 100;

  return (
    <div className="flex flex-col gap-6 *:min-w-0">
      <div className="flex flex-wrap items-center justify-between gap-3 print:hidden">
        <div className="flex items-center gap-4">
          <Link to="/invoices" className="-ml-2 inline-flex h-11 items-center rounded-md px-2 text-[13px] text-muted hover:bg-hover hover:text-ink">← Invoices</Link>
          <Status {...PAYMENT_STATUS[invoice.status]} />
          {invoice.status !== 'paid' && invoice.received > 0 && (
            <span className="text-[13px] text-muted">{formatMoney(invoice.balance)} still due</span>
          )}
        </div>
        <div className="flex flex-wrap gap-3">
          {invoice.status !== 'paid' && (
            <Link to={`/payments?invoice=${invoice.id}`} className={button.secondary}>Record payment</Link>
          )}
          <button type="button" onClick={() => window.print()} className={button.primary}>Print or save PDF</button>
        </div>
      </div>

      {/* The printable invoice */}
      <article className="mx-auto flex min-h-[1000px] w-full max-w-[820px] flex-col rounded-lg border border-line bg-white px-8 py-10 text-[13px] leading-relaxed sm:px-[72px] sm:pt-[72px] sm:pb-14 print:min-h-0 print:max-w-none print:rounded-none print:border-0 print:p-0">
        <header className="flex items-start justify-between gap-8">
          <div>
            <p className="text-lg font-semibold tracking-[-0.01em]">{settings.companyName}</p>
            {settings.address
              ? <p className="whitespace-pre-line text-muted">{settings.address}</p>
              : <p className="text-muted print:hidden">Add your address in <Link to="/settings" className="underline">Settings</Link> to show it here.</p>}
          </div>
          <h1 className="text-[13px] font-medium tracking-[0.12em] text-muted uppercase">Invoice</h1>
        </header>

        <section aria-label="Invoice details" className="mt-16 grid grid-cols-1 gap-6 border-t border-ink pt-4 sm:grid-cols-3">
          <div>
            <p className="text-[11px] text-muted">Billed to</p>
            <p className="mt-1 font-medium">{invoice.client.name}</p>
            {invoice.client.address && <p className="whitespace-pre-line text-muted">{invoice.client.address}</p>}
            {invoice.client.phone && <p className="text-muted">{invoice.client.phone}</p>}
          </div>
          <div>
            <p className="text-[11px] text-muted">Invoice no.</p>
            <p className="mt-1 font-mono">{invoice.invoiceNumber}</p>
          </div>
          <div>
            <p className="text-[11px] text-muted">Date</p>
            <p className="mt-1 tabular-nums">{formatLongDate(invoice.date)}</p>
          </div>
        </section>

        <table className="mt-14 w-full border-collapse text-left">
          <thead>
            <tr className="text-[11px] text-muted">
              <th className="border-b border-field pr-3 pb-2.5 font-medium">C-Note</th>
              <th className="border-b border-field px-3 pb-2.5 font-medium">Date</th>
              <th className="border-b border-field px-3 pb-2.5 font-medium">Destination</th>
              <th className="border-b border-field px-3 pb-2.5 text-right font-medium">Weight</th>
              <th className="border-b border-field pb-2.5 pl-3 text-right font-medium">Amount</th>
            </tr>
          </thead>
          <tbody>
            {invoice.items.map((item) => (
              <tr key={item.id} className="break-inside-avoid">
                <td className="border-b border-line-soft py-3 pr-3 font-mono text-xs">{item.pickup.cNoteNumber}</td>
                <td className="border-b border-line-soft px-3 py-3 text-muted">{formatDay(item.pickup.date, { utc: true })}</td>
                <td className="border-b border-line-soft px-3 py-3">{item.pickup.destinationCity}, {item.pickup.destinationState}</td>
                <td className="border-b border-line-soft px-3 py-3 text-right text-muted">{formatWeight(item.pickup.weight)}</td>
                <td className="border-b border-line-soft py-3 pl-3 text-right">{formatMoney(item.pickup.amount)}</td>
              </tr>
            ))}
          </tbody>
        </table>

        <dl className="mt-8 ml-auto flex w-full max-w-72 flex-col gap-2 tabular-nums break-inside-avoid">
          <div className="flex justify-between gap-6"><dt className="text-muted">Subtotal</dt><dd>{formatMoney(invoice.subtotal)}</dd></div>
          <div className="flex justify-between gap-6"><dt className="text-muted">Tax ({taxRate}%)</dt><dd>{formatMoney(invoice.tax)}</dd></div>
          <div className="mt-2 flex items-baseline justify-between gap-6 border-t border-ink pt-3">
            <dt className="font-medium">Total</dt>
            <dd className="text-[22px] leading-tight font-medium tracking-[-0.02em]">{formatMoney(invoice.grandTotal)}</dd>
          </div>
        </dl>

        <footer className="mt-auto flex flex-wrap justify-between gap-6 border-t border-line-soft pt-4 text-[11px] text-muted print:mt-16">
          <span>Thank you for your business.</span>
          <span>Computer-generated invoice · no signature needed</span>
        </footer>
      </article>
    </div>
  );
}
