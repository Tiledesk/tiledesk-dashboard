/** Feature switches of the deployment's public key (`t2y12PruGU9wUtEGzBJfolMIgK` in the app
 *  config): `-`-separated parts such as `ANA:T`, `MON:F`.
 *
 *  Same reading as the sidebar (SidebarComponent.getOSCODE) and Home (VBC): the part naming the
 *  code decides, the last one wins; `F` is off, any other value is on; a code that is not in the
 *  key is off. DTB is matched at the start of the part, the others anywhere in it, as there. */
export function publicKeyFlag(publicKey: string | null | undefined, code: string): boolean {
  if (typeof publicKey !== 'string' || !publicKey) { return false; }
  let on = false;
  publicKey.split('-').forEach(part => {
    const names = code === 'DTB' ? part.startsWith(code) : part.includes(code);
    if (names) { on = part.split(':')[1] !== 'F'; }
  });
  return on;
}

/** The value of a code (`KNB:T` → `T`), or undefined when the key does not name it. */
export function publicKeyValue(publicKey: string | null | undefined, code: string): string | undefined {
  if (typeof publicKey !== 'string' || !publicKey) { return undefined; }
  const part = publicKey.split('-').find(p => p.startsWith(code));
  return part ? part.split(':')[1] : undefined;
}
