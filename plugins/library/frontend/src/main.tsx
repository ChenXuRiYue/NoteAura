import { createRoot } from "react-dom/client";

import Library from "./Library";
import { markReady } from "./host";
import "./style.css";

createRoot(document.getElementById("root")!).render(<Library />);
markReady();
