/** Commit text and surfaces in the same paint. Otherwise controls with color
 * transitions briefly show dark text on dark backgrounds (or the inverse). */
export function applyDocumentTheme(dark: boolean) {
  const root = document.documentElement;
  if (root.classList.contains("dark") === dark) return;
  root.dataset.switchingTheme = "";
  root.classList.toggle("dark", dark);
  // Flush styles once on a theme change, before restoring hover transitions.
  void root.offsetWidth;
  delete root.dataset.switchingTheme;
}

/** Host and plugin documents have separate roots. Apply live theme changes
 * without reloading the iframe or discarding its current editor state. */
export interface HostThemeMessage {
  type: "noteaura:theme";
  apiVersion: 1;
  sessionId: string;
  theme: "light" | "dark";
}

export function connectPluginTheme(port: MessagePort, sessionId: string, initial: HostThemeMessage["theme"]) {
  applyDocumentTheme(initial === "dark");
  port.addEventListener("message", (event: MessageEvent<Partial<HostThemeMessage> | null>) => {
    const message = event.data;
    if (message?.type !== "noteaura:theme" || message.apiVersion !== 1 || message.sessionId !== sessionId) return;
    if (message.theme === "light" || message.theme === "dark") applyDocumentTheme(message.theme === "dark");
  });
}
