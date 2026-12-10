import { Principal } from "@icp-sdk/core/principal";
import { PauseCircle, PlayCircle, Settings2, ShieldCheck } from "lucide-react";
import { useEffect, useState } from "react";
import { toast } from "sonner";
import {
  type CanisterTarget,
  type V24AdminSnapshot,
  type V24PhaseKey,
  V24_PHASE_OPTIONS,
  keyToPhase,
  phaseToKey,
  useV24AdminMutations,
} from "../../../hooks/useV24Admin";
import { Badge } from "../../ui/badge";
import { Button } from "../../ui/button";
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "../../ui/card";
import { Input } from "../../ui/input";
import { Label } from "../../ui/label";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "../../ui/select";
import { Switch } from "../../ui/switch";

export function V24GovernanceControls({
  snapshot,
  isGovernance,
}: {
  snapshot: V24AdminSnapshot;
  isGovernance: boolean;
}) {
  const {
    setPaused,
    setPhase,
    setDexAutoCompound,
    setLendingEnabled,
    setReserveAutoConvert,
    updateTimingParams,
    setCreatorFeeAccount,
  } = useV24AdminMutations();

  const [selectedPhase, setSelectedPhase] = useState<V24PhaseKey>(
    phaseToKey(snapshot.dexHealth?.phase),
  );
  const [phaseTarget, setPhaseTarget] = useState<CanisterTarget>("all");
  const [epochSecs, setEpochSecs] = useState("");
  const [xrcMaxAgeSecs, setXrcMaxAgeSecs] = useState("");
  const [creatorAccountInput, setCreatorAccountInput] = useState("");

  useEffect(() => {
    setSelectedPhase(phaseToKey(snapshot.dexHealth?.phase));
  }, [snapshot.dexHealth?.phase]);

  useEffect(() => {
    if (snapshot.dexConfig) {
      setEpochSecs(
        (snapshot.dexConfig.epoch_duration_ns / 1_000_000_000n).toString(),
      );
      setXrcMaxAgeSecs(
        (snapshot.dexConfig.xrc_max_age_ns / 1_000_000_000n).toString(),
      );
      setCreatorAccountInput(snapshot.dexConfig.creator_fee_account.toText());
    }
  }, [snapshot.dexConfig]);

  const anyPaused = Boolean(
    snapshot.dexHealth?.paused ||
      snapshot.reserveHealth?.paused ||
      snapshot.lendingHealth?.paused,
  );

  const handlePause = (target: CanisterTarget, paused: boolean) => {
    void setPaused
      .mutateAsync({ target, paused })
      .then(() =>
        toast.success(
          `${target === "all" ? "All core canisters" : target} ${paused ? "paused" : "resumed"}.`,
        ),
      )
      .catch((err: Error) => toast.error(err.message));
  };

  const handleApplyPhase = () => {
    void setPhase
      .mutateAsync({ target: phaseTarget, phase: keyToPhase(selectedPhase) })
      .then(() =>
        toast.success(`Phase updated to ${selectedPhase} (${phaseTarget}).`),
      )
      .catch((err: Error) => toast.error(err.message));
  };

  const handleSaveTimings = () => {
    try {
      const ep = epochSecs.trim() ? BigInt(epochSecs.trim()) : undefined;
      const xrc = xrcMaxAgeSecs.trim()
        ? BigInt(xrcMaxAgeSecs.trim())
        : undefined;
      void updateTimingParams
        .mutateAsync({ epochDurationSecs: ep, xrcMaxAgeSecs: xrc })
        .then(() => toast.success("Timing parameters updated."))
        .catch((err: Error) => toast.error(err.message));
    } catch {
      toast.error("Timing values must be positive whole seconds.");
    }
  };

  const handleUpdateCreator = () => {
    try {
      const p = Principal.fromText(creatorAccountInput.trim());
      void setCreatorFeeAccount
        .mutateAsync(p)
        .then(() => toast.success("Creator fee account updated."))
        .catch((err: Error) => toast.error(err.message));
    } catch {
      toast.error("Invalid Principal ID.");
    }
  };

  return (
    <div className="space-y-6">
      <div className="grid gap-6 lg:grid-cols-2">
        <Card className="rounded-lg border-border bg-card shadow-subtle">
          <CardHeader>
            <CardTitle className="flex items-center gap-2 font-display text-base">
              <ShieldCheck className="h-4 w-4 text-primary" />
              Pause &amp; Protocol Phase
            </CardTitle>
            <CardDescription>
              Emergency pause controls and rollout phase progression.
            </CardDescription>
          </CardHeader>
          <CardContent className="space-y-5">
            <div className="flex flex-wrap items-center justify-between gap-3 rounded-lg border border-border bg-muted/20 p-3">
              <div>
                <p className="text-sm font-medium">Coordinated Pause</p>
                <p className="text-xs text-muted-foreground">
                  Pause or resume dex-core, reserve-core, and lending-core.
                </p>
              </div>
              <div className="flex gap-2">
                <Button
                  type="button"
                  size="sm"
                  variant="destructive"
                  disabled={!isGovernance || setPaused.isPending}
                  onClick={() => handlePause("all", true)}
                  data-ocid="admin.pause_all_button"
                >
                  <PauseCircle className="mr-1.5 h-3.5 w-3.5" />
                  Pause All
                </Button>
                <Button
                  type="button"
                  size="sm"
                  variant="outline"
                  disabled={!isGovernance || setPaused.isPending || !anyPaused}
                  onClick={() => handlePause("all", false)}
                  data-ocid="admin.resume_all_button"
                >
                  <PlayCircle className="mr-1.5 h-3.5 w-3.5" />
                  Resume All
                </Button>
              </div>
            </div>

            <div className="space-y-2">
              {[
                {
                  target: "dex" as const,
                  label: "dex-core",
                  paused: snapshot.dexHealth?.paused ?? false,
                },
                {
                  target: "reserve" as const,
                  label: "reserve-core",
                  paused: snapshot.reserveHealth?.paused ?? false,
                },
                {
                  target: "lending" as const,
                  label: "lending-core",
                  paused: snapshot.lendingHealth?.paused ?? false,
                },
              ].map((item) => (
                <div
                  key={item.target}
                  className="flex items-center justify-between rounded-md border border-border/70 px-3 py-2 text-sm"
                >
                  <span className="font-mono text-xs">{item.label}</span>
                  <div className="flex items-center gap-2">
                    <Badge
                      variant={item.paused ? "destructive" : "secondary"}
                      className="text-[10px]"
                    >
                      {item.paused ? "Paused" : "Active"}
                    </Badge>
                    <Switch
                      checked={!item.paused}
                      disabled={!isGovernance || setPaused.isPending}
                      onCheckedChange={(active) =>
                        handlePause(item.target, !active)
                      }
                      aria-label={`Toggle ${item.label} active`}
                    />
                  </div>
                </div>
              ))}
            </div>

            <div className="space-y-3 border-t border-border pt-4">
              <Label>Set Protocol Phase</Label>
              <div className="grid gap-2 sm:grid-cols-[1fr_140px]">
                <Select
                  value={selectedPhase}
                  onValueChange={(v) => setSelectedPhase(v as V24PhaseKey)}
                >
                  <SelectTrigger data-ocid="admin.phase_select">
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    {V24_PHASE_OPTIONS.map((opt) => (
                      <SelectItem key={opt.key} value={opt.key}>
                        {opt.label}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
                <Select
                  value={phaseTarget}
                  onValueChange={(v) => setPhaseTarget(v as CanisterTarget)}
                >
                  <SelectTrigger>
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="all">All 3 canisters</SelectItem>
                    <SelectItem value="dex">dex-core only</SelectItem>
                    <SelectItem value="reserve">reserve-core only</SelectItem>
                    <SelectItem value="lending">lending-core only</SelectItem>
                  </SelectContent>
                </Select>
              </div>
              <p className="text-xs text-muted-foreground">
                {
                  V24_PHASE_OPTIONS.find((p) => p.key === selectedPhase)
                    ?.description
                }
              </p>
              <Button
                type="button"
                size="sm"
                disabled={!isGovernance || setPhase.isPending}
                onClick={handleApplyPhase}
                data-ocid="admin.apply_phase_button"
              >
                Apply Phase
              </Button>
            </div>
          </CardContent>
        </Card>

        <Card className="rounded-lg border-border bg-card shadow-subtle">
          <CardHeader>
            <CardTitle className="flex items-center gap-2 font-display text-base">
              <Settings2 className="h-4 w-4 text-primary" />
              Feature Flags &amp; Parameters
            </CardTitle>
            <CardDescription>
              Protocol switches, epoch cadence, oracle freshness, and creator
              fee destination.
            </CardDescription>
          </CardHeader>
          <CardContent className="space-y-4">
            <div className="space-y-2">
              <div className="flex items-center justify-between rounded-md border border-border/70 px-3 py-2.5">
                <div>
                  <p className="text-sm font-medium">Auto-Compound IS</p>
                  <p className="text-xs text-muted-foreground">
                    dex-core epoch fee auto-compounding
                  </p>
                </div>
                <Switch
                  checked={snapshot.dexConfig?.auto_compound_enabled ?? false}
                  disabled={!isGovernance || setDexAutoCompound.isPending}
                  onCheckedChange={(v) =>
                    void setDexAutoCompound
                      .mutateAsync(v)
                      .then(() => toast.success("Auto-compound updated."))
                      .catch((e: Error) => toast.error(e.message))
                  }
                />
              </div>

              <div className="flex items-center justify-between rounded-md border border-border/70 px-3 py-2.5">
                <div>
                  <p className="text-sm font-medium">Lending Enabled</p>
                  <p className="text-xs text-muted-foreground">
                    Synced across dex-core &amp; reserve-core
                  </p>
                </div>
                <Switch
                  checked={Boolean(
                    snapshot.dexConfig?.lending_enabled &&
                      snapshot.reserveConfig?.lending_enabled,
                  )}
                  disabled={!isGovernance || setLendingEnabled.isPending}
                  onCheckedChange={(v) =>
                    void setLendingEnabled
                      .mutateAsync(v)
                      .then(() =>
                        toast.success(`Lending ${v ? "enabled" : "disabled"}.`),
                      )
                      .catch((e: Error) => toast.error(e.message))
                  }
                />
              </div>

              <div className="flex items-center justify-between rounded-md border border-border/70 px-3 py-2.5">
                <div>
                  <p className="text-sm font-medium">
                    Auto-Convert Mint Reserve → ckBTC
                  </p>
                  <p className="text-xs text-muted-foreground">
                    reserve-core deferred non-ckBTC conversion
                  </p>
                </div>
                <Switch
                  checked={
                    snapshot.reserveConfig
                      ?.auto_convert_mint_reserve_to_ckbtc ?? false
                  }
                  disabled={!isGovernance || setReserveAutoConvert.isPending}
                  onCheckedChange={(v) =>
                    void setReserveAutoConvert
                      .mutateAsync(v)
                      .then(() =>
                        toast.success("Reserve auto-convert updated."),
                      )
                      .catch((e: Error) => toast.error(e.message))
                  }
                />
              </div>
            </div>

            <div className="grid gap-3 border-t border-border pt-4 sm:grid-cols-2">
              <div className="space-y-1.5">
                <Label htmlFor="admin-epoch-secs">Epoch Duration (sec)</Label>
                <Input
                  id="admin-epoch-secs"
                  value={epochSecs}
                  onChange={(e) => setEpochSecs(e.target.value)}
                  disabled={!isGovernance}
                  className="font-mono text-xs"
                />
              </div>
              <div className="space-y-1.5">
                <Label htmlFor="admin-xrc-age">XRC Max Age (sec)</Label>
                <Input
                  id="admin-xrc-age"
                  value={xrcMaxAgeSecs}
                  onChange={(e) => setXrcMaxAgeSecs(e.target.value)}
                  disabled={!isGovernance}
                  className="font-mono text-xs"
                />
              </div>
            </div>
            <Button
              type="button"
              size="sm"
              variant="outline"
              disabled={!isGovernance || updateTimingParams.isPending}
              onClick={handleSaveTimings}
            >
              Save Timing Parameters
            </Button>

            <div className="space-y-2 border-t border-border pt-4">
              <Label htmlFor="admin-creator-account">
                Creator Fee Account (Principal)
              </Label>
              <div className="flex gap-2">
                <Input
                  id="admin-creator-account"
                  value={creatorAccountInput}
                  onChange={(e) => setCreatorAccountInput(e.target.value)}
                  disabled={!isGovernance}
                  className="font-mono text-xs"
                />
                <Button
                  type="button"
                  size="sm"
                  variant="outline"
                  disabled={!isGovernance || setCreatorFeeAccount.isPending}
                  onClick={handleUpdateCreator}
                >
                  Save
                </Button>
              </div>
            </div>
          </CardContent>
        </Card>
      </div>
    </div>
  );
}
