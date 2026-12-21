// Feature flags. NEXT_PUBLIC_* are inlined at build time, so this reads the same
// on the server and in the browser. Polls stay hidden until the flag is set.
export function pollsEnabled(): boolean {
  const v = process.env.NEXT_PUBLIC_POLLS_ENABLED;
  return v === "1" || v === "true";
}
