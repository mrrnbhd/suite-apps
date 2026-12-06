/**
 * The tour a reader is in: which tutorial card is playing, at which step, and whether it is being
 * presented.
 *
 * Split out of `useUiStore` for the reason the shape rule exists: that file owns the whole shell's
 * state and reached the file-length limit, so a cohesive slice leaves rather than the file growing.
 * The atom store keeps one graph; this module owns these fields and their prose, and the store holds
 * the actions. Two of the actions also write `purpose`, which the store states as a field it touches
 * rather than reads: a presentation is scoped to a tour, and `present` without one is a state the
 * reader could not leave (ADR-0064 §11).
 */

export interface TourState {
  /** The tutorial card being played. */
  tutorialId: string;
  /** Index of the step showing; clamped by the panel, which knows the count. */
  stepIndex: number;
  presenting: boolean;
  /** Whether the inspector keeps its controls on screen while presenting. */
  panelOpen: boolean;
}

export interface TourSlice {
  /**
   * The tour being read or authored (ADR-0058).
   *
   * The steps themselves are content on the tutorial card; this is only what one reader is looking
   * at — the same split as `containerInspector` or a selection. `presenting` is what makes the
   * overlay appear; `panelOpen` lets the author keep the controls beside the spotlight while it does.
   */
  tour: TourState | null;
  /** Opens a tutorial's panel without playing it. */
  openTour: (tutorialId: string) => void;
  /** Starts (or resumes) playback from a step. */
  presentTour: (tutorialId: string, stepIndex?: number) => void;
  setTourStep: (stepIndex: number) => void;
  setTourPanelOpen: (open: boolean) => void;
  /** Leaves the tour entirely: closes the panel and the overlay. */
  closeTour: () => void;
}

/** What this slice starts with. */
export const tourInitial = { tour: null };
