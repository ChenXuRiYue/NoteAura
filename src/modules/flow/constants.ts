export const SAMPLE_WORKFLOW = `Comment: 检查当前仓库
QueryLanguage: JSONata
StartAt: 检查仓库
States:
  检查仓库:
    Type: Task
    Resource: noteaura/files/assert-exists@v1
    Arguments:
      path: "{% $states.context.Workspace.active_repo %}"
      non_empty: true
    End: true
`;

export const DEFAULT_FLOW_FOLDER = "未分类";
