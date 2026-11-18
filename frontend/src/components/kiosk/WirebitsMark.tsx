import { cn } from "@/lib/utils";

// Wirebits mark: a "W" drawn as one signal wave, with two radio arcs rising from its right tip.
export default function WirebitsMark({ className }: { className?: string }) {
  return (
    <svg viewBox="0 0 64 64" className={cn("size-9", className)} role="img" aria-label="Wirebits">
      <defs>
        <linearGradient id="wb-stroke" x1="0" y1="0" x2="1" y2="1">
          <stop offset="0" stopColor="#9BDCFB" />
          <stop offset="1" stopColor="#4FB3F0" />
        </linearGradient>
      </defs>
      <rect width="64" height="64" rx="16" fill="#16253D" />
      <path d="M11 24 L19.5 45 L28 30 L36.5 45 L45 24" fill="none" stroke="url(#wb-stroke)" strokeWidth="5.5" strokeLinecap="round" strokeLinejoin="round" />
      <path d="M45 17 A7 7 0 0 1 52 24" fill="none" stroke="#9BDCFB" strokeWidth="3.2" strokeLinecap="round" />
      <path d="M45 10 A14 14 0 0 1 59 24" fill="none" stroke="#9BDCFB" strokeOpacity="0.6" strokeWidth="3.2" strokeLinecap="round" />
    </svg>
  );
}
