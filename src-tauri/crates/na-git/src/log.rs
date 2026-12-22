use std::path::Path;

use chrono::{DateTime, TimeZone, Utc};
use git2::{ErrorCode, ObjectType, Oid, Sort, Tree, TreeEntry};
use serde::Serialize;

use crate::error::Result;
use crate::repo::GitRepo;

/// 提交历史记录
#[derive(Debug, Clone, Serialize)]
pub struct LogEntry {
    pub id: String,
    pub short_id: String,
    pub message: String,
    pub author: String,
    pub email: String,
    pub time: DateTime<Utc>,
}

#[derive(Debug, PartialEq, Eq, Serialize)]
#[serde(tag = "status", rename_all = "snake_case")]
pub enum VersionFilePreview {
    Text {
        content: String,
        removed: bool,
        truncated: bool,
    },
    Unsupported,
    TooLarge,
    Missing,
}

impl GitRepo {
    /// Resolve HEAD once so all pages read the same history snapshot.
    pub fn history_head(&self) -> Result<Option<String>> {
        match self.repo.head() {
            Ok(head) => Ok(Some(head.peel_to_commit()?.id().to_string())),
            Err(error) if error.code() == git2::ErrorCode::UnbornBranch => Ok(None),
            Err(error) => Err(error.into()),
        }
    }

    pub fn history_page(&self, head: &str, offset: usize, limit: usize) -> Result<Vec<LogEntry>> {
        let mut revwalk = self.repo.revwalk()?;
        revwalk.push(Oid::from_str(head)?)?;
        revwalk.set_sorting(Sort::TIME)?;
        collect_log(&self.repo, revwalk, offset, limit)
    }

    /// 获取提交历史(从 HEAD 开始,按时间倒序)
    /// `limit` 为 0 表示不限制(慎用)
    pub fn log(&self, limit: usize) -> Result<Vec<LogEntry>> {
        let mut revwalk = self.repo.revwalk()?;
        match self.repo.head() {
            Ok(head) => revwalk.push_ref(head.name().unwrap_or("HEAD"))?,
            Err(error) if error.code() == git2::ErrorCode::UnbornBranch => return Ok(Vec::new()),
            Err(error) => return Err(error.into()),
        }
        revwalk.set_sorting(Sort::TIME)?;

        collect_log(&self.repo, revwalk, 0, limit)
    }

    /// 获取指定分支的提交历史
    pub fn log_branch(&self, branch_name: &str, limit: usize) -> Result<Vec<LogEntry>> {
        let refname = format!("refs/heads/{}", branch_name);
        let reference = self.repo.find_reference(&refname)?;
        let oid = reference.target().ok_or_else(|| {
            crate::error::GitError::Internal(format!("分支 '{}' 无有效引用", branch_name))
        })?;

        let mut revwalk = self.repo.revwalk()?;
        revwalk.push(oid)?;
        revwalk.set_sorting(Sort::TIME)?;

        collect_log(&self.repo, revwalk, 0, limit)
    }

    /// 获取某次提交涉及的变更文件列表(对比 parent)
    pub fn commit_files(&self, commit_id: &str) -> Result<Vec<crate::status::FileStatus>> {
        use crate::status::{ChangeKind, FileStatus};
        use std::path::PathBuf;

        let oid = git2::Oid::from_str(commit_id).map_err(|_| {
            crate::error::GitError::Internal(format!("无效的提交 ID: {}", commit_id))
        })?;
        let commit = self.repo.find_commit(oid)?;
        let tree = commit.tree()?;

        let parent_tree = if commit.parent_count() > 0 {
            Some(commit.parent(0)?.tree()?)
        } else {
            None
        };

        let diff = self
            .repo
            .diff_tree_to_tree(parent_tree.as_ref(), Some(&tree), None)?;

        let mut files = Vec::new();
        for delta in diff.deltas() {
            let file = if delta.status() == git2::Delta::Deleted {
                delta.old_file()
            } else {
                delta.new_file()
            };
            let Some(path) = file.path() else { continue };
            let kind = match delta.status() {
                git2::Delta::Added => ChangeKind::Added,
                git2::Delta::Deleted => ChangeKind::Deleted,
                git2::Delta::Modified => ChangeKind::Modified,
                git2::Delta::Renamed => ChangeKind::Renamed,
                _ => ChangeKind::Modified,
            };
            files.push(FileStatus {
                path: PathBuf::from(path),
                kind,
                staged: false,
            });
        }
        Ok(files)
    }

