/**
 * THE MILL'S OWN COLOURS, for anything outdoors that belongs to the mill.
 *
 * They are the machines' enamel (`machineLivery.ts`: the green, the cream and
 * the gold line), given names by where they go on a vehicle or a building.
 * Display colours; a surface with these needs no tint of its own.
 */
export const MILL_LIVERY = {
  /** Lower panels, columns, doors. */
  green: '#247773',
  /** The same green in shade: arches, soffits, the backs of frames. */
  greenDeep: '#17504e',
  /** Upper panels and fascias. */
  cream: '#efe5c8',
  /** The thin line where green meets cream, and the rim of a mark. */
  gold: '#f6bd63',
  /** Lettering on cream or gold. */
  ink: '#152f35',
  /** Bare and plated metal. */
  steel: '#c4cfca',
} as const;
