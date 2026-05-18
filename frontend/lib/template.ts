export type DriverRow = {
  telefono?: string;
  email?: string;
  nombre?: string;
  [key: string]: unknown;
};

export const requiredColumns = ["telefono", "email", "nombre"];

export function replaceTemplate(message: string, row: DriverRow | undefined): string {
  if (!row) return message;
  return message.replace(/{{\s*(\w+)\s*}}/g, (_, key) => {
    const value = row[key];
    return value === undefined || value === null ? "" : String(value);
  });
}
