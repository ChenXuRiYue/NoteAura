mod parser;

use serde_json::Value;

use super::FlowExecutionContext;
use crate::{FlowError, Result};
use parser::parse_expression;

pub(super) struct ExpressionContext<'a> {
    pub execution: &'a FlowExecutionContext,
    pub input: &'a Value,
    pub result: &'a Value,
    pub state_name: &'a str,
    pub retry_count: u32,
}

pub(super) fn evaluate_condition(condition: &str, context: &ExpressionContext<'_>) -> Result<bool> {
    Ok(truthy(&evaluate_expression(condition, context)?))
}

pub(super) fn evaluate_expression(source: &str, context: &ExpressionContext<'_>) -> Result<Value> {
    let expression = parse_expression(source).map_err(FlowError::Validation)?;
    expression.validate().map_err(FlowError::Validation)?;
    expression.evaluate(context)
}

pub(crate) fn expression_references(source: &str) -> std::result::Result<Vec<String>, String> {
    let expression = parse_expression(source)?;
    expression.validate()?;
    let mut references = Vec::new();
    expression.collect_references(&mut references);
    Ok(references)
}

#[derive(Debug, Clone, PartialEq)]
pub(super) enum Expression {
    Literal(Value),
    Reference(String),
    Call {
        name: String,
        arguments: Vec<Expression>,
    },
    Not(Box<Expression>),
    Binary {
        operator: BinaryOperator,
        left: Box<Expression>,
        right: Box<Expression>,
    },
}

#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub(super) enum BinaryOperator {
    Equal,
    NotEqual,
    And,
    Or,
    Greater,
    GreaterOrEqual,
    Less,
    LessOrEqual,
}

impl Expression {
    fn collect_references(&self, references: &mut Vec<String>) {
        match self {
            Self::Reference(reference) => references.push(reference.clone()),
            Self::Call { arguments, .. } => {
                for argument in arguments {
                    argument.collect_references(references);
                }
            }
            Self::Not(expression) => expression.collect_references(references),
            Self::Binary { left, right, .. } => {
                left.collect_references(references);
                right.collect_references(references);
            }
            Self::Literal(_) => {}
        }
    }

    fn validate(&self) -> std::result::Result<(), String> {
        match self {
            Self::Literal(_) => Ok(()),
            Self::Reference(reference) => validate_reference(reference),
            Self::Call { name, arguments } => {
                let expected = match name.to_ascii_lowercase().as_str() {
                    "$count" | "$exists" | "$string" | "$number" | "$boolean" => 1,
                    "$contains" | "$startswith" | "$endswith" => 2,
                    _ => return Err(format!("暂不支持 JSONata 函数: {name}")),
                };
                if arguments.len() != expected {
                    return Err(format!("JSONata 函数 {name} 需要 {expected} 个参数"));
                }
                for argument in arguments {
                    argument.validate()?;
                }
                Ok(())
            }
            Self::Not(expression) => expression.validate(),
            Self::Binary { left, right, .. } => {
                left.validate()?;
                right.validate()
            }
        }
    }

    fn evaluate(&self, context: &ExpressionContext<'_>) -> Result<Value> {
        match self {
            Self::Literal(value) => Ok(value.clone()),
            Self::Reference(reference) => resolve_reference(reference, context),
            Self::Call { name, arguments } => evaluate_call(name, arguments, context),
            Self::Not(expression) => Ok(Value::Bool(!truthy(&expression.evaluate(context)?))),
            Self::Binary {
                operator,
                left,
                right,
            } => match operator {
                BinaryOperator::And => {
                    let left = left.evaluate(context)?;
                    if !truthy(&left) {
                        return Ok(Value::Bool(false));
                    }
                    Ok(Value::Bool(truthy(&right.evaluate(context)?)))
                }
                BinaryOperator::Or => {
                    let left = left.evaluate(context)?;
                    if truthy(&left) {
                        return Ok(Value::Bool(true));
                    }
                    Ok(Value::Bool(truthy(&right.evaluate(context)?)))
                }
                _ => Ok(Value::Bool(compare_values(
                    *operator,
                    &left.evaluate(context)?,
                    &right.evaluate(context)?,
                )?)),
            },
        }
    }
}

