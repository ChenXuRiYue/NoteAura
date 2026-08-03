import { BookOpenText, History, LibraryBig } from "lucide-react";

import { DomainTrail } from "@/shared/components/DomainTrail";
import { IconNav, type NavItem } from "@/shared/components/IconNav";
import { FlowFormEditor } from "./components/FlowFormEditor";
import { FlowList } from "./components/FlowList";
import { EmptyState } from "./components/shared";
import { isFormCompatible } from "./formState";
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
    formDraft,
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
    startCreate,
    startCreateYaml,
    startEdit,
    startEditYaml,
    updateFormDraft,
    setEditorYaml,
    saveForm,
    saveYaml,
    cancelEdit,
    toggleEnabled,
    runSelectedFlow,
    deleteSelected,
  } = useFlowPanel();

  const sidebarDraft = editorMode ? {
    id: selectedRecord?.summary.id ?? null,
    name: formDraft?.name.trim()
      || selectedRecord?.summary.name
      || (editorMode === "yaml" ? "YAML 草稿" : "未命名 Flow"),
  } : null;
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
              draft={sidebarDraft}
              onSelect={selectFlow}
              onCreate={() => startCreate()}
              onCreateYaml={startCreateYaml}
            />
            <main className="min-h-0 min-w-0 flex-1 overflow-hidden">
              {editorMode === "form" && formDraft ? (
                <FlowFormEditor
                  draft={formDraft}
                  definitions={nodeDefinitions}
                  events={eventDefinitions}
                  error={editorError}
                  isSaving={isSaving}
                  isExisting={Boolean(selectedRecord)}
                  onChange={updateFormDraft}
                  onSave={() => void saveForm()}
                  onCancel={cancelEdit}
                />
              ) : editorMode === "yaml" ? (
                <YamlEditor
                  yaml={editorYaml}
                  status={editorStatus}
                  error={editorError}
                  isSaving={isSaving}
                  isExisting={Boolean(selectedRecord)}
                  onChange={setEditorYaml}
                  onSave={() => void saveYaml()}
                  onCancel={cancelEdit}
                />
              ) : isLoading ? (
                <div className="flex h-full items-center justify-center text-sm text-muted-foreground">加载 Flow...</div>
              ) : selectedRecord ? (
                <SummaryView
                  record={selectedRecord}
                  definitions={nodeDefinitions}
                  viewMode={detailViewMode}
                  latestRun={latestSelectedRun}
                  checkReport={selectedCheck}
                  formCompatible={isFormCompatible(selectedRecord, selectedCheck, eventDefinitions)}
                  isRunning={isRunningFlow}
                  onViewModeChange={setDetailViewMode}
                  onEdit={startEdit}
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
