use git2::{DiffFormat, DiffOptions};
use serde::Serialize;

use crate::error::Result;
use crate::repo::GitRepo;

/// 单个文件的 unified diff 输出
#[derive(Debug, Clone, Serialize)]
pub struct FileDiff {
    /// 文件路径
    pub path: String,
    /// unified diff 文本（可直接被前端 diff 组件解析）
    pub patch: String,
    /// 新增行数
    pub additions: usize,
    /// 删除行数
    pub deletions: usize,
}

impl GitRepo {
    /// Compare the file on disk with the last recorded version.
    pub fn diff_file(&self, path: &str) -> Result<FileDiff> {
        let head_tree = self.repo.head().ok().and_then(|h| h.peel_to_tree().ok());
        let mut opts = DiffOptions::new();
        opts.pathspec(path)
            .disable_pathspec_match(true)
            .include_untracked(true)
            .recurse_untracked_dirs(true)
            .show_untracked_content(true);
        let diff = self.repo.diff_tree_to_workdir(head_tree.as_ref(), Some(&mut opts))?;

        let stats = diff.stats()?;
        let additions = stats.insertions();
        let deletions = stats.deletions();

        // 生成 unified diff 文本
        let mut patch_text = String::new();
        diff.print(DiffFormat::Patch, |_delta, _hunk, line| {
            let origin = line.origin();
            match origin {
                '+' | '-' | ' ' => {
                    patch_text.push(origin);
                    patch_text.push_str(std::str::from_utf8(line.content()).unwrap_or(""));
                }
                'H' => {
                    // Hunk header
                    patch_text.push_str(std::str::from_utf8(line.content()).unwrap_or(""));
                }
                'F' => {
                    // File header
                    patch_text.push_str(std::str::from_utf8(line.content()).unwrap_or(""));
                }
                _ => {
                    patch_text.push_str(std::str::from_utf8(line.content()).unwrap_or(""));
                }
            }
            true
        })?;

        Ok(FileDiff {
            path: path.to_string(),
            patch: patch_text,
            additions,
            deletions,
        })
    }

    /// 获取所有变更文件的 diff 概要（用于完整预览）
    pub fn diff_all(&self) -> Result<Vec<FileDiff>> {
        let statuses = self.status()?;
        let mut diffs = Vec::new();
        for file_status in &statuses {
            if let Ok(d) = self.diff_file(file_status.path.to_str().unwrap_or("")) {
                if !d.patch.is_empty() {
                    diffs.push(d);
                }
            }
        }
        Ok(diffs)
    }
}
