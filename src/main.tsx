import React from "react";
import ReactDOM from "react-dom/client";
import App from "./app/App";
import { applyDocumentTheme } from "./shared/theme";
import "./index.css";
import "./app/workbench.css";

// Keep the WebView and native window on the same system appearance.
const systemTheme = window.matchMedia("(prefers-color-scheme: dark)");
const applyTheme = () => applyDocumentTheme(systemTheme.matches);
applyTheme();
systemTheme.addEventListener("change", applyTheme);
import.meta.hot?.dispose(() => systemTheme.removeEventListener("change", applyTheme));

ReactDOM.createRoot(document.getElementById("root") as HTMLElement).render(
  <React.StrictMode>
    <App />
  </React.StrictMode>,
);
