import { Navigate, Route, Routes } from "react-router";

import { DocsSection } from "./handbook/docs-section";
import { NotFound } from "./not-found";

/**
 * Suite Help's routes.
 *
 * `/handbook` is the User Handbook and `/developer` is the Developer
 * Documentation, over the one generated docs tree. The root opens the handbook.
 * The retired explorer's links still resolve: `/explore`, `/start` and `/tours`
 * are redirected to the reader rather than left as a missing page.
 */
export function App() {
  return (
    <Routes>
      <Route path="/" element={<Navigate to="/handbook" replace />} />
      <Route path="/explore" element={<Navigate to="/handbook" replace />} />
      <Route path="/start" element={<Navigate to="/handbook" replace />} />
      <Route path="/tours" element={<Navigate to="/handbook" replace />} />
      <Route path="/handbook/*" element={<DocsSection audience="user" />} />
      <Route path="/handbook" element={<DocsSection audience="user" />} />
      <Route path="/developer/*" element={<DocsSection audience="developer" />} />
      <Route path="/developer" element={<DocsSection audience="developer" />} />
      <Route path="*" element={<NotFound />} />
    </Routes>
  );
}
