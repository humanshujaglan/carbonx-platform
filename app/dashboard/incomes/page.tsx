import { PlatformDashboard } from "@/components/platform-dashboard";

export const metadata = {
  title: "All Income Streams & Yield Overview | CarbonX",
  description: "Track every income stream: Daily ROI, Booster, Referral, Direct, Rank and the Neon pool on BSC.",
};

export default function IncomesPage() {
  return <PlatformDashboard initialTab="dashboard" />;
}
