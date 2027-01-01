import type { DemoPhase } from '../render/cue'

/** What the picture is showing, said under it. */
export const DEMO_LABELS: Readonly<Record<DemoPhase, string>> = {
  before: 'Your cube should look like this now',
  turning: 'Watch the turn',
  after: 'After the turn',
}
