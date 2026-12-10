import {
  AuthClient,
  type AuthClientCreateOptions,
  type OpenIdProvider,
} from "@icp-sdk/auth/client";
import type { Identity } from "@icp-sdk/core/agent";
import { Ed25519KeyIdentity } from "@icp-sdk/core/identity";
import {
  type PropsWithChildren,
  type ReactElement,
  createContext,
  createElement,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
} from "react";

const II_MAINNET_CANISTER_ID = "rdmx6-jaaaa-aaaaa-aaadq-cai";
const II_MAINNET_URL = "https://id.ai";
const LOCAL_DEV_SESSION_KEY = "tti_local_dev_auth";

const IS_LOCAL_DEV_AUTH = Boolean(
  (process.env.II_URL?.includes("localhost") ||
    process.env.II_URL?.includes("127.0.0.1")) &&
    typeof window !== "undefined" &&
    (window.location.hostname === "localhost" ||
      window.location.hostname === "127.0.0.1"),
);

function buildLocalDevIdentity(): Ed25519KeyIdentity {
  const seed = new Uint8Array(32);
  seed[0] = 0x54;
  seed[1] = 0x54;
  seed[2] = 0x49;
  seed[3] = 1;
  return Ed25519KeyIdentity.generate(seed);
}

export type Status =
  | "initializing"
  | "idle"
  | "logging-in"
  | "success"
  | "loginError"
  | "expired";

export interface LoginOptions {
  provider?: OpenIdProvider;
  ssoDomain?: string;
}

export type InternetIdentityCreateOptions = Omit<
  AuthClientCreateOptions,
  "identityProvider"
>;

export type InternetIdentityContext = {
  identity?: Identity;
  login: (options?: LoginOptions) => void;
  loginLocalDev: () => void;
  canUseLocalDevLogin: boolean;
  clear: () => void;
  loginStatus: Status;
  isInitializing: boolean;
  isLoginIdle: boolean;
  isLoggingIn: boolean;
  isLoginSuccess: boolean;
  isLoginError: boolean;
  isSessionExpired: boolean;
  isAuthenticated: boolean;
  loginError?: Error;
};

const InternetIdentityReactContext = createContext<
  InternetIdentityContext | undefined
>(undefined);

function normalizeAuthorizeUrl(value: string | URL): string {
  const url = new URL(value.toString());
  if (url.pathname === "/" || url.pathname === "") {
    url.pathname = "/authorize";
  }
  return url.toString();
}

function resolveIdentityProvider() {
  const envUrl = process.env.II_URL;
  if (!envUrl) return undefined;
  return {
    authorizeUrl: normalizeAuthorizeUrl(envUrl),
    canisterId: process.env.II_CANISTER_ID ?? II_MAINNET_CANISTER_ID,
  };
}

function defaultWindowOpenerFeatures(): string {
  if (typeof window === "undefined") return "";
  if (/Android|iPhone|iPad|iPod/i.test(navigator.userAgent)) return "";
  const width = 480;
  const height = 720;
  const left = Math.max(
    0,
    Math.round(window.screenX + (window.outerWidth - width) / 2),
  );
  const top = Math.max(
    0,
    Math.round(window.screenY + (window.outerHeight - height) / 2),
  );
  return `toolbar=0,location=0,menubar=0,width=${width},height=${height},left=${left},top=${top}`;
}

function buildAuthClient(
  loginOptions?: LoginOptions,
  createOptions?: InternetIdentityCreateOptions,
): AuthClient {
  const {
    openIdProvider: _openIdProvider,
    ssoDomain: _ssoDomain,
    ...rest
  } = createOptions ?? {};
  const identityProvider = resolveIdentityProvider();
  const baseHost = new URL(process.env.II_URL || II_MAINNET_URL).origin;
  const windowOpenerFeatures =
    rest.windowOpenerFeatures ?? defaultWindowOpenerFeatures();
  const base = {
    ...rest,
    windowOpenerFeatures,
    agentOptions: {
      ...rest.agentOptions,
      host: rest.agentOptions?.host ?? baseHost,
    },
    ...(identityProvider ? { identityProvider } : {}),
  };

  const ssoDomain = loginOptions?.ssoDomain?.trim();
  if (ssoDomain) {
    return new AuthClient({ ...base, ssoDomain });
  }
  if (loginOptions?.provider) {
    return new AuthClient({ ...base, openIdProvider: loginOptions.provider });
  }
  return new AuthClient(base);
}

function nextLoginStatus(
  sessionState: ReturnType<AuthClient["getStatus"]>["state"],
  previous: Status,
): Status {
  if (sessionState === "signed-in") {
    if (previous === "logging-in" || previous === "success") {
      return "success";
    }
    return "idle";
  }
  if (sessionState === "expired") {
    if (previous === "logging-in" || previous === "loginError") {
      return previous;
    }
    return "expired";
  }
  if (previous === "logging-in" || previous === "loginError") {
    return previous;
  }
  return "idle";
}

