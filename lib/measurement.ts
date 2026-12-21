export type MeasurementUnit = "in" | "cm";

export function fromInches(value: number, unit: MeasurementUnit): number {
  return unit === "cm" ? value * 2.54 : value;
}

export function toInches(value: number, unit: MeasurementUnit): number {
  return unit === "cm" ? value / 2.54 : value;
}

export function measurementNumber(inches: number, unit: MeasurementUnit): string {
  return String(+fromInches(inches, unit).toFixed(2));
}

export function measurementLabel(inches: number, unit: MeasurementUnit): string {
  return `${measurementNumber(inches, unit)}${unit === "cm" ? " cm" : '"'}`;
}
