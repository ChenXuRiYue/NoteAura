import { FlowFormEditor } from "./components/FlowFormEditor";
import { FlowList } from "./components/FlowList";
import { EmptyState } from "./components/shared";
import { useFlowPanel } from "./hooks/useFlowPanel";
import { SummaryView } from "./views/SummaryView";
import { YamlEditor } from "./views/YamlEditor";

export function FlowPanel() {
  const {
    flows,
    nodeDefinitions,
    selectedId,
    selectedRecord,
    editorMode,
    formDraft,
    editorYaml,
    editorStatus,
    editorError,
    lastRun,
    isLoading,
    isSaving,
    isRunningFlow,
    loadError,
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

  return (
    <div className="flex h-full min-h-0 flex-col overflow-hidden bg-background">
      <header className="flex h-12 shrink-0 items-center border-b px-5">
        <h1 className="na-title-panel">Flow</h1>
      </header>

      {loadError && <div role="alert" className="shrink-0 border-b bg-red-50 px-5 py-2 text-sm text-red-700">{loadError}</div>}

      <div className="flex min-h-0 flex-1 overflow-hidden">
        <FlowList
          flows={flows}
          selectedId={selectedId}
          draft={sidebarDraft}
          onSelect={selectFlow}
          onCreate={startCreate}
          onCreateYaml={startCreateYaml}
        />
        <main className="min-h-0 min-w-0 flex-1 overflow-hidden">
          {editorMode === "form" && formDraft ? (
            <FlowFormEditor
              draft={formDraft}
              definitions={nodeDefinitions}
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
              isRunning={isRunningFlow}
              lastRun={lastRun}
              onEdit={startEdit}
              onEditYaml={startEditYaml}
              onRun={() => void runSelectedFlow()}
              onToggle={(enabled) => void toggleEnabled(enabled)}
              onDelete={() => void deleteSelected()}
            />
          ) : (
            <EmptyState onCreate={startCreate} />
          )}
        </main>
      </div>
    </div>
  );
}
