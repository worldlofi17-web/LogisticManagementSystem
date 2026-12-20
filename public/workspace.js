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
        : "Vehicle|Driver|Type|Renewal|Dispatch|",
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
      ? button("share", "Tracking link", "link") +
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
  const costs = sum(d.expenses),
    freight = sum(jobs, (j) => j.freight);
  return (
    metrics([
      ["Freight", money(freight), "truck"],
      ["Expenses", money(costs), "fuel"],
      ["Margin before tax", money(freight - costs), "wallet"],
      ["Cash collected", money(sum(d.payments)), "banknote"],
    ]) +
    panel(
      "Download CSV",
      '<div class="export">' +
        field(
          "from",
          "Start date",
          "date",
          [
            day(),
            ...jobs.map((j) => j.created),
            ...d.expenses.map((x) => x.date),
            ...d.payments.map((x) => x.date),
          ].sort()[0],
        ) +
        field("to", "End date", "date", day()) +
        '</div><div class="tools">' +
        ["Shipments", "GST", "Receipts", "Expenses", "Cancelled"]
          .map((n) => btn("export", n, "download", "", n))
          .join("") +
        "</div><p>Dates apply to CSV downloads. Shipment and GST exports use the booking date.</p>",
    ) +
    panel(
      "Trip margins",
      table(
        "Shipment|Vehicle|Freight|Trip expenses|Margin",
        jobs.map((j) => {
          const cost = sum(d.expenses.filter((e) => e.job === j.id));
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
        d.cancelled.map((j) => [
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
    Shipments: [
      [
        "Booked",
        "Shipment",
        "Customer",
        "Origin",
        "Destination",
        "Vehicle",
        "Driver",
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
  app.innerHTML =
    '<main class="tracking">' +
    brand +
    "<p>Shipment ZR-" +
    j.number +
    "</p><h1>" +
    esc(j.origin) +
    " → " +
    esc(j.destination) +
    "</h1><p>" +
    pill(j.status) +
    "</p><h3>" +
    (j.delivered
      ? "Delivered " + date(j.delivered)
      : "Delivery due " + date(j.due)) +
    "</h3>" +
    (j.checkpoint
      ? "<p>" +
        esc(j.checkpoint) +
        " · " +
        new Date(j.updated).toLocaleString() +
        "</p>"
      : "") +
    "<p>Carrier updates · Refresh for the latest status</p></main>";
  paint();
}
window.addEventListener("hashchange", () => location.reload());
