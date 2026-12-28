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
    <>
      <link
        rel="preload"
        href="/models/robot-arm-v1.opt.glb"
        as="fetch"
        crossOrigin="anonymous"
      />
      <link
        rel="preload"
        href="/models/workcell-env-v1.opt.glb"
        as="fetch"
        crossOrigin="anonymous"
      />
      <PublicDataProvider fallback={fallback}>
        <WorkcellHomeShell />
      </PublicDataProvider>
    </>
  );
}
