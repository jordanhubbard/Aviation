// Browser UI for volunteer pilot ride requests. All user-supplied text is
// rendered with textContent; nothing is interpreted as HTML.
const PURPOSE = {
  maintenance_pickup: "Pick up from service",
  maintenance_dropoff: "Drop off for service",
  ferry: "Ferry flight",
  reposition: "Reposition",
  other: "Other aircraft chore",
};
// Facts the shared explanation widget may describe. Never contact details,
// names, free-text notes or access keys: only the mission and aircraft facts.
const shown = { view: "browse", requests: [], offering: null, offers: [] };
const requestFacts = (request) => ({
  status: request.status,
  purpose: PURPOSE[request.purpose] ?? request.purpose,
  route: `${request.from} to ${request.to}`,
  earliestDate: request.earliestDate,
  latestDate: request.latestDate,
  aircraftType: request.aircraft.type,
  aircraftTail: request.aircraft.tailNumber,
  volunteerFliesRequestedAircraft: request.volunteerFliesAircraft,
  requesterPaysExpenses: request.paysExpenses,
  activeOffers: request.offerCount,
});
const offerFacts = (offer) => ({
  status: offer.status,
  volunteerBringsOwnAircraft: offer.providesAircraft,
  ...(offer.providesAircraft
    ? { ownAircraftType: offer.ownAircraft.type, ownAircraftTail: offer.ownAircraft.tailNumber }
    : {}),
});
import("/api/explain/widget.js")
  .then(() => window.AviationExplain?.registerContext(
    () => ({
      application: "Pilot Ride Requests",
      decision: "Whether a volunteer pilot should offer help with, or a requester should accept an offer for, an aircraft ride or chore",
      view: shown.view,
      ...(shown.offering ? { requestBeingConsidered: requestFacts(shown.offering) } : {}),
      requests: shown.requests.map(requestFacts),
      offers: shown.offers.map(offerFacts),
    }),
    "Which of these ride facts should I weigh before volunteering or accepting?",
  ))
  .catch(() => {});
const KEY = "pilotRides.v1";
const $ = (selector, root = document) => root.querySelector(selector);

function el(tag, props = {}, ...children) {
  const node = document.createElement(tag);
  for (const [name, value] of Object.entries(props)) {
    if (name === "class") node.className = value;
    else if (name.startsWith("on")) node.addEventListener(name.slice(2), value);
    else node.setAttribute(name, value);
  }
  for (const child of children) node.append(child);
  return node;
}

const keys = {
  read() {
    try {
      const value = JSON.parse(localStorage.getItem(KEY) ?? "{}");
      return { requests: value.requests ?? [], offers: value.offers ?? [] };
    } catch {
      return { requests: [], offers: [] };
    }
  },
  add(kind, id, token) {
    const all = keys.read();
    all[kind].push({ id, token });
    localStorage.setItem(KEY, JSON.stringify(all));
  },
};

function say(message, ok = false) {
  const status = $("#status");
  status.textContent = message;
  status.className = ok ? "ok" : "";
}

async function call(method, path, { body, token } = {}) {
  const response = await fetch(path, {
    method,
    headers: {
      ...(body ? { "content-type": "application/json" } : {}),
      ...(token ? { authorization: `Bearer ${token}` } : {}),
    },
    body: body ? JSON.stringify(body) : undefined,
  });
  const data = await response.json().catch(() => ({}));
  if (!response.ok) {
    const error = new Error(data.error ?? `http_${response.status}`);
    error.fields = data.fields;
    throw error;
  }
  return data;
}

function fieldErrors(error) {
  if (error.fields) {
    return Object.entries(error.fields).map(([field, why]) => `${field}: ${why}`).join("; ");
  }
  return error.message === "rate_limited" ? "Too many submissions; try again shortly." : error.message;
}

function describe(request) {
  const route = `${request.from} → ${request.to}`;
  const dates = request.latestDate && request.latestDate !== request.earliestDate
    ? `${request.earliestDate} to ${request.latestDate}`
    : request.earliestDate;
  return { route, dates };
}

