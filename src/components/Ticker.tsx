import { useTicker } from '../lib/useTicker';

/** A figure that rolls to its new value. The text is written by the hook, never by React children. */
export function Ticker({
  value,
  format,
  className,
}: {
  value: number;
  format: (n: number) => string;
  className?: string;
}) {
  const ref = useTicker(value, format);
  return <span ref={ref} className={className} />;
}
