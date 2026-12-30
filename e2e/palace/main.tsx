import { createRoot } from "react-dom/client";
import Library from "../../plugins/library/frontend/src/Library";
import { markReady } from "../../plugins/library/frontend/src/host";
import "../../plugins/library/frontend/src/style.css";
import { PalaceStudy } from "./PalaceStudy";
import "./study.css";

// The workbench runs the current plugin, with the normal host bridge.
// The design study only uses sample notes and its own browser state.
const study = window.self === window.top || location.hash === "#study";
document.title = study ? "浮灯水榭 · 记忆宫殿设计试用" : "浮灯水榭";
createRoot(document.getElementById("root")!).render(study ? <PalaceStudy /> : <Library />);
if (!study) markReady();
