import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { api, errorMessage, formatDay, formatMoney, formatMoneyShort, plural, todayLong } from '../lib/api';
import { button, mono, row, table, td, th } from '../lib/styles';
import { EmptyRow, Loading, PageHeader, SectionHeader } from '../components/ui';

const SHOWN_DEBTORS = 5;

function Stat({ label, value, note, tone }) {
  return (
    <div className="bg-paper py-5 pr-6 pl-6">
      <p className="text-[13px] text-muted">{label}</p>
      <p className={`mt-2 text-[32px] leading-tight font-medium tracking-[-0.02em] tabular-nums ${tone || ''}`}>{value}</p>
      <p className="mt-1 text-xs text-muted">{note}</p>
    </div>
  );
}

function owingNote(o) {
  if (!o.unpaidInvoices) return 'Balance on account';
  const parts = [plural(o.unpaidInvoices, 'unpaid invoice')];
  if (o.oldestDays !== null) parts.push(o.oldestDays === 0 ? 'oldest today' : `oldest ${plural(o.oldestDays, 'day')}`);
  return parts.join(' · ');
}

export default function Dashboard() {
  const [data, setData] = useState(null);
  const [error, setError] = useState('');

  useEffect(() => {
    api.get('/dashboard')
      .then((res) => setData(res.data))
      .catch((err) => setError(errorMessage(err, 'Could not load the overview.')));
  }, []);

  if (error) return <p className="py-16 text-center text-owe">{error}</p>;
  if (!data) return <Loading />;

  const debtors = data.owing.slice(0, SHOWN_DEBTORS);
  const others = data.owing.slice(SHOWN_DEBTORS);
  const othersTotal = others.reduce((sum, o) => sum + o.amount, 0);

  return (
    <div className="flex flex-col gap-12 *:min-w-0">
      <PageHeader eyebrow={todayLong()} title="Overview">
        <Link to="/pickups" className={button.primary}>New pick-up</Link>
      </PageHeader>

      <section
        aria-label="Totals"
        className="grid grid-cols-2 gap-px border-t border-b border-t-ink border-b-line bg-line lg:grid-cols-4 max-lg:[&>*:nth-child(odd)]:pl-0 lg:[&>*:first-child]:pl-0"
      >
        <Stat label="Billed" value={formatMoneyShort(data.revenue)} note={plural(data.invoiceCount, 'invoice')} />
        <Stat
          label="Outstanding"
          value={formatMoneyShort(data.pendingPayments)}
          note={data.owing.length ? `${plural(data.owing.length, 'client')} owe` : 'All paid up'}
          tone={data.pendingPayments > 0 ? 'text-owe' : ''}
        />
        <Stat
          label="Pick-ups today"
          value={data.todayPickups}
          note={data.todayUnbilled ? `${data.todayUnbilled} not yet billed` : 'None waiting to bill'}
        />
        <Stat
          label="Clients"
          value={data.clients}
          note={data.clientsThisMonth ? `${data.clientsThisMonth} added this month` : 'None added this month'}
        />
      </section>

      <div className="flex flex-wrap gap-14">
        <section aria-labelledby="recent" className="min-w-0 flex-[2_1_520px]">
          <SectionHeader id="recent" title="Recent pick-ups">
            <Link to="/pickups" className="text-[13px] text-muted hover:text-ink">View all</Link>
          </SectionHeader>
          <div className="relative overflow-x-auto">
            <table className={`${table} min-w-[520px]`}>
              <thead>
                <tr>
                  <th className={th}>Date</th>
                  <th className={th}>C-Note</th>
                  <th className={th}>Client</th>
                  <th className={th}>To</th>
                  <th className={`${th} text-right`}>Amount</th>
                </tr>
              </thead>
              <tbody>
                {data.recentActivity.length === 0 ? (
                  <EmptyRow colSpan={5}>No pick-ups yet. <Link to="/pickups" className="text-ink underline">Add the first one</Link></EmptyRow>
                ) : data.recentActivity.map((p) => (
                  <tr key={p.id} className={row}>
                    <td className={`${td} whitespace-nowrap text-muted`}>{formatDay(p.date, { utc: true })}</td>
                    <td className={`${td} ${mono}`}>{p.cNoteNumber}</td>
                    <td className={td}>{p.client?.name}</td>
                    <td className={`${td} text-muted`}>{p.destinationCity}, {p.destinationState}</td>
                    <td className={`${td} text-right whitespace-nowrap`}>{formatMoney(p.amount)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </section>

        <section aria-labelledby="owed" className="min-w-0 flex-[1_1_260px]">
          <SectionHeader id="owed" title="Who owes">
            <Link to="/payments" className="text-[13px] text-muted hover:text-ink">Payments</Link>
          </SectionHeader>
          <ul className="border-t border-line">
            {debtors.length === 0 && <li className="border-b border-line-soft py-12 text-center text-muted">Nothing owed.</li>}
            {debtors.map((o) => (
              <li key={o.clientId} className="flex justify-between gap-4 border-b border-line-soft py-3.5">
                <div>
                  <p>{o.name}</p>
                  <p className="text-xs text-muted">{owingNote(o)}</p>
                </div>
                <p className="whitespace-nowrap tabular-nums">{formatMoneyShort(o.amount)}</p>
              </li>
            ))}
            {others.length > 0 && (
              <li className="flex justify-between gap-4 border-b border-line-soft py-3.5">
                <div>
                  <p>Others</p>
                  <p className="text-xs text-muted">{plural(others.length, 'client')}</p>
                </div>
                <p className="whitespace-nowrap tabular-nums">{formatMoneyShort(othersTotal)}</p>
              </li>
            )}
          </ul>
        </section>
      </div>
    </div>
  );
}
