// Points the peers Edge Function's supabase-js import at peers-edge-stubs.mjs.
const STUBS = new URL('./peers-edge-stubs.mjs', import.meta.url).href;
export async function resolve(spec, ctx, next) {
  if (spec.startsWith('jsr:@supabase/supabase-js')) return { url: STUBS, shortCircuit: true };
  return next(spec, ctx);
}