function card(request, actions = []) {
  const { route, dates } = describe(request);
  return el(
    "li",
    { class: "card" },
    el("strong", {}, `${PURPOSE[request.purpose] ?? request.purpose}: ${route}`),
    el("span", {}, `${dates} · requested by ${request.requesterName}`),
    el("span", {}, `Aircraft: ${request.aircraft.type} ${request.aircraft.tailNumber}`),
    el(
      "span",
      {},
      request.volunteerFliesAircraft
        ? "The volunteer should expect to fly this aircraft."
        : "The requester flies this aircraft; the volunteer helps with a ride or a second aircraft.",
    ),
    el("span", {}, request.paysExpenses ? "Requester pays gas and other expenses." : "Expenses are not covered by the requester."),
    request.notes ? el("span", {}, request.notes) : document.createTextNode(""),
    el("span", {}, el("span", { class: "badge" }, request.status), ` ${request.offerCount} offer(s)`),
    ...actions,
  );
}

async function loadList(airport = "") {
  const query = airport ? `?airport=${encodeURIComponent(airport.toUpperCase())}` : "";
  const { requests } = await call("GET", `/api/requests${query}`);
  shown.requests = requests;
  const list = $("#list");
  list.replaceChildren();
  if (!requests.length) list.append(el("li", {}, "No open requests."));
  for (const request of requests) {
    list.append(card(request, [el("button", { type: "button", onclick: () => openOffer(request) }, "Volunteer")]));
  }
}

let offering = null;
function openOffer(request) {
  offering = request;
  shown.offering = request;
  const { route, dates } = describe(request);
  $("#offer-summary").textContent = `${PURPOSE[request.purpose]}: ${route}, ${dates}. ${
    request.volunteerFliesAircraft
      ? `You would fly ${request.aircraft.type} ${request.aircraft.tailNumber}.`
      : `${request.requesterName} flies ${request.aircraft.type} ${request.aircraft.tailNumber}.`
  }`;
  $("#offer-errors").textContent = "";
  $("#offer-dialog").showModal();
}

$("#offer-form [name=providesAircraft]").addEventListener("change", (event) => {
  $("#own-aircraft").hidden = !event.target.checked;
});
$("#offer-dialog").addEventListener("close", () => { shown.offering = null; });
$("#offer-cancel").addEventListener("click", () => $("#offer-dialog").close());
$("#offer-form").addEventListener("submit", async (event) => {
  event.preventDefault();
  const form = event.target;
  const provides = form.providesAircraft.checked;
  try {
    const { offer, offerToken } = await call("POST", `/api/requests/${offering.id}/offers`, {
      body: {
        volunteer: { name: form.name.value, contact: form.contact.value },
        providesAircraft: provides,
        ...(provides ? { ownAircraft: { type: form.ownType.value, tailNumber: form.ownTail.value } } : {}),
        message: form.message.value,
      },
    });
    keys.add("offers", offer.id, offerToken);
    $("#offer-dialog").close();
    form.reset();
    $("#own-aircraft").hidden = true;
    say("Offer sent. Track it under My requests & offers.", true);
    await loadList();
  } catch (error) {
    $("#offer-errors").textContent = fieldErrors(error);
  }
});

$("#filter").addEventListener("submit", (event) => {
  event.preventDefault();
  loadList(event.target.airport.value.trim()).catch((error) => say(fieldErrors(error)));
});

$("#request-form").addEventListener("submit", async (event) => {
  event.preventDefault();
  const form = event.target;
  try {
    const { request, manageToken } = await call("POST", "/api/requests", {
      body: {
        requester: { name: form.name.value, contact: form.contact.value },
        purpose: form.purpose.value,
        from: form.from.value,
        to: form.to.value,
        earliestDate: form.earliestDate.value,
        latestDate: form.latestDate.value || undefined,
        aircraft: { type: form.type.value, tailNumber: form.tail.value },
        volunteerFliesAircraft: form.volunteerFliesAircraft.checked,
        paysExpenses: form.paysExpenses.checked,
        notes: form.notes.value,
      },
    });
    keys.add("requests", request.id, manageToken);
    form.reset();
    $("#request-errors").textContent = "";
    say("Request posted.", true);
    show("mine");
  } catch (error) {
    $("#request-errors").textContent = fieldErrors(error);
  }
});

