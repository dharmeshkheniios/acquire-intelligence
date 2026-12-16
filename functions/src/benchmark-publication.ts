import { isDeepStrictEqual } from "node:util";
import { lastBenchmarkRefresh, type BenchmarkSnapshot } from "../../app/lib/market-benchmarks.ts";

export function nextBenchmarkPublication(
  previous: BenchmarkSnapshot | undefined,
  incoming: BenchmarkSnapshot & { checkedAt: string },
) {
  const current = previous?.results[0];
  const [candidate] = incoming.results;
  if (current && (
    current.sale.referencePeriod > candidate.sale.referencePeriod ||
    current.rent.referencePeriod > candidate.rent.referencePeriod ||
    (previous?.checkedAt && previous.checkedAt >= incoming.checkedAt)
  )) return null;

  const updated = !previous || !isDeepStrictEqual(previous.results, incoming.results);
  return {
    updated,
    snapshot: { ...incoming, refreshedAt: updated ? incoming.checkedAt : lastBenchmarkRefresh(previous) },
  };
}
