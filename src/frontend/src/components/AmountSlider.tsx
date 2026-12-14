import * as SliderPrimitive from "@radix-ui/react-slider";
import { useId, useRef } from "react";
import {
  formatUnits,
  parseUnits,
  snapWalletPercent,
  unitsInputValue,
} from "../lib/token";
import { cn } from "../lib/utils";

/** Slider resolution: 0.01% steps between min and max. */
const SLIDER_STEPS = 10_000;

export interface AmountSliderProps {
  /** Current text of the paired amount input. */
  valueText: string;
  /** Sets the paired amount input text (whole-token decimal string). */
  onChangeText: (text: string) => void;
  /** Token decimals of the amount. */
  decimals: number;
  /** Smallest amount the slider can pick, in base units. */
  min?: bigint;
  /** Largest amount the slider can pick, in base units. Hidden when unset. */
  max?: bigint | undefined;
  /**
   * "linear" (default): position is a plain fraction of [min, max] — best for
   * balance-bounded amounts. "log": position is logarithmic — best when the
   * useful amounts span several orders of magnitude (mint quantity, price).
   */
  scale?: "linear" | "log";
  disabled?: boolean;
  /** Accessible name; defaults to "Amount". */
  label?: string;
  /** Formats base units for the min/max labels and aria value text. */
  formatValue?: (value: bigint) => string;
  /** data-ocid of the slider root. */
  ocid: string;
}

/**
 * Slider paired with an amount text input. Dragging updates the input text;
 * typing still gives exact values. Renders nothing until a usable maximum is
 * known (e.g. the wallet balance has loaded).
 */
export function AmountSlider({
  valueText,
  onChangeText,
  decimals,
  min = 0n,
  max,
  scale = "linear",
  disabled = false,
  label = "Amount",
  formatValue,
  ocid,
}: AmountSliderProps) {
  const keyboard = useRef(false);
  const generatedId = useId();
  const labelElementId = `amount-slider-label-${generatedId}`;
  const format =
    formatValue ?? ((value: bigint) => formatUnits(value, decimals, 0));

  if (max === undefined || max <= min) return null;

  const range = max - min;
  const unit = 10n ** BigInt(decimals);

  const valueAt = (position: number): bigint => {
    const pos = BigInt(
      Math.min(SLIDER_STEPS, Math.max(0, Math.round(position))),
    );
    if (scale === "log") {
      const lo = Number(min > 0n ? min : 1n) / Number(unit);
      const hi = Number(max) / Number(unit);
      if (!(hi > lo)) return min;
      const whole =
        lo * Math.exp(Math.log(hi / lo) * (Number(pos) / SLIDER_STEPS));
      const base = BigInt(Math.max(0, Math.round(whole * Number(unit))));
      return base < min ? min : base > max ? max : base;
    }
    const value =
      min + (range * pos + BigInt(SLIDER_STEPS / 2)) / BigInt(SLIDER_STEPS);
    return value > max ? max : value;
  };

  const positionOf = (value: bigint): number => {
    const clamped = value < min ? min : value > max ? max : value;
    if (scale === "log") {
      const lo = Number(min > 0n ? min : 1n) / Number(unit);
      const hi = Number(max) / Number(unit);
      const whole = Number(clamped) / Number(unit);
      if (!(hi > lo) || whole <= lo) return 0;
      return Math.min(
        SLIDER_STEPS,
        Math.max(
          0,
          Math.round((Math.log(whole / lo) / Math.log(hi / lo)) * SLIDER_STEPS),
        ),
      );
    }
    return Number(((clamped - min) * BigInt(SLIDER_STEPS)) / range);
  };

  const parsed = parseUnits(valueText, decimals);
  const position = parsed !== null ? positionOf(parsed) : 0;
  const currentBase = parsed !== null ? valueAt(position) : min;

  return (
    <div className="space-y-0.5" data-ocid={`${ocid}.panel`}>
      <span id={labelElementId} className="sr-only">
        {label}
      </span>
      <SliderPrimitive.Root
        value={[position]}
        min={0}
        max={SLIDER_STEPS}
        step={1}
        disabled={disabled}
        onKeyDown={() => {
          keyboard.current = true;
        }}
        onPointerDown={() => {
          keyboard.current = false;
        }}
        onValueChange={([next]) => {
          if (next === undefined) return;
          const snapped =
            keyboard.current || next <= 0
              ? next
              : snapWalletPercent(next / (SLIDER_STEPS / 100)) *
                (SLIDER_STEPS / 100);
          onChangeText(unitsInputValue(valueAt(snapped), decimals));
        }}
        className="relative flex w-full touch-none items-center select-none data-[disabled]:cursor-not-allowed data-[disabled]:opacity-50"
        data-ocid={ocid}
      >
        <SliderPrimitive.Track className="relative h-1.5 w-full grow overflow-hidden rounded-full bg-muted">
          <SliderPrimitive.Range className="absolute h-full bg-gradient-primary" />
        </SliderPrimitive.Track>
        <SliderPrimitive.Thumb
          aria-labelledby={labelElementId}
          aria-valuetext={format(currentBase)}
          className="block size-5 rounded-full border-2 border-gold-strong bg-background shadow-gold transition-smooth hover:ring-4 hover:ring-ring/30 focus-visible:outline-none focus-visible:ring-4 focus-visible:ring-ring/70 data-[disabled]:pointer-events-none"
        />
      </SliderPrimitive.Root>
      <div
        className={cn(
          "flex items-center justify-between font-mono text-[11px] tabular-nums text-muted-foreground",
        )}
        aria-hidden="true"
      >
        <span>{format(min)}</span>
        <span>{format(max)}</span>
      </div>
    </div>
  );
}
