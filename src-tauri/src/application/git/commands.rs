//! 基础 Git 仓库命令:打开、状态、暂存、提交、分支、历史。
//!
//! 远程相关命令(add/set/remove remote、clone、fetch/push/pull)在
//! `application::git::remote` 里,因为它们涉及认证解析,和这里的"纯本地仓库操作"
//! 职责不同。

use na_git::{BranchInfo, CommitInfo, FileDiff, FileStatus, GitRepo, LogEntry, RepoOverview};
use serde_json::json;
use tauri::State;

use na_flow::{EventDraft, FlowNodeDefinition};

use crate::application::git::identity::{
    commit_identity_for_repo_remote, fallback_commit_identity, preferred_commit_remote,
};
use crate::{publish_flow_event, set_active_repo_state, AppState};

pub(crate) fn flow_node_definitions() -> Vec<FlowNodeDefinition> {
    vec![FlowNodeDefinition {
        uses: "noteaura/git/commit-all@v1".to_string(),
        name: "记录全部改动".to_string(),
        node_type: "git".to_string(),
        summary: "为指定笔记库的全部改动保存一个版本".to_string(),
        description: "有文件改动时才会保存版本。".to_string(),
        inputs_schema: std::collections::BTreeMap::from([
            ("repo".to_string(), "string".to_string()),
            ("message".to_string(), "string".to_string()),
        ]),
        outputs_schema: std::collections::BTreeMap::from([
            ("commit".to_string(), "string?".to_string()),
            ("branch".to_string(), "string".to_string()),
        ]),
    }]
}

/// 打开一个 Git 仓库并返回概况
#[tauri::command]
pub(crate) fn open_repo(path: String, state: State<'_, AppState>) -> Result<RepoOverview, String> {
    let repo = GitRepo::open(&path).map_err(|e| e.to_string())?;
    set_active_repo_state(repo, &state)
}

#[tauri::command]
pub(crate) fn open_note_library(
    path: String,
    enable_history: bool,
    state: State<'_, AppState>,
) -> Result<Option<RepoOverview>, String> {
    let path = std::fs::canonicalize(path).map_err(|error| error.to_string())?;
    if !path.is_dir() {
        return Err("请选择一个文件夹".to_string());
    }
    let repo = match GitRepo::open_working_folder(&path).map_err(|error| error.to_string())? {
        Some(repo) => repo,
        None if enable_history => GitRepo::init(path).map_err(|error| error.to_string())?,
        None => return Ok(None),
    };
    set_active_repo_state(repo, &state).map(Some)
}

/// 获取仓库概况(需已打开)
#[tauri::command]
pub(crate) fn get_overview(state: State<'_, AppState>) -> Result<RepoOverview, String> {
    let lock = state.repo.lock().unwrap();
    let repo = lock.as_ref().ok_or("尚未打开仓库")?;
    repo.metadata().map_err(|e| e.to_string())
}

/// 获取变更文件列表
#[tauri::command]
pub(crate) fn get_status(state: State<'_, AppState>) -> Result<Vec<FileStatus>, String> {
    let lock = state.repo.lock().unwrap();
    let repo = lock.as_ref().ok_or("尚未打开仓库")?;
    repo.status().map_err(|e| e.to_string())
}

/// 暂存所有变更
#[tauri::command]
pub(crate) fn stage_all(state: State<'_, AppState>) -> Result<(), String> {
    let lock = state.repo.lock().unwrap();
    let repo = lock.as_ref().ok_or("尚未打开仓库")?;
    repo.stage_all().map_err(|e| e.to_string())
}

/// 暂存指定文件
#[tauri::command]
pub(crate) fn stage_files(paths: Vec<String>, state: State<'_, AppState>) -> Result<(), String> {
    let lock = state.repo.lock().unwrap();
    let repo = lock.as_ref().ok_or("尚未打开仓库")?;
    let path_refs: Vec<&std::path::Path> = paths
        .iter()
        .map(|p| std::path::Path::new(p.as_str()))
        .collect();
    repo.stage_files(&path_refs).map_err(|e| e.to_string())
}

/// 暂存所有并提交
#[tauri::command]
pub(crate) fn commit_all(
    message: String,
    state: State<'_, AppState>,
) -> Result<CommitInfo, String> {
    let lock = state.repo.lock().unwrap();
    let repo = lock.as_ref().ok_or("尚未打开仓库")?;
    let repo_path = repo
        .workdir()
        .map(|path| path.to_string_lossy().to_string());
    let branch = repo.current_branch().unwrap_or_else(|_| "HEAD".to_string());
    let remote_name = preferred_commit_remote(repo);
    let identity = repo_path
        .as_deref()
        .map(|path| commit_identity_for_repo_remote(&state, path, remote_name.as_deref()))
        .unwrap_or_else(|| fallback_commit_identity(&state, None));
    repo.stage_all().map_err(|e| e.to_string())?;
    let commit = repo
        .commit_with_identity(&message, &identity)
        .map_err(|e| e.to_string())?;
    drop(lock);
    if let Some(repo_path) = repo_path {
        let _ = publish_flow_event(
            &state,
            EventDraft {
                source: "noteaura://na-git".to_string(),
                event_type: "git.commit.created".to_string(),
                subject: Some(format!("repo:{repo_path}")),
                data: json!({
                    "repo": repo_path,
                    "branch": branch,
                    "commit": commit.id.clone(),
                }),
            },
        );
    }
    Ok(commit)
}

