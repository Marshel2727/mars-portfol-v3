"use client";

import dynamic from "next/dynamic";

import { useRobotStage } from "@/components/robotics/RobotArmStage";

const WorkcellLabDrawer = dynamic(() => import("./WorkcellLabDrawer"), {
  ssr: false,
});

export default function WorkcellLabDrawerHost() {
  const { mode } = useRobotStage();

  if (mode !== "workcell") {
    return null;
  }

  return <WorkcellLabDrawer />;
}
