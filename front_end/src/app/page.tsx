import PublicDataProvider from "@/components/public/PublicDataProvider";
import WorkcellHomeShell from "@/components/public/WorkcellHomeShell";
import { getPublicFallback } from "@/lib/serverPublicData";

export default async function Page() {
  const fallback = await getPublicFallback([
    "/projects/",
    "/about/",
    "/site-content/",
    "/certificates/",
  ]);
  return (
    <PublicDataProvider fallback={fallback}>
      <WorkcellHomeShell />
    </PublicDataProvider>
  );
}
