import { z } from "zod";

// Persisted menu IDs match public/app.js. Append new IDs, never reorder these.
export const allMenus = Array.from({ length: 15 }, (_, i) => i);
const menuSchema = z.array(z.number().int().min(0).max(14)).min(1).max(15);
export function menuSelection(value, allowed, fail) {
  const list = [...new Set(menuSchema.parse(value ?? allowed))];
  if (list.some((i) => !allowed.includes(i)))
    fail("You cannot delegate that menu", 403);
  return list;
}

const actions = {
  book: 1,
  edit: 1,
  cancel: 1,
  advance: 1,
  checkpoint: 1,
  share: 1,
  revoke: 1,
  proof: 1,
  download: 1,
  vehicle: 2,
  docs: 3,
  expense: 4,
  pay: 5,
  alerts: 6,
  ticket: 7,
  resolve: 7,
  member: 9,
  toggle: 9,
  permissions: 9,
  customer: 11,
  profile: 13,
};
export function authorize(action, menus, fail) {
  if (Object.hasOwn(actions, action) && !menus.includes(actions[action]))
    fail("Menu access denied", 403);
}

// Project the workspace on the server. Shared summary screens receive only
// the fields needed for their tables, not the underlying receipts or PODs.
export function visibleData(d, menus) {
  const has = (...ids) => ids.some((i) => menus.includes(i));
  const report = has(12);
  const finance = has(3, 4, 5, 8, 12, 14);
  const jobs = has(0, 1, 2, 3, 4, 5, 6, 8, 11, 12, 14)
    ? d.jobs.map((j) => ({
        id: j.id,
        number: j.number,
        created: j.created,
        status: j.status,
        due: j.due,
        ...(has(0, 1, 3, 4, 5, 6, 8, 11, 12, 14)
          ? { customer: j.customer }
          : {}),
        ...(has(0, 1, 2, 6, 12)
          ? { origin: j.origin, destination: j.destination }
          : {}),
        ...(has(1, 2, 12)
          ? { vehicle: j.vehicle, driver: j.driver, driverPhone: j.driverPhone }
          : {}),
        ...(has(1, 12) ? { cargo: j.cargo } : {}),
        ...(has(1, 3, 12) ? { gstin: j.gstin, eway: j.eway } : {}),
        ...(has(0, 1, 12) ? { delivered: j.delivered } : {}),
        ...(has(1)
          ? {
              address: j.address,
              pod: j.pod,
              proof: j.proof,
              shared: j.shared,
              checkpoint: j.checkpoint,
              dispatched: j.dispatched,
              updated: j.updated,
            }
          : {}),
        ...(has(0) ? { hasProof: !!j.proof } : {}),
        ...(finance || has(0, 1, 6, 11)
          ? { freight: j.freight, tax: j.tax }
          : {}),
      }))
    : [];
  const paymentAccess = has(5, 12, 14);
  const payments = paymentAccess
    ? d.payments
    : has(0, 1, 4, 6, 8, 11)
      ? d.payments.map(({ job, amount }) => ({ job, amount }))
      : [];
  return {
    jobs,
    payments,
    expenses: has(4, 12) ? d.expenses : [],
    tickets: has(7) ? d.tickets : [],
    log: has(10) ? d.log : [],
    customers: has(11) ? d.customers : [],
    fleet: has(2) ? d.fleet : [],
    profile: has(13) ? d.profile : {},
    cancelled: report ? d.cancelled : [],
    alerts: has(6) && d.alerts,
  };
}
