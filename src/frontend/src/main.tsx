import { InternetIdentityProvider } from "@caffeineai/core-infrastructure";
import { safeGetCanisterEnv } from "@icp-sdk/core/agent/canister-env";
import { QueryClientProvider } from "@tanstack/react-query";
import ReactDOM from "react-dom/client";
import App, { queryClient } from "./App";
import { ErrorBoundary } from "./components/ErrorBoundary";
import "./index.css";

BigInt.prototype.toJSON = function () {
  return this.toString();
};

declare global {
  interface BigInt {
    toJSON(): string;
  }
}

const canisterEnv = safeGetCanisterEnv();
const localII = process.env.II_URL?.includes("localhost") ?? false;
const iiHost = new URL(process.env.II_URL || "https://id.ai").origin;

ReactDOM.createRoot(document.getElementById("root")!).render(
  <ErrorBoundary name="root">
    <QueryClientProvider client={queryClient}>
      <InternetIdentityProvider
        createOptions={{
          agentOptions: {
            host: iiHost,
            ...(localII && canisterEnv
              ? { rootKey: canisterEnv.IC_ROOT_KEY }
              : {}),
          },
        }}
      >
        <App />
      </InternetIdentityProvider>
    </QueryClientProvider>
  </ErrorBoundary>,
);
