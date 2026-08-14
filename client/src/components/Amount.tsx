import { formatPaise } from "@/lib/money";
import { useCountUp } from "@/lib/useCountUp";

interface AmountProps {
  paise: number;
  /** Count between values on change. Off for static rows in a list. */
  animate?: boolean;
  className?: string;
}

/** Every amount on screen goes through here, so all of them are tabular. */
export function Amount({ paise, animate = false, className = "" }: AmountProps) {
  const animated = useCountUp(paise);
  const value = animate ? animated : paise;
  return <span className={`tnum ${className}`}>{formatPaise(value)}</span>;
}

interface SignedAmountProps {
  paise: number;
  animate?: boolean;
  className?: string;
}

/**
 * A balance, coloured by direction. Green when the group owes you, red when you
 * owe it, tertiary when there is nothing to settle.
 */
export function SignedAmount({ paise, animate = true, className = "" }: SignedAmountProps) {
  const animated = useCountUp(paise);
  const value = animate ? animated : paise;

  const tone =
    value > 0 ? "text-owed" : value < 0 ? "text-owe" : "text-text-tertiary";

  return (
    <span className={`tnum ${tone} ${className}`}>
      {value === 0 ? formatPaise(0) : formatPaise(Math.abs(value))}
    </span>
  );
}
