import { Actor, HttpAgent, type Identity } from "@icp-sdk/core/agent";
import type { IDL } from "@icp-sdk/core/candid";
import {
  type DexCoreActor,
  type IcrcIndexActor,
  type IcrcLedgerActor,
  type LendingCoreActor,
  type ReserveCoreActor,
  type XrcMockActor,
  dexCoreIdlFactory,
  icrcIndexIdlFactory,
  icrcLedgerIdlFactory,
  lendingCoreIdlFactory,
  reserveCoreIdlFactory,
  xrcMockIdlFactory,
} from "../../declarations/v24";
import type { V24CanisterName, V24RuntimeConfig } from "./config";

const anonAgents = new Map<string, Promise<HttpAgent>>();
const idAgents = new WeakMap<Identity, Map<string, Promise<HttpAgent>>>();
const actorCache = new WeakMap<
  HttpAgent,
  WeakMap<IDL.InterfaceFactory, Map<string, unknown>>
>();

async function buildAgent(
  host: string,
  isLocal: boolean,
  identity?: Identity,
): Promise<HttpAgent> {
  const agent = await HttpAgent.create({
    host,
    identity,
    shouldFetchRootKey: isLocal,
  });
  return agent;
}

export async function getV24Agent(
  config: V24RuntimeConfig,
  identity?: Identity,
): Promise<HttpAgent> {
  const key = `${config.host}|${config.isLocal ? "local" : "ic"}`;
  let cache: Map<string, Promise<HttpAgent>>;
  if (identity) {
    let perIdentity = idAgents.get(identity);
    if (!perIdentity) {
      perIdentity = new Map();
      idAgents.set(identity, perIdentity);
    }
    cache = perIdentity;
  } else {
    cache = anonAgents;
  }
  let promise = cache.get(key);
  if (!promise) {
    promise = buildAgent(config.host, config.isLocal, identity);
    cache.set(key, promise);
    promise.catch(() => {
      if (cache.get(key) === promise) cache.delete(key);
    });
  }
  return promise;
}

export function getCachedV24Actor<T>(
  agent: HttpAgent,
  idlFactory: IDL.InterfaceFactory,
  canisterId: string,
): T {
  let perAgent = actorCache.get(agent);
  if (!perAgent) {
    perAgent = new WeakMap();
    actorCache.set(agent, perAgent);
  }
  let perIdl = perAgent.get(idlFactory);
  if (!perIdl) {
    perIdl = new Map();
    perAgent.set(idlFactory, perIdl);
  }
  let actor = perIdl.get(canisterId) as T | undefined;
  if (!actor) {
    actor = Actor.createActor<T>(idlFactory, { agent, canisterId });
    perIdl.set(canisterId, actor);
  }
  return actor;
}

function requireCanisterId(
  config: V24RuntimeConfig,
  name: V24CanisterName,
): string {
  const id = config.canisters[name];
  if (!id) {
    throw new Error(`Canister ID for "${name}" is not configured.`);
  }
  return id;
}

export async function createDexCoreActor(
  config: V24RuntimeConfig,
  identity?: Identity,
): Promise<DexCoreActor> {
  const agent = await getV24Agent(config, identity);
  return getCachedV24Actor<DexCoreActor>(
    agent,
    dexCoreIdlFactory,
    requireCanisterId(config, "dex-core"),
  );
}

export async function createReserveCoreActor(
  config: V24RuntimeConfig,
  identity?: Identity,
): Promise<ReserveCoreActor> {
  const agent = await getV24Agent(config, identity);
  return getCachedV24Actor<ReserveCoreActor>(
    agent,
    reserveCoreIdlFactory,
    requireCanisterId(config, "reserve-core"),
  );
}

export async function createLendingCoreActor(
  config: V24RuntimeConfig,
  identity?: Identity,
): Promise<LendingCoreActor> {
  const agent = await getV24Agent(config, identity);
  return getCachedV24Actor<LendingCoreActor>(
    agent,
    lendingCoreIdlFactory,
    requireCanisterId(config, "lending-core"),
  );
}

export async function createXrcMockActor(
  config: V24RuntimeConfig,
  identity?: Identity,
): Promise<XrcMockActor> {
  const agent = await getV24Agent(config, identity);
  return getCachedV24Actor<XrcMockActor>(
    agent,
    xrcMockIdlFactory,
    requireCanisterId(config, "xrc-mock"),
  );
}

export async function createIcrcLedgerActor(
  canisterId: string,
  config: V24RuntimeConfig,
  identity?: Identity,
): Promise<IcrcLedgerActor> {
  const agent = await getV24Agent(config, identity);
  return getCachedV24Actor<IcrcLedgerActor>(
    agent,
    icrcLedgerIdlFactory,
    canisterId,
  );
}

export async function createIcrcIndexActor(
  canisterId: string,
  config: V24RuntimeConfig,
  identity?: Identity,
): Promise<IcrcIndexActor> {
  const agent = await getV24Agent(config, identity);
  return getCachedV24Actor<IcrcIndexActor>(
    agent,
    icrcIndexIdlFactory,
    canisterId,
  );
}
