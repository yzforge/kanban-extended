export function getDataviewAPI(): any {
  return (app as any)?.plugins?.plugins?.dataview?.api;
}
