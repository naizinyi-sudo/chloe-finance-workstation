/**
 * Public demo mode (DEMO_MODE=1): a separate copy with only synthetic [SAMPLE] data, shown to people outside the business.
 * Read at runtime, so the same build serves both the real app (off) and the demo (on).
 * In the demo, anything that stores files on this PC or locks the owner out is switched off.
 */
export function isDemo(): boolean {
  return process.env.DEMO_MODE === "1";
}

export function assertNotDemo(what: string): void {
  if (isDemo()) throw new Error(`${what} is switched off in this public demo.`);
}
