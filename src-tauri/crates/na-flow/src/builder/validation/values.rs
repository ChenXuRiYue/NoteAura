use serde_json::Value;

use super::{error, FlowDiagnostic};

pub(super) fn validate_value_expressions(
    value: &Value,
    path: &str,
    diagnostics: &mut Vec<FlowDiagnostic>,
) {
    match value {
        Value::String(source) if source.trim_start().starts_with("{%") => {
            validate_expression(source, path, diagnostics)
        }
        Value::Array(items) => {
            for (index, item) in items.iter().enumerate() {
                validate_value_expressions(item, &format!("{path}[{index}]"), diagnostics);
            }
        }
        Value::Object(items) => {
            for (key, item) in items {
                validate_value_expressions(item, &format!("{path}.{key}"), diagnostics);
            }
        }
        _ => {}
    }
}

pub(super) fn validate_expression(source: &str, path: &str, diagnostics: &mut Vec<FlowDiagnostic>) {
    if let Err(message) = crate::runner::condition::expression_references(source) {
        error(diagnostics, "invalid_expression", path, &message);
    }
}

pub(super) fn validate_input_type(
    resource: &str,
    input: &str,
    input_type: &str,
    value: &Value,
    diagnostics: &mut Vec<FlowDiagnostic>,
    path: &str,
) {
    if value
        .as_str()
        .is_some_and(|source| source.trim_start().starts_with("{%"))
    {
        return;
    }
    let expected = input_type.trim_end_matches('?');
    let valid = match expected {
        "boolean" => {
            value.is_boolean()
                || value
                    .as_str()
                    .is_some_and(|value| matches!(value, "true" | "false"))
        }
        "number" => {
            value.is_number()
                || value
                    .as_str()
                    .is_some_and(|value| value.parse::<f64>().is_ok())
        }
        "string" => value.is_string(),
        _ => true,
    };
    if !valid {
        error(
            diagnostics,
            "invalid_input_type",
            path,
            &format!("节点 {resource} 的输入 {input} 应为 {expected}"),
        );
    }
}

pub(super) fn value_missing(value: &Value) -> bool {
    value.is_null() || value.as_str().is_some_and(|value| value.trim().is_empty())
}
