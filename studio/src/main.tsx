import { StrictMode } from "react";
import { createRoot } from "react-dom/client";

import { App } from "./App";
import "./tokens.css";

const container = document.getElementById("root");

if (container === null) {
  // The served index.html always carries #root; this is the one path where nothing can mount.
  document.body.textContent = "Studio could not mount: the page has no #root element.";
} else {
  createRoot(container).render(
    <StrictMode>
      <App />
    </StrictMode>,
  );
}
