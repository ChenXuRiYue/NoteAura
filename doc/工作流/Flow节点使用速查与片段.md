# Flow 节点速查

节点目录来自运行时巡检。Core 只贡献真实可执行能力，活跃插件通过
`manifest.json > contributes.flowNodes` 贡献领域动作。

## 当前 Core 节点

| Resource | 作用 |
| --- | --- |
| `noteaura/files/assert-exists@v1` | 校验文件或目录存在，可选要求非空 |
| `noteaura/files/sync-dir@v1` | 递归复制源目录到目标目录 |
| `noteaura/git/commit-all@v1` | 暂存并提交全部变更 |
| `noteaura/git/push@v1` | 推送指定分支 |
| `noteaura/store/sync-now@v1` | 立即同步数据中心 |

## 当前插件节点

`site-publisher` 安装并活跃后贡献：

| Resource | 作用 |
| --- | --- |
| `dev.noteaura.site-publisher/scan@v1` | 扫描可发布内容 |
| `dev.noteaura.site-publisher/build@v1` | 构建静态 HTML 站点 |

插件被卸载后，其动作立即从节点池消失，引用它的 Flow 会在预检中显示“节点动作未登记”。

## Task 片段

```yaml
Comment: 检查当前仓库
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
```

```yaml
构建站点:
  Type: Task
  Resource: dev.noteaura.site-publisher/build@v1
  Arguments:
    repo_path: "{% $states.context.Workspace.active_repo %}"
    output_dir: /tmp/noteaura-site
    site_title: Notes
    include: '["README.md", "docs"]'
  End: true
```

动作参数写在 `Arguments`；动作输出成为下一状态的 `$states.input`。需要重构输出时，在
当前状态使用 `Output`，其中可通过 `$states.result` 读取本次动作原始结果。
