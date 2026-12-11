import { mkdir, readFile, writeFile } from "node:fs/promises";
import path from "node:path";
import type { BeerCompact } from "./tennessee-beer.ts";
import type { TabcCompact } from "./tennessee-tabc.ts";

export type TennesseeStore = {
  tabcSnapshot: TabcCompact[];
  beerSnapshot: BeerCompact[];
  addressHistory: Record<string, string>;
  updatedAt: string | null;
};

const DEFAULT_STORE: TennesseeStore = {
  tabcSnapshot: [],
  beerSnapshot: [],
  addressHistory: {},
  updatedAt: null,
};

export const DEFAULT_TN_STORE_PATH = "data/tennessee-store.json";

export async function loadTennesseeStore(filePath = DEFAULT_TN_STORE_PATH): Promise<TennesseeStore> {
  try {
    const text = await readFile(filePath, "utf8");
    const parsed = JSON.parse(text) as Partial<TennesseeStore>;
    return {
      tabcSnapshot: Array.isArray(parsed.tabcSnapshot) ? parsed.tabcSnapshot : [],
      beerSnapshot: Array.isArray(parsed.beerSnapshot) ? parsed.beerSnapshot : [],
      addressHistory:
        parsed.addressHistory && typeof parsed.addressHistory === "object" ? parsed.addressHistory : {},
      updatedAt: typeof parsed.updatedAt === "string" ? parsed.updatedAt : null,
    };
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code === "ENOENT") return structuredClone(DEFAULT_STORE);
    throw error;
  }
}

export async function saveTennesseeStore(
  store: TennesseeStore,
  filePath = DEFAULT_TN_STORE_PATH,
): Promise<void> {
  await mkdir(path.dirname(filePath), { recursive: true });
  await writeFile(filePath, `${JSON.stringify(store, null, 2)}\n`);
}

export function buildNextTennesseeStore(
  previous: TennesseeStore,
  asOf: string,
  args: {
    tabcSnapshot: TabcCompact[];
    beerSnapshot: BeerCompact[];
    historyUpdates: Record<string, string>;
  },
): TennesseeStore {
  return {
    tabcSnapshot: args.tabcSnapshot,
    beerSnapshot: args.beerSnapshot,
    addressHistory: { ...previous.addressHistory, ...args.historyUpdates },
    updatedAt: asOf,
  };
}
