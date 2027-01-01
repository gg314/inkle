import { lazy, StrictMode, Suspense } from "react";
import { createRoot } from "react-dom/client";
import { BrowserRouter, Link, Route, Routes } from "react-router-dom";
import { Toaster } from "sonner";
import App from "./App.tsx";
import { usePageMeta } from "./hooks/useCanonical.ts";
import "./index.css";

/** Shown when a page's code cannot be fetched: offline, or after an update. */
const NotLoaded = () => (
  <main className="mx-auto max-w-prose px-6 py-24">
    <h1 className="mb-3 text-4xl">This page did not load</h1>
    <p>Check your connection and reload the page.</p>
  </main>
);
const page = (load: () => Promise<{ default: React.ComponentType }>) =>
  lazy(() => load().catch(() => ({ default: NotLoaded })));
const PatternsPage = page(() => import("./components/pages/patterns.tsx"));

const AboutPage = page(() => import("./components/pages/about.tsx"));

function NotFound() {
  usePageMeta({
    title: "Page not found - Inkle Loom Pattern Designer",
    description: "This page does not exist.",
    noindex: true,
  });
  return (
    <main className="mx-auto max-w-prose px-6 py-24">
      <h1 className="mb-3 text-4xl">There is no page here</h1>
      <p>
        Try the{" "}
        <Link className="underline" to="/">
          band designer
        </Link>{" "}
        or the{" "}
        <Link className="underline" to="/patterns">
          pattern gallery
        </Link>
        .
      </p>
    </main>
  );
}

// biome-ignore lint/style/noNonNullAssertion: root element always exists
createRoot(document.getElementById("root")!).render(
  <StrictMode>
    <BrowserRouter>
      <Suspense
        fallback={
          <p className="grid h-dvh place-items-center text-muted-foreground">
            Loading…
          </p>
        }
      >
        <Routes>
          {/* The loom opens over the designer, which stays as it was */}
          <Route element={<App />}>
            <Route path="/" element={null} />
            <Route path="/loom" element={null} />
          </Route>
          <Route path="/patterns" element={<PatternsPage />} />
          <Route path="/about" element={<AboutPage />} />
          <Route path="*" element={<NotFound />} />
        </Routes>
      </Suspense>
    </BrowserRouter>
    {/* Low down, where a message never covers the buttons you need next */}
    {/* An open menu turns off clicks elsewhere, but Undo should still work */}
    <Toaster
      position="bottom-center"
      toastOptions={{ className: "pointer-events-auto" }}
    />
  </StrictMode>,
);
