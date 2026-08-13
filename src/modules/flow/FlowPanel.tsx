import { BookOpenText, History, LibraryBig } from "lucide-react";

import { DomainTrail } from "@/shared/components/DomainTrail";
import { IconNav, type NavItem } from "@/shared/components/IconNav";
import { FlowGraphEditor } from "./components/FlowGraphEditor";
import { FlowList } from "./components/FlowList";
import { EmptyState } from "./components/shared";
import { useFlowPanel } from "./hooks/useFlowPanel";
import { RunHistoryView } from "./views/RunHistoryView";
import { FlowDictionaryView } from "./views/FlowDictionaryView";
import { SummaryView } from "./views/SummaryView";
import { YamlEditor } from "./views/YamlEditor";

const flowSections: NavItem[] = [
  { id: "library", name: "任务流库", icon: LibraryBig },
  { id: "history", name: "运行历史", icon: History },
  { id: "dictionary", name: "字典", icon: BookOpenText },
];

export function FlowPanel() {
  const {
    flows,
    eventDefinitions,
    nodeDefinitions,
    selectedId,
    selectedRecord,
    selectedCheck,
    activeSection,
    detailViewMode,
    selectedRunId,
    dictionaryKind,
    dictionarySelection,
    editorMode,
    drafts,
    activeDraftId,
    draftSaveStatus,
    graphDraft,
    graphEditorFocus,
    graphDiagnostics,
    editorYaml,
    editorStatus,
    editorError,
    runHistory,
    isLoading,
    isSaving,
    isRunningFlow,
    loadError,
    setDetailViewMode,
    setSelectedRunId,
    setDictionaryKind,
    setDictionarySelection,
    selectSection,
    selectFlow,
    selectDraft,
    startCreate,
    startCreateYaml,
    startEdit,
    startEditNode,
    startEditYaml,
    updateGraphDraft,
    setEditorYaml,
    saveDraft,
    saveGraph,
    saveYaml,
    cancelEdit,
    toggleEnabled,
    runSelectedFlow,
    deleteDraft,
    deleteSelected,
  } = useFlowPanel();

  const activeDraft = drafts.find((draft) => draft.id === activeDraftId) ?? null;
  const activeSectionName = flowSections.find((section) => section.id === activeSection)?.name ?? "任务流库";
  const latestSelectedRun = selectedRecord
    ? runHistory.find((run) => run.flow_id === selectedRecord.summary.id) ?? null
    : null;

  return (
    <div className="flex h-full min-h-0 flex-col overflow-hidden bg-background">
      <header aria-label="Flow 页标题" className="flex h-11 shrink-0 items-center border-b px-5">
        <DomainTrail items={[
          { id: "flow", label: "Flow" },
          { id: activeSection, label: activeSectionName },
        ]} />
      </header>

      {loadError && <div role="alert" className="shrink-0 border-b bg-red-50 px-5 py-2 text-sm text-red-700">{loadError}</div>}

      <div className="flex min-h-0 flex-1 overflow-hidden">
        <aside aria-label="Flow 分类" className="flex w-10 shrink-0 flex-col items-center border-r border-border/50 py-2">
          <IconNav
            items={flowSections}
            activeId={activeSection}
            onSelect={(id) => selectSection(id === "history" || id === "dictionary" ? id : "library")}
            size="sm"
          />
        </aside>

        {activeSection === "library" ? (
          <>
            <FlowList
              flows={flows}
              selectedId={selectedId}
              drafts={drafts}
              activeDraftId={activeDraftId}
              onSelect={selectFlow}
              onSelectDraft={selectDraft}
              onDeleteDraft={deleteDraft}
              onCreate={() => startCreate()}
              onCreateYaml={startCreateYaml}
            />
            <main className="min-h-0 min-w-0 flex-1 overflow-hidden">
              {editorMode === "graph" && graphDraft ? (
                <FlowGraphEditor
                  draft={graphDraft}
                  definitions={nodeDefinitions}
                  events={eventDefinitions}
                  diagnostics={graphDiagnostics}
                  error={editorError}
                  isSaving={isSaving}
                  isExisting={Boolean(activeDraft?.publishedFlowId)}
                  draftSaveStatus={draftSaveStatus}
                  initialFocus={graphEditorFocus}
                  onChange={updateGraphDraft}
                  onSaveDraft={() => void saveDraft()}
                  onPublish={() => void saveGraph()}
                  onLeave={cancelEdit}
                />
              ) : editorMode === "yaml" ? (
                <YamlEditor
                  yaml={editorYaml}
                  status={editorStatus}
                  error={editorError}
                  isSaving={isSaving}
                  isExisting={Boolean(activeDraft?.publishedFlowId)}
                  name={activeDraft?.name ?? "YAML 草稿"}
                  draftSaveStatus={draftSaveStatus}
                  onChange={setEditorYaml}
                  onSaveDraft={() => void saveDraft()}
                  onPublish={() => void saveYaml()}
                  onLeave={cancelEdit}
                />
              ) : isLoading ? (
                <div className="flex h-full items-center justify-center text-sm text-muted-foreground">加载 Flow...</div>
              ) : selectedRecord ? (
                <SummaryView
                  record={selectedRecord}
                  definitions={nodeDefinitions}
                  events={eventDefinitions}
                  viewMode={detailViewMode}
                  latestRun={latestSelectedRun}
                  checkReport={selectedCheck}
                  isRunning={isRunningFlow}
                  onViewModeChange={setDetailViewMode}
                  onEdit={startEdit}
                  onEditNode={startEditNode}
                  onEditYaml={startEditYaml}
                  onRun={() => void runSelectedFlow()}
                  onToggle={(enabled) => void toggleEnabled(enabled)}
                  onDelete={() => void deleteSelected()}
                />
              ) : (
                <EmptyState onCreate={() => startCreate()} />
              )}
            </main>
          </>
        ) : activeSection === "history" ? (
          <main className="min-h-0 min-w-0 flex-1 overflow-hidden">
            <RunHistoryView
              runs={runHistory}
              definitions={nodeDefinitions}
              availableFlowIds={new Set(flows.map((flow) => flow.id))}
              selectedRunId={selectedRunId}
              onSelectRun={setSelectedRunId}
              onOpenFlow={selectFlow}
            />
          </main>
        ) : (
          <main className="min-h-0 min-w-0 flex-1 overflow-hidden">
            <FlowDictionaryView
              events={eventDefinitions}
              nodes={nodeDefinitions}
              kind={dictionaryKind}
              selection={dictionarySelection}
              onKindChange={setDictionaryKind}
              onSelectionChange={setDictionarySelection}
              onCreateFromEvent={startCreate}
            />
          </main>
        )}
      </div>
    </div>
  );
}
