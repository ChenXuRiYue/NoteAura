import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { AlertTriangle, LoaderCircle, RefreshCw } from "lucide-react";
import { invoke } from "@tauri-apps/api/core";

import { usePanelWidth } from "@/shared/hooks/usePanelWidth";
import { PluginNavigation } from "@/shared/components/PluginNavigation";
import { ResizeHandle } from "@/shared/components/ResizeHandle";
import { Button } from "@/shared/ui/button";

import { PAGE_SIZE } from "./components/Pagination";
import { DomainPanel } from "./features/domains/DomainPanel";
import { buildDomainStats, filterAndSortDomains } from "./features/domains/model";
import { AttachmentMigrationPanel } from "./features/github-images/AttachmentMigrationPanel";
import { GitHubImagePanel } from "./features/github-images/GitHubImagePanel";
import { useMigrationWorkspace } from "./features/github-images/useMigrationWorkspace";
import { AttachmentDetailPanel } from "./features/inventory/AttachmentDetailPanel";
import { ImagePreviewDialog } from "./features/inventory/AttachmentPreview";
import { InventoryPanel } from "./features/inventory/InventoryPanel";
import { InventorySidebar } from "./features/inventory/InventorySidebar";
import {
  type Filter,
  countAttachments,
  countLinks,
  filterAndSortAttachments,
} from "./features/inventory/model";
import {
  attachmentErrorMessage,
  canPreviewAttachment,
  canPreviewImage,
} from "./lib/attachment";
import {
  getCachedAttachmentPreview,
  loadAttachmentPreview,
  previewKey,
} from "./lib/preview-cache";
import type {
  AttachmentItem,
  AttachmentPreview,
  AttachmentScanReport,
  WorkspaceInfo,
} from "./types";
import type { AttachmentModule } from "./ui-state";
import { useAttachmentControls, useAttachmentUiPersistence } from "./useAttachmentUiState";

const modules = [
  { id: "inventory", name: "扫描盘点", icon: "phosphor:scan" },
  { id: "domains", name: "域名统计", icon: "phosphor:globe" },
  { id: "gallery", name: "图库配置", icon: "phosphor:image-square" },
  { id: "migration", name: "附件迁移", icon: "phosphor:cloud-arrow-up" },
];

const EMPTY_ATTACHMENTS: AttachmentItem[] = [];

interface DetailPreviewState {
  key: string;
  preview: AttachmentPreview | null;
  error: string | null;
}

