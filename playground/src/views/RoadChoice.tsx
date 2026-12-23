import { fill } from "../words/format.ts";
import { useWords } from "./words.ts";

interface Props {
  readonly count: number;
  /** Number of the open example from 0, or null for a drawn road. */
  readonly chosen: number | null;
  readonly onChoose: (number: number) => void;
}

/** Chooses one of the example roads. */
export function RoadChoice({ count, chosen, onChoose }: Props) {
  const { text } = useWords();
  return (
    <select
      className="road-choice"
      aria-label={text.exampleRoads}
      value={chosen ?? ""}
      onChange={(event) => {
        onChoose(Number(event.target.value));
      }}
    >
      {chosen === null && (
        <option value="" disabled>
          {text.exampleRoads}
        </option>
      )}
      {Array.from({ length: count }, (_, number) => (
        <option key={number} value={number}>
          {fill(text.exampleNumber, { number: String(number + 1) })}
        </option>
      ))}
    </select>
  );
}
