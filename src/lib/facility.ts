// The current public visit address. A future move is announced separately;
// don't use this as a bulk update for old bookings or calendar events.
export const FACILITY = {
  street: 'Malmövägen 7',
  city: 'Staffanstorp',
} as const;

export const CURRENT_VISIT_ADDRESS = `${FACILITY.street}, ${FACILITY.city}`;
