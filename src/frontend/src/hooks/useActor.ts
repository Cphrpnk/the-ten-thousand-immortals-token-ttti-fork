import { createActorWithConfig } from "@caffeineai/core-infrastructure";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import {
  type ReactElement,
  type ReactNode,
  createContext,
  createElement,
  useContext,
  useEffect,
} from "react";
import { createActor } from "../backend";
import { useInternetIdentity } from "./useInternetIdentity";

const ACTOR_QUERY_KEY = "actor";

export interface ActorState {
  actor: ReturnType<typeof createActor> | null;
  isFetching: boolean;
}

const ActorContext = createContext<ActorState | undefined>(undefined);

const mockModules = import.meta.glob("../mocks/backend.{ts,tsx,js,jsx}");

export function ActorProvider({
  children,
}: { children: ReactNode }): ReactElement {
  const { identity, isAuthenticated } = useInternetIdentity();
  const queryClient = useQueryClient();

  const actorQuery = useQuery({
    queryKey: [ACTOR_QUERY_KEY, identity?.getPrincipal().toString()],
    queryFn: async () => {
      if (!isAuthenticated) {
        return await createActorWithConfig(createActor, { mockModules });
      }
      return await createActorWithConfig(createActor, {
        agentOptions: { identity },
        mockModules,
      });
    },
    staleTime: Number.POSITIVE_INFINITY,
    enabled: true,
  });

  useEffect(() => {
    if (actorQuery.data) {
      void queryClient.invalidateQueries({
        predicate: (query) => !query.queryKey.includes(ACTOR_QUERY_KEY),
      });
      void queryClient.refetchQueries({
        predicate: (query) => !query.queryKey.includes(ACTOR_QUERY_KEY),
      });
    }
  }, [actorQuery.data, queryClient]);

  const value: ActorState = {
    actor: actorQuery.data ?? null,
    isFetching: actorQuery.isFetching,
  };

  return createElement(ActorContext.Provider, { value }, children);
}

export function useActor(): ActorState {
  const value = useContext(ActorContext);
  if (value === undefined) {
    throw new Error("useActor must be used within an ActorProvider");
  }
  return value;
}
