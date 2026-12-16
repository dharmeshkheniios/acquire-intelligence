import { money } from "./data";
import { benchmarkSource, marketBenchmarkFor, nswMarketBenchmarks } from "./lib/market-benchmarks";

export default function MarketBenchmarks({ property }: { property?: { city: string; state: string } }) {
  const benchmark = property && marketBenchmarkFor(property.city, property.state);
  if (property && !benchmark) return null;
  const rows = benchmark ? [benchmark] : nswMarketBenchmarks;
  const { sale, rent } = rows[0];

  return (
    <section className="panel mb-5" aria-label="NSW market benchmarks">
      <div className="panelhead">
        <h2>NSW market benchmarks</h2>
      </div>
      <div className="tablewrap">
        <table>
          <thead>
            <tr>
              <th scope="col">Postcode area</th>
              <th scope="col">
                Median non-strata sale<br />
                <a className="underline" href={sale.workbookUrl}>{sale.periodLabel}</a>
              </th>
              <th scope="col">
                Median weekly rent · 3-bedroom house<br />
                <a className="underline" href={rent.workbookUrl}>{rent.periodLabel}</a>
              </th>
            </tr>
          </thead>
          <tbody>
            {rows.map(row => (
              <tr key={row.postcode}>
                <td><strong>{row.locality}</strong><div className="small muted">NSW {row.postcode}</div></td>
                <td><strong>{money(row.sale.median)}</strong><div className="small muted">{row.sale.salesCount} sales</div></td>
                <td><strong>{money(row.rent.medianWeekly)}/week</strong><div className="small muted">{row.rent.newBondsCount} new bonds</div></td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <div className="px-5 py-3 note">
        These postcode medians provide market context. Feasibility uses the assumptions you enter.
        <br />
        <a className="underline" href={benchmarkSource.reportUrl} target="_blank" rel="noreferrer">
          {benchmarkSource.publisher} · {benchmarkSource.report}
        </a>
        {" · "}
        <a className="underline" href={benchmarkSource.licenseUrl} target="_blank" rel="noreferrer">{benchmarkSource.license}</a>
      </div>
    </section>
  );
}
