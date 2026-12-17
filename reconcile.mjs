// Treat a show's status and rating as a pair. Never combine a rating with Not seen.
export function reconcile(base, local, remote) {
  const result = structuredClone(remote);
  for (const group of [['viewing','ratings'], ['survey'], ['adjustments']]) {
    const keys = new Set(group.flatMap(field =>
      [base, local, remote].flatMap(p => Object.keys(p[field]))));
    for (const key of keys) {
      const same = (a,b) => group.every(field => a[field][key] === b[field][key]);
      if (same(local,base) || same(local,remote)) continue;
      if (!same(base,remote)) {
        throw Error('Two different edits for ' + key + '. Export a backup before reloading from Drive.');
      }
      for (const field of group) {
        if (Object.hasOwn(local[field],key)) result[field][key]=local[field][key];
        else delete result[field][key];
      }
    }
  }
  return result;
}
export function equalProfiles(a,b) {
  return ['viewing','ratings','survey','adjustments'].every(field =>
    Object.keys(a[field]).length === Object.keys(b[field]).length &&
    Object.keys(a[field]).every(key => a[field][key] === b[field][key]));
}
