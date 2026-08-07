import { useEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { AlertTriangle } from "lucide-react";

import { Button } from "@/shared/ui/button";
import { nestedStateCount } from "../graphState";
import type { FlowGraphMachineDraft, FlowGraphStateDraft } from "../types";

function stateLabel(state: FlowGraphStateDraft) {
  return state.comment || state.id;
}

export function FlowNodeDeleteDialog({
  machine,
  state,
  onCancel,
  onConfirm,
}: {
  machine: FlowGraphMachineDraft;
  state: FlowGraphStateDraft;
  onCancel: () => void;
  onConfirm: () => string | null;
}) {
  const [error, setError] = useState<string | null>(null);
  const dialogRef = useRef<HTMLDivElement>(null);
  const cancelRef = useRef<HTMLButtonElement>(null);
  const nestedCount = nestedStateCount(state);
  const fallbackKey = state.next_key ?? (state.state_type === "choice" ? state.default_key : null);
  const fallback = machine.states.find((item) => item.key === fallbackKey);

  useEffect(() => {
    const previousFocus = document.activeElement instanceof HTMLElement ? document.activeElement : null;
    cancelRef.current?.focus();
    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape") {
        event.preventDefault();
        onCancel();
        return;
      }
      if (event.key !== "Tab") return;
      const focusable = [...(dialogRef.current?.querySelectorAll<HTMLElement>(
        'button:not([disabled]), select:not([disabled]), [tabindex]:not([tabindex="-1"])',
      ) ?? [])];
      if (focusable.length === 0) return;
      const first = focusable[0];
      const last = focusable[focusable.length - 1];
      if (event.shiftKey && document.activeElement === first) {
        event.preventDefault();
        last.focus();
      } else if (!event.shiftKey && document.activeElement === last) {
        event.preventDefault();
        first.focus();
      }
    };
    document.addEventListener("keydown", handleKeyDown);
    return () => {
      document.removeEventListener("keydown", handleKeyDown);
      previousFocus?.focus();
    };
  }, [onCancel]);

  const confirm = () => {
    const nextError = onConfirm();
    setError(nextError);
  };

  return createPortal(
    <div
      className="fixed inset-0 z-[70] grid place-items-center bg-black/35 p-4 backdrop-blur-[1px]"
      onMouseDown={(event) => {
        if (event.target === event.currentTarget) onCancel();
      }}
    >
      <div
        ref={dialogRef}
        role="alertdialog"
        aria-modal="true"
        aria-labelledby="flow-delete-title"
        aria-describedby="flow-delete-description"
        className="w-full max-w-md rounded-lg border bg-background shadow-2xl"
      >
        <div className="flex gap-3 px-5 pb-3 pt-5">
          <span className="flex size-9 shrink-0 items-center justify-center rounded-full bg-destructive/10 text-destructive">
            <AlertTriangle className="size-4.5" />
          </span>
          <div className="min-w-0">
            <h2 id="flow-delete-title" className="na-title-section break-words">删除“{stateLabel(state)}”？</h2>
            <p id="flow-delete-description" className="na-body mt-1 text-muted-foreground">
              {machine.states.length === 1
                ? "删除后画布会回到空草稿。"
                : fallback
                  ? `前序线路将自动接到“${stateLabel(fallback)}”。`
                  : "引用该节点的线路会一并断开。"} 此操作可通过撤销恢复。
            </p>
          </div>
        </div>
        <div className="space-y-3 px-5 pb-4">
          {nestedCount > 0 && (
            <p className="rounded-md bg-destructive/8 px-3 py-2 na-body text-destructive">
              同时删除内部 {nestedCount} 个节点。
            </p>
          )}
          {error && <p role="alert" className="na-caption text-destructive">{error}</p>}
        </div>
        <div className="flex justify-end gap-2 border-t px-5 py-3">
          <Button ref={cancelRef} type="button" variant="ghost" onClick={onCancel}>取消</Button>
          <Button type="button" variant="destructive" onClick={confirm}>
            删除节点
          </Button>
        </div>
      </div>
    </div>,
    document.body,
  );
}
