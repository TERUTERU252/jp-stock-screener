import fs from "node:fs";
import path from "node:path";
import { ScreenerDashboard } from "@/components/ScreenerDashboard";
import { ScreeningDataset } from "@/types/stock";

function loadScreeningDataset(): ScreeningDataset {
  const filePath = path.join(process.cwd(), "public", "data", "screening.json");
  const raw = fs.readFileSync(filePath, "utf-8");
  return JSON.parse(raw) as ScreeningDataset;
}

export default function HomePage() {
  const dataset = loadScreeningDataset();
  return <ScreenerDashboard dataset={dataset} />;
}