fn validate_reference(reference: &str) -> std::result::Result<(), String> {
    let valid = reference == "$states.input"
        || reference.starts_with("$states.input.")
        || reference == "$states.result"
        || reference.starts_with("$states.result.")
        || matches!(
            reference,
            "$states.context.State.Name"
                | "$states.context.State.RetryCount"
                | "$states.context.Execution.StartTime"
                | "$states.context.Event"
                | "$states.context.Workspace"
        )
        || reference.starts_with("$states.context.Event.")
        || reference.starts_with("$states.context.Workspace.");
    valid
        .then_some(())
        .ok_or_else(|| format!("暂不支持 JSONata 上下文: {reference}"))
}

fn resolve_reference(reference: &str, context: &ExpressionContext<'_>) -> Result<Value> {
    validate_reference(reference).map_err(FlowError::Validation)?;
    let value = if reference == "$states.input" {
        context.input.clone()
    } else if let Some(path) = reference.strip_prefix("$states.input.") {
        get_path(context.input, path)
    } else if reference == "$states.result" {
        context.result.clone()
    } else if let Some(path) = reference.strip_prefix("$states.result.") {
        get_path(context.result, path)
    } else if reference == "$states.context.State.Name" {
        Value::String(context.state_name.to_string())
    } else if reference == "$states.context.State.RetryCount" {
        Value::Number(context.retry_count.into())
    } else if reference == "$states.context.Execution.StartTime" {
        Value::String(context.execution.now.clone())
    } else if reference == "$states.context.Event" {
        context.execution.event.clone()
    } else if let Some(path) = reference.strip_prefix("$states.context.Event.") {
        get_path(&context.execution.event, path)
    } else if reference == "$states.context.Workspace" {
        context.execution.workspace.clone()
    } else if let Some(path) = reference.strip_prefix("$states.context.Workspace.") {
        get_path(&context.execution.workspace, path)
    } else {
        Value::Null
    };
    Ok(value)
}

fn evaluate_call(
    name: &str,
    arguments: &[Expression],
    context: &ExpressionContext<'_>,
) -> Result<Value> {
    let values = arguments
        .iter()
        .map(|argument| argument.evaluate(context))
        .collect::<Result<Vec<_>>>()?;
    match name.to_ascii_lowercase().as_str() {
        "$count" => Ok(Value::Number(
            match &values[0] {
                Value::Array(items) => items.len(),
                Value::Object(items) => items.len(),
                Value::String(value) => value.chars().count(),
                Value::Null => 0,
                _ => 1,
            }
            .into(),
        )),
        "$exists" => Ok(Value::Bool(!values[0].is_null())),
        "$contains" => Ok(Value::Bool(match &values[0] {
            Value::Array(items) => items.iter().any(|item| item == &values[1]),
            value => coerce_string(value).contains(&coerce_string(&values[1])),
        })),
        "$startswith" => Ok(Value::Bool(
            coerce_string(&values[0]).starts_with(&coerce_string(&values[1])),
        )),
        "$endswith" => Ok(Value::Bool(
            coerce_string(&values[0]).ends_with(&coerce_string(&values[1])),
        )),
        "$string" => Ok(Value::String(coerce_string(&values[0]))),
        "$number" => coerce_string(&values[0])
            .parse::<f64>()
            .ok()
            .and_then(serde_json::Number::from_f64)
            .map(Value::Number)
            .ok_or_else(|| FlowError::Validation("$number 无法转换参数".to_string())),
        "$boolean" => Ok(Value::Bool(truthy(&values[0]))),
        _ => Err(FlowError::Validation(format!(
            "暂不支持 JSONata 函数: {name}"
        ))),
    }
}

