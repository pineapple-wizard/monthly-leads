import { diffBeerPermits, fetchBeerPermits, filterBeerVenues, type BeerPermit } from "./tennessee-beer.ts";
import {
  buildNextTennesseeStore,
  loadTennesseeStore,
  saveTennesseeStore,
  type TennesseeStore,
} from "./tennessee-store.ts";
import { fetchTabcRows, processTabcLicenses, type TabcLicense } from "./tennessee-tabc.ts";

export type TennesseeSection<T> = {
  rows: T[];
  error: string | null;
};

export type TennesseeReport = {
  yesterday: string;
  liquor: TennesseeSection<TabcLicense>;
  beerPending: TennesseeSection<BeerPermit>;
  beerIssued: TennesseeSection<BeerPermit>;
  nextStore: TennesseeStore;
};

export async function fetchTennesseeReport(
  yesterday: string,
  storePath?: string,
): Promise<TennesseeReport> {
  const store = await loadTennesseeStore(storePath);

  const liquor = await safeSection(async () => {
    const rows = await fetchTabcRows();
    return processTabcLicenses(rows, yesterday, store.addressHistory);
  });

  const beer = await safeSection(async () => {
    const rows = filterBeerVenues(await fetchBeerPermits());
    return diffBeerPermits(rows, store.beerSnapshot, store.addressHistory);
  });

  const historyUpdates: Record<string, string> = {};
  for (const row of liquor.value?.licenses ?? []) {
    historyUpdates[row.addressKey] = row.businessName || row.tradeName;
  }
  for (const row of [...(beer.value?.pending ?? []), ...(beer.value?.issued ?? [])]) {
    const name = row.businessOwner || row.businessName;
    if (row.parcelKey) historyUpdates[row.parcelKey] = name;
    historyUpdates[row.addressKey] = name;
  }
  // Also seed history from full current snapshots so ownership works next run.
  for (const row of liquor.value?.compact ?? []) {
    const key = `${normalizeKey(row.address)}|${normalizeKey(row.city)}`;
    if (!historyUpdates[key]) historyUpdates[key] = row.businessName || row.tradeName;
  }
  for (const row of beer.value?.compact ?? []) {
    const addressKey = `${normalizeKey(row.address)}|${normalizeKey(row.city)}`;
    const name = row.businessOwner || row.businessName;
    if (row.parcel && !historyUpdates[normalizeKey(row.parcel)]) {
      historyUpdates[normalizeKey(row.parcel)] = name;
    }
    if (!historyUpdates[addressKey]) historyUpdates[addressKey] = name;
  }

  const nextStore = buildNextTennesseeStore(store, yesterday, {
    tabcSnapshot: liquor.value?.compact ?? store.tabcSnapshot,
    beerSnapshot: beer.value?.compact ?? store.beerSnapshot,
    historyUpdates,
  });

  return {
    yesterday,
    liquor: {
      rows: liquor.value?.licenses ?? [],
      error: liquor.error,
    },
    beerPending: {
      rows: beer.value?.pending ?? [],
      error: beer.error,
    },
    beerIssued: {
      rows: beer.value?.issued ?? [],
      error: beer.error,
    },
    nextStore,
  };
}

export async function commitTennesseeStore(
  report: TennesseeReport,
  storePath?: string,
): Promise<void> {
  await saveTennesseeStore(report.nextStore, storePath);
}

async function safeSection<T>(worker: () => Promise<T>): Promise<{ value: T | null; error: string | null }> {
  try {
    return { value: await worker(), error: null };
  } catch (error) {
    const message = error instanceof Error ? error.message : String(error);
    return { value: null, error: message };
  }
}

function normalizeKey(value: string): string {
  return value.replace(/\s+/g, " ").trim().toUpperCase();
}
