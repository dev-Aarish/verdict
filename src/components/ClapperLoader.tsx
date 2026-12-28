import { useId, type CSSProperties } from "react";
import { cn } from "@/lib/utils";

export interface ClapperLoaderProps {
  /** Preset size or custom pixel width */
  size?: "sm" | "md" | "lg" | "xl" | number;
  /** Optional explicit color override (CSS color string) */
  color?: string;
  /** Theme color variant */
  variant?: "brass" | "paper" | "dust";
  /** Optional status text rendered alongside the clapper */
  label?: string;
  /** Horizontal inline layout (ideal for buttons, search rows) */
  inline?: boolean;
  /** Expand to fill container and center */
  fullScreen?: boolean;
  className?: string;
  labelClassName?: string;
}

const SIZE_PRESET_MAP: Record<"sm" | "md" | "lg" | "xl", number> = {
  sm: 20,
  md: 36,
  lg: 52,
  xl: 68,
};

const LABEL_SIZE_CLASS_MAP: Record<"sm" | "md" | "lg" | "xl", string> = {
  sm: "text-[10px]",
  md: "text-[11px]",
  lg: "text-[13px]",
  xl: "text-[14px]",
};

const STRIPE_CENTERS: ReadonlyArray<readonly [number, number]> = [
  [12, 26],
  [22, 33.5],
  [32, 41],
  [42, 48.5],
  [52, 56],
];

/**
 * ClapperLoader — Verdict's signature cinematic loading animation.
 * Web port of mobile/src/components/common/ClapperLoader.tsx using pure CSS
 * keyframes so it animates smoothly off the main thread during page loads.
 */
export function ClapperLoader({
  size = "md",
  color,
  variant = "brass",
  label,
  inline = false,
  fullScreen = false,
  className,
  labelClassName,
}: ClapperLoaderProps) {
  const rawId = useId();
  const maskId = `clapper-stripes-web-${rawId.replace(/[^a-zA-Z0-9-_]/g, "")}`;

  const resolvedWidth = typeof size === "number" ? size : (SIZE_PRESET_MAP[size] ?? 36);
  // Match the mobile 64x78 viewBox aspect ratio so the stick never clips when swung open.
  const resolvedHeight = Math.round(resolvedWidth * (78 / 64));
  const labelSizeClass =
    typeof size === "string" ? (LABEL_SIZE_CLASS_MAP[size] ?? "text-[11px]") : "text-[11px]";

  // Base grid scale (64x78 viewBox starting at y=-14)
  const scale = resolvedWidth / 64;
  // Hinge pin sits at (13, 21.5) in SVG coords -> y=35.5 relative to viewBox top (-14)
  const pinLeft = 13 * scale;
  const pinTop = 35.5 * scale;
  const stickWidth = 40 * scale;
  const stickHeight = 7 * scale;
  // Stick rect spans x=12..52, y=18..25 -> relative to pin (13, 21.5): left=-1, top=-3.5
  const stickOffsetLeft = -1 * scale;
  const stickOffsetTop = -3.5 * scale;
  const pinRadius = 2.5 * scale;

  const colorClass =
    variant === "paper" ? "text-paper" : variant === "dust" ? "text-dust" : "text-brass";

  const colorStyle: CSSProperties | undefined = color ? { color } : undefined;

  const mark = (
    <div
      className={cn("clapper-board relative shrink-0", colorClass)}
      style={{ width: resolvedWidth, height: resolvedHeight, ...colorStyle }}
      aria-hidden="true"
    >
      {/* Layer 1: Slate with diagonal stripes + stationary hinge rivet */}
      <svg
        width={resolvedWidth}
        height={resolvedHeight}
        viewBox="0 -14 64 78"
        focusable="false"
        className="absolute inset-0 block overflow-visible"
      >
        <defs>
          <mask id={maskId} maskUnits="userSpaceOnUse">
            <rect x="12" y="26" width="40" height="30" fill="#ffffff" />
            {STRIPE_CENTERS.map(([cx, cy]) => (
              <rect
                key={`${cx}-${cy}`}
                x={cx - 3.5}
                y={cy - 30}
                width="7"
                height="60"
                fill="#000000"
                transform={`rotate(45 ${cx} ${cy})`}
              />
            ))}
          </mask>
        </defs>
        <rect
          x="12"
          y="26"
          width="40"
          height="30"
          rx="2"
          fill="currentColor"
          mask={`url(#${maskId})`}
        />
        <circle cx="13" cy="21.5" r="2.5" fill="currentColor" />
      </svg>

      {/* Layer 2: Hinged clapper stick anchored strictly at the top-left hinge pin */}
      <div
        className="clapper-stick pointer-events-none"
        style={{
          position: "absolute",
          left: pinLeft,
          top: pinTop,
          width: 0,
          height: 0,
        }}
      >
        <svg
          width={stickWidth}
          height={stickHeight}
          viewBox="0 0 40 7"
          focusable="false"
          className="block overflow-visible"
          style={{
            position: "absolute",
            left: stickOffsetLeft,
            top: stickOffsetTop,
            width: stickWidth,
            height: stickHeight,
          }}
        >
          <rect x="0" y="0" width="40" height="7" rx="1.5" fill="currentColor" />
        </svg>
        <span
          className="absolute rounded-full bg-current"
          style={{
            left: -pinRadius,
            top: -pinRadius,
            width: pinRadius * 2,
            height: pinRadius * 2,
          }}
        />
      </div>
    </div>
  );

  const labelElement = label ? (
    <span
      className={cn(
        "text-center font-bold uppercase tracking-[0.14em]",
        labelSizeClass,
        variant === "paper" ? "text-paper" : "text-dust",
        labelClassName,
      )}
    >
      {label}
    </span>
  ) : null;

  return (
    <div
      role="status"
      aria-label={label ? undefined : "Loading"}
      className={cn(
        fullScreen
          ? "flex flex-1 flex-col items-center justify-center gap-3.5 py-10"
          : inline
            ? "inline-flex items-center justify-center gap-2"
            : "flex flex-col items-center justify-center gap-3 py-5",
        className,
      )}
    >
      {mark}
      {labelElement}
    </div>
  );
}