/// 将选中文件的当前内容保存为一个版本
#[tauri::command]
pub(crate) fn commit_selected(
    paths: Vec<String>,
    message: String,
    repo_path: Option<String>,
    state: State<'_, AppState>,
) -> Result<CommitInfo, String> {
    let lock = state.repo.lock().unwrap();
    let repo = lock.as_ref().ok_or("尚未打开仓库")?;
    if let Some(expected_path) = repo_path {
        if repo.workdir() != Some(std::path::Path::new(&expected_path)) {
            return Err("当前笔记库已切换，请重新选择要记录的文件".to_string());
        }
    }
    let repo_path = repo
        .workdir()
        .map(|path| path.to_string_lossy().to_string());
    let branch = repo.current_branch().unwrap_or_else(|_| "HEAD".to_string());
    let remote_name = preferred_commit_remote(repo);
    let identity = repo_path
        .as_deref()
        .map(|path| commit_identity_for_repo_remote(&state, path, remote_name.as_deref()))
        .unwrap_or_else(|| fallback_commit_identity(&state, None));
    let path_refs: Vec<&std::path::Path> = paths
        .iter()
        .map(|p| std::path::Path::new(p.as_str()))
        .collect();
    let commit = repo
        .commit_selected_with_identity(&path_refs, &message, &identity)
        .map_err(|e| e.to_string())?;
    drop(lock);
    if let Some(repo_path) = repo_path {
        let _ = publish_flow_event(
            &state,
            EventDraft {
                source: "noteaura://na-git".to_string(),
                event_type: "git.commit.created".to_string(),
                subject: Some(format!("repo:{repo_path}")),
                data: json!({
                    "repo": repo_path,
                    "branch": branch,
                    "commit": commit.id.clone(),
                }),
            },
        );
    }
    Ok(commit)
}

/// 获取单个文件的 diff
#[tauri::command]
pub(crate) fn get_file_diff(path: String, state: State<'_, AppState>) -> Result<FileDiff, String> {
    let lock = state.repo.lock().unwrap();
    let repo = lock.as_ref().ok_or("尚未打开仓库")?;
    repo.diff_file(&path).map_err(|e| e.to_string())
}

// ─── Branch commands ──────────────────────────────────────────────────

/// 获取本地分支列表
#[tauri::command]
pub(crate) fn get_branches(state: State<'_, AppState>) -> Result<Vec<BranchInfo>, String> {
    let lock = state.repo.lock().unwrap();
    let repo = lock.as_ref().ok_or("尚未打开仓库")?;
    repo.local_branches().map_err(|e| e.to_string())
}

/// 创建新分支
#[tauri::command]
pub(crate) fn create_branch(name: String, state: State<'_, AppState>) -> Result<(), String> {
    let lock = state.repo.lock().unwrap();
    let repo = lock.as_ref().ok_or("尚未打开仓库")?;
    repo.create_branch(&name).map_err(|e| e.to_string())
}

/// 切换分支
#[tauri::command]
pub(crate) fn checkout_branch(name: String, state: State<'_, AppState>) -> Result<(), String> {
    let lock = state.repo.lock().unwrap();
    let repo = lock.as_ref().ok_or("尚未打开仓库")?;
    repo.checkout_branch(&name).map_err(|e| e.to_string())?;
    // 同步分支状态到 store
    drop(lock);
    let mut data = state.data.lock().unwrap();
    let _ = data.workspace_mut().sync(None, Some(&name));
    Ok(())
}

/// 删除分支
#[tauri::command]
pub(crate) fn delete_branch(name: String, state: State<'_, AppState>) -> Result<(), String> {
    let lock = state.repo.lock().unwrap();
    let repo = lock.as_ref().ok_or("尚未打开仓库")?;
    repo.delete_branch(&name).map_err(|e| e.to_string())
}

// ─── Log commands ─────────────────────────────────────────────────────

/// 获取提交历史(默认 100 条)
#[tauri::command]
pub(crate) fn get_log(
    limit: Option<usize>,
    state: State<'_, AppState>,
) -> Result<Vec<LogEntry>, String> {
    let lock = state.repo.lock().unwrap();
    let repo = lock.as_ref().ok_or("尚未打开仓库")?;
    repo.log(limit.unwrap_or(100)).map_err(|e| e.to_string())
}

/// 获取指定分支的提交历史
#[tauri::command]
pub(crate) fn get_branch_log(
    branch: String,
    limit: Option<usize>,
    state: State<'_, AppState>,
) -> Result<Vec<LogEntry>, String> {
    let lock = state.repo.lock().unwrap();
    let repo = lock.as_ref().ok_or("尚未打开仓库")?;
    repo.log_branch(&branch, limit.unwrap_or(100))
        .map_err(|e| e.to_string())
}

/// 获取某次提交涉及的变更文件列表
#[tauri::command]
pub(crate) fn get_commit_files(
    commit_id: String,
    state: State<'_, AppState>,
) -> Result<Vec<FileStatus>, String> {
    let lock = state.repo.lock().unwrap();
    let repo = lock.as_ref().ok_or("尚未打开仓库")?;
    repo.commit_files(&commit_id).map_err(|e| e.to_string())
}

/// 获取某次提交中指定文件的 diff
#[tauri::command]
pub(crate) fn get_commit_file_diff(
    commit_id: String,
    path: String,
    state: State<'_, AppState>,
) -> Result<FileDiff, String> {
    let lock = state.repo.lock().unwrap();
    let repo = lock.as_ref().ok_or("尚未打开仓库")?;
    repo.commit_file_diff(&commit_id, &path)
        .map_err(|e| e.to_string())
}