async function renderMine() {
  const body = $("#mine-body");
  body.replaceChildren();
  const { requests, offers } = keys.read();
  shown.requests = [];
  shown.offers = [];
  if (!requests.length && !offers.length) body.append(el("p", {}, "Nothing yet."));
  for (const mine of requests) {
    try {
      const data = await call("GET", `/api/requests/${mine.id}/manage`, { token: mine.token });
      const actions = [];
      const offerList = el("ul", { class: "cards" });
      for (const offer of data.offers.filter((item) => item.status !== "withdrawn")) {
        offerList.append(
          el(
            "li",
            { class: "card" },
            el("strong", {}, `${offer.volunteerName} (${offer.status})`),
            el("span", {}, `Contact: ${offer.volunteerContact}`),
            el(
              "span",
              {},
              offer.providesAircraft
                ? `Brings ${offer.ownAircraft.type} ${offer.ownAircraft.tailNumber}`
                : "No aircraft offered",
            ),
            offer.message ? el("span", {}, offer.message) : document.createTextNode(""),
            data.request.status === "open" && offer.status === "pending"
              ? el("button", { type: "button", onclick: () => act(mine, "accept", { offerId: offer.id }) }, "Accept")
              : document.createTextNode(""),
          ),
        );
      }
      if (data.request.status === "matched") actions.push(el("button", { type: "button", onclick: () => act(mine, "complete") }, "Mark completed"));
      if (["open", "matched"].includes(data.request.status)) actions.push(el("button", { type: "button", onclick: () => act(mine, "cancel") }, "Cancel request"));
      shown.requests.push(data.request);
      shown.offers.push(...data.offers.filter((item) => item.status !== "withdrawn"));
      body.append(el("h3", {}, "Request"), card(data.request, actions), offerList);
    } catch (error) {
      body.append(el("p", {}, `Request ${mine.id.slice(0, 8)}: ${fieldErrors(error)}`));
    }
  }
  for (const mine of offers) {
    try {
      const data = await call("GET", `/api/offers/${mine.id}`, { token: mine.token });
      const extra = [];
      if (data.requester) extra.push(el("span", {}, `Accepted. Contact ${data.requester.name}: ${data.requester.contact}`));
      if (data.offer.status !== "accepted" && data.offer.status !== "withdrawn") {
        extra.push(el("button", { type: "button", onclick: () => withdraw(mine) }, "Withdraw offer"));
      }
      shown.requests.push(data.request);
      shown.offers.push(data.offer);
      body.append(el("h3", {}, `Your offer (${data.offer.status})`), card(data.request, extra));
    } catch (error) {
      body.append(el("p", {}, `Offer ${mine.id.slice(0, 8)}: ${fieldErrors(error)}`));
    }
  }
}

async function act(mine, action, body) {
  try {
    await call("POST", `/api/requests/${mine.id}/${action}`, { token: mine.token, body: body ?? undefined });
    say("Updated.", true);
  } catch (error) {
    say(fieldErrors(error));
  }
  await renderMine();
}

async function withdraw(mine) {
  try {
    await call("DELETE", `/api/offers/${mine.id}`, { token: mine.token });
    say("Offer withdrawn.", true);
  } catch (error) {
    say(fieldErrors(error));
  }
  await renderMine();
}

function show(name) {
  shown.view = name;
  if (name === "request") { shown.requests = []; shown.offers = []; }
  for (const panel of document.querySelectorAll("[data-panel]")) panel.hidden = panel.id !== name;
  for (const tab of document.querySelectorAll("[data-tab]")) tab.setAttribute("aria-pressed", String(tab.dataset.tab === name));
  if (name === "browse") loadList().catch((error) => say(fieldErrors(error)));
  if (name === "mine") renderMine();
}
for (const tab of document.querySelectorAll("[data-tab]")) tab.addEventListener("click", () => show(tab.dataset.tab));
show("browse");
