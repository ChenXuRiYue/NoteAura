import { useState } from "react";
import { open } from "@tauri-apps/plugin-dialog";
import { BookOpen, ChevronRight, Folder, FolderOpen } from "lucide-react";

import { RepositoryLabel } from "@/shared/components/RepositoryLabel";
import { Button } from "@/shared/ui/button";
import type { GitViewProps } from "../types";

export function LibraryStart({ recentRepos, openNoteLibrary }: Pick<GitViewProps, "recentRepos" | "openNoteLibrary">) {
  const [opening, setOpening] = useState(false);
  const [error, setError] = useState(false);

  async function selectWorkspace(recent?: string) {
    setOpening(true);
    setError(false);
    try {
      const path = recent ?? await open({ directory: true, multiple: false });
      if (path) await openNoteLibrary(path);
    } catch {
      setError(true);
    } finally {
      setOpening(false);
    }
  }

  return (
    <div className="na-thin-scroll flex h-full min-h-0 flex-col items-center overflow-y-auto px-4 py-6">
      <section className="my-auto w-full max-w-sm" aria-labelledby="open-library">
        <div className="flex flex-wrap items-center gap-3">
          <BookOpen aria-hidden="true" className="size-6 text-primary" />
          <h2 id="open-library" className="na-title-app mr-auto">打开笔记库</h2>
          <Button size="sm" disabled={opening} onClick={() => void selectWorkspace()}>
            <FolderOpen aria-hidden="true" /> 选择文件夹
          </Button>
        </div>
        {recentRepos.length > 0 && (
          <div className="mt-6">
            <h3 className="na-label mb-1.5 text-muted-foreground">最近打开</h3>
            {recentRepos.slice(0, 3).map((path) => (
              <button
                key={path}
                type="button"
                title={path}
                disabled={opening}
                className="group flex w-full items-center gap-3 rounded-md px-2 py-2 text-left hover:bg-accent disabled:opacity-60"
                onClick={() => void selectWorkspace(path)}
              >
                <Folder aria-hidden="true" className="size-4 shrink-0 text-muted-foreground" />
                <RepositoryLabel path={path} />
                <ChevronRight aria-hidden="true" className="size-4 shrink-0 text-muted-foreground group-hover:text-foreground" />
              </button>
            ))}
          </div>
        )}
        {error && <p role="alert" className="na-caption mt-3 text-destructive">无法打开笔记库，请检查文件夹是否存在，以及应用是否有读写权限。</p>}
      </section>
    </div>
  );
}
