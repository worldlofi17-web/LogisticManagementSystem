import { z } from "zod";
export const driverPhone = z
  .string()
  .trim()
  .max(24)
  .default("")
  .refine(
    (value) =>
      !value ||
      (/^\+?[\d ()-]+$/.test(value) &&
        /^\d{7,15}$/.test(value.replace(/\D/g, ""))),
    "Enter a valid phone number",
  );

// Present legacy combined values without rewriting stored bookings.
export function separateDriver(record) {
  if (record.driverPhone !== undefined) return;
  const match = record.driver?.match(
    /^(.+?)[\s,|:/–—-]+(\+?\d[\d ()-]{5,}\d)$/,
  );
  if (match && driverPhone.safeParse(match[2]).success) {
    record.driver = match[1].trim();
    record.driverPhone = match[2];
  }
}
export function publicDriver(job) {
  separateDriver(job);
  const name = job.driver?.trim() || "";
  return {
    driver: /@/.test(name) || name.replace(/\D/g, "").length >= 5 ? "" : name,
    vehicle: job.vehicle,
    ...(job.shareDriverPhone && job.driverPhone
      ? { driverPhone: job.driverPhone }
      : {}),
  };
}