fn compare_values(operator: BinaryOperator, left: &Value, right: &Value) -> Result<bool> {
    match operator {
        BinaryOperator::Equal => Ok(left == right),
        BinaryOperator::NotEqual => Ok(left != right),
        BinaryOperator::Greater
        | BinaryOperator::GreaterOrEqual
        | BinaryOperator::Less
        | BinaryOperator::LessOrEqual => {
            if let (Some(left), Some(right)) = (as_number(left), as_number(right)) {
                return Ok(match operator {
                    BinaryOperator::Greater => left > right,
                    BinaryOperator::GreaterOrEqual => left >= right,
                    BinaryOperator::Less => left < right,
                    BinaryOperator::LessOrEqual => left <= right,
                    _ => unreachable!(),
                });
            }
            let left = coerce_string(left);
            let right = coerce_string(right);
            Ok(match operator {
                BinaryOperator::Greater => left > right,
                BinaryOperator::GreaterOrEqual => left >= right,
                BinaryOperator::Less => left < right,
                BinaryOperator::LessOrEqual => left <= right,
                _ => unreachable!(),
            })
        }
        BinaryOperator::And | BinaryOperator::Or => unreachable!(),
    }
}

fn as_number(value: &Value) -> Option<f64> {
    match value {
        Value::Number(value) => value.as_f64(),
        Value::String(value) => value.parse().ok(),
        Value::Bool(value) => Some(if *value { 1.0 } else { 0.0 }),
        Value::Null | Value::Array(_) | Value::Object(_) => None,
    }
}

pub(super) fn truthy(value: &Value) -> bool {
    match value {
        Value::Null => false,
        Value::Bool(value) => *value,
        Value::Number(value) => value.as_f64().is_some_and(|value| value != 0.0),
        Value::String(value) => !value.is_empty(),
        Value::Array(value) => !value.is_empty(),
        Value::Object(value) => !value.is_empty(),
    }
}

pub(super) fn coerce_string(value: &Value) -> String {
    match value {
        Value::Null => String::new(),
        Value::String(value) => value.clone(),
        Value::Bool(value) => value.to_string(),
        Value::Number(value) => value.to_string(),
        Value::Array(_) | Value::Object(_) => value.to_string(),
    }
}

fn get_path(value: &Value, path: &str) -> Value {
    path.split('.')
        .try_fold(value, |current, part| match current {
            Value::Object(map) => map.get(part),
            Value::Array(items) => part
                .parse::<usize>()
                .ok()
                .and_then(|index| items.get(index)),
            _ => None,
        })
        .cloned()
        .unwrap_or(Value::Null)
}

#[cfg(test)]
mod tests {
    use serde_json::json;

    use super::*;

    fn execution() -> FlowExecutionContext {
        FlowExecutionContext {
            event: json!({ "type": "push", "data": { "branch": "main" } }),
            inputs: json!({ "publish": true }),
            workspace: json!({ "active_repo": "/tmp/repo" }),
            now: "2026-08-04T00:00:00Z".to_string(),
        }
    }

    #[test]
    fn evaluates_jsonata_state_context() {
        let execution = execution();
        let input = json!({ "items": [1, 2], "publish": true });
        let context = ExpressionContext {
            execution: &execution,
            input: &input,
            result: &Value::Null,
            state_name: "检查",
            retry_count: 0,
        };
        assert!(evaluate_condition(
            "{% $count($states.input.items) > 0 and $states.input.publish %}",
            &context,
        )
        .unwrap());
        assert_eq!(
            evaluate_expression("{% $states.context.Workspace.active_repo %}", &context).unwrap(),
            json!("/tmp/repo")
        );
    }

    #[test]
    fn rejects_unknown_contexts() {
        assert!(expression_references("{% $env.SECRET = 'x' %}").is_err());
        assert!(expression_references("{% $count( %}").is_err());
    }
}
