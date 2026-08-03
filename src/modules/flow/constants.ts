export const SAMPLE_WORKFLOW = `name: 检查当前仓库

on:
  workflow_dispatch:

jobs:
  check:
    runs-on: ubuntu-latest
    steps:
      - id: repository
        uses: noteaura/files/assert-exists@v1
        with:
          path: \${{ github.workspace }}
          non_empty: true
`;

export const DEFAULT_FLOW_FOLDER = "未分类";
