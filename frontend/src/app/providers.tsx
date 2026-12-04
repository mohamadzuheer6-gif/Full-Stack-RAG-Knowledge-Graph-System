"use client";

import { useEffect, useState } from "react";
import Sidebar from "@/components/sidebar/Sidebar";
import Toasts from "@/components/ui/Toasts";
import ChatView from "@/components/chat/ChatView";
import UploadView from "@/components/upload/UploadView";
import KnowledgeView from "@/components/knowledge/KnowledgeView";
import HistoryPanel from "@/components/history/HistoryPanel";
import SettingsPanel from "@/components/settings/SettingsPanel";
import { useViewStore } from "@/stores/viewStore";
import type { ActiveView } from "@/stores/viewStore";
import { useConfigStore } from "@/stores/configStore";
import { getHealth } from "@/lib/api";

function ActiveScreen() {
  const activeView = useViewStore((s) => s.activeView);
  const [mounted, setMounted] = useState(false);

  // Avoid hydration mismatch until stores rehydrate from localStorage,
  // and align default local LLM model with what's actually installed in Ollama.
  useEffect(() => {
    setMounted(true);
    const cfg = useConfigStore.getState();
    if (cfg.llmProvider === "local" && cfg.llmModel === "llama3.2") {
      getHealth()
        .then((h) => {
          const models = h.ollama_models ?? [];
          if (
            h.ollama === "available" &&
            models.length > 0 &&
            !models.some((m) => m === cfg.llmModel || m.split(":")[0] === cfg.llmModel)
          ) {
            const preferred = models.find((m) => m.startsWith("llama3")) ?? models[0];
            useConfigStore.getState().setLlmModel(preferred);
          }
        })
        .catch(() => {
          /* ignore offline probe */
        });
    }
  }, []);
  if (!mounted) return <div className="flex-1" />;

  // Scrollable views clear the mobile bottom tab bar (h-[56px] + safe area).
  const scrollWrap =
    "h-dvh flex-1 overflow-y-auto pb-[calc(3.5rem+env(safe-area-inset-bottom))] md:pb-0";

  const views: Record<ActiveView, JSX.Element> = {
    chat: <ChatView />,
    upload: (
      <div className={scrollWrap}>
        <UploadView />
      </div>
    ),
    history: (
      <div className={scrollWrap}>
        <HistoryPanel />
      </div>
    ),
    knowledge: (
      <div className={scrollWrap}>
        <KnowledgeView />
      </div>
    ),
    settings: (
      <div className={scrollWrap}>
        <SettingsPanel />
      </div>
    ),
  };
  return views[activeView];
}

export default function Providers() {
  return (
    <div className="flex h-dvh overflow-hidden">
      <Sidebar />
      <ActiveScreen />
      <Toasts />
    </div>
  );
}
