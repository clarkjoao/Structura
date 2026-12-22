import { RouterCanvasNavigation } from "@/features/canvas/contexts/RouterCanvasNavigation";
import { EditorCanvasProviders } from "@/features/canvas/EditorCanvasProviders";
import { Suspense, lazy, useEffect } from "react";
import { useTranslation } from "react-i18next";
import { MotionConfig } from "framer-motion";
import { BrowserRouter, Routes, Route, Navigate, type FutureConfig } from "react-router-dom";
import { useSharedDiagram } from "@/features/viewer/hooks/useSharedDiagram";
import { Toaster as Sonner } from "@/components/ui/sonner";
import { TooltipProvider } from "@/components/ui/tooltip";
import { useDiagramPreviewSync } from "@/lib/diagram-preview";
import { ModalOverlay } from "@/features/plugins/components/ModalOverlay";
import { AgentBridge } from "@/features/agent-bridge/AgentBridge";

const ViewerPage = lazy(() =>
  import("@/pages/ViewerPage").then((m) => ({ default: m.ViewerPage })),
);
const SharedDiagramView = lazy(() =>
  import("@/features/viewer/components/SharedDiagramView").then((m) => ({
    default: m.SharedDiagramView,
  })),
);
const CollabRoom = lazy(() =>
  import("@/features/collaboration/components/CollabRoom").then((m) => ({
    default: m.CollabRoom,
  })),
);
const Dashboard = lazy(() => import("@/pages/dashboard"));
const Workspace = lazy(() => import("@/pages/workspace"));
const ServicesPage = lazy(() => import("@/pages/services"));
const DecisionsPage = lazy(() => import("@/pages/decisions"));
const PluginsPage = lazy(() => import("@/pages/settings/PluginsPage"));
const NotFound = lazy(() => import("@/pages/NotFound"));

const ROUTER_FUTURE: Partial<FutureConfig> = {
  v7_relativeSplatPath: true,
  v7_startTransition: true,
};

function DiagramPreviewSync(): null {
  useDiagramPreviewSync();
  return null;
}

/**
 * Hydrates the LLM chat thread cache from IndexedDB on app boot. Mounted
 * once at the top of `App` so it runs regardless of which route resolves.
 * Idempotent: `initChatThreads` short-circuits when the cache is already
 * hydrated.
 */
function ChatThreadsHydrator(): null {
  useEffect(() => {
    // Dynamic import: the LLM store (and its catalogs) stays out of the initial payload.
    void import("@/features/llm/store").then((m) => m.useLLMStore.getState().initChatThreads());
  }, []);
  return null;
}

function RouteFallback() {
  const { t } = useTranslation();
  return (
    <div className="flex h-screen w-full items-center justify-center text-sm text-muted-foreground">
      {t("common.loading")}
    </div>
  );
}

function MainPages() {
  return (
    <EditorCanvasProviders>
      <TooltipProvider>
        <Sonner />
        <ModalOverlay />
        <DiagramPreviewSync />
        <AgentBridge />
        <Routes>
          <Route path="/" element={<Navigate to="/workspace" />} />
          <Route path="/workspace" element={<Dashboard />} />
          <Route path="/model/:id" element={<Workspace />} />
          <Route path="/collab/:roomId" element={<CollabRoom />} />
          <Route path="/services" element={<ServicesPage />} />
          <Route path="/catalog" element={<Navigate to="/services" replace />} />
          <Route path="/decisions" element={<DecisionsPage />} />
          <Route path="/plugins" element={<PluginsPage />} />
          <Route path="*" element={<NotFound />} />
        </Routes>
      </TooltipProvider>
    </EditorCanvasProviders>
  );
}

const App = () => {
  const { sharedDiagram, sharedCatalog, sharedFlowId, ShareProvider } = useSharedDiagram();

  return (
    <MotionConfig reducedMotion="user">
      <BrowserRouter future={ROUTER_FUTURE}>
        <RouterCanvasNavigation>
          <ChatThreadsHydrator />
          {sharedDiagram ? (
            <ShareProvider>
              <Suspense fallback={<RouteFallback />}>
                <SharedDiagramView
                  diagram={sharedDiagram}
                  catalog={sharedCatalog}
                  flowId={sharedFlowId}
                />
              </Suspense>
            </ShareProvider>
          ) : (
            <Suspense fallback={<RouteFallback />}>
              <Routes>
                {/*
              The reading route, and the only one. Outside `MainPages` on
              purpose: it is a whole-window surface with no app chrome, and a
              webview pointed at it should not mount the toaster, the plugin
              modal host or the preview sync.
            */}
                <Route path="/viewer" element={<ViewerPage />} />
                <Route path="*" element={<MainPages />} />
              </Routes>
            </Suspense>
          )}
        </RouterCanvasNavigation>
      </BrowserRouter>
    </MotionConfig>
  );
};

export default App;
