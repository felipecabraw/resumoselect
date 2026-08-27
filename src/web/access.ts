export function isLifetimeAccessState(state: string | null | undefined): boolean {
  return state === 'founder' || state === 'owner'
}
