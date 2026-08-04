use na_flow::{FlowNodeDefinition, FlowNodeRegistry};

fn node_definition(
    uses: &str,
    node_type: &str,
    inputs: &[(&str, &str)],
    outputs: &[(&str, &str)],
) -> FlowNodeDefinition {
    FlowNodeDefinition {
        uses: uses.to_string(),
        name: uses.to_string(),
        node_type: node_type.to_string(),
        summary: uses.to_string(),
        description: String::new(),
        inputs_schema: inputs
            .iter()
            .map(|(name, kind)| ((*name).to_string(), (*kind).to_string()))
            .collect(),
        outputs_schema: outputs
            .iter()
            .map(|(name, kind)| ((*name).to_string(), (*kind).to_string()))
            .collect(),
    }
}

pub(super) fn test_node_registry() -> FlowNodeRegistry {
    let mut registry = FlowNodeRegistry::new();
    registry
        .replace_core_nodes(vec![
            node_definition(
                "noteaura/files/assert-exists@v1",
                "validate",
                &[("path", "string")],
                &[("path", "string")],
            ),
            node_definition(
                "noteaura/git/push@v1",
                "git",
                &[
                    ("repo", "string"),
                    ("remote", "string"),
                    ("branch", "string"),
                ],
                &[("remote", "string"), ("branch", "string")],
            ),
        ])
        .unwrap();
    registry
        .replace_plugin_nodes(
            "com.example.publisher",
            vec![node_definition(
                "com.example.publisher/build@v1",
                "build",
                &[("repo", "string"), ("output", "string")],
                &[("html_dir", "string")],
            )],
        )
        .unwrap();
    registry
}

pub(super) const VALID_WORKFLOW: &str = r#"
Comment: 每日晚间备份
QueryLanguage: JSONata
StartAt: 检查
States:
  检查:
    Type: Task
    Resource: noteaura/files/assert-exists@v1
    Arguments:
      path: /tmp
    Next: 推送
  推送:
    Type: Task
    Resource: noteaura/git/push@v1
    Arguments:
      repo: /tmp/repo
      remote: origin
      branch: main
    End: true
"#;
