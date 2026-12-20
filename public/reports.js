let reportRange = null,
  shipmentRange = null,
  shipmentBasis = "created",
  ledgerCustomer = "";
function resetRanges() {
  reportRange = shipmentRange = null;
  shipmentBasis = "created";
  ledgerCustomer = "";
}
function inRange(value, range) {
  return !range || (!!value && value >= range.start && value <= range.end);
}
function rangeBar(shipments) {
  const range = shipments ? shipmentRange : reportRange;
  const dates = [
    day(),
    ...jobs.map((j) => j.created),
    ...(shipments ? jobs.map((j) => j[shipmentBasis]) : []),
    ...d.expenses.map((e) => e.date),
    ...d.payments.map((p) => p.date),
    ...d.cancelled.map((j) => j.cancelled),
  ]
    .filter(Boolean)
    .sort();
  const basis = shipments
    ? '<label>Date type<select id="basis">' +
      Object.entries({
        created: "Booking date",
        due: "Delivery due",
        delivered: "Actual delivery",
      })
        .map(
          ([k, v]) =>
            '<option value="' +
            k +
            '" ' +
            (shipmentBasis === k ? "selected" : "") +
            ">" +
            v +
            "</option>",
        )
        .join("") +
      "</select></label>"
    : "";
  const shortcuts = [
    ["today", "Today"],
    ["week", "Last 7 days"],
    ["month", "Last 30 days"],
    ["reset", "All dates"],
  ];
  return (
    '<section class="card ranges"><div class="period">' +
    basis +
    field("from", "Start date", "date", range?.start || dates[0]) +
    field("to", "End date", "date", range?.end || dates.at(-1)) +
    btn("range", "Apply", "filter", "primary", "apply") +
    '</div><div class="period">' +
    shortcuts.map(([k, v]) => btn("range", v, "", "", k)).join("") +
    '<small aria-live="polite">' +
    (range ? date(range.start) + " – " + date(range.end) : "All dates") +
    " · IST</small></div></section>"
  );
}
function applyRange(action) {
  let start = $("[name=from]").value,
    end = $("[name=to]").value;
  if (action === "apply" && (!start || !end || start > end))
    return toast("Choose a valid date range");
  if (action !== "apply") {
    start = day({ today: 0, week: -6, month: -29 }[action] || 0);
    end = day();
  }
  const range = action === "reset" ? null : { start, end };
  if (page === 0 || page === 1) {
    shipmentRange = range;
    shipmentBasis = range ? $("#basis").value : "created";
    if (!range) {
      filter = "";
      search = "";
    }
  } else reportRange = range;
  render();
}
function ledgerRows(range) {
  const events = [],
    byId = new Map();
  for (const j of jobs) {
    if (ledgerCustomer && ledgerCustomer !== j.customer) continue;
    byId.set(j.id, j);
    events.push({
      date: j.created,
      j,
      type: "Booking",
      debit: Math.round(j.gross * 100),
      credit: 0,
    });
  }
  for (const p of d.payments) {
    const j = byId.get(p.job);
    if (j)
      events.push({
        date: p.date,
        j,
        type: "Receipt · " + p.reference,
        debit: 0,
        credit: Math.round(p.amount * 100),
      });
  }
  events.sort(
    (a, b) =>
      a.date.localeCompare(b.date) ||
      a.j.number - b.j.number ||
      b.debit - a.debit,
  );
  const opening = sum(
    events.filter((x) => range && x.date < range.start),
    (x) => x.debit - x.credit,
  );
  let balance = opening;
  const csv = [
    ["Date", "Customer", "Shipment", "Entry", "Billed", "Received", "Balance"],
  ];
  const rows = events.filter((x) => inRange(x.date, range));
  for (const e of rows) {
    balance += e.debit - e.credit;
    e.balance = balance;
    csv.push([
      e.date,
      e.j.customer,
      "ZR-" + e.j.number,
      e.type,
      e.debit / 100,
      e.credit / 100,
      balance / 100,
    ]);
  }
  return { rows, opening, balance, csv };
}
function ledger() {
  const { rows, opening, balance } = ledgerRows(reportRange);
  const customers = [...new Set(jobs.map((j) => j.customer))].sort();
  const picker =
    '<select id="customerFilter" aria-label="Customer"><option value="">All customers</option>' +
    customers
      .map(
        (x) =>
          "<option " +
          (x === ledgerCustomer ? "selected" : "") +
          ">" +
          esc(x) +
          "</option>",
      )
      .join("") +
    "</select>";
  return (
    rangeBar(false) +
    metrics([
      ["Opening balance", money(opening / 100), "history"],
      ["Billed incl. GST", money(sum(rows, (x) => x.debit) / 100), "receipt"],
      ["Received", money(sum(rows, (x) => x.credit) / 100), "wallet"],
      ["Closing balance", money(balance / 100), "book-open"],
    ]) +
    panel(
      "Customer ledger",
      '<div class="tools">' +
        picker +
        btn("export", "Ledger CSV", "download", "", "Ledger") +
        "</div><p>Receivables by booking and payment date. Running balance covers the selected customers.</p>" +
        table(
          "Date|Customer|Shipment|Entry|Billed|Received|Balance",
          rows.map((e) => [
            date(e.date),
            esc(e.j.customer),
            open(e.j),
            esc(e.type),
            e.debit ? money(e.debit / 100) : "—",
            e.credit ? money(e.credit / 100) : "—",
            money(e.balance / 100),
          ]),
        ),
    )
  );
}
