/** Something that fills a canvas, frame by frame. */
export interface Painter {
  /** Pixels per CSS pixel that are worth drawing. */
  readonly sharpest: number;
  /** Follows the measured speed of the device. Still pictures do not. */
  readonly adapts: boolean;
  resize(width: number, height: number, density: number): void;
  update(seconds: number): void;
  /** What the picture depends on. The same text twice means that nothing has to be painted. */
  signature(): string | null;
  paint(c: CanvasRenderingContext2D): void;
}