    pub fn version_file_preview(&self, commit_id: &str, path: &Path) -> Result<VersionFilePreview> {
        const MAX_BLOB_BYTES: usize = 1024 * 1024;
        const MAX_PREVIEW_BYTES: usize = 128 * 1024;

        let commit = self.repo.find_commit(Oid::from_str(commit_id)?)?;
        let tree = commit.tree()?;
        let (entry, removed) = match find_tree_entry(&tree, path)? {
            Some(entry) => (Some(entry), false),
            None if commit.parent_count() > 0 => {
                (find_tree_entry(&commit.parent(0)?.tree()?, path)?, true)
            }
            None => (None, false),
        };
        let Some(entry) = entry else {
            return Ok(VersionFilePreview::Missing);
        };
        if entry.kind() != Some(ObjectType::Blob) {
            return Ok(VersionFilePreview::Unsupported);
        }
        let (size, _) = self.repo.odb()?.read_header(entry.id())?;
        if size > MAX_BLOB_BYTES {
            return Ok(VersionFilePreview::TooLarge);
        }
        let blob = self.repo.find_blob(entry.id())?;
        let Ok(content) = std::str::from_utf8(blob.content()) else {
            return Ok(VersionFilePreview::Unsupported);
        };
        if blob.is_binary() {
            return Ok(VersionFilePreview::Unsupported);
        }
        let mut end = content.len().min(MAX_PREVIEW_BYTES);
        while !content.is_char_boundary(end) {
            end -= 1;
        }
        Ok(VersionFilePreview::Text {
            content: content[..end].to_owned(),
            removed,
            truncated: end < content.len(),
        })
    }

    /// 获取某次提交中指定文件的 diff(对比 parent)
    pub fn commit_file_diff(
        &self,
        commit_id: &str,
        file_path: &str,
    ) -> Result<crate::diff::FileDiff> {
        use git2::DiffFormat;

        let oid = git2::Oid::from_str(commit_id).map_err(|_| {
            crate::error::GitError::Internal(format!("无效的提交 ID: {}", commit_id))
        })?;
        let commit = self.repo.find_commit(oid)?;
        let tree = commit.tree()?;

        let parent_tree = if commit.parent_count() > 0 {
            Some(commit.parent(0)?.tree()?)
        } else {
            None
        };

        let mut opts = git2::DiffOptions::new();
        opts.pathspec(file_path);

        let diff =
            self.repo
                .diff_tree_to_tree(parent_tree.as_ref(), Some(&tree), Some(&mut opts))?;
        let stats = diff.stats()?;

        let mut patch_text = String::new();
        diff.print(DiffFormat::Patch, |_delta, _hunk, line| {
            let origin = line.origin();
            match origin {
                '+' | '-' | ' ' => {
                    patch_text.push(origin);
                    patch_text.push_str(std::str::from_utf8(line.content()).unwrap_or(""));
                }
                _ => {
                    patch_text.push_str(std::str::from_utf8(line.content()).unwrap_or(""));
                }
            }
            true
        })?;

        Ok(crate::diff::FileDiff {
            path: file_path.to_string(),
            patch: patch_text,
            additions: stats.insertions(),
            deletions: stats.deletions(),
        })
    }
}

fn find_tree_entry(tree: &Tree<'_>, path: &Path) -> Result<Option<TreeEntry<'static>>> {
    match tree.get_path(path) {
        Ok(entry) => Ok(Some(entry)),
        Err(error) if error.code() == ErrorCode::NotFound => Ok(None),
        Err(error) => Err(error.into()),
    }
}

fn collect_log(
    repo: &git2::Repository,
    revwalk: git2::Revwalk<'_>,
    offset: usize,
    limit: usize,
) -> Result<Vec<LogEntry>> {
    let mut entries = Vec::new();
    for (index, oid) in revwalk.enumerate() {
        if limit > 0 && entries.len() == limit {
            break;
        }
        let oid = oid?;
        if index < offset {
            continue;
        }
        let commit = repo.find_commit(oid)?;
        let time = Utc.timestamp_opt(commit.time().seconds(), 0).single().unwrap_or_default();
        let id = oid.to_string();
        entries.push(LogEntry {
            short_id: id[..7].to_string(),
            id,
            message: commit.message().unwrap_or("").trim().to_string(),
            author: commit.author().name().unwrap_or("unknown").to_string(),
            email: commit.author().email().unwrap_or("").to_string(),
            time,
        });
    }
    Ok(entries)
}
