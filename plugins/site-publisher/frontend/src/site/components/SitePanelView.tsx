import { CheckCircle2, TriangleAlert } from "lucide-react";

import { PluginNavigation } from "@/shared/components/PluginNavigation";
import { cn } from "@/shared/lib/utils";

import { BuildResultPanel } from "../components/BuildResultPanel";
import { CapturePanel } from "../components/CapturePanel";
import { WorkspaceConfigPanel } from "../components/WorkspaceConfigPanel";
import { isSiteViewId, siteNavItems } from "../sitePanelModel";
import { useSiteActions } from "../hooks/useSiteActions";
import { useSiteCoreState } from "../hooks/useSiteCoreState";
import { useSiteWorkspace } from "../hooks/useSiteWorkspace";

export function SitePanelView({
  core,
  workspace,
  actions,
}: {
  core: ReturnType<typeof useSiteCoreState>;
  workspace: ReturnType<typeof useSiteWorkspace>;
  actions: ReturnType<typeof useSiteActions>;
}) {
  const {
    activeViewId, workspaceGroups, activeWorkspaceGroupId, remoteConfigs,
    loadRemoteConfigs, updateWorkspaceGroup, captureViewMode, setCaptureViewMode,
    captureFilters, setCaptureFilters, scanReport, selectedPaths, setSelectedPaths,
    openCapturePaths, buildReport, publishReport, message, error, selectSiteView,
  } = core;
  const {
    captureTree, selectedCaptureTree, captureList, rawCaptureList,
    selectedCount, selectedMarkdownCount, allCapturedSelected, documentScopeDirty,
    canBuild, activeBuildRunning, canPublish, activePublishRunning,
    activeWorkspaceGroup, publishCandidates, saveDocumentScope,
  } = workspace;
  const {
    createWorkspaceGroup, selectWorkspaceGroup, deleteWorkspaceGroup,
    selectDefaults, toggleAllSelection,
    toggleCapturePathOpen, toggleCandidate, runBuild, runPublish,
    openIndex, revealOutput,
  } = actions;
  const workspacePanel = (
    <WorkspaceConfigPanel
      groups={workspaceGroups}
      activeGroupId={activeWorkspaceGroupId}
      remoteConfigs={remoteConfigs}
      publishCandidates={publishCandidates}
      onCreateGroup={createWorkspaceGroup}
      onSelectGroup={selectWorkspaceGroup}
      onUpdateGroup={updateWorkspaceGroup}
      onDeleteGroup={deleteWorkspaceGroup}
      onRefreshRemoteConfigs={loadRemoteConfigs}
    />
  );

  const capturePanel = (
    <CapturePanel
      scanReport={scanReport}
      captureTree={captureTree}
      selectedCaptureTree={selectedCaptureTree}
      captureList={captureList}
      captureViewMode={captureViewMode}
      filters={captureFilters}
      totalCount={rawCaptureList.length}
      filteredCount={captureList.length}
      selectedPaths={selectedPaths}
      openCapturePaths={openCapturePaths}
      selectedCount={selectedCount}
      selectedMarkdownCount={selectedMarkdownCount}
      allCapturedSelected={allCapturedSelected}
      dirty={documentScopeDirty}
      onSave={saveDocumentScope}
      onViewModeChange={setCaptureViewMode}
      onFiltersChange={setCaptureFilters}
      onSelectDefaults={selectDefaults}
      onToggleAll={toggleAllSelection}
      onToggleOpen={toggleCapturePathOpen}
      onToggleCandidate={toggleCandidate}
      onToggleGroup={(paths) => {
        setSelectedPaths((current) => {
          const next = new Set(current);
          const allSelected = paths.every((path) => next.has(path));
          paths.forEach((path) => {
            if (allSelected) next.delete(path);
            else next.add(path);
          });
          return next;
        });
      }}
    />
  );

  const resultPanel = (
    <BuildResultPanel
      task={activeWorkspaceGroup}
      hasSourceRepo={Boolean(activeWorkspaceGroup?.sourceRepoPath.trim())}
      hasDocumentScope={selectedCount > 0}
      canBuild={canBuild}
      isBuilding={activeBuildRunning}
      canPublish={canPublish}
      isPublishing={activePublishRunning}
      buildReport={buildReport}
      publishReport={publishReport}
      onBuild={runBuild}
      onPublish={runPublish}
      onOpenIndex={openIndex}
      onRevealOutput={revealOutput}
      onEditTask={() => selectSiteView("workspace")}
      onEditScope={() => selectSiteView("capture")}
    />
  );

  const panels = { workspace: workspacePanel, capture: capturePanel, result: resultPanel };

  return (
    <div className="na-module-panel">
      <div className="na-module-body flex-row">
        <PluginNavigation
          label="发布分类"
          items={siteNavItems}
          activeId={activeViewId}
          onSelect={(id) => {
            if (isSiteViewId(id)) selectSiteView(id);
          }}
        />
        <div className="flex min-h-0 min-w-0 flex-1 flex-col overflow-hidden">
          <div className="min-h-0 flex-1 overflow-hidden">
            {panels[activeViewId]}
          </div>
          {(message || error) && (
            <div
              role={error ? "alert" : "status"}
              className={cn(
                "na-body flex max-h-24 shrink-0 items-start gap-2 overflow-auto break-words border-t px-5 py-2",
                error ? "border-destructive/20 text-destructive" : "border-border/30 text-muted-foreground",
              )}
            >
              {error ? <TriangleAlert className="size-4 shrink-0" /> : <CheckCircle2 className="size-4 shrink-0" />}
              <span className="min-w-0">{error || message}</span>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
