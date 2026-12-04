import { createRoot } from "react-dom/client";
import { Theme } from "@astryxdesign/core/theme";
import { ToastViewport } from "@astryxdesign/core/Toast";
import "@astryxdesign/core/reset.css";
import "@astryxdesign/core/astryx.css";
import App from "./App.jsx";
import { ilryeokTheme } from "./theme.js";
import "./styles.css";

createRoot(document.getElementById("root")).render(
  <Theme theme={ilryeokTheme}>
    <ToastViewport position="bottomEnd">
      <App />
    </ToastViewport>
  </Theme>,
);