export function InternetIdentityProvider({
  children,
  createOptions,
}: PropsWithChildren<{
  createOptions?: InternetIdentityCreateOptions;
}>): ReactElement {
  const [authClient, setAuthClient] = useState<AuthClient | undefined>(
    undefined,
  );
  const [identity, setIdentity] = useState<Identity | undefined>(undefined);
  const [loginStatus, setStatus] = useState<Status>("initializing");
  const [loginError, setError] = useState<Error | undefined>(undefined);

  const createOptionsRef = useRef(createOptions);
  createOptionsRef.current = createOptions;

  const setErrorMessage = useCallback((message: string) => {
    setStatus("loginError");
    setError(new Error(message));
  }, []);

  const handleLoginSuccess = useCallback(
    async (client: AuthClient) => {
      const latestIdentity = await client.getIdentity();
      if (!latestIdentity) {
        setErrorMessage("Identity not found after successful login");
        return;
      }
      setIdentity(latestIdentity);
      setStatus("success");
      setError(undefined);
    },
    [setErrorMessage],
  );

  const handleLoginError = useCallback(
    (maybeError?: string) => {
      const message = maybeError ?? "Login failed";
      console.error("[useInternetIdentity] Login failed:", message);
      setErrorMessage(message);
    },
    [setErrorMessage],
  );

  const login = useCallback(
    (loginOptions?: LoginOptions) => {
      if (!authClient) {
        setErrorMessage(
          "AuthClient is not initialized yet, make sure to call `login` on user interaction e.g. click.",
        );
        return;
      }
      if (authClient.isAuthenticated()) {
        setErrorMessage("User is already authenticated");
        return;
      }
      if (
        loginOptions?.ssoDomain !== undefined &&
        !loginOptions.ssoDomain.trim()
      ) {
        setErrorMessage(
          'ssoDomain must be a non-empty domain such as "acme.com"',
        );
        return;
      }

      setStatus("logging-in");
      const needsVariantClient = Boolean(
        loginOptions?.ssoDomain?.trim() || loginOptions?.provider,
      );
      let variantClient: AuthClient | undefined;
      const disposeVariant = () => {
        variantClient?.dispose();
        variantClient = undefined;
      };

      const targetClient = needsVariantClient
        ? (() => {
            variantClient = buildAuthClient(
              loginOptions,
              createOptionsRef.current,
            );
            return variantClient;
          })()
        : authClient;

      void targetClient
        .signIn()
        .then(async () => {
          await handleLoginSuccess(targetClient);
        })
        .catch((unknownError: unknown) => {
          handleLoginError(
            unknownError instanceof Error ? unknownError.message : undefined,
          );
        })
        .finally(disposeVariant);
    },
    [authClient, handleLoginError, handleLoginSuccess, setErrorMessage],
  );

  const loginLocalDev = useCallback(() => {
    if (!IS_LOCAL_DEV_AUTH) {
      setErrorMessage("Local dev identity is disabled outside localhost.");
      return;
    }
    try {
      globalThis.sessionStorage?.setItem(LOCAL_DEV_SESSION_KEY, "1");
    } catch {
      // ignore storage failure
    }
    setIdentity(buildLocalDevIdentity());
    setStatus("success");
    setError(undefined);
  }, [setErrorMessage]);

  const clear = useCallback(() => {
    try {
      globalThis.sessionStorage?.removeItem(LOCAL_DEV_SESSION_KEY);
    } catch {
      // ignore storage failure
    }
    if (!authClient) {
      setIdentity(undefined);
      setStatus("idle");
      setError(undefined);
      return;
    }
    void authClient
      .signOut()
      .then(() => {
        setIdentity(undefined);
        setStatus("idle");
        setError(undefined);
      })
      .catch((unknownError: unknown) => {
        setStatus("loginError");
        setError(
          unknownError instanceof Error
            ? unknownError
            : new Error("Logout failed"),
        );
      });
  }, [authClient]);

  useEffect(() => {
    let cancelled = false;
    setStatus("initializing");

    const client = buildAuthClient(undefined, createOptionsRef.current);
    setAuthClient(client);

    const applyStatus = async () => {
      if (cancelled) return;
      const session = client.getStatus();
      if (session.state === "signed-in") {
        try {
          const loadedIdentity = await client.getIdentity();
          if (cancelled) return;
          setIdentity(loadedIdentity);
          setStatus((prev) => nextLoginStatus(session.state, prev));
          setError(undefined);
        } catch (unknownError: unknown) {
          if (cancelled) return;
          setIdentity(undefined);
          setStatus("loginError");
          setError(
            unknownError instanceof Error
              ? unknownError
              : new Error("Failed to load identity"),
          );
        }
        return;
      }
      if (IS_LOCAL_DEV_AUTH) {
        try {
          if (
            globalThis.sessionStorage?.getItem(LOCAL_DEV_SESSION_KEY) === "1"
          ) {
            setIdentity(buildLocalDevIdentity());
            setStatus("success");
            setError(undefined);
            return;
          }
        } catch {
          // ignore storage failure
        }
      }
      setIdentity(undefined);
      setStatus((prev) => nextLoginStatus(session.state, prev));
    };

    const unsubscribe = client.subscribe(() => {
      void applyStatus();
    });
    void applyStatus();

    return () => {
      cancelled = true;
      unsubscribe();
      client.dispose();
      setAuthClient(undefined);
    };
  }, []);

  const value = useMemo<InternetIdentityContext>(
    () => ({
      identity,
      login,
      loginLocalDev,
      canUseLocalDevLogin: IS_LOCAL_DEV_AUTH,
      clear,
      loginStatus,
      isInitializing: loginStatus === "initializing",
      isLoginIdle: loginStatus === "idle",
      isLoggingIn: loginStatus === "logging-in",
      isLoginSuccess: loginStatus === "success",
      isLoginError: loginStatus === "loginError",
      isSessionExpired: loginStatus === "expired",
      isAuthenticated: !!identity && !identity.getPrincipal().isAnonymous(),
      loginError,
    }),
    [identity, login, loginLocalDev, clear, loginStatus, loginError],
  );

  return createElement(
    InternetIdentityReactContext.Provider,
    { value },
    children,
  );
}

export function useInternetIdentity(): InternetIdentityContext {
  const context = useContext(InternetIdentityReactContext);
  if (!context) {
    throw new Error(
      "InternetIdentityProvider is not present. Wrap your component tree with it.",
    );
  }
  return context;
}
