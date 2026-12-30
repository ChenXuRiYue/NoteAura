export function repositoryName(path: string) {
  return path.split(/[\\/]/).filter(Boolean).pop() ?? path;
}

/** Both Windows and POSIX paths can be longer than the available space. */
export function RepositoryLabel({ path }: { path: string }) {
  return (
    <span className="min-w-0 flex-1 text-left">
      <span className="na-body-strong block truncate">{repositoryName(path)}</span>
      <span className="na-caption block truncate text-muted-foreground" title={path}>{path}</span>
    </span>
  );
}
