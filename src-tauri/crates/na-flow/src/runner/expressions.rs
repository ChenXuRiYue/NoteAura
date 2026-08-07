use std::collections::BTreeMap;

use serde_json::{Map, Value};

use super::condition::{coerce_string, evaluate_expression, ExpressionContext};
use super::FlowExecutionContext;
use crate::Result;

pub(super) fn render_arguments(
    arguments: &BTreeMap<String, Value>,
    execution: &FlowExecutionContext,
    input: &Value,
    result: &Value,
    state_name: &str,
    retry_count: u32,
) -> Result<BTreeMap<String, String>> {
    let context = ExpressionContext {
        execution,
        input,
        result,
        state_name,
        retry_count,
    };
    arguments
        .iter()
        .map(|(key, value)| {
            render_template(value, &context).map(|value| (key.clone(), coerce_string(&value)))
        })
        .collect()
}

pub(super) fn render_output(
    output: Option<&Value>,
    execution: &FlowExecutionContext,
    input: &Value,
    result: &Value,
    state_name: &str,
) -> Result<Value> {
    let Some(output) = output else {
        return Ok(result.clone());
    };
    render_template(
        output,
        &ExpressionContext {
            execution,
            input,
            result,
            state_name,
            retry_count: 0,
        },
    )
}

pub(super) fn render_template(value: &Value, context: &ExpressionContext<'_>) -> Result<Value> {
    match value {
        Value::String(source)
            if source.trim_start().starts_with("{%") && source.trim_end().ends_with("%}") =>
        {
            evaluate_expression(source, context)
        }
        Value::Array(items) => items
            .iter()
            .map(|item| render_template(item, context))
            .collect::<Result<Vec<_>>>()
            .map(Value::Array),
        Value::Object(object) => object
            .iter()
            .map(|(key, item)| render_template(item, context).map(|item| (key.clone(), item)))
            .collect::<Result<Map<_, _>>>()
            .map(Value::Object),
        _ => Ok(value.clone()),
    }
}

pub(super) fn manual_event(flow_id: &str) -> Value {
    serde_json::json!({
        "id": "evt_manual",
        "type": "workflow_dispatch",
        "source": "noteaura://ui",
        "subject": format!("flow:{flow_id}"),
        "data": {},
    })
}

pub(super) fn normalize_object(value: Value) -> Value {
    if value.is_null() {
        Value::Object(Map::new())
    } else {
        value
    }
}
