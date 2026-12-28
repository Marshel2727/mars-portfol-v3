"use client";

import dynamic from "next/dynamic";
import Link from "next/link";
import useSWR from "swr";

import { useRobotStage } from "@/components/robotics/RobotArmStage";
import { DEFAULT_SITE_CONTENT } from "@/lib/siteContent";
import { getAboutProfile } from "@/services/about";

const HomeContent = dynamic(() => import("@/components/public/HomeContent"), {
  ssr: false,
});

export default function WorkcellHomeShell() {
  const { is3DEnabled } = useRobotStage();
  const { data: profile } = useSWR("/about/", getAboutProfile, {
    shouldRetryOnError: false,
    revalidateIfStale: false,
  });

  if (!is3DEnabled) {
    return <HomeContent />;
  }

  const fullName = profile?.full_name?.trim() || "Marshel Andhino S. G";
  const headline =
    profile?.headline?.trim() || DEFAULT_SITE_CONTENT.home.profile_discipline;
  const bio = profile?.bio?.trim() || DEFAULT_SITE_CONTENT.home.profile_fallback_bio;

  return (
    <div className="workcell-home-backdrop">
      <main className="sr-only">
        <h1>
          {fullName} — {headline}
        </h1>
        <p>{bio}</p>
        <p>
          Interactive 3D Robotics Workcell showcasing Robot ARM v1 (4-DOF Desktop
          Manipulator, Full Stealth Carbon × Burnished Titanium-Gold, 50 Hz Genesis
          PPO Reach AI).
        </p>
        <nav aria-label="Navigasi portofolio">
          <ul>
            <li>
              <Link href="/classic">Mode Editorial Klasik</Link>
            </li>
            <li>
              <Link href="/skills">Skills &amp; Specs</Link>
            </li>
            <li>
              <Link href="/projects">Katalog Proyek</Link>
            </li>
            <li>
              <Link href="/certificates">Sertifikat &amp; Kredensial</Link>
            </li>
            <li>
              <Link href="/contact">Kontak &amp; Kolaborasi</Link>
            </li>
          </ul>
        </nav>
      </main>

      <noscript>
        <div className="workcell-home-noscript">
          <h1>{fullName}</h1>
          <p>{headline}</p>
          <p>{bio}</p>
          <p>
            Aktifkan JavaScript untuk menjelajahi Workcell 3D interaktif, atau buka{" "}
            <Link href="/classic">Mode Editorial Klasik</Link>,{" "}
            <Link href="/projects">Proyek</Link>, <Link href="/skills">Skills</Link>,{" "}
            <Link href="/certificates">Sertifikat</Link>, dan{" "}
            <Link href="/contact">Kontak</Link>.
          </p>
        </div>
      </noscript>
    </div>
  );
}
