interface VegMarkProps {
  isVeg: boolean;
  size?: 'sm' | 'md';
}

export function VegMark({ isVeg, size = 'sm' }: VegMarkProps) {
  const box = size === 'sm' ? 'w-3.5 h-3.5' : 'w-4 h-4';
  const dot = size === 'sm' ? 'w-1.5 h-1.5' : 'w-2 h-2';

  return (
    <span
      title={isVeg ? 'Vegetarian' : 'Non-Vegetarian'}
      aria-label={isVeg ? 'Vegetarian' : 'Non-Vegetarian'}
      className={`inline-flex items-center justify-center shrink-0 rounded-[3px] border ${box} ${
        isVeg ? 'border-emerald-600' : 'border-red-600'
      }`}
    >
      <span
        className={`rounded-full ${dot} ${isVeg ? 'bg-emerald-600' : 'bg-red-600'}`}
      />
    </span>
  );
}
