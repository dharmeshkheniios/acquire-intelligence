import { money, type Property } from "./data";
import { useWorkspace } from "./lib/cloud";
import { benchmarkSource, marketBenchmarkFor, rentBenchmarkFor, type RentBenchmark } from "./lib/market-benchmarks";

type Subject = Pick<Property, "city" | "state" | "type" | "beds">;

function rentGroup(benchmark: RentBenchmark) {
  const dwelling = benchmark.dwellingType.toLowerCase();
  return benchmark.bedrooms === 0 ? `Bedsitter · ${dwelling}` : `${benchmark.bedrooms}-bedroom ${dwelling}`;
}

export default function MarketBenchmarks({
  property, onUseRent,
}: { property?: Subject; onUseRent?: (benchmark: RentBenchmark) => void }) {
  const { benchmarks } = useWorkspace();
  const benchmark = property && marketBenchmarkFor(benchmarks, property.city, property.state);
  if (property && !benchmark) return null;
  const rows = benchmark ? [benchmark] : benchmarks.results;
  const { sale, rent } = rows[0];
  const checked = benchmarks.checkedAt && new Intl.DateTimeFormat("en-AU", {
    dateStyle: "medium", timeStyle: "short", timeZone: "Australia/Sydney",
  }).format(new Date(benchmarks.checkedAt));

  return (
    <section className="panel mb-5" aria-label="NSW market benchmarks">
      <div className="panelhead">
        <h2>NSW market benchmarks</h2>
        <span className="small muted">{checked ? `NSW release checked ${checked} Sydney time` : "Bundled NSW release"}</span>
      </div>
      <div className="tablewrap">
        <table>
          <thead>
            <tr>
              <th scope="col">Postcode area</th>
              <th scope="col">
                {property ? "Median sale · all dwellings" : "Median sale · non-strata"}<br />
                <a className="underline" href={sale.workbookUrl}>{sale.periodLabel}</a>
              </th>
              <th scope="col">
                {property ? "Median weekly rent · matched dwelling" : "Median weekly rent · 3-bedroom house"}<br />
                <a className="underline" href={rent.workbookUrl}>{rent.periodLabel}</a>
              </th>
            </tr>
          </thead>
          <tbody>
            {rows.map(row => {
              const saleReference = property ? row.salesByTitle.find(series => series.dwellingType === "All dwellings") : row.sale;
              const rentReference = property ? rentBenchmarkFor(row, property.type, property.beds) : row.rent;
              return (
                <tr key={row.postcode}>
                  <td><strong>{row.locality}</strong><div className="small muted">NSW {row.postcode}</div></td>
                  <td>{saleReference && <>
                    <strong>{money(saleReference.median)}</strong>
                    <div className="small muted">{saleReference.salesCount ?? "11–30"} sales</div>
                  </>}</td>
                  <td>{rentReference ? <>
                    <strong>{money(rentReference.medianWeekly)}/week</strong>
                    <div className="small muted">
                      {property && <>{rentGroup(rentReference)} · </>}
                      {rentReference.newBondsCount ?? "11–30"} new bonds
                    </div>
                    {onUseRent && rentReference.newBondsCount !== null && (
                      <button className="btn mt-2" type="button" onClick={() => onUseRent(rentReference)}>
                        Use median as weekly rent
                      </button>
                    )}
                  </> : <span className="muted">No published rent for this dwelling type and bedroom group</span>}</td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
      <div className="px-5 py-3 note">
        Sale medians reflect postcode transactions. Rent medians reflect newly lodged private rental bonds.
        Feasibility uses your scenario inputs.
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
