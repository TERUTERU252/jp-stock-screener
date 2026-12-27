import fs from "node:fs";
import path from "node:path";
import { ScreenerDashboard } from "@/components/ScreenerDashboard";
import { ScreeningDataset } from "@/types/stock";

function loadScreeningDataset(): ScreeningDataset {
  const filePath = path.join(process.cwd(), "public", "data", "screening.json");
  const raw = fs.readFileSync(filePath, "utf-8");
  const dataset = JSON.parse(raw) as ScreeningDataset;
  // Old Yahoo snapshots used guessed dividend history rather than actual records.
  if (dataset.source === "yahoo" && !dataset.schemaVersion) {
    dataset.stocks = dataset.stocks.map(stock => ({...stock, consecutiveNonCutYears: null}));
  }
  return dataset;
}

export default function HomePage() {
  const dataset = loadScreeningDataset();
  return <ScreenerDashboard dataset={dataset} />;
}

