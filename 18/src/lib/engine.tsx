import { createContext, useContext } from "react";
import type { AppInfo, Engine, EngineInfo } from "./types";

/**
 * (1.12.0) Wydanie programu i silniki delt dostępne w interfejsie.
 *  - flavor „full”  → XDelta Folder Patcher: xdelta3 + HDiffPatch (wybór w zakładce „Buduj”),
 *  - flavor „hdiff” → HDiff Folder Patcher: tylko HDiffPatch (osobny program – ten sam kod, inne wydanie).
 */
export interface EngineCtx {
  flavor: "full" | "hdiff";
  appName: string;
  engines: Engine[];
  defaultEngine: Engine;
  info: EngineInfo | null;
  app: AppInfo | null;
}

export const DEFAULT_ENGINE_CTX: EngineCtx = {
  flavor: "full",
  appName: "XDelta Folder Patcher",
  engines: ["xdelta3", "hdiffpatch"],
  defaultEngine: "xdelta3",
  info: null,
  app: null,
};

export const EngineContext = createContext<EngineCtx>(DEFAULT_ENGINE_CTX);
export const useEngine = () => useContext(EngineContext);

export function makeEngineCtx(app: AppInfo | null, info: EngineInfo | null): EngineCtx {
  const flavor = info?.flavor ?? app?.flavor ?? "full";
  const engines = info?.engines ?? app?.engines ?? (flavor === "hdiff" ? ["hdiffpatch"] : ["xdelta3", "hdiffpatch"]);
  return {
    flavor,
    appName: app?.appName ?? (flavor === "hdiff" ? "HDiff Folder Patcher" : "XDelta Folder Patcher"),
    engines,
    defaultEngine: info?.defaultEngine ?? app?.defaultEngine ?? engines[0],
    info,
    app,
  };
}

/** Nazwa silnika zapisana w patchu (brak pola = xdelta3). */
export const engineName = (e?: Engine | string | null) => (e === "hdiffpatch" ? "HDiffPatch" : "xdelta3");
