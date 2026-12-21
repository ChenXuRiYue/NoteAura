import { useCallback, useEffect, useLayoutEffect, useRef, useState } from "react";
import { AlertTriangle, LoaderCircle, RefreshCw } from "lucide-react";

import { Button } from "@/shared/ui/button";
import { cn } from "@/shared/lib/utils";
import { SecondaryNavigation } from "@/shared/components/SecondaryNavigation";
import type { PluginNavigationState } from "@/shared/pluginNavigation";

import { attachExtensionBridge, notifyExtensionReady } from "./bridge";
import { resolveExtensionIcon } from "./icons";
import type { ExtensionModalBackdrop, ExtensionViewContribution } from "./types";

const EXTENSION_STARTUP_TIMEOUT_MS = 5_000;

export interface ExtensionFrameProps {
  contribution: ExtensionViewContribution;
  className?: string;
  onModalBackdropChange?: (backdrop: ExtensionModalBackdrop | null) => void;
}

export function ExtensionFrame({
  contribution,
  className,
  onModalBackdropChange,
}: ExtensionFrameProps) {
  const frameRef = useRef<HTMLIFrameElement>(null);
  const bridgeRef = useRef<ReturnType<typeof attachExtensionBridge> | null>(null);
  const connectedRef = useRef(false);
  const startupTimerRef = useRef<number | null>(null);
  const [frameKey, setFrameKey] = useState(0);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [navigation, setNavigation] = useState<PluginNavigationState | null>(null);
  const [modalBackdrop, setModalBackdrop] = useState<ExtensionModalBackdrop | null>(null);
  const sessionKey = `${contribution.pluginId}:${contribution.generation}:${contribution.viewId}:${contribution.entryUrl}`;

  const clearStartupTimer = useCallback(() => {
    if (startupTimerRef.current !== null) {
      window.clearTimeout(startupTimerRef.current);
      startupTimerRef.current = null;
    }
  }, []);

  useLayoutEffect(() => {
    connectedRef.current = false;
    const bridge = attachExtensionBridge(contribution, {
      onReady: () => {
        if (bridgeRef.current !== bridge) return;
        clearStartupTimer();
        setLoading(false);
        setError(null);
      },
      onNavigationChange: setNavigation,
      onModalBackdropChange: (backdrop) => {
        setModalBackdrop(backdrop);
        onModalBackdropChange?.(backdrop);
      },
    });
    bridgeRef.current = bridge;
    startupTimerRef.current = window.setTimeout(() => {
      if (bridgeRef.current !== bridge) return;
      bridge.dispose();
      bridgeRef.current = null;
      startupTimerRef.current = null;
      setLoading(false);
      setError(connectedRef.current ? "插件前端启动超时" : "插件页面加载超时");
    }, EXTENSION_STARTUP_TIMEOUT_MS);
    return () => {
      clearStartupTimer();
      bridge.dispose();
      if (bridgeRef.current === bridge) bridgeRef.current = null;
    };
  }, [clearStartupTimer, frameKey, onModalBackdropChange, sessionKey]);

  useEffect(() => {
    setLoading(true);
    setError(null);
  }, [frameKey, sessionKey]);

  const retry = useCallback(() => {
    setFrameKey((value) => value + 1);
  }, []);

  const loaded = useCallback(() => {
    if (connectedRef.current) {
      clearStartupTimer();
      bridgeRef.current?.dispose();
      bridgeRef.current = null;
      setLoading(false);
      setError("插件页面发生了不允许的导航");
      return;
    }
    const frame = frameRef.current;
    const bridge = bridgeRef.current;
    if (frame && bridge) {
      connectedRef.current = true;
      notifyExtensionReady(frame, contribution, bridge.pluginPort, bridge.sessionId);
    }
  }, [clearStartupTimer, contribution]);

  const loadFailed = useCallback(() => {
    clearStartupTimer();
    bridgeRef.current?.dispose();
    bridgeRef.current = null;
    setLoading(false);
    setError("插件页面加载失败");
  }, [clearStartupTimer]);

  return (
    <section className={cn("relative h-full min-h-0 overflow-hidden bg-background", className)}>
      {!loading && !error && navigation && (
        <SecondaryNavigation
          label={`${contribution.title} 分类`}
          items={navigation.items.map((item) => ({ ...item, icon: resolveExtensionIcon(item.icon) }))}
          activeId={navigation.activeId}
          onSelect={(id) => bridgeRef.current?.selectNavigation(id)}
          blocked={modalBackdrop !== null}
        >
          {modalBackdrop && (
            <div
              aria-hidden="true"
              data-plugin-modal-backdrop={modalBackdrop}
              className={cn(
                "absolute inset-0 z-[100]",
                modalBackdrop === "immersive" ? "bg-black/60" : "bg-black/55",
              )}
            />
          )}
        </SecondaryNavigation>
      )}
      <iframe
        key={`${sessionKey}:${frameKey}`}
        ref={frameRef}
        src={contribution.entryUrl}
        title={`${contribution.pluginName}: ${contribution.title}`}
        sandbox="allow-scripts allow-same-origin"
        referrerPolicy="no-referrer"
        className="h-full w-full border-0 bg-background"
        onLoad={loaded}
        onError={loadFailed}
      />

      {(loading || error) && (
        <div className="absolute inset-0 flex items-center justify-center bg-background p-6">
          {error ? (
            <div role="alert" className="flex max-w-sm flex-col items-center text-center">
              <AlertTriangle className="text-destructive mb-3 size-6" />
              <h2 className="na-title-panel">插件暂时无法运行</h2>
              <p className="text-muted-foreground na-body mt-2 break-words">{error}</p>
              <Button className="mt-4" variant="outline" size="sm" onClick={retry}>
                <RefreshCw />
                重新加载
              </Button>
            </div>
          ) : (
            <div role="status" className="text-muted-foreground flex items-center gap-2 na-body">
              <LoaderCircle className="size-4 animate-spin" />
              <span>正在加载 {contribution.title}</span>
            </div>
          )}
        </div>
      )}
    </section>
  );
}
