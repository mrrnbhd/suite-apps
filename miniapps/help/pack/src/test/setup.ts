import { cleanup } from "@testing-library/react";
import { afterEach } from "vitest";

// jsdom implements neither layout nor scrolling. The reader may ask a navigator to scroll to the
// top when the page changes; that call is a no-op here, not a failure.
if (typeof Element.prototype.scrollTo !== "function") {
  Element.prototype.scrollTo = () => {};
}

afterEach(() => {
  cleanup();
  window.localStorage.clear();
});