export function App() {
  const [report, setReport] = useState<AttachmentScanReport | null>(null);
  const [detailPreview, setDetailPreview] = useState<DetailPreviewState>({
    key: "",
    preview: null,
    error: null,
  });
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [previewOpen, setPreviewOpen] = useState(false);
  const panel = useRef<HTMLDivElement>(null);
  const width = usePanelWidth(panel);
  const [openedDetail, setOpenedDetail] = useState<string | null>(null);
  const ui = useAttachmentControls();
  const {
    activeModule, setActiveModule, inventorySelectedPath, setInventorySelectedPath,
    domainSelectedPath, setDomainSelectedPath, query, setQuery, filter, setFilter,
    linkFilter, setLinkFilter, viewMode, setViewMode, sortMode, setSortMode,
    inventoryPage, setInventoryPage, domainQuery, setDomainQuery, domainSort, setDomainSort,
    selectedDomain, setSelectedDomain, domainPage, setDomainPage, domainResourcePage,
    setDomainResourcePage, domainResourceKind, setDomainResourceKind, inventoryWidth,
    setInventoryWidth, detailWidth, setDetailWidth, migrationSelectedTaskId,
    setMigrationSelectedTaskId, migrationSelectedPaths, setMigrationSelectedPaths,
    migrationQuery, setMigrationQuery, migrationExpandedFiles, setMigrationExpandedFiles,
    uiStateHydrated,
  } = ui;
  const filterResetReadyRef = useRef(false);

  const scan = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const workspace = await invoke<WorkspaceInfo>("get_workspace_info");
      if (!workspace.active_repo) throw new Error("请先打开笔记库");
      const next = await invoke<AttachmentScanReport>("attachments_scan", {
        repoPath: workspace.active_repo,
      });
      setReport(next);
      setInventorySelectedPath((current) => {
        if (current && next.attachments.some((item) => item.path === current)) return current;
        return next.attachments[0]?.path ?? null;
      });
      setDomainSelectedPath((current) => (
        current && next.attachments.some((item) => item.path === current) ? current : null
      ));
    } catch (reason) {
      setReport(null);
      setInventorySelectedPath(null);
      setDomainSelectedPath(null);
      setError(attachmentErrorMessage(reason));
    } finally {
      setLoading(false);
    }
  }, []);
  const migrationWorkspace = useMigrationWorkspace(scan);
  useAttachmentUiPersistence(ui, scan);

  const selectedPath = activeModule === "inventory"
    ? inventorySelectedPath
    : activeModule === "domains"
      ? domainSelectedPath
      : null;

  const selected = useMemo(
    () => report?.attachments.find((item) => item.path === selectedPath) ?? null,
    [report, selectedPath],
  );

  useEffect(() => {
    let cancelled = false;
    if (!selected || !report || !canPreviewAttachment(selected)) return;
    const key = previewKey(report.repoPath, selected);
    if (getCachedAttachmentPreview(key)) return;

    void loadAttachmentPreview(report.repoPath, selected).then((preview) => {
      if (!cancelled) setDetailPreview({ key, preview, error: null });
    }).catch((reason) => {
      if (!cancelled) {
        setDetailPreview({ key, preview: null, error: attachmentErrorMessage(reason) });
      }
    });
    return () => { cancelled = true; };
  }, [report, selected]);

  useEffect(() => setPreviewOpen(false), [selectedPath]);

  const attachments = report?.attachments ?? EMPTY_ATTACHMENTS;
  const counts = useMemo(
    () => countAttachments(attachments),
    [attachments],
  );
  const linkCounts = useMemo(
    () => countLinks(attachments),
    [attachments],
  );
  const domainStats = useMemo(
    () => buildDomainStats(attachments),
    [attachments],
  );
  const visibleDomains = useMemo(
    () => filterAndSortDomains(domainStats, domainQuery, domainSort),
    [domainQuery, domainSort, domainStats],
  );
  const activeDomainStats = useMemo(
    () => domainStats.find((item) => item.domain === selectedDomain) ?? null,
    [domainStats, selectedDomain],
  );
  const visibleAttachments = useMemo(
    () => filterAndSortAttachments(attachments, filter, linkFilter, query, sortMode),
    [attachments, filter, linkFilter, query, sortMode],
  );

  useEffect(() => {
    if (selectedDomain && !domainStats.some((item) => item.domain === selectedDomain)) {
      setSelectedDomain(null);
    }
  }, [domainStats, selectedDomain]);

  const inventoryPageCount = Math.max(1, Math.ceil(visibleAttachments.length / PAGE_SIZE));
  const pagedAttachments = visibleAttachments.slice(
    inventoryPage * PAGE_SIZE,
    (inventoryPage + 1) * PAGE_SIZE,
  );

  useEffect(() => {
    if (!uiStateHydrated) return;
    if (!filterResetReadyRef.current) {
      filterResetReadyRef.current = true;
      return;
    }
    setInventoryPage(0);
  }, [filter, linkFilter, query, sortMode, uiStateHydrated]);
  useEffect(() => {
    if (activeModule === "inventory" && inventoryPage >= inventoryPageCount) {
      setInventoryPage(inventoryPageCount - 1);
    }
  }, [activeModule, inventoryPage, inventoryPageCount]);

  const selectModule = useCallback((id: string) => {
    setOpenedDetail(null);
    setActiveModule(id as AttachmentModule);
  }, []);

  // Leave room for the inventory even when persisted widths came from a larger monitor.
  const compact = width !== null && width <= 720;
  const showTypes = activeModule === "inventory" && (width === null || width > 900);
  const showDetail = selected && (!compact || openedDetail === selected.path);
  const available = (width ?? 1080) - 360;
  const maxTypes = Math.min(320, available - (showDetail ? 244 : 0) - 4);
  const typesWidth = Math.min(inventoryWidth, maxTypes);
  const maxDetail = Math.min(480, available - (showTypes ? typesWidth + 4 : 0) - 4);
  const changeFilter = (next: Filter) => {
    setFilter(next);
    if (next !== "link") setLinkFilter("all");
  };

  const selectedPreviewKey = selected && report ? previewKey(report.repoPath, selected) : "";
  const selectedPreview = (selectedPreviewKey ? getCachedAttachmentPreview(selectedPreviewKey) : null)
    ?? (detailPreview.key === selectedPreviewKey ? detailPreview.preview : null);
  const selectedPreviewError = detailPreview.key === selectedPreviewKey ? detailPreview.error : null;
  const selectedPreviewLoading = Boolean(selected && canPreviewAttachment(selected))
    && !selectedPreview
    && !selectedPreviewError;

  return (
    <div className="na-module-panel">
      <div ref={panel} className="na-module-body flex-row">
        <PluginNavigation label="附件分类" items={modules} activeId={activeModule} onSelect={selectModule} />
        {error && activeModule !== "gallery" ? (
          <div className="flex min-h-0 flex-1 items-center justify-center p-6">
            <div className="flex max-w-sm flex-col items-center text-center">
              <AlertTriangle className="text-destructive mb-3 size-6" />
              <h2 className="na-title-panel">无法读取附件</h2>
              <p className="text-muted-foreground na-body mt-2 break-words">{error}</p>
              <Button className="mt-4" variant="outline" size="sm" onClick={() => void scan()}>
                <RefreshCw />
                重试
              </Button>
            </div>
          </div>
        ) : (
          <div className="relative flex min-h-0 min-w-0 flex-1 overflow-hidden">
            {showTypes && (
              <>
                <InventorySidebar
                  report={report}
                  filter={filter}
                  counts={counts}
                  width={typesWidth}
                  onFilterChange={changeFilter}
                />
                <ResizeHandle
                  direction="horizontal"
                  size={typesWidth}
                  maxSize={maxTypes}
                  onResize={setInventoryWidth}
                  minSize={160}
                  snapTo={208}
                  ariaLabel="调整类型栏宽度"
                />
              </>
            )}

            <main className="@container/inventory flex min-h-0 min-w-0 flex-1 flex-col overflow-hidden" inert={Boolean(compact && showDetail)}>
              {activeModule === "inventory" ? (
                <InventoryPanel
                  report={report}
                  loading={loading}
                  filter={filter}
                  typeCounts={showTypes ? undefined : counts}
                  onFilterChange={changeFilter}
                  linkFilter={linkFilter}
                  linkCounts={linkCounts}
                  query={query}
                  sort={sortMode}
                  view={viewMode}
                  items={pagedAttachments}
                  totalItems={visibleAttachments.length}
                  selectedPath={selectedPath}
                  page={inventoryPage}
                  pageCount={inventoryPageCount}
                  onRescan={() => void scan()}
                  onQueryChange={setQuery}
                  onLinkFilterChange={setLinkFilter}
                  onSortChange={setSortMode}
                  onViewChange={setViewMode}
                  onSelect={(path) => { setInventorySelectedPath(path); setOpenedDetail(path); }}
                  onPageChange={setInventoryPage}
                />
              ) : (
                <div className="na-thin-scroll min-h-0 flex-1 overflow-y-auto overscroll-contain p-3 [scrollbar-gutter:stable]">
                  {activeModule === "gallery" ? (
                    <GitHubImagePanel />
                  ) : activeModule === "migration" ? (
                    <AttachmentMigrationPanel
                      report={report}
                      workspace={migrationWorkspace}
                      selectedTaskId={migrationSelectedTaskId}
                      onSelectedTaskIdChange={setMigrationSelectedTaskId}
                      selectedPaths={migrationSelectedPaths}
                      onSelectedPathsChange={setMigrationSelectedPaths}
                      query={migrationQuery}
                      onQueryChange={setMigrationQuery}
                      expandedFiles={migrationExpandedFiles}
                      onExpandedFilesChange={setMigrationExpandedFiles}
                      onOpenSettings={() => selectModule("gallery")}
                    />
                  ) : loading && !report ? (
                    <div className="text-muted-foreground flex h-full items-center justify-center gap-2">
                      <LoaderCircle className="size-4 animate-spin" />
                      <span className="na-body">正在扫描附件</span>
                    </div>
                  ) : (
                    <DomainPanel
                      domains={visibleDomains}
                      allDomains={domainStats}
                      query={domainQuery}
                      onQueryChange={setDomainQuery}
                      sort={domainSort}
                      onSortChange={setDomainSort}
                      domainPage={domainPage}
                      onDomainPageChange={setDomainPage}
                      resourcePage={domainResourcePage}
                      onResourcePageChange={setDomainResourcePage}
                      resourceKind={domainResourceKind}
                      onResourceKindChange={setDomainResourceKind}
                      selectedDomain={activeDomainStats}
                      selectedPath={selectedPath}
                      onSelectDomain={(domain) => {
                        setSelectedDomain(domain);
                        setDomainSelectedPath(null);
                      }}
                      onClearDomain={() => {
                        setSelectedDomain(null);
                        setDomainSelectedPath(null);
                      }}
                      onSelectAttachment={(path) => { setDomainSelectedPath(path); setOpenedDetail(path); }}
                    />
                  )}
                </div>
              )}
            </main>

            {showDetail && selected && report && (
              <AttachmentDetailPanel
                item={selected}
                repoPath={report.repoPath}
                preview={selectedPreview}
                previewLoading={selectedPreviewLoading}
                previewError={selectedPreviewError}
                compact={compact}
                width={Math.min(detailWidth, maxDetail)}
                maxWidth={maxDetail}
                onResize={setDetailWidth}
                onClose={() => {
                  setOpenedDetail(null);
                  if (activeModule === "inventory") setInventorySelectedPath(null);
                  if (activeModule === "domains") setDomainSelectedPath(null);
                }}
                onExpand={() => setPreviewOpen(true)}
              />
            )}
          </div>
        )}

        {previewOpen && selected && selectedPreview && canPreviewImage(selected, selectedPreview.mimeType) && (
          <ImagePreviewDialog
            item={selected}
            preview={selectedPreview}
            onClose={() => setPreviewOpen(false)}
          />
        )}
      </div>
    </div>
  );
}
