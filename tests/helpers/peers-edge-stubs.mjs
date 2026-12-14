/* Stand-in for supabase-js inside the peers Edge Function under Node (tests/peers-linkcheck.test.mjs).
   State is on globalThis.__peers: { user, allow: [emails], targets: [urls], rpc: [{fn, args}], recorded: [] }. */
export function createClient(_url, key, opts = {}) {
  const S = globalThis.__peers;
  const bearer = opts.global?.headers?.Authorization ?? '';
  return {
    auth: { getUser: async () => (bearer === 'Bearer good' ? { data: { user: { email: S.user } }, error: null } : { data: { user: null }, error: { message: 'bad jwt' } }) },
    from(table) {
      const f = [];
      const b = {
        select() { return b; },
        eq(k, v) { f.push([k, v]); return b; },
        maybeSingle: async () => {
          if (key !== 'service') return { data: null, error: { message: 'not the service client' } };
          const email = f.find(([k]) => k === 'email')?.[1];
          return { data: table === 'console_users' && S.allow.includes(email) ? { email } : null, error: null };
        }
      };
      return b;
    },
    async rpc(fn, args) {
      S.rpc.push({ fn, args, key });
      if (fn === 'peers_link_targets') return { data: S.targets.slice(0, args.p_limit).map(url => ({ url, checked_at: null })), error: null };
      if (fn === 'peers_link_record') { S.recorded.push(...args.p); return { data: args.p.length, error: null }; }
      if (fn === 'peers_link_due') return { data: { links: S.targets.length, due: Math.max(0, S.targets.length - S.recorded.length) }, error: null };
      return { data: null, error: { message: 'unexpected rpc ' + fn } };
    }
  };
}
