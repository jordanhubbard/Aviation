// Domain rules for volunteer pilot ride requests. Pure functions, no I/O.
//
// This is not a commercial service. A pilot who must deliver or collect an
// aircraft (maintenance, ferry, repositioning, other aircraft chores) asks a
// fellow pilot to volunteer time and/or an aircraft. Every request names the
// aircraft being flown, and says whether the volunteer should expect to fly it.
// A volunteer who brings their own aircraft must name its type and tail number.

export const PURPOSES = Object.freeze([
  "maintenance_pickup",
  "maintenance_dropoff",
  "ferry",
  "reposition",
  "other",
]);

export const REQUEST_STATUSES = Object.freeze([
  "open",
  "matched",
  "completed",
  "cancelled",
]);

export const LIMITS = Object.freeze({
  name: 80,
  contact: 120,
  type: 60,
  note: 1000,
  airport: 8,
  offersPerRequest: 25,
});

const TAIL = /^[A-Z0-9]{1,2}-?[A-Z0-9]{2,5}$/;
const AIRPORT = /^[A-Z0-9]{3,4}$/;
const DATE = /^\d{4}-\d{2}-\d{2}$/;

export class ValidationError extends Error {
  constructor(errors) {
    super("invalid request");
    this.errors = errors;
  }
}

function text(input, field, max, errors, { required = true } = {}) {
  const value = typeof input === "string" ? input.trim().replace(/\s+/g, " ") : "";
  if (!value) {
    if (required) errors[field] = "required";
    return "";
  }
  if (value.length > max) {
    errors[field] = `must be at most ${max} characters`;
    return "";
  }
  // Control characters have no place in names or notes.
  if (/[\u0000-\u0008\u000b\u000c\u000e-\u001f\u007f]/.test(value)) {
    errors[field] = "contains control characters";
    return "";
  }
  return value;
}

function longText(input, field, errors) {
  const value = typeof input === "string" ? input.trim() : "";
  if (value.length > LIMITS.note) {
    errors[field] = `must be at most ${LIMITS.note} characters`;
    return "";
  }
  if (/[\u0000-\u0008\u000b\u000c\u000e-\u001f\u007f]/.test(value)) {
    errors[field] = "contains control characters";
    return "";
  }
  return value;
}

export function normalizeTail(input) {
  return typeof input === "string" ? input.trim().toUpperCase() : "";
}

function aircraft(input, prefix, errors) {
  const source = input && typeof input === "object" ? input : {};
  const type = text(source.type, `${prefix}.type`, LIMITS.type, errors);
  const tail = normalizeTail(source.tailNumber);
  if (!tail) errors[`${prefix}.tailNumber`] = "required";
  else if (!TAIL.test(tail)) {
    errors[`${prefix}.tailNumber`] = "must be a registration such as N123AB";
  }
  return { type, tailNumber: tail };
}

function flag(input, field, errors) {
  if (typeof input !== "boolean") {
    errors[field] = "must be true or false";
    return false;
  }
  return input;
}

function airport(input, field, errors) {
  const value = typeof input === "string" ? input.trim().toUpperCase() : "";
  if (!value) {
    errors[field] = "required";
    return "";
  }
  if (!AIRPORT.test(value)) {
    errors[field] = "must be a 3-4 character airport identifier";
    return "";
  }
  return value;
}

function date(input, field, errors, { required }) {
  if (input === undefined || input === null || input === "") {
    if (required) errors[field] = "required";
    return "";
  }
  if (typeof input !== "string" || !DATE.test(input) || Number.isNaN(Date.parse(`${input}T00:00:00Z`))) {
    errors[field] = "must be a date as YYYY-MM-DD";
    return "";
  }
  const parsed = new Date(`${input}T00:00:00Z`);
  if (parsed.toISOString().slice(0, 10) !== input) {
    errors[field] = "must be a real calendar date";
    return "";
  }
  return input;
}

/**
 * Validate a new ride request. Returns the normalized record fields or throws
 * ValidationError with a per-field error map.
 */
export function parseRequest(input, today = new Date()) {
  const errors = {};
  const body = input && typeof input === "object" && !Array.isArray(input) ? input : {};
  const requester = {
    name: text(body.requester?.name, "requester.name", LIMITS.name, errors),
    contact: text(body.requester?.contact, "requester.contact", LIMITS.contact, errors),
  };
  const purpose = PURPOSES.includes(body.purpose) ? body.purpose : "";
  if (!purpose) errors.purpose = `must be one of ${PURPOSES.join(", ")}`;
  const flying = aircraft(body.aircraft, "aircraft", errors);
  const volunteerFliesAircraft = flag(
    body.volunteerFliesAircraft,
    "volunteerFliesAircraft",
    errors,
  );
  const paysExpenses = flag(body.paysExpenses, "paysExpenses", errors);
  const from = airport(body.from, "from", errors);
  const to = airport(body.to, "to", errors);
  const earliest = date(body.earliestDate, "earliestDate", errors, { required: true });
  const latest = date(body.latestDate, "latestDate", errors, { required: false });
  const midnight = today.toISOString().slice(0, 10);
  if (earliest && earliest < midnight) errors.earliestDate = "must not be in the past";
  if (earliest && latest && latest < earliest) {
    errors.latestDate = "must not be before the earliest date";
  }
  const notes = longText(body.notes, "notes", errors);
  if (Object.keys(errors).length) throw new ValidationError(errors);
  return {
    requester,
    purpose,
    aircraft: flying,
    volunteerFliesAircraft,
    paysExpenses,
    from,
    to,
    earliestDate: earliest,
    latestDate: latest || earliest,
    notes,
  };
}

/** Validate a volunteer's offer. A volunteer's own aircraft needs type and tail. */
export function parseOffer(input) {
  const errors = {};
  const body = input && typeof input === "object" && !Array.isArray(input) ? input : {};
  const volunteer = {
    name: text(body.volunteer?.name, "volunteer.name", LIMITS.name, errors),
    contact: text(body.volunteer?.contact, "volunteer.contact", LIMITS.contact, errors),
  };
  const providesAircraft = flag(body.providesAircraft, "providesAircraft", errors);
  let own = null;
  if (providesAircraft === true) {
    own = aircraft(body.ownAircraft, "ownAircraft", errors);
  } else if (body.ownAircraft) {
    errors.ownAircraft = "only allowed when providesAircraft is true";
  }
  const message = longText(body.message, "message", errors);
  if (Object.keys(errors).length) throw new ValidationError(errors);
  return { volunteer, providesAircraft, ownAircraft: own, message };
}

/** Public projection: never includes contact details or token hashes. */
export function publicRequest(record) {
  return {
    id: record.id,
    status: record.status,
    createdAt: record.createdAt,
    purpose: record.purpose,
    aircraft: record.aircraft,
    volunteerFliesAircraft: record.volunteerFliesAircraft,
    paysExpenses: record.paysExpenses,
    from: record.from,
    to: record.to,
    earliestDate: record.earliestDate,
    latestDate: record.latestDate,
    notes: record.notes,
    requesterName: record.requester.name,
    offerCount: record.offers.filter((offer) => offer.status !== "withdrawn").length,
  };
}

export function publicOffer(offer, { contact = false } = {}) {
  return {
    id: offer.id,
    status: offer.status,
    createdAt: offer.createdAt,
    volunteerName: offer.volunteer.name,
    providesAircraft: offer.providesAircraft,
    ownAircraft: offer.ownAircraft,
    message: offer.message,
    ...(contact ? { volunteerContact: offer.volunteer.contact } : {}),
  };
}
