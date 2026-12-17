import type { DiagramSpec, MilestoneItem, MilestoneKeyDate, MilestonePriority, MilestoneStatus } from "./types";

export const milestoneStatusLabels: Record<MilestoneStatus, string> = {
  "not-started": "未开始",
  "in-progress": "进行中",
  blocked: "阻塞",
  completed: "已完成",
};

export const milestonePriorityLabels: Record<MilestonePriority, string> = {
  normal: "普通",
  high: "高优先级",
  critical: "关键节点",
};

function today(): string {
  const now = new Date();
  return `${String(now.getFullYear()).padStart(4, "0")}-${String(now.getMonth() + 1).padStart(2, "0")}-${String(now.getDate()).padStart(2, "0")}`;
}

export function milestoneKey(id: string): string {
  return `milestone:${id}`;
}

export function newMilestoneItem(
  timeline: NonNullable<DiagramSpec["milestone"]>,
  label = "",
  plannedDate = "",
  reservedKeys: string[] = [],
): MilestoneItem {
  const used = new Set([...timeline.items.map(item => milestoneKey(item.id)), ...reservedKeys]);
  let number = 1;
  while (used.has(milestoneKey(`milestone_${number}`))) number++;

  return {
    id: `milestone_${number}`,
    label: label || "新里程碑",
    plannedDate: plannedDate || timeline.asOfDate || today(),
  };
}

export function newMilestoneKeyDate(timeline: NonNullable<DiagramSpec["milestone"]>): MilestoneKeyDate {
  return { date: timeline.asOfDate || timeline.items[0]?.plannedDate || today(), label: "关键节点" };
}
