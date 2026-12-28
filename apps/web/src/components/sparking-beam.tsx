'use client';

export function SparkingBeam({ className = '' }: { className?: string }) {
  return (
    <div className={`relative w-full h-[3px] overflow-hidden pointer-events-none select-none z-30 ${className}`}>
      {/* Background track line */}
      <div className="absolute inset-0 w-full h-[1px] my-auto bg-gradient-to-r from-transparent via-slate-300/60 dark:via-white/20 to-transparent" />

      {/* Traveling Shining Beam from Left to Right */}
      <div className="absolute top-0 bottom-0 w-72 -left-72 animate-spark-beam flex items-center justify-center pointer-events-none">
        {/* Glow Trail Gradient */}
        <div className="w-full h-[2px] bg-gradient-to-r from-transparent via-white to-transparent shadow-[0_0_14px_3px_rgba(255,255,255,1),0_0_28px_6px_rgba(56,189,248,0.8),0_0_50px_10px_rgba(147,197,253,0.6)]" />

        {/* Central Brilliant Spark Head */}
        <div className="absolute -top-2.5 w-6 h-6 flex items-center justify-center">
          {/* Pulsing White Spark Glow Flare */}
          <div className="absolute w-7 h-7 rounded-full bg-white blur-[2px] animate-pulse" />
          <div className="absolute w-14 h-4 rounded-full bg-cyan-300/70 blur-md" />

          {/* 4-Pointed Star Sparkle Icon */}
          <svg
            className="w-5 h-5 text-white drop-shadow-[0_0_10px_rgba(255,255,255,1)] animate-spin"
            style={{ animationDuration: '2.5s' }}
            viewBox="0 0 24 24"
            fill="currentColor"
          >
            <path d="M12 0L14.2 9.8L24 12L14.2 14.2L12 24L9.8 14.2L0 12L9.8 9.8Z" />
          </svg>
        </div>

        {/* Trailing Sparkle Particles */}
        <div className="absolute right-8 -top-1 w-2 h-2 rounded-full bg-white shadow-[0_0_8px_rgba(255,255,255,1)] animate-ping" />
        <div className="absolute right-16 top-1 w-1.5 h-1.5 rounded-full bg-cyan-200 shadow-[0_0_6px_rgba(255,255,255,0.9)]" />
        <div className="absolute right-28 -top-0.5 w-1 h-1 rounded-full bg-white shadow-[0_0_4px_rgba(255,255,255,0.8)]" />
      </div>
    </div>
  );
}

export function VerticalSparkBeam({ className = '' }: { className?: string }) {
  return (
    <div className={`absolute top-0 bottom-0 w-[2px] overflow-hidden pointer-events-none select-none z-20 ${className}`}>
      {/* Background track line */}
      <div className="absolute inset-0 w-full h-full bg-gradient-to-b from-transparent via-slate-300/50 dark:via-white/15 to-transparent" />

      {/* Traveling Vertical Beam from Top to Bottom */}
      <div className="absolute left-0 right-0 h-48 -top-48 animate-spark-divider flex flex-col items-center justify-center">
        {/* Glow Line */}
        <div className="h-full w-[2px] bg-gradient-to-b from-transparent via-white to-transparent shadow-[0_0_12px_2px_rgba(255,255,255,0.9),0_0_24px_5px_rgba(56,189,248,0.7)]" />

        {/* Spark Star */}
        <div className="absolute w-4 h-4 flex items-center justify-center">
          <div className="absolute w-5 h-5 rounded-full bg-white blur-[2px] animate-pulse" />
          <svg className="w-3.5 h-3.5 text-white drop-shadow-[0_0_8px_rgba(255,255,255,1)]" viewBox="0 0 24 24" fill="currentColor">
            <path d="M12 0L14.2 9.8L24 12L14.2 14.2L12 24L9.8 14.2L0 12L9.8 9.8Z" />
          </svg>
        </div>
      </div>
    </div>
  );
}
