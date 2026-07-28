import { DEFAULT_FLOW_FOLDER } from "../constants";
import type { FlowSummary } from "../types";

export function defaultFlowFolder(summary: FlowSummary) {
  const trigger = summary.triggers[0]?.kind ?? "manual";
  if (trigger === "schedule") return "定时";
  if (trigger === "workflow_dispatch") return "手动";
  if (trigger === "file_watch") return "监听";
  if (trigger.startsWith("git.")) return "Git 事件";
  return "事件";
}

export function normalizeFolder(folder?: string | null, summary?: FlowSummary) {
  const normalized = (folder ?? "")
    .split("/")
    .map((part) => part.trim())
    .filter((part) => part && part !== "." && part !== "..")
    .join("/");
  return normalized || (summary ? defaultFlowFolder(summary) : DEFAULT_FLOW_FOLDER);
}
