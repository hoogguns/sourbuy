/** Customer-visible buyback statuses (spec §19), in workflow order. */
export const BUYBACK_STATUSES: [string, string][] = [
  ["QUOTE_ACCEPTED", "Quote accepted"],
  ["AWAITING_SHIPMENT", "Awaiting shipment"],
  ["SHIPMENT_IN_TRANSIT", "Shipment in transit"],
  ["PICKUP_SCHEDULED", "Pickup scheduled"],
  ["DROPOFF_SCHEDULED", "Drop-off scheduled"],
  ["DEVICE_RECEIVED", "Device received"],
  ["INSPECTION_IN_PROGRESS", "Inspection in progress"],
  ["INSPECTION_COMPLETED", "Inspection completed"],
  ["ACTION_REQUIRED", "Action required"],
  ["PAYOUT_APPROVED", "Payout approved"],
  ["PAYOUT_PROCESSING", "Payout processing"],
  ["PAID", "Paid"],
  ["CANCELLED", "Cancelled"],
];
export const buybackLabel = (s: string) => BUYBACK_STATUSES.find(([k]) => k === s)?.[1] ?? s;

/** PAID is deliberately missing: only a confirmed payment webhook may set it. */
export const RETAIL_ADMIN_STATUSES = ["TEST_NO_PAYMENT", "PENDING_PAYMENT", "FULFILLING", "SHIPPED", "DELIVERED", "CANCELLED", "REFUNDED"];
