use std::collections::{BTreeMap, BTreeSet, VecDeque};

use crate::{FlowMachineSummary, FlowStateSummary, FlowStateType};

use super::{diagnostic, error, FlowDiagnostic, FlowDiagnosticSeverity};

pub(super) fn validate_reachability(
    machine: &FlowMachineSummary,
    path: &str,
    diagnostics: &mut Vec<FlowDiagnostic>,
) {
    let states = machine
        .states
        .iter()
        .map(|state| (state.id.as_str(), state))
        .collect::<BTreeMap<_, _>>();
    let mut reachable = BTreeSet::new();
    let mut queue = VecDeque::from([machine.start_at.as_str()]);
    while let Some(id) = queue.pop_front() {
        if !reachable.insert(id) {
            continue;
        }
        if let Some(state) = states.get(id) {
            queue.extend(
                state_targets(state)
                    .into_iter()
                    .filter(|target| states.contains_key(target)),
            );
        }
    }
    for state in &machine.states {
        if !reachable.contains(state.id.as_str()) {
            diagnostics.push(diagnostic(
                FlowDiagnosticSeverity::Warning,
                "unreachable_state",
                format!("{path}.{}", state.id),
                format!("状态不可达: {}", state.id),
            ));
        }
    }

    let terminal = machine
        .states
        .iter()
        .filter(|state| {
            state.end
                || matches!(
                    state.state_type,
                    FlowStateType::Succeed | FlowStateType::Fail
                )
        })
        .map(|state| state.id.as_str())
        .collect::<BTreeSet<_>>();
    let mut can_finish = terminal;
    loop {
        let previous = can_finish.len();
        for state in &machine.states {
            if state_targets(state)
                .iter()
                .any(|target| can_finish.contains(target))
            {
                can_finish.insert(state.id.as_str());
            }
        }
        if can_finish.len() == previous {
            break;
        }
    }
    if states.contains_key(machine.start_at.as_str())
        && !can_finish.contains(machine.start_at.as_str())
    {
        error(
            diagnostics,
            "non_terminating_machine",
            path,
            "状态机没有可到达的终止路径",
        );
    }
}

pub(super) fn state_targets(state: &FlowStateSummary) -> Vec<&str> {
    state
        .next
        .iter()
        .map(String::as_str)
        .chain(state.default.iter().map(String::as_str))
        .chain(state.choices.iter().map(|choice| choice.next.as_str()))
        .chain(state.catch.iter().map(|catch| catch.next.as_str()))
        .collect()
}
