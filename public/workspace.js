function driverFields(x) {
  return (
    field("driver", "Driver name", "text", x?.driver) +
    field(
      "driverPhone",
      "Driver phone (optional)",
      "tel",
      x?.driverPhone,
      'pattern=".*"',
    )
  );
}
function gst(value) {
  return field(
    "gstin",
    "GSTIN (optional)",
    "text",
    value,
    'pattern="[A-Za-z0-9]{15}"',
  );
}
function choices(id, list) {
  return (
    '<datalist id="' +
    id +
    '">' +
    list.map((x) => '<option value="' + esc(x.name) + '"></option>').join("") +
    "</datalist>"
  );
}
function directory(customer) {
  const items = customer ? d.customers : d.fleet,
    action = customer ? "customer" : "vehicle",
    can = s.ops || (customer && s.finance);
  const rows = items.map((x) => {
    const related = jobs.filter(
      (j) => (customer ? j.customer : j.vehicle) === x.name,
    );
    const active = related.find((j) => j.status === "In transit");
    return [
      esc(x.name),
      esc(customer ? x.contact : x.driver),
      ...(customer ? [] : [esc(x.driverPhone || "—")]),
      esc(customer ? x.address : x.kind),
      customer
        ? esc(x.gstin) || "—"
        : (x.renewal <= day(14) ? "⚠ " : "") + date(x.renewal),
      customer
        ? money(sum(related, (j) => j.balance))
        : active
          ? open(active)
          : "Available",
      can ? btn(action, "Edit", "pencil", "", x.id) : "",
    ];
  });
  return panel(
    customer ? "Customer directory" : "Fleet register",
    table(
      customer
        ? "Customer|Contact|Address|GSTIN|Outstanding|"
        : "Vehicle|Driver|Phone|Type|Renewal|Dispatch|",
      rows,
    ),
    can ? btn(action, customer ? "New customer" : "Add vehicle", "plus") : "",
  );
}
function actions(j) {
  const button = (a, label, i) => btn(a, label, i, "", j.id);
  const receipts = d.payments.filter((p) => p.job === j.id),
    expenses = d.expenses.filter((p) => p.job === j.id);
  return (
    '<section class="tools">' +
    (s.ops ? button("repeat", "Repeat shipment", "copy") : "") +
    (s.finance && j.balance
      ? button("reminder", "Reminder", "message-square")
      : "") +
    (s.ops && j.status === "Booked" && !j.paid
      ? button("edit", "Edit", "pencil") +
        (s.lead ? button("cancel", "Cancel booking", "ban") : "")
      : "") +
    (s.finance ? button("expense", "Trip expense", "fuel") : "") +
    (s.ops && j.status === "In transit"
      ? button("checkpoint", "Checkpoint", "map-pin")
      : "") +
    (j.proof
      ? button("download", "Download POD", "download")
      : s.ops && j.status === "Delivered"
        ? button("proof", "Attach POD", "paperclip")
        : "") +
    (s.ops
      ? (j.driverPhone
          ? '<label class="phoneShare"><input type="checkbox" id="includePhone">Include driver phone in new tracking link</label>'
          : "") +
        button("share", "Tracking link", "link") +
        (j.shared && Date.parse(j.shared) > Date.now()
          ? button("revoke", "Revoke link", "unlink")
          : "")
      : "") +
    '</section><section class="internal"><h4>Trip ledger · margin ' +
    money(j.freight - sum(expenses)) +
    "</h4>" +
    receipts
      .map(
        (p) =>
          "<p>" +
          date(p.date) +
          " · " +
          esc(p.reference) +
          " · +" +
          money(p.amount) +
          "</p>",
      )
      .join("") +
    expenses
      .map(
        (p) =>
          "<p>" +
          date(p.date) +
          " · " +
          esc(p.description) +
          " · −" +
          money(p.amount) +
          "</p>",
      )
      .join("") +
    "</section>"
  );
}
function settings() {
  const x = d.profile,
    l = s.license;
  return (
    panel(
      esc(s.name),
      "<p>" +
        esc(
          [x.address, x.phone, x.gstin, x.bank].filter(Boolean).join(" · ") ||
            "Add office and payment details for printed statements.",
        ) +
        "</p>",
      s.m.role === "Admin" ? btn("profile", "Edit company", "pencil") : "",
    ) +
    panel(
      "Subscription",
      "<p>" +
        (s.demo
          ? "Demo workspace"
          : l
            ? esc(l.plan) +
              " · " +
              l.seats +
              " seats · " +
              (s.expired ? "Expired " : "Valid through ") +
              date(l.expiry)
            : "No plan assigned · unrestricted access") +
        "</p><p>Workspace ID · " +
        esc(s.id) +
        "</p>",
    ) +
    panel(
      "My account",
      "<p>" + esc(s.m.name) + " · " + s.m.role + "</p>",
      s.demo ? "" : btn("password", "Change password", "lock"),
    )
  );
}
function reports() {
  const booked = jobs.filter((j) => inRange(j.created, reportRange));
  const expenses = d.expenses.filter((x) => inRange(x.date, reportRange));
  const receipts = d.payments.filter((x) => inRange(x.date, reportRange));
  const cancelled = d.cancelled.filter((x) =>
    inRange(x.cancelled, reportRange),
  );
  const costs = sum(expenses),
    freight = sum(booked, (j) => j.freight);
  return (
    rangeBar(false) +
    metrics([
      ["Freight", money(freight), "truck"],
      ["Expenses", money(costs), "fuel"],
      ["Margin before tax", money(freight - costs), "wallet"],
      ["Cash collected", money(sum(receipts)), "banknote"],
    ]) +
    panel(
      "Simple report",
      "<p>Bookings by booking date. Paid and balance show current totals for those bookings. Receipts and expenses above use transaction dates.</p>" +
        table(
          "Booked|Shipment|Customer|Status|Total|Paid|Balance",
          booked.map((j) => [
            date(j.created),
            open(j),
            esc(j.customer),
            pill(j.status),
            money(j.gross),
            money(j.paid),
            money(j.balance),
          ]),
        ),
      btn("export", "Simple CSV", "download", "", "Simple"),
    ) +
    panel(
      "Download CSV",
      '<div class="tools">' +
        ["Shipments", "GST", "Receipts", "Expenses", "Cancelled"]
          .map((n) => btn("export", n, "download", "", n))
          .join("") +
        "</div>",
    ) +
    panel(
      "Trip margins",
      table(
        "Shipment|Vehicle|Freight|Trip expenses|Margin",
        booked.map((j) => {
          const cost = sum(expenses.filter((e) => e.job === j.id));
          return [
            open(j),
            esc(j.vehicle),
            money(j.freight),
            money(cost),
            money(j.freight - cost),
          ];
        }),
      ),
    ) +
    panel(
      "Cancelled bookings",
      table(
        "Date|Shipment|Customer|Reason",
        cancelled.map((j) => [
          date(j.cancelled),
          "ZR-" + j.number,
          esc(j.customer),
          esc(j.reason),
        ]),
      ),
    )
  );
}
function download(name, body, type = "application/octet-stream") {
  const a = document.createElement("a");
  a.href = URL.createObjectURL(new Blob([body], { type }));
  a.download = name;
  a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 30000);
}
function exportRows(kind) {
  const start = $("[name=from]").value,
    end = $("[name=to]").value;
  if (!start || !end || start > end) return toast("Choose a valid date range");
  const ref = (id) =>
    id ? "ZR-" + jobs.find((j) => j.id === id).number : "General";
  const data = {
    Simple: [
      ["Booked", "Shipment", "Customer", "Status", "Total", "Paid", "Balance"],
      ...jobs.map((j) => [
        j.created,
        "ZR-" + j.number,
        j.customer,
        j.status,
        j.gross,
        j.paid,
        j.balance,
      ]),
    ],
    Ledger: kind === "Ledger" ? ledgerRows({ start, end }).csv : [],
    Shipments: [
      [
        "Booked",
        "Shipment",
        "Customer",
        "Origin",
        "Destination",
        "Vehicle",
        "Driver",
        "Driver phone",
        "Cargo",
        "Due",
        "Status",
        "Delivered",
        "Total",
        "Paid",
        "Due amount",
      ],
      ...jobs.map((j) => [
        j.created,
        "ZR-" + j.number,
        j.customer,
        j.origin,
        j.destination,
        j.vehicle,
        j.driver,
        j.driverPhone,
        j.cargo,
        j.due,
        j.status,
        j.delivered,
        j.gross,
        j.paid,
        j.balance,
      ]),
    ],
    GST: [
      [
        "Date",
        "Shipment",
        "Customer",
        "GSTIN",
        "E-way bill",
        "Freight",
        "Rate",
        "GST",
        "Total",
      ],
      ...jobs.map((j) => [
        j.created,
        "ZR-" + j.number,
        j.customer,
        j.gstin,
        j.eway,
        j.freight,
        j.tax,
        (j.gross - j.freight).toFixed(2),
        j.gross,
      ]),
    ],
    Receipts: [
      ["Date", "Shipment", "Reference", "Received"],
      ...d.payments.map((p) => [p.date, ref(p.job), p.reference, p.amount]),
    ],
    Expenses: [
      ["Date", "Shipment", "Description", "Amount"],
      ...d.expenses.map((p) => [p.date, ref(p.job), p.description, p.amount]),
    ],
    Cancelled: [
      ["Date", "Shipment", "Reason"],
      ...d.cancelled.map((j) => [j.cancelled, "ZR-" + j.number, j.reason]),
    ],
  }[kind];
  const cell = (x) =>
    '"' +
    (/^\s*[=+@-]/.test(x) ? "'" : "") +
    String(x ?? "").replaceAll('"', '""') +
    '"';
  download(
    kind + "-" + start + "-" + end + ".csv",
    "\uFEFF" +
      data
        .filter((r, i) => !i || (r[0] >= start && r[0] <= end))
        .map((r) => r.map(cell).join(","))
        .join("\r\n"),
  );
}
async function tracking() {
  const j = await api("track", { token: location.hash.slice(7) });
  const active = states.indexOf(j.status);
  const milestones = [j.created, j.dispatched, j.delivered];
  const timeline = states
    .map(
      (state, i) =>
        '<li class="' +
        (i <= active ? "reached" : "") +
        '">' +
        icon(i <= active ? "circle-check" : "circle") +
        "<div><b>" +
        state +
        "</b><small>" +
        (milestones[i]
          ? date(milestones[i])
          : i > active
            ? "Pending"
            : "Confirmed") +
        "</small></div></li>",
    )
    .join("");
  const contact = j.driverPhone
    ? '<a class="call" href="tel:' +
      j.driverPhone.replace(/[^+0-9]/g, "") +
      '">' +
      icon("phone") +
      esc(j.driverPhone) +
      "</a>"
    : "";
  const checkpoint = j.checkpoint
    ? '<section class="checkin">' +
      icon("map-pin") +
      "<div>Last checkpoint<b>" +
      esc(j.checkpoint) +
      "</b><small>" +
      esc(new Date(j.updated).toLocaleString("en-IN")) +
      "</small></div></section>"
    : "";
  app.innerHTML = `<main class="tracking">
    <header>${brand}${btn("reloadTracking", "Refresh", "refresh-cw")}</header>
    <article><header><b>Shipment ZR-${j.number}</b>${pill(j.status)}</header>
    <div class="route"><h1>${esc(j.origin)}</h1>${icon("move-right")}<h1>${esc(j.destination)}</h1></div>
    <div class="eta">${icon("calendar-days")} ${j.delivered ? "Delivered " + date(j.delivered) : "Delivery due " + date(j.due)}</div></article>
    <div class="tabs"><button type="button" data-a="trackTab" data-id="details" aria-pressed="true" class="selected">Trip details</button><button type="button" data-a="trackTab" data-id="history" aria-pressed="false">Timeline</button></div>
    <section id="details">${checkpoint}<section class="crew">${icon("truck")}<div>Vehicle<b>${esc(j.vehicle)}</b></div></section>
    <section class="crew">${icon("user")}<div>Driver<b>${esc(j.driver) || "Contact carrier"}</b></div>${contact}</section></section>
    <section id="history" hidden><ol>${timeline}</ol></section>
    <small>Updates provided by the carrier · Refresh for the latest status</small></main>`;
  paint();
}
window.addEventListener("hashchange", () => location.reload());
